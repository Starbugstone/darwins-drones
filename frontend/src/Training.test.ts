import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { h, nextTick, ssrContextKey } from 'vue'
import { createRouter } from 'vue-router'
import ChoiceSheet from './components/ChoiceSheet.vue'
import RunControls from './components/RunControls.vue'
import Sheet from './components/Sheet.vue'
import { useSession } from './session'
import { browserHistory } from './shell/browserHistory'
import Training from './Training.vue'
import { defaultConfig } from './types'
import { useBrowserTemplate } from './workshop/browserTemplate'
import { Item, renderer } from './workshop/testPage'

for (const [component, file] of [
  [Training, './Training.vue'], [RunControls, './components/RunControls.vue'], [ChoiceSheet, './components/ChoiceSheet.vue'], [Sheet, './components/Sheet.vue'],
] as const) useBrowserTemplate(component, new URL(file, import.meta.url))

beforeEach(() => {
  setActivePinia(createPinia())
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    hidden: true, hasFocus: () => false, documentElement: { toggleAttribute() {} }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  }))
  vi.stubGlobal('navigator', { language: 'en' })
  vi.stubGlobal('matchMedia', (query: string) => Object.assign(new EventTarget(), { matches: query.includes('max-width') }))
  for (const name of ['addEventListener', 'removeEventListener']) vi.stubGlobal(name, vi.fn())
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

/** Training on a phone, between two levels of the same bot. */
async function phone(path = '/') {
  const session = useSession(), selected = { id: 'a', name: 'Pip', seed: 8, total: 14, revision: 5, updated: 500, done: true, config: defaultConfig(), generation: 10, history: [], size: 1 }
  session.memory = { guest: { status: 'occupied', choices: [], archived: 0, memoryOnly: false }, selected, id: 'a', bots: [selected], status: 'saved', unsaved: [] }
  session.phase = 'done'
  const { history, entries } = browserHistory(), page = { render: () => null }
  const router = createRouter({ history, routes: [{ path: '/', name: 'training', component: page }, ...['bot', 'record', 'workshop', 'profile'].map(name => ({ path: '/' + name, name, component: page }))] })
  await router.replace(path)
  const root = new Item(), app = renderer.createApp({ render: () => h(Training, { lang: 'en', large: false, reduced: true }) })
  app.provide(ssrContextKey, {})
  app.use(router).mount(root)
  await nextTick()
  const by = (name: string, value: string) => root.find(item => item.props[name] === value)
  /** Long enough for a step that must not come. What must come is waited for with `until`. */
  const settle = () => new Promise(done => setTimeout(done, 15))
  const until = (steps: string[]) => vi.waitFor(() => expect(entries()).toEqual(steps), { timeout: 4000, interval: 5 })
  return {
    session, router, entries, by, settle, until,
    async go(to: string) { await router.push(to); await nextTick(); await nextTick() },
    /** The plan is a sheet of its own, which is always there. */
    sheet: () => root.find(item => item.props.role === 'dialog' && item.props.id !== 'deck-panel'),
    action: () => by('data-testid', 'training-action')!,
    close: () => app.unmount(),
  }
}

/** A storage that takes its time to say whether the level may start. */
function slowCheck(session: ReturnType<typeof useSession>, then: () => void) {
  const { memory } = session, { guest } = memory
  let answer!: () => void
  session.start = vi.fn(async () => {
    session.memory = { ...memory, guest: { ...guest!, status: 'checking' } }
    await new Promise<void>(done => { answer = done })
    session.memory = memory
    then()
  })
  return () => answer()
}

it('keeps the choice over the other buttons until the level runs, and then moves on to Pause', async () => {
  const page = await phone(), { session } = page
  await page.go('/?panel=choose')
  const answer = slowCheck(session, () => { session.phase = 'running' })
  page.by('data-testid', 'choice-train')!.props.onClick()
  await page.settle()
  const focused: number[] = []
  page.action().focus.mockImplementation(() => { focused.push(page.entries().length) })
  // A second tap still lands on Train, which is off while the storage answers.
  expect(session.start).toHaveBeenCalledTimes(1)
  expect(page.sheet()).toBeTruthy()
  expect(page.by('data-testid', 'choice-train')!.props.disabled).toBe(true)
  expect(page.entries()).toEqual(['/', '/?panel=choose'])
  answer()
  await page.until(['/'])
  // A key that is still held down can't open the plan again from here. Under a sheet no button takes the focus.
  await vi.waitFor(() => expect(focused.at(-1)).toBe(1))
  expect(page.sheet()).toBeUndefined()
  expect(page.action().content).toContain('Pause')
  page.close()
})

it('goes back to the news under the choice when another tab has changed the bot meanwhile', async () => {
  const page = await phone(), { session } = page
  await page.go('/?panel=choose')
  const answer = slowCheck(session, () => { session.memory = { ...session.memory, guest: { ...session.memory.guest!, status: 'blocked' } } })
  page.by('data-testid', 'choice-train')!.props.onClick()
  await page.settle()
  answer()
  await page.until(['/'])
  expect(page.sheet()).toBeUndefined()
  expect(page.by('data-testid', 'dock-retry')).toBeTruthy()
  page.close()
})

const refused = (session: ReturnType<typeof useSession>) => { session.phase = 'failed'; session.error = 'incompatible Pip checkpoint rules' }
const elsewhere = (session: ReturnType<typeof useSession>) => { session.memory = { ...session.memory, guest: { ...session.memory.guest!, status: 'blocked' } } }

it.each([['the engine refuses the save', refused, true], ['another tab has changed the bot', elsewhere, false]] as const)('asks nothing about the next level when %s', async (_, happen, closes) => {
  // Its own address, a link or a reload.
  const page = await phone(), { session } = page
  happen(session)
  await nextTick()
  await page.go('/?panel=choose')
  expect(page.sheet()).toBeUndefined()
  await page.until(['/'])
  // The arrow in the full plan that lies over the choice.
  session.phase = 'done'
  session.error = ''
  session.memory = { ...session.memory, guest: { ...session.memory.guest!, status: 'occupied' } }
  await page.go('/?panel=choose')
  expect(page.sheet()).toBeTruthy()
  await page.go('/?panel=plan')
  happen(session)
  await nextTick()
  // A failed level closes both by itself.
  if (!closes) page.by('aria-label', 'Back')!.props.onClick()
  await page.until(['/'])
  expect(page.sheet()).toBeUndefined()
  page.close()
})

it('opens the full plan instead of the choice for a save that the engine refuses', async () => {
  const page = await phone(), { session } = page, open = () => page.by('id', 'open-plan')!.props.onClick()
  open()
  await page.until(['/', '/?panel=choose'])
  page.router.back()
  await page.until(['/'])
  refused(session)
  await nextTick()
  open()
  await page.until(['/', '/?panel=plan'])
  page.close()
})
