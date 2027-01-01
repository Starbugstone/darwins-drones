import { createPinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { h, KeepAlive, nextTick, reactive, shallowRef, ssrContextKey, watch } from 'vue'
import { renderToString } from 'vue/server-renderer'
import Icon from '../components/Icon.vue'
import SoundControls from '../components/SoundControls.vue'
import SoundNote from '../components/SoundNote.vue'
import type { Look, WorkshopContext, WorkshopPlaces } from '../guest'
import { useSpeaker } from '../sound/speaker'
import { fakeDevice, settle } from '../sound/testSpeaker'
import { useBrowserTemplate } from './browserTemplate'
import { noAccounts, provideAccess, type Access } from './entitlements'
import type { Pose } from './performance'
import RewardShelf from './RewardShelf.vue'
import { createScene } from './scene'
import { spareStages } from './stages'
import { grants, useTestGrants } from './testGrants'
import { Item, renderer } from './testPage'
import Turntable from './Turntable.vue'
import { createVoice } from './voice'
import Workshop from './Workshop.vue'

// Mounts the real components and their handlers on a page made of plain
// objects. The 3D scene and Pip's voice are recorded instead of played.
vi.mock('./scene', () => ({ createScene: vi.fn() }))
vi.mock('./voice', () => ({ createVoice: vi.fn() }))
vi.mock('../guest', () => ({ profile: { read: () => ({ look: null, alias: '', persistent: true }), saveLook: vi.fn() } }))

for (const [component, file] of [
  [Workshop, './Workshop.vue'], [Turntable, './Turntable.vue'], [RewardShelf, './RewardShelf.vue'], [Icon, '../components/Icon.vue'],
] as const) useBrowserTemplate(component, new URL(file, import.meta.url))

const useRealRules = useTestGrants()

let page: Item & { hidden: boolean }, frames: Map<number, FrameRequestCallback>, clock: number
let seen: (on: boolean) => void, resized: () => void
let store: Map<string, string>
let unmount: (() => void) | undefined
const scenes: ReturnType<typeof scene>[] = []
function scene(canvas: Item) {
  const made = {
    canvas, dress: vi.fn(), advance: vi.fn(() => false), pose: vi.fn((_pose: Pose, _yaw: number, _pitch: number) => {}),
    resize: vi.fn(), render: vi.fn(), face: () => ({ x: .5, y: .4 }), dispose: vi.fn(),
    light: false, lighten: vi.fn(async () => { made.light = true }), ready: vi.fn(async () => {}),
    // The graphics card needs at least until the next frame.
    drawn: vi.fn(() => new Promise<void>(done => { requestAnimationFrame(() => done()) })), park: vi.fn(), lost: vi.fn(() => false),
    still: vi.fn((): Item | undefined => new Item('canvas')),
  }
  return made
}
const voice = {
  take: 0,
  say: vi.fn((_line: string, _startIn: number, _idle: boolean) => 0), chime: vi.fn(), hush: vi.fn(),
}

beforeEach(() => {
  vi.clearAllMocks()
  scenes.length = 0
  clock = 0
  frames = new Map()
  store = new Map()
  page = Object.assign(new Item(), { hidden: false, createElement: (tag: string) => new Item(tag) })
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', { devicePixelRatio: 3, localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: store.set.bind(store) } })
  vi.stubGlobal('AudioContext', vi.fn(function () { return fakeDevice() }))
  vi.stubGlobal('HTMLElement', Item)
  let id = 0
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => { frames.set(++id, run); return id })
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => frames.delete(frame))
  vi.stubGlobal('ResizeObserver', class {
    constructor(report: () => void) { resized = report }
    observe() {}
    disconnect() {}
  })
  vi.stubGlobal('IntersectionObserver', class {
    constructor(report: (entries: object[]) => void) { seen = isIntersecting => report([{ isIntersecting }]) }
    observe() {}
    disconnect() {}
  })
  vi.mocked(createScene).mockImplementation(async (canvas, { light }) => {
    const made = scene(canvas as unknown as Item)
    made.light = !!light
    scenes.push(made)
    return made as unknown as Awaited<ReturnType<typeof createScene>>
  })
  vi.mocked(createVoice).mockReturnValue(voice)
})
afterEach(() => {
  unmount?.()
  unmount = undefined
  vi.unstubAllGlobals()
})

/** Plays frames until `ms` have passed or she stands still. */
function run(ms: number, step = 16) {
  for (const end = clock + ms; clock < end && frames.size;) {
    clock += step
    const due = [...frames.values()]
    frames.clear()
    for (const frame of due) frame(clock)
  }
}
/** The page has appeared and runs smoothly, and what waited for that is done. */
async function painted(count = 5) {
  await nextTick()
  for (; count; count--) {
    run(16)
    await new Promise(done => setTimeout(done))
  }
  await nextTick()
}
const nova: Look = { name: 'Nova', palette: 'mint', expression: 'smile', accessory: 'none' }

// What the bot page puts in the editor about its bot.
const about = { wearing: () => 'Nova isn’t wearing it yet.', wear: () => h('button', 'Put this look on Nova') }
async function open(options: { access?: Access; reduced?: boolean; use2d?: boolean } = {}) {
  const props = reactive({ lang: 'en' as 'en' | 'fr', large: false, reduced: !!options.reduced, use2d: !!options.use2d, bot: 'a' })
  const page = reactive({ here: true })
  const access = shallowRef(options.access ?? noAccounts)
  const shop = shallowRef<InstanceType<typeof Workshop>>(), lives: (boolean | undefined)[] = []
  const names = ['scene', 'portrait', 'controls', 'rewards', 'nameNote', 'save', 'wearing', 'wear'] as const
  const places = Object.fromEntries(['view', ...names].map(name => [name, new Item()])) as Record<keyof WorkshopPlaces, Item>
  places.view.children = names.map(name => places[name])
  let context!: WorkshopContext
  const refresh = vi.fn(() => context.onLook!(context.shownLook!(nova), 'open'))
  vi.stubGlobal('DDLook', { render: vi.fn((look: Look) => `<svg data-face="${look.expression}"></svg>`) })
  vi.stubGlobal('DDWorkshop', {
    artwork: () => '<svg></svg>', label: (_lang: string, value: string) => value,
    mount(_root: Item, ctx: WorkshopContext) {
      context = ctx
      refresh()
      return { places, refresh, destroy: vi.fn() }
    },
  })
  const app = renderer.createApp({
    setup() {
      provideAccess(access)
      // As App.vue does.
      watch(() => props.use2d, on => spareStages(!on), { immediate: true })
      return () => h(KeepAlive, null, { default: () => page.here ? h(Workshop, { ...props, ref: shop, onLive: (on?: boolean) => { lives.push(on) } }, about) : h({ render: () => h('aside') }) })
    },
  })
  app.use(createPinia())
  app.provide(ssrContextKey, {})
  app.mount(new Item())
  unmount = () => app.unmount()
  // The flat portrait shows first. The scene starts just after that frame.
  await painted()
  const by = (id: string) => places.view.find(item => item.props['data-testid'] === id)
  const get = (id: string) => by(id)!
  const last = () => scenes[scenes.length - 1].pose.mock.lastCall!
  return {
    props, page, access, places, context, refresh, by, get, shop, lives,
    pad: get('turntable'),
    angle: () => [Math.round(last()[1]), Math.round(last()[2])],
    pose: () => last()[0],
    said: () => voice.say.mock.calls.filter(([, , idle]) => !idle).map(([line]) => line),
    async press(key: string, extra = {}) {
      const event = { key, preventDefault: vi.fn(), ...extra }
      get('turntable').props.onKeydown(event)
      await nextTick()
      return event.preventDefault.mock.calls.length > 0
    },
    async click(id: string) { get(id).props.onClick({}); await nextTick() },
    shown: () => places.portrait.querySelector('.dw-canvas')!.children[0],
    async leave() { page.here = false; await painted() },
    async back() { page.here = true; await painted() },
  }
}
type Opened = Awaited<ReturnType<typeof open>>
function hide(hidden: boolean) {
  page.hidden = hidden
  page.dispatchEvent(new Event('visibilitychange'))
}
const pointer = (type: string, x: number, y: number, timeStamp: number, extra = {}) =>
  ({ type, clientX: x, clientY: y, timeStamp, isPrimary: true, button: 0, pointerId: 1, ...extra })
function sweep(pad: Item, dx: number, end = 'pointerup') {
  pad.props.onPointerdown(pointer('pointerdown', 100, 100, 0))
  for (let i = 1; i <= 8; i++) pad.props.onPointermove(pointer('pointermove', 100 + dx * i / 8, 100, i * 16))
  pad.props[end === 'pointerup' ? 'onPointerup' : 'onPointercancel'](pointer(end, 100 + dx, 100, 8 * 16 + 4))
}

it('turns with the arrow keys and returns with Home', async () => {
  const { press, angle, get, places } = await open()
  expect(await press('ArrowRight')).toBe(true)
  run(1500)
  expect(angle()).toEqual([15, 0])
  await press('ArrowRight', { shiftKey: true })
  await press('ArrowUp')
  run(1500)
  expect(angle()).toEqual([60, 15])
  await nextTick()
  expect(get('view-side').props['aria-pressed']).toBe(true)
  expect(places.controls.content).toContain('Side view, facing right')
  await press('Home')
  run(1500)
  expect(angle()).toEqual([0, 0])
  expect(places.controls.content).toContain('Front view')
})

it('leaves every other key and shortcut to the page', async () => {
  const { press, angle, said } = await open()
  for (const key of ['Tab', 'Escape', 'a', 'PageDown', 'End']) expect(await press(key)).toBe(false)
  for (const held of ['ctrlKey', 'metaKey', 'altKey']) expect(await press('ArrowRight', { [held]: true })).toBe(false)
  run(500)
  expect(angle()).toEqual([0, 0])
  expect(said()).toEqual([])
})

it('greets on Enter or Space, once however long the key is held', async () => {
  const { press, said } = await open()
  expect(await press('Enter')).toBe(true)
  // Long enough for the greeting to end while the key is still down.
  for (let i = 0; i < 40; i++) {
    run(48)
    expect(await press('Enter', { repeat: true })).toBe(true)
  }
  expect(said()).toEqual(['boop'])
  expect(await press(' ')).toBe(true)
  expect(said()).toEqual(['boop', 'boop'])
})

it('shows each side from its button, and the other side on a second press', async () => {
  const { click, angle } = await open()
  for (const [id, view] of [['back', 180], ['side', 90], ['side', 270]] as const) {
    await click('view-' + id)
    run(2000)
    await nextTick()
    expect(((angle()[0] % 360) + 360) % 360).toBe(view)
  }
  await click('view-top')
  run(2000)
  expect(angle()[1]).toBe(68)
  await click('view-under')
  run(2000)
  expect(angle()[1]).toBe(-68)
})

it('follows a drag, glides after a flick and stops dead when the page takes the touch', async () => {
  const { pad, angle, said } = await open()
  sweep(pad, 80)
  run(16)
  const dropped = angle()[0]
  expect(dropped).toBeGreaterThanOrEqual(40)
  run(3000)
  expect(angle()[0]).toBeGreaterThan(dropped + 20)
  const rested = angle()[0]
  sweep(pad, 80, 'pointercancel')
  run(3000)
  expect(angle()[0]).toBe(rested + 40)
  expect(said()).toEqual([])
})

it('greets on a tap, ignores other buttons and fingers, and gets dizzy after a wild spin', async () => {
  const { pad, said } = await open()
  pad.props.onPointerdown(pointer('pointerdown', 50, 50, 0, { button: 2 }))
  pad.props.onPointerdown(pointer('pointerdown', 50, 50, 0, { isPrimary: false }))
  pad.props.onPointerup(pointer('pointerup', 50, 50, 40))
  expect(said()).toEqual([])
  pad.props.onPointerdown(pointer('pointerdown', 50, 50, 100))
  pad.props.onPointerup(pointer('pointerup', 52, 50, 180))
  expect(said()).toEqual(['boop'])
  run(1500)
  sweep(pad, 380)
  run(4000)
  expect(said()).toEqual(['boop', 'whoa'])
})

it('answers each real change, and nothing when the page opens', async () => {
  const { context, said } = await open()
  expect(said()).toEqual([])
  context.onLook!({ ...nova, accessory: 'crown' }, 'edit')
  await nextTick()
  expect(scenes[0].dress).toHaveBeenLastCalledWith(expect.objectContaining({ accessory: 'crown' }), true)
  expect(said()).toEqual(['wow'])
  expect(voice.chime).toHaveBeenCalledWith(170)
  context.onLook!({ ...nova, accessory: 'crown', palette: 'orchid' }, 'edit')
  await nextTick()
  context.onLook!({ ...nova, accessory: 'crown', palette: 'orchid' }, 'save')
  await nextTick()
  expect(said()).toEqual(['wow', 'giggle', 'proud'])
  expect(voice.chime).toHaveBeenCalledTimes(1)
})

it('puts the bot’s line and button in the editor, and shows the button after a save', async () => {
  const { context, places, props } = await open({ reduced: true })
  expect(places.wearing.content).toBe('Nova isn’t wearing it yet.')
  expect(places.wear.content).toBe('Put this look on Nova')
  const button = places.wear.find(item => item.tag === 'button')!
  expect(button.scrollIntoView).not.toHaveBeenCalled()
  context.store.saveLook(nova)
  await nextTick()
  expect(button.scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest', behavior: 'instant' })
  expect(places.nameNote.content).toBe('This name is for your profile. It doesn’t rename your bot.')
  props.lang = 'fr'
  await nextTick()
  expect(places.nameNote.content).toBe('Ce nom est pour votre profil. Il ne renomme pas votre bot.')
})

it.each([false, true])('never leaves the page moving under the next press after a save (reduced motion: %s)', async reduced => {
  const { context, places } = await open({ reduced })
  context.store.saveLook(nova)
  await nextTick()
  expect(places.wear.find(item => item.tag === 'button')!.scrollIntoView)
    .toHaveBeenCalledExactlyOnceWith({ block: 'nearest', behavior: 'instant' })
})

it('takes no second tap on “Save look” for a press on the button that the jump brought there', async () => {
  const { context, places } = await open(), animate = vi.fn()
  Object.assign(places.wear.find(item => item.tag === 'button')!, { animate })
  const press = (place: Item, timeStamp: number, x: number, y: number, detail = 1) => {
    const event = Object.defineProperties(new Event('click'), Object.fromEntries(
      Object.entries({ timeStamp, clientX: x, clientY: y, detail }).map(([key, value]) => [key, { value }])))
    const kept = vi.spyOn(event, 'stopPropagation')
    place.dispatchEvent(event)
    return !kept.mock.calls.length
  }
  const wear = (...event: [number, number, number, number?]) => press(places.wear, ...event)
  expect(wear(900, 200, 600), 'before any save').toBe(true)
  press(places.save, 1000, 200, 600)
  expect(wear(1150, 200, 600)).toBe(false)
  expect(wear(1499, 230, 640), 'a finger that moved a little').toBe(false)
  expect(animate, 'the button blinks').toHaveBeenCalledTimes(2)
  expect(wear(1150, 200, 720), 'the button, elsewhere').toBe(true)
  expect(wear(1500, 200, 600), 'half a second later').toBe(true)
  // Enter on the button. A key has no place, and neither does the save it follows.
  press(places.save, 2000, 0, 0, 0)
  expect(wear(2100, 0, 0, 0)).toBe(true)
  expect(animate).toHaveBeenCalledTimes(2)

  // The page froze during the save. The player tapped again after 900 ms, and the button was there only after 1.2 seconds.
  const now = vi.spyOn(performance, 'now').mockReturnValue(4200)
  press(places.save, 3000, 200, 600)
  context.store.saveLook(nova)
  await nextTick()
  now.mockReturnValue(4210)
  expect(wear(3900, 200, 600), 'tapped before the button came').toBe(false)
  now.mockReturnValue(4700)
  expect(wear(4700, 200, 600), 'half a second after it came').toBe(true)
  now.mockRestore()

  // Zoomed in, the save pans the view under a finger that hasn't moved.
  vi.stubGlobal('visualViewport', { scale: 2, offsetLeft: 0, offsetTop: 200 })
  press(places.save, 8000, 100, 500)
  vi.stubGlobal('visualViewport', { scale: 2, offsetLeft: 0, offsetTop: 350 })
  expect(wear(8200, 100, 650), 'the same place on the glass').toBe(false)
  expect(wear(8200, 100, 500), 'the same place on the page only').toBe(true)
})

it('says nothing about her bot while a locked reward is on trial', async () => {
  const { context, places, click } = await open()
  const about = () => [places.wearing.content, places.wear.content]
  const said = ['Nova isn’t wearing it yet.', 'Put this look on Nova']
  await click('try-scarf')
  expect(about()).toEqual(['', ''])
  await click('try-scarf')
  expect(about()).toEqual(said)
  await click('try-scarf')
  // A save leaves the reward behind, and offers the button at once.
  context.store.saveLook(nova)
  await nextTick()
  await nextTick()
  expect(about()).toEqual(said)
  expect(places.wear.find(item => item.tag === 'button')!.scrollIntoView).toHaveBeenCalledOnce()
})

it('is glad to take something off, and to hear that her bot wears the look', async () => {
  const { context, shop, click, by, said } = await open()
  context.onLook!({ ...nova, accessory: 'crown' }, 'edit')
  await nextTick()
  context.onLook!(nova, 'edit')
  await nextTick()
  expect(said()).toEqual(['wow', 'happy'])
  await click('try-scarf')
  await nextTick()
  expect(said()).toEqual(['wow', 'happy', 'curious'])
  // The bot can't wear a reward on trial, so the cheer is for the real look.
  shop.value!.celebrate()
  await nextTick()
  await nextTick()
  expect(said()).toHaveLength(4)
  expect(['giggle', 'trill', 'content']).toContain(said()[3])
  expect(scenes[0].dress.mock.lastCall![0]).toMatchObject(nova)
  expect(by('try-on')).toBeUndefined()
})

it('stands still with reduced motion, and only changes her face for a moment', async () => {
  const { context, said, pose, press, angle, pad, by } = await open({ reduced: true })
  run(200)
  expect(frames.size).toBe(0)
  context.onLook!({ ...nova, accessory: 'crown' }, 'edit')
  await nextTick()
  expect(scenes[0].dress).toHaveBeenLastCalledWith(expect.anything(), false)
  run(100)
  expect(pose()).toMatchObject({ lift: 0, spin: 0, turn: 0 })
  expect(pose().wow).toBeGreaterThan(.5)
  run(5000)
  expect(frames.size).toBe(0)
  expect(pose().wow).toBe(0)
  expect(said()).toEqual(['wow'])
  // Turning by hand still works. It just doesn't glide.
  await press('ArrowRight')
  run(16)
  expect(angle()).toEqual([15, 0])
  sweep(pad, 80)
  run(3000)
  expect(angle()).toEqual([55, 0])
  expect(frames.size).toBe(0)
  expect(by('workshop-pause')).toBeUndefined()
})

it('pauses on request and remembers it', async () => {
  const { click, get } = await open()
  expect(frames.size).toBe(1)
  await click('workshop-pause')
  run(300)
  expect(frames.size).toBe(0)
  expect(get('workshop-pause').props['aria-pressed']).toBe(true)
  expect(JSON.parse(store.get('darwins-drones.workshop.v1')!)).toEqual({ muted: false, paused: true })
  await click('workshop-pause')
  expect(frames.size).toBe(1)
})

it('shares one sound switch with the flight, and says the same as its button', async () => {
  const { click, get, places, props } = await open()
  const speaker = useSpeaker()
  const flight = () => renderToString(h('div', [h(SoundControls, { lang: props.lang }), h(SoundNote, { lang: props.lang })]))
  const same = async (status: string, pressed: boolean) => {
    await settle()
    const button = get('workshop-sound'), html = await flight()
    expect(speaker.status).toBe(status)
    expect(button.props['aria-pressed']).toBe(pressed)
    expect(button.props['data-speaker']).toBe(status)
    for (const shown of [`aria-pressed="${pressed}"`, `data-speaker="${status}"`, `title="${button.props.title}"`]) expect(html).toContain(shown)
  }
  const saved = () => JSON.parse(store.get('darwins-drones.workshop.v1')!).muted
  await same('waiting', true)
  await click('workshop-sound')
  await same('off', false)
  expect(saved()).toBe(true)

  const failed = 'Sound unavailable. Select Sound to try again.'
  expect(places.controls.content).not.toContain(failed)
  vi.stubGlobal('AudioContext', undefined)
  await click('workshop-sound')
  await same('unavailable', false)
  expect(places.controls.content).toContain(failed)
  expect(await flight()).toContain(failed)
  expect(saved()).toBe(false)
  props.lang = 'fr'
  await same('unavailable', false)
  expect(places.controls.content).toContain('Son indisponible. Sélectionnez Son pour réessayer.')
  props.lang = 'en'

  // What the button in flight does.
  vi.stubGlobal('AudioContext', vi.fn(function () { return fakeDevice() }))
  speaker.toggle()
  await same('on', true)
  expect(places.controls.content).not.toContain(failed)
  speaker.toggle()
  await same('off', false)
  expect(saved()).toBe(true)
})

it('says so when sound is on but her voice is at zero', async () => {
  const { click, places, props } = await open()
  const speaker = useSpeaker(), quiet = 'Pip’s voice is at 0%. Raise it in Training, under Sound settings.'
  expect(places.controls.content).not.toContain(quiet)
  speaker.setLevel('voice', 0)
  await nextTick()
  expect(places.controls.content).toContain(quiet)
  props.lang = 'fr'
  await nextTick()
  expect(places.controls.content).toContain('La voix de Pip est à 0 %. Augmentez-la dans Entraînement, sous Réglages du son.')
  props.lang = 'en'
  await click('workshop-sound')
  expect(places.controls.content).not.toContain(quiet)
  await click('workshop-sound')
  expect(places.controls.content).toContain(quiet)
  speaker.setLevel('voice', 5)
  await nextTick()
  expect(places.controls.content).not.toContain(quiet)
})

it.each([
  ['in 2D', { use2d: true }], ['with reduced motion', { reduced: true }], ['in 3D', {}],
])('chirps once each time the sound comes back on, even right after a new look (%s)', async (_, options) => {
  const { context, click, said } = await open(options)
  context.onLook!({ ...nova, palette: 'orchid' }, 'edit')
  await nextTick()
  expect(said()).toEqual(['giggle'])
  for (const chirps of [1, 2, 3]) {
    await click('workshop-sound')
    expect(useSpeaker().on).toBe(false)
    expect(said()).toHaveLength(chirps)
    await click('workshop-sound')
    expect(said()).toEqual(['giggle', ...Array(chirps).fill('boop')])
  }
})

it('stops while hidden, scrolled away or on another page, and picks up again', async () => {
  const view = await open()
  const still = () => { run(100); return frames.size === 0 }
  page.hidden = true
  page.dispatchEvent(new Event('visibilitychange'))
  expect(still()).toBe(true)
  page.hidden = false
  page.dispatchEvent(new Event('visibilitychange'))
  expect(still()).toBe(false)

  seen(false)
  expect(still()).toBe(true)
  seen(true)
  expect(still()).toBe(false)

  // A drag cut off by leaving must not carry on afterwards.
  view.pad.props.onPointerdown(pointer('pointerdown', 100, 100, 0))
  view.page.here = false
  await nextTick()
  expect(voice.hush).toHaveBeenCalledTimes(1)
  expect(still()).toBe(true)
  // Signing in elsewhere redraws the look. She waits for the player to return.
  view.context.onLook!({ ...nova, palette: 'orchid' }, 'open')
  await nextTick()
  expect(still()).toBe(true)
  view.page.here = true
  await nextTick()
  expect(still()).toBe(false)
  view.pad.props.onPointermove(pointer('pointermove', 300, 100, 500))
  run(100)
  expect(view.angle()).toEqual([0, 0])
  // Back within a moment, so she never left the page.
  await painted()
  expect(scenes).toHaveLength(1)
})

it('keeps her stage for the next visit, and shows a picture of her until it draws again', async () => {
  const view = await open()
  await view.press('ArrowRight')
  run(1500)
  const angle = view.angle(), pose = { ...view.pose() }
  // The page was scrolled down, so all it showed of her was the badge.
  const box = view.places.portrait.querySelector('.dw-canvas')!
  view.places.portrait.parent = Object.assign(new Item(), { props: { class: 'dw-mini' } })
  Object.assign(box, { clientWidth: 80, clientHeight: 80 })
  resized()
  await view.leave()
  const [first] = scenes
  expect(first.resize).toHaveBeenLastCalledWith(400, 400, 2, false)
  const picture = first.still.mock.results[0].value
  expect(view.shown()).toBe(picture)
  // Kept small, once her picture is taken.
  expect(first.park).toHaveBeenCalledTimes(1)
  expect(first.park.mock.invocationCallOrder[0]).toBeGreaterThan(first.still.mock.invocationCallOrder[0])
  const drawn = first.render.mock.calls.length
  run(2000)
  expect(first.render).toHaveBeenCalledTimes(drawn)

  view.places.portrait.parent = view.places.scene
  Object.assign(box, { clientWidth: 400, clientHeight: 400 })
  first.pose.mockClear()
  let ready!: () => void
  first.drawn.mockReturnValueOnce(new Promise(done => { ready = done }))
  view.page.here = true
  await nextTick()
  await nextTick()
  // Drawn at once, and at her full size. The picture stays until that is there.
  expect(first.resize).toHaveBeenLastCalledWith(400, 400, 2, false)
  expect(first.render).toHaveBeenCalledTimes(drawn + 1)
  expect(first.pose.mock.calls[0][0]).toEqual(pose)
  expect(view.angle()).toEqual(angle)
  expect(view.shown()).toBe(picture)
  ready()
  await painted(1)
  expect(view.shown()).toBe(first.canvas)
  // She never left the page, so nobody had to hear about it.
  expect(view.lives).toEqual([true])
  expect(frames.size).toBe(1)
  for (let visit = 0; visit < 5; visit++) {
    await view.leave()
    await view.back()
    expect(view.shown()).toBe(first.canvas)
  }
  expect(createScene).toHaveBeenCalledTimes(1)
  expect(first.dispose).not.toHaveBeenCalled()
})

it('gives a kept stage back when 3D memory runs short, and builds another without calling it a failure', async () => {
  const view = await open()
  await view.leave()
  const picture = view.shown()
  // The browser takes her context.
  scenes[0].canvas.dispatchEvent(new Event('webglcontextlost'))
  expect(scenes[0].dispose).toHaveBeenCalledTimes(1)
  expect(view.shown()).toBe(picture)
  await view.back()
  expect(scenes).toHaveLength(2)
  expect(view.shown()).toBe(scenes[1].canvas)

  // It takes the flights' context. They need the memory more.
  await view.leave()
  page.dispatchEvent(new Event('webglcontextlost'))
  expect(scenes[1].dispose).toHaveBeenCalledTimes(1)
  await view.back()
  expect(scenes).toHaveLength(3)

  // It has taken her context, and says so only when she is drawn again.
  await view.leave()
  scenes[2].drawn.mockRejectedValueOnce(new Error('lost'))
  await view.back()
  await painted()
  expect(scenes[2].dispose).toHaveBeenCalledTimes(1)
  expect(scenes).toHaveLength(4)
  expect(view.shown()).toBe(scenes[3].canvas)
  expect(view.lives).toEqual([true])
})

it.each([
  ['the player chooses 2D elsewhere', (view: Opened) => { view.props.use2d = true; view.page.here = true }],
  ['the page goes for good', () => { unmount!(); unmount = undefined }],
])('keeps no stage once %s', async (_, change) => {
  const view = await open()
  await view.leave()
  expect(scenes[0].dispose).not.toHaveBeenCalled()
  change(view)
  await painted()
  expect(scenes[0].dispose).toHaveBeenCalledTimes(1)
  expect(scenes).toHaveLength(1)
})

it.each(['while she is away', 'as the page opens again'])('never shows her in an old look when it changed %s', async when => {
  const view = await open(), orchid: Look = { ...nova, palette: 'orchid' }
  await view.press('ArrowRight')
  run(1500)
  const angle = view.angle()
  await view.leave()
  // The page redraws her on every return. The same look keeps the picture.
  view.context.onLook!({ ...nova, name: 'Vega' }, 'open')
  await nextTick()
  expect(view.shown()).toBeDefined()
  const change = () => view.context.onLook!(orchid, 'open')
  view.refresh.mockImplementation(change)
  if (when === 'while she is away') change()
  else view.page.here = true
  await nextTick()
  await nextTick()
  // Before anything is painted, the flat portrait has taken over.
  expect(scenes).toHaveLength(1)
  expect(view.shown()).toBeUndefined()
  expect(view.places.view.classes).not.toContain('dw-live')
  await view.back()
  expect(scenes).toHaveLength(1)
  expect(scenes[0].dress).toHaveBeenLastCalledWith(expect.objectContaining({ palette: 'orchid' }), false)
  expect(view.angle()).toEqual(angle)
  expect(view.lives).toEqual([true, undefined, true])
})

type Made = Awaited<ReturnType<typeof createScene>>
/** Holds back the next stage. The page has appeared, and only the 3D is still on its way. */
function slowly() {
  let arrive!: (made?: Made) => void
  vi.mocked(createScene).mockImplementationOnce(canvas => new Promise(done => {
    arrive = done
    scenes.push(scene(canvas as unknown as Item))
  }))
  return {
    /** False once the work on it should stop. */
    wanted: () => vi.mocked(createScene).mock.lastCall![1].wanted(),
    async arrives(works = true) {
      arrive(works ? scenes.at(-1) as unknown as Made : undefined)
      await painted()
    },
  }
}

it('shows her flat portrait until the first picture of her stage is ready, and moves nothing then', async () => {
  const stage = slowly(), view = await open()
  const room = () => ['view-front', 'workshop-pause', 'try-scarf'].map(id => {
    const button = view.get(id)
    return [button, button.parent!].some(({ props }) => String(props.class).includes('dw-coming')) ? 'kept free' : 'shown'
  })
  const flat = () => {
    expect(view.shown()).toBeUndefined()
    expect(view.lives).toEqual([])
    expect([...view.places.view.classes]).toEqual(['dw-stage'])
    expect(room()).toEqual(['kept free', 'kept free', 'kept free'])
  }
  flat()
  const [made] = scenes
  let drawn!: () => void
  made.drawn.mockReturnValueOnce(new Promise(done => { drawn = done }))
  await stage.arrives()
  // Drawn at her full size, but out of sight.
  expect(made.resize.mock.calls).toEqual([[400, 400, 2, false]])
  expect(made.render).toHaveBeenCalledTimes(1)
  flat()
  drawn()
  for (let i = 0; i < 4; i++) await nextTick()
  expect(view.shown()).toBe(made.canvas)
  expect(view.lives).toEqual([true])
  // Her flat portrait fades out over the stage.
  expect([...view.places.view.classes]).toEqual(['dw-stage', 'dw-arriving', 'dw-live'])
  expect(room()).toEqual(['shown', 'shown', 'shown'])
  // The size was right, so she isn't drawn again before the next frame.
  resized()
  expect(made.render).toHaveBeenCalledTimes(1)
  await new Promise(done => setTimeout(done, 320))
  expect([...view.places.view.classes]).toEqual(['dw-stage', 'dw-live'])
})

it('swaps without a fade when the player wants less motion', async () => {
  const view = await open({ reduced: true })
  expect([...view.places.view.classes]).toEqual(['dw-stage', 'dw-live'])
})

it('answers a new look while her stage is built, and brings her in wearing it', async () => {
  const stage = slowly(), view = await open(), orchid: Look = { ...nova, palette: 'orchid' }
  view.context.onLook!(orchid, 'edit')
  await nextTick()
  expect(view.said()).toEqual(['giggle'])
  expect(stage.wanted()).toBe(true)
  // Another change comes while her first picture is drawn.
  let drawn!: () => void
  scenes[0].drawn.mockReturnValueOnce(new Promise(done => { drawn = done }))
  await stage.arrives()
  expect(scenes[0].dress).toHaveBeenLastCalledWith(expect.objectContaining(orchid), false)
  view.context.onLook!({ ...orchid, accessory: 'crown' }, 'edit')
  await nextTick()
  drawn()
  for (let i = 0; i < 4; i++) await nextTick()
  expect(view.shown()).toBe(scenes[0].canvas)
  expect(scenes[0].dress).toHaveBeenLastCalledWith(expect.objectContaining({ palette: 'orchid', accessory: 'crown' }), false)
  expect(scenes[0].render.mock.invocationCallOrder.at(-1)).toBeGreaterThan(scenes[0].dress.mock.invocationCallOrder.at(-1)!)
  expect(scenes).toHaveLength(1)
})

it('starts nothing for a player who opens and leaves five times in a row', async () => {
  const view = await open({ use2d: true })
  view.props.use2d = false
  for (let i = 0; i < 5; i++) {
    view.page.here = true
    await painted(2)
    view.page.here = false
    await painted(1)
  }
  await painted()
  expect(createScene).not.toHaveBeenCalled()
  await view.back()
  expect(scenes).toHaveLength(1)
  expect(view.shown()).toBe(scenes[0].canvas)
})

it.each([
  ['leaves', true, (view: Opened) => { view.page.here = false }, (view: Opened) => { view.page.here = true }],
  ['looks at another tab', true, () => hide(true), () => hide(false)],
  ['chooses 2D', false, (view: Opened) => { view.props.use2d = true }, (view: Opened) => { view.props.use2d = false }],
])('stops building her stage when the player %s', async (_, keeps, go, comeBack) => {
  const stage = slowly(), view = await open()
  expect(stage.wanted()).toBe(true)
  go(view)
  await nextTick()
  expect(stage.wanted()).toBe(false)
  // One that was finished just then waits for the next visit. In 2D there is none.
  await stage.arrives()
  expect([scenes[0].park.mock.calls.length, scenes[0].dispose.mock.calls.length]).toEqual(keeps ? [1, 0] : [0, 1])
  expect(view.shown()).toBeUndefined()
  expect(view.lives).toEqual([])
  comeBack(view)
  await painted()
  expect(scenes).toHaveLength(keeps ? 1 : 2)
  expect(view.shown()).toBe(scenes.at(-1)!.canvas)
  expect(view.lives).toEqual([true])
})

it('keeps her flat portrait when the browser takes the stage back before it is shown', async () => {
  const stage = slowly(), view = await open()
  scenes[0].drawn.mockRejectedValueOnce(new Error('lost'))
  await stage.arrives()
  expect(view.shown()).toBeUndefined()
  expect(scenes[0].dispose).toHaveBeenCalledTimes(1)
  expect(view.lives).toEqual([false])
  // Nothing is on its way any more, so nothing keeps room for it.
  expect([...view.places.view.classes]).toEqual([])
  expect(view.by('view-front')).toBeUndefined()
})

it('reports a failure only once 3D has failed, never while it is built again', async () => {
  const view = await open()
  await view.leave()
  view.page.here = true
  await nextTick()
  // Her picture stands in, so she is still on show.
  expect(view.lives).toEqual([true])
  await painted()
  expect(view.lives).toEqual([true])

  scenes[0].canvas.dispatchEvent(new Event('webglcontextlost'))
  expect(view.lives).toEqual([true, false])
  await view.leave()
  view.page.here = true
  await nextTick()
  // The next try has not begun, and could go either way.
  expect(scenes).toHaveLength(1)
  expect(view.lives).toEqual([true, false, undefined])
  vi.mocked(createScene).mockResolvedValueOnce(undefined)
  await painted()
  expect(view.lives).toEqual([true, false, undefined, false])
  await view.leave()
  await view.back()
  expect(view.lives).toEqual([true, false, undefined, false, undefined, true])
})

it('shows the flat portrait when there is no picture to keep, no 3D to return to, or 2D was chosen elsewhere', async () => {
  const view = await open()
  const flat = () => {
    expect(view.shown()).toBeUndefined()
    expect(view.places.view.classes).not.toContain('dw-live')
    expect(scenes[scenes.length - 1].dispose).toHaveBeenCalledTimes(1)
  }
  scenes[0].still.mockReturnValue(undefined)
  await view.leave()
  flat()
  await view.back()
  expect(view.lives).toEqual([true, undefined, true])

  await view.leave()
  expect(view.lives).toEqual([true, undefined, true])
  scenes[1].canvas.dispatchEvent(new Event('webglcontextlost'))
  vi.mocked(createScene).mockResolvedValueOnce(undefined)
  await view.back()
  flat()
  expect(view.lives).toEqual([true, undefined, true, false])

  page.dispatchEvent(new Event('visibilitychange'))
  await painted()
  await view.leave()
  view.props.use2d = true
  // The page hears of it as it opens, before anything is painted.
  view.page.here = true
  await nextTick()
  await nextTick()
  flat()
  await painted()
  flat()
  // 2D is the player's choice. That is no failure either.
  expect(view.lives).toEqual([true, undefined, true, false, true, undefined])
})

it('releases everything when it goes for good', async () => {
  const view = await open()
  const [made] = scenes
  unmount!()
  unmount = undefined
  expect(made.dispose).toHaveBeenCalledTimes(1)
  await painted()
  expect(frames.size).toBe(0)
  view.places.view.dispatchEvent(new Event('pointerleave'))
  page.dispatchEvent(new Event('visibilitychange'))
  expect(scenes).toHaveLength(1)
  expect(frames.size).toBe(0)
})

it('falls back to the flat portrait without WebGL, and still speaks', async () => {
  vi.mocked(createScene).mockResolvedValue(undefined)
  const { places, context, said, by, get, lives } = await open()
  // The page has to know that 3D won't come, not only that it isn't there yet.
  expect(lives).toEqual([false])
  expect(places.view.classes).not.toContain('dw-live')
  expect(get('turntable').style.display).toBe('none')
  for (const id of ['view-front', 'workshop-pause', 'try-scarf']) expect(by(id)).toBeUndefined()
  expect(by('workshop-sound')).toBeDefined()
  context.onLook!({ ...nova, expression: 'wink' }, 'edit')
  await nextTick()
  expect(said()).toEqual(['happy'])
  expect(frames.size).toBe(0)
})

it('answers in 2D with different stills, then immediately shows an expression the player picks', async () => {
  const { context, by } = await open({ use2d: true })
  const faces: string[] = []
  for (const accessory of ['crown', 'sprout', 'daisy', 'bow']) {
    context.onLook!({ ...nova, accessory, chassis: 'acrobat' }, 'edit')
    await nextTick()
    expect(by('flat-reply')).toBeDefined()
    const [look] = vi.mocked(globalThis.DDLook.render).mock.lastCall!
    expect(look).toMatchObject({ accessory, chassis: 'acrobat', name: '' })
    expect(look.expression).not.toBe(faces.at(-1))
    faces.push(look.expression)
  }
  context.onLook!({ ...nova, expression: 'grin' }, 'edit')
  await nextTick()
  expect(by('flat-reply')).toBeUndefined()
})

it('swaps between 2D and 3D, and recovers after the graphics card drops the page', async () => {
  const { props, places, lives } = await open({ use2d: true })
  expect(scenes).toHaveLength(0)
  expect(lives).toEqual([])
  props.use2d = false
  await painted()
  expect(places.view.classes).toContain('dw-live')
  // The page passes this on to the display settings.
  expect(lives.at(-1)).toBe(true)
  scenes[0].canvas.dispatchEvent(new Event('webglcontextlost'))
  await nextTick()
  await nextTick()
  expect(places.view.classes).not.toContain('dw-live')
  expect(lives.at(-1)).toBe(false)
  expect(scenes[0].dispose).toHaveBeenCalledTimes(1)
  page.dispatchEvent(new Event('visibilitychange'))
  await painted()
  expect(scenes).toHaveLength(2)
  // The first canvas reports its loss late. The new scene stays.
  scenes[0].canvas.dispatchEvent(new Event('webglcontextlost'))
  expect(scenes[1].dispose).not.toHaveBeenCalled()
  props.use2d = true
  await nextTick()
  expect(lives).toEqual([true, false, true, undefined])
  expect(scenes[1].dispose).toHaveBeenCalledTimes(1)
  expect(frames.size).toBe(0)
})

it('fits the scene to her box, and leaves it alone while the box has no size', async () => {
  const { places } = await open()
  const [made] = scenes, box = places.portrait.querySelector('.dw-canvas')!
  expect(made.resize.mock.calls).toEqual([[400, 400, 2, false]])
  for (const [clientWidth, clientHeight] of [[0, 400], [400, 0], [0, 0]]) {
    Object.assign(box, { clientWidth, clientHeight })
    resized()
  }
  expect(made.resize).toHaveBeenCalledTimes(1)
  // A low window makes the stage as small as the badge. Only the badge leaves out the stand.
  for (const mini of [false, true]) {
    places.portrait.parent = Object.assign(new Item(), { props: { class: mini ? 'dw-mini' : 'dw-scene' } })
    Object.assign(box, { clientWidth: 80, clientHeight: 80 })
    resized()
    expect(made.resize).toHaveBeenLastCalledWith(80, 80, 2, mini)
  }
})

it('lightens the scene on a slow device, then pauses where the player can see it', async () => {
  const view = await open(), { get, click, leave, back } = view
  run(16_000, 32)
  expect(scenes[0].lighten).not.toHaveBeenCalled()
  let ready!: () => void
  scenes[0].lighten.mockImplementationOnce(() => {
    scenes[0].light = true
    return new Promise<void>(done => { ready = done })
  })
  run(4000, 60)
  expect(scenes[0].lighten).toHaveBeenCalledTimes(1)
  // Until its simpler shaders are ready, drawing would freeze the page. Her last picture stays.
  expect(frames.size).toBe(0)
  const drawn = scenes[0].render.mock.calls.length
  resized()
  await view.press('ArrowRight')
  expect([frames.size, scenes[0].render.mock.calls.length]).toEqual([0, drawn])
  ready()
  await nextTick()
  await nextTick()
  expect(scenes[0].resize).toHaveBeenLastCalledWith(400, 400, 1, false)
  run(8000, 60)
  await nextTick()
  expect(get('workshop-pause').props['aria-pressed']).toBe(true)
  // It was the page's choice, so it isn't remembered as the player's.
  expect(store.size).toBe(0)
  await click('workshop-pause')
  expect(frames.size).toBe(1)
  // The device is as slow after a visit elsewhere.
  await leave()
  await back()
  expect(scenes[0].lighten).toHaveBeenCalledTimes(1)
  expect(scenes[0].resize).toHaveBeenLastCalledWith(400, 400, 1, false)
  await leave()
  scenes[0].canvas.dispatchEvent(new Event('webglcontextlost'))
  await back()
  expect(vi.mocked(createScene).mock.lastCall![1].light).toBe(true)
  expect(scenes[1].resize).toHaveBeenLastCalledWith(400, 400, 1, false)
})

it('puts her stage away only once its simpler shaders are ready', async () => {
  const { leave, back } = await open()
  let ready!: () => void
  scenes[0].lighten.mockImplementationOnce(() => {
    scenes[0].light = true
    return new Promise<void>(done => { ready = done })
  })
  run(20_000, 60)
  expect(scenes[0].lighten).toHaveBeenCalledTimes(1)
  const drawn = scenes[0].render.mock.calls.length
  await leave()
  expect([scenes[0].render.mock.calls.length, scenes[0].still.mock.calls.length]).toEqual([drawn, 0])
  ready()
  await nextTick()
  await nextTick()
  expect([scenes[0].still.mock.calls.length, scenes[0].park.mock.calls.length, scenes[0].dispose.mock.calls.length]).toEqual([1, 1, 0])
  await back()
  expect(scenes).toHaveLength(1)
  expect(scenes[0].resize).toHaveBeenLastCalledWith(400, 400, 1, false)
})

it('puts a locked reward on show and takes it off with the bot, the account, the page or a choice', async () => {
  const view = await open()
  const worn = () => scenes[0].dress.mock.lastCall![0].accessory
  const tryScarf = async () => {
    await view.click('try-scarf')
    expect(worn()).toBe('scarf')
    expect(view.places.view.classes).toContain('dw-trying')
    expect(view.by('try-on')).toBeDefined()
    expect(view.context.earned).toEqual([])
  }
  const gone = async () => {
    await nextTick()
    await nextTick()
    expect(worn()).toBe('none')
    expect(view.by('try-on')).toBeUndefined()
    expect(view.places.view.classes).not.toContain('dw-trying')
  }
  await tryScarf()
  expect(view.places.scene.scrollIntoView).toHaveBeenCalled()
  await view.click('try-scarf')
  await gone()
  await tryScarf()
  view.props.bot = 'b'
  await gone()
  await tryScarf()
  view.access.value = { account: 'a', entitlements: { status: 'checking', account: 'a' } }
  await gone()
  await tryScarf()
  view.page.here = false
  await gone()
  view.page.here = true
  await nextTick()
  await tryScarf()
  view.context.onLook!({ ...nova, name: 'Vega' }, 'save')
  await gone()
  await tryScarf()
  view.places.scene.find(item => item.tag === 'button')!.props.onClick()
  await gone()
  expect(view.pad.focus).toHaveBeenCalledWith({ preventScroll: true })
})

it('offers a granted scarf to its owner alone', async () => {
  const owner: Access = { account: 'a', entitlements: { status: 'ready', account: 'a', grants: [grants[0]] } }
  const { access, context, refresh, get, by } = await open({ access: owner })
  expect(context.earned).toEqual(['scarf'])
  expect(get('reward-scarf').props['data-state']).toBe('owned')
  expect(by('try-scarf')).toBeUndefined()
  refresh.mockClear()
  access.value = { ...owner, account: 'b' }
  await nextTick()
  expect(refresh).toHaveBeenCalled()
  expect(context.earned).toEqual([])
  expect(get('reward-scarf').props['data-state']).toBe('checking')
  access.value = noAccounts
  await nextTick()
  expect(get('reward-scarf').props['data-state']).toBe('locked')
})

it('keeps an old scarf grant locked, and draws a look that wears it without the scarf', async () => {
  useRealRules()
  const old = { ...grants[0], reason: 'backup-restored' }
  const { context, get } = await open({ access: { account: 'a', entitlements: { status: 'ready', account: 'a', grants: [old] } } })
  expect(context.earned).toEqual([])
  expect(get('reward-scarf').props['data-state']).toBe('locked')
  expect(get('try-scarf')).toBeDefined()
  const saved = Object.freeze({ ...nova, accessory: 'scarf' })
  expect(context.shownLook!(saved)).toEqual(nova)
})
