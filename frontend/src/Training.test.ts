import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { h, nextTick, shallowRef, ssrContextKey } from 'vue'
import { createRouter } from 'vue-router'
import type { ChangesResult } from './brain-data/source'
import CardPage from './cards/CardPage.vue'
import CardTable from './cards/CardTable.vue'
import CardSlots from './cards/CardSlots.vue'
import Changed from './cards/Changed.vue'
import { deal } from './cards/plan'
import ChoiceSheet from './components/ChoiceSheet.vue'
import RunControls from './components/RunControls.vue'
import Setup from './components/Setup.vue'
import Sheet from './components/Sheet.vue'
import StartLevel from './components/StartLevel.vue'
import { useSession } from './session'
import SimpleChoice from './setup/SimpleChoice.vue'
import { browserHistory } from './shell/browserHistory'
import Training from './Training.vue'
import { defaultConfig, type Changes, type Measured } from './types'
import { useBrowserTemplate } from './workshop/browserTemplate'
import { Item, renderer } from './workshop/testPage'

for (const [component, file] of [
  [Training, './Training.vue'], [RunControls, './components/RunControls.vue'], [ChoiceSheet, './components/ChoiceSheet.vue'], [Sheet, './components/Sheet.vue'],
  [Setup, './components/Setup.vue'], [SimpleChoice, './setup/SimpleChoice.vue'], [StartLevel, './components/StartLevel.vue'],
  [CardSlots, './cards/CardSlots.vue'], [CardPage, './cards/CardPage.vue'], [CardTable, './cards/CardTable.vue'], [Changed, './cards/Changed.vue'],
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
  session.seed = selected.seed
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
    session, router, entries, root, by, settle, until,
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

it('takes no other answer while the storage says whether the level may start', async () => {
  const page = await phone(), { session } = page
  await page.go('/?panel=choose')
  // The cards, and the full plan behind them.
  const off = () => {
    const found: boolean[] = []
    page.root.find(item => { if (item.tag === 'fieldset' && item.props.disabled !== undefined) found.push(item.props.disabled); return false })
    return found
  }
  expect(off()).toEqual([false, false, false, false])
  const answer = slowCheck(session, () => {})
  page.by('data-testid', 'choice-train')!.props.onClick()
  await page.settle()
  // The level gets the plan from before, whatever a card would show.
  expect(off()).toEqual([true, true, true, true])
  answer()
  await vi.waitFor(() => expect(off()).toEqual([false, false, false, false]))
  page.close()
})

it('goes back to the news under the choice when another tab has changed the bot meanwhile', async () => {
  const page = await phone(), { session } = page, left = vi.fn()
  await page.go('/?panel=choose')
  const answer = slowCheck(session, () => { session.memory = { ...session.memory, guest: { ...session.memory.guest!, status: 'blocked' } } })
  page.by('data-testid', 'choice-train')!.props.onClick()
  await page.settle()
  answer()
  page.router.afterEach(left)
  await page.until(['/'])
  expect(page.sheet()).toBeUndefined()
  // Under a sheet no button takes the focus, so it has to come once the sheet's address is gone.
  const { focus } = page.by('data-testid', 'dock-retry')!
  await vi.waitFor(() => expect(focus.mock.invocationCallOrder.at(-1)).toBeGreaterThan(left.mock.invocationCallOrder.at(-1)!))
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

/** A press anywhere on the page. A fresh sheet takes none for a moment, so these tests wait for that. */
const tap = (item: Item | undefined) => item!.props.onClick({ detail: 1 })

it('covers the page with her cards, explains one over them, and leads back step by step', async () => {
  const page = await phone(), { session } = page
  await page.go('/?panel=choose')
  tap(page.by('id', 'open-cards'))
  await page.until(['/', '/?panel=choose', '/?panel=cards'])
  const cards = () => page.by('data-page', 'cards')
  await vi.waitFor(() => expect(cards()).toBeTruthy())
  // Only one 3D scene at a time. The flight waits behind the cards.
  expect(page.by('id', 'deck-panel')!.props.inert).toBe(true)
  const hand = page.by('data-card', 'quick')!
  tap(hand.find(item => item.props.class === 'face'))
  await nextTick()
  tap(page.by('data-slot', 0 as never)!.find(item => item.props.class === 'well'))
  await vi.waitFor(() => expect(session.config).toMatchObject({ cards: ['quick', null, null, null, null], weights: { time: 10 } }))
  tap(page.by('data-ask', 'quick'))
  await page.until(['/', '/?panel=choose', '/?panel=cards', '/?panel=about&card=quick'])
  await vi.waitFor(() => expect(cards()!.props.inert).toBe(true))
  // Take out, from the explanation: it closes first, then the card goes.
  tap(page.by('data-testid', 'card-give'))
  await page.until(['/', '/?panel=choose', '/?panel=cards'])
  await vi.waitFor(() => expect(session.config).toMatchObject({ cards: [null, null, null, null, null], weights: { time: 1 } }))
  page.router.back()
  await page.until(['/', '/?panel=choose'])
  expect(cards()).toBeUndefined()
  page.close()
})

it('shows no cards while a level runs, and no comparison before a second generation or without a bot', async () => {
  const page = await phone('/?panel=cards'), { session } = page
  await vi.waitFor(() => expect(page.by('data-page', 'cards')).toBeTruthy())
  session.phase = 'running'
  await page.until(['/'])
  await page.go('/?panel=changed')
  await page.until(['/'])
  session.phase = 'done'
  await nextTick()
  const news = () => page.by('id', 'open-changed')
  expect(news()).toBeTruthy()
  const { selected } = session.memory
  // Stopped before its first save, a level leaves only the save of the level before.
  session.memory = { ...session.memory, selected: { ...selected!, seed: selected!.seed + 1 } }
  await nextTick()
  expect(news()).toBeUndefined()
  session.memory = { ...session.memory, selected: { ...selected!, total: 1 } }
  await nextTick()
  expect(news()).toBeUndefined()
  // Its own address still says why.
  await page.go('/?panel=changed')
  await vi.waitFor(() => expect(page.by('data-state', 'once')).toBeTruthy())
  session.memory = { ...session.memory, selected: undefined }
  await page.until(['/'])
  page.close()
})

const flown = (progress: number, near: number): Measured => ({
  finished: progress === 1, progress, gates: 1, gateCount: 1, missed: 0, back: 0, middle: .5, lost: 10, time: 9, near, still: 0, detour: .1, up: 1, down: 1, left: 1, right: 1, jumpy: 2, high: .5, bobs: 0,
})

it('says what changed only from the measured flights, and asks again after a new save', async () => {
  const page = await phone(), { session } = page, { selected } = session.memory, answers: ((result: ChangesResult) => void)[] = []
  session.measureChanges = vi.fn((_signal, receive) => { answers.push(receive) })
  // The bytes of the save live in the library, which has none here.
  const save = shallowRef(Symbol())
  Object.defineProperty(session, 'brainCheckpoint', { get: () => save.value })
  session.memory = { ...session.memory, selected: { ...selected!, config: deal(defaultConfig(), ['distance', null, 'quick']) } }
  tap(page.by('id', 'open-changed'))
  await vi.waitFor(() => expect(answers).toHaveLength(1))
  const changed = () => page.by('data-testid', 'changed')!, says = () => page.by('data-testid', 'pip-says')!.content
  expect(changed().props['data-state']).toBe('measuring')
  expect(says()).toBe('Wait, I’ll show you!')
  const changes: Changes = { from: 'previous', earned: {}, before: Array(16).fill(flown(.5, 3)), after: [...Array(13).fill(flown(.5, 1)), ...Array(3).fill(flown(.5, 4))] }
  answers[0]!({ status: 'ready', changes })
  await nextTick()
  await nextTick()
  expect(changed().props['data-state']).toBe('ready')
  const told = (ref: string) => page.by('data-told', ref)!
  expect(told('distance').props['data-clear']).toBe(true)
  expect(told('distance').content).toContain('in 13 of 16 caves')
  expect(told('quick').props['data-clear']).toBe(false)
  expect(page.by('data-testid', 'far-said')!.content).toBe('No change.')
  expect(page.by('data-testid', 'trick')).toBeUndefined()
  expect(says()).toBe('The walls keep coming closer. Or is that me?')
  // Before and after are the same bot. Two equal bars would say that the training did nothing.
  save.value = Symbol()
  await vi.waitFor(() => expect(answers).toHaveLength(2))
  answers[1]!({ status: 'ready', changes: { ...changes, from: 'none', after: changes.before } })
  await nextTick()
  await nextTick()
  expect(changed().props['data-state']).toBe('once')
  expect(page.by('data-told', 'distance')).toBeUndefined()
  expect(says()).toBe('That was fun! Once more?')
  // Failing says so, and offers another go.
  save.value = Symbol()
  await vi.waitFor(() => expect(answers).toHaveLength(3))
  expect(changed().props['data-state']).toBe('measuring')
  // An answer about the older save comes too late.
  answers[0]!({ status: 'ready', changes })
  await nextTick()
  expect(changed().props['data-state']).toBe('measuring')
  answers[2]!({ status: 'error' })
  await nextTick()
  expect(changed().props['data-state']).toBe('error')
  tap(changed().find(item => item.props.class === 'again'))
  expect(answers).toHaveLength(4)
  page.close()
})
