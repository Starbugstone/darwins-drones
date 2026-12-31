import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ssrContextKey, type SetupContext } from 'vue'
import { createRouter } from 'vue-router'
import App from '../App.vue'
import SaveNotice from '../components/SaveNotice.vue'
import Sheet from '../components/Sheet.vue'
import SoundControls from '../components/SoundControls.vue'
import { useSession } from '../session'
import { defaultConfig } from '../types'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import { browserHistory } from './browserHistory'

const popover = vi.hoisted(() => ({ show: (_: boolean) => {} }))
// A popover that opens when the test says so. Like the real one, it can't say that it closed once it's gone.
vi.mock('reka-ui', async () => {
  const { h } = await import('vue')
  const plain = { setup: (_: unknown, { slots }: SetupContext) => () => h('div', slots.default?.()) }
  return {
    PopoverTrigger: plain, PopoverPortal: plain, PopoverContent: plain, PopoverClose: plain,
    PopoverRoot: { props: { open: Boolean }, emits: ['update:open'], setup(_: unknown, { emit, slots }: SetupContext<['update:open']>) {
      popover.show = value => emit('update:open', value)
      return () => slots.default?.()
    } },
  }
})
vi.mock('./ReleaseBot.vue', () => ({ default: { render: () => null } }))
for (const [component, file] of [[App, '../App.vue'], [Sheet, '../components/Sheet.vue'], [SaveNotice, '../components/SaveNotice.vue'], [SoundControls, '../components/SoundControls.vue']] as const) {
  useBrowserTemplate(component, new URL(file, import.meta.url))
}

let small: boolean, lists: EventTarget[]
/** Turns the tablet, or changes the size of the window. */
async function turn(to: boolean) {
  small = to
  for (const list of lists) list.dispatchEvent(new Event('change'))
  await nextTick()
}
beforeEach(() => {
  setActivePinia(createPinia())
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  lists = []
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', { documentElement: { toggleAttribute() {} }, getElementById: () => null, querySelector: () => null })
  vi.stubGlobal('navigator', { language: 'en' })
  vi.stubGlobal('matchMedia', (query: string) => {
    const list = Object.defineProperty(new EventTarget(), 'matches', { get: () => small && !query.includes('reduced-motion') })
    lists.push(list)
    return list
  })
})
afterEach(() => vi.unstubAllGlobals())

async function open(size: 'small' | 'large', path = '/') {
  small = size === 'small'
  const session = useSession(), selected = { id: 'a', name: 'Pip', seed: 8, total: 14, revision: 5, updated: 500, done: true, config: defaultConfig(), generation: 10, history: [], size: 1 }
  session.chooseBot = vi.fn()
  session.memory = { guest: { status: 'occupied', choices: [], archived: 0, memoryOnly: false }, selected, id: 'a', bots: [selected], status: 'saved', unsaved: [] }
  const training = { silent: undefined as boolean | undefined }
  const cave = defineComponent({ props: { displayOpen: Boolean }, setup: props => () => { training.silent = props.displayOpen; return null } })
  const { history, entries } = browserHistory(), page = { render: () => null }
  const router = createRouter({ history, routes: [
    { path: '/', name: 'training', component: cave }, ...['bot', 'record', 'workshop', 'profile'].map(name => ({ path: '/' + name, name, component: page })),
  ] })
  await router.replace(path)
  const root = new Item(), app = renderer.createApp(App).use(router)
  app.provide(ssrContextKey, {})
  app.mount(root)
  await nextTick()
  const settle = async () => { await new Promise(done => setTimeout(done, 15)); await nextTick() }
  const by = (key: string, value: string) => root.find(item => item.props[key] === value)
  return { root, router, session, training, entries, settle, by, close: () => app.unmount(), sheet: () => by('role', 'dialog') }
}
/** The sound settings alone, as they stand under the cave of a large screen. */
function mixer() {
  const heard = vi.fn(), app = renderer.createApp({ render: () => h(SoundControls, { lang: 'en', onOpen: heard }) })
  app.provide(ssrContextKey, {})
  app.mount(new Item())
  return { heard, app }
}
const tap = () => Object.assign(new Event('click', { cancelable: true }), { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false })

it('lets a flight be heard again after a tablet was turned with the sound or display settings open', async () => {
  // Under the cave. The page that holds it keeps a flight silent until it says that it closed.
  const { heard, app } = mixer()
  popover.show(true)
  expect(heard.mock.lastCall).toEqual([true])
  app.unmount()
  expect(heard.mock.calls).toEqual([[true], [false]])
  // In the top bar.
  const page = await open('large')
  popover.show(true)
  await nextTick()
  expect(page.training.silent).toBe(true)
  await turn(true)
  expect(page.training.silent).toBe(false)
  await turn(false)
  expect(page.training.silent).toBe(false)
  page.close()
})

it('says nothing when closed sound settings leave the page', () => {
  const { heard, app } = mixer()
  app.unmount()
  expect(heard).not.toHaveBeenCalled()
})

it('closes a sheet with Escape while the focus is in the top bar above it', async () => {
  const page = await open('small')
  await page.router.push('/?panel=menu')
  expect(page.sheet()).toBeTruthy()
  const bar = page.root.find(item => item.tag === 'header')!
  const escape = (used = false) => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape', isComposing: false })
    if (used) event.preventDefault()
    bar.props.onKeydown(event)
  }
  escape(true)
  await page.settle()
  expect(page.sheet()).toBeTruthy()
  escape()
  await page.settle()
  expect(page.sheet()).toBeUndefined()
  expect(page.entries()).toEqual(['/'])
  // Without a sheet it does nothing.
  escape()
  await page.settle()
  expect(page.entries()).toEqual(['/'])
  page.close()
})

it('keeps the focus in the open menu when its button is pressed again', async () => {
  const page = await open('small'), button = () => page.by('id', 'open-menu')!
  const stays = () => {
    const press = new Event('mousedown', { cancelable: true })
    button().props.onMousedown(press)
    return press.defaultPrevented
  }
  expect(stays()).toBe(false)
  await page.router.push('/?panel=menu')
  expect(stays()).toBe(true)
  page.close()
})

it.each([['menu'], ['plan'], ['choose', 'plan']])('closes %s %s with the logo without a step that Back would undo', async (...names) => {
  const page = await open('small')
  for (const name of names) await page.router.push('/?panel=' + name)
  const logo = () => {
    const link = page.root.find(item => item.tag === 'a' && String(item.props.class).includes('brand'))!, event = tap()
    link.props.onClickCapture(event)
    link.props.onClick(event)
  }
  logo()
  logo()
  await vi.waitFor(() => expect(page.entries()).toEqual(['/']), { timeout: 4000, interval: 5 })
  // No step too many follows.
  await page.settle()
  expect(page.router.currentRoute.value.fullPath).toBe('/')
  expect(page.entries()).toEqual(['/'])
  page.close()
})

it('leads from the menu on another page to the cave in the menu’s own step', async () => {
  const page = await open('small', '/workshop')
  await page.router.push('/workshop?panel=menu')
  const link = page.root.find(item => item.tag === 'a' && String(item.props.class).includes('brand'))!, event = tap()
  link.props.onClickCapture(event)
  link.props.onClick(event)
  await page.settle()
  expect(page.entries()).toEqual(['/workshop', '/'])
  page.close()
})

it('warns in the menu about progress that isn’t saved, also when a save fails while it’s open', async () => {
  const page = await open('small', '/workshop')
  await page.router.push('/workshop?panel=menu')
  const alert = () => page.sheet()?.find(item => item.props.role === 'alert')
  expect(page.sheet()).toBeTruthy()
  expect(alert()).toBeUndefined()
  page.session.memory = { ...page.session.memory, status: 'tab', issue: 'quota', unsaved: ['a'] }
  await nextTick()
  // A new alert is what makes a screen reader speak.
  expect(alert()?.content).toContain('Storage full. Your progress stays in this tab only. If you close or reload this tab, you’ll lose it.')
  const notice = page.by('data-testid', 'menu-save-notice')!
  notice.find(item => item.tag === 'button')!.props.onClick(tap())
  await page.settle()
  expect(page.router.currentRoute.value.fullPath).toBe('/?panel=bot')
  // Back leads to the page under the menu, not to the menu.
  expect(page.entries()).toEqual(['/workshop', '/?panel=bot'])
  page.close()
})
