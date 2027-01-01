import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { h, nextTick, reactive, ssrContextKey, watch } from 'vue'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import type { Pose } from '../workshop/performance'
import { createScene, type Plan, type WorkshopScene } from '../workshop/scene'
import { dropStage, spareStages } from '../workshop/stages'
import { Item, renderer } from '../workshop/testPage'
import PipStage from './PipStage.vue'

vi.mock('../workshop/scene', () => ({ createScene: vi.fn() }))
const say = vi.hoisted(() => vi.fn((_line: string) => 0))
vi.mock('../workshop/voice', () => ({ createVoice: () => ({ say, chime() {}, hush() {} }) }))
vi.mock('../stage/pipPortrait', () => ({ drawPortrait: vi.fn() }))
useBrowserTemplate(PipStage, new URL('./PipStage.vue', import.meta.url))

function scene() {
  return {
    canvas: new Item('canvas'), dress: vi.fn(), advance: () => false, pose: vi.fn((_pose: Pose, _yaw: number) => {}), resize: vi.fn(), render: vi.fn(),
    face: () => ({ x: .5, y: .4 }), lighten: vi.fn(async () => {}), dispose: vi.fn(), drawn: vi.fn(async () => {}),
    light: false, ready: async () => {}, lost: () => false, park: vi.fn(),
  }
}
let frames: FrameRequestCallback[], clock: number, close: (() => void) | undefined
let plan: Plan, made: ReturnType<typeof scene>, arrive: (works?: boolean) => Promise<void>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  frames = []
  clock = 0
  say.mockClear()
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false, createElement: (tag: string) => new Item(tag) }))
  vi.stubGlobal('devicePixelRatio', 3)
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run))
  vi.stubGlobal('cancelAnimationFrame', () => { frames = [] })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  // The 3D is on its way until a test lets it arrive.
  vi.mocked(createScene).mockReset().mockImplementation((_canvas, asked) => new Promise(done => {
    plan = asked
    arrive = async (works = true) => {
      made = scene()
      done(works ? made as unknown as WorkshopScene : undefined)
      for (let i = 0; i < 9; i++) await nextTick()
    }
  }))
})
afterEach(() => {
  close?.()
  close = undefined
  dropStage()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function play(ms: number, step = 16) {
  for (const end = clock + ms; clock < end && frames.length;) {
    clock += step
    for (const frame of frames.splice(0)) frame(clock)
    await nextTick()
  }
}
async function open(reduced = false) {
  const props = reactive({ look: { name: 'Pip', palette: 'mint', expression: 'smile', accessory: 'none' }, label: 'Pip', reduced, use2d: false })
  const root = new Item(), app = renderer.createApp({
    setup() {
      // As App.vue does.
      watch(() => props.use2d, on => spareStages(!on), { immediate: true })
      return () => h(PipStage, { ...props })
    },
  })
  app.provide(ssrContextKey, {})
  app.mount(root)
  close = () => app.unmount()
  await play(200)
  for (let i = 0; i < 9; i++) await nextTick()
  const stage = root.find(item => item.props['data-testid'] === 'cards-pip')!
  const [host] = stage.children
  const hand = (name: string, clientX: number, timeStamp: number) => stage.props['onPointer' + name]({
    type: 'pointer' + name, isPrimary: true, button: 0, pointerId: 1, clientX, timeStamp, currentTarget: { setPointerCapture() {} },
  })
  return {
    props, host, hand, fading: () => String(stage.props.class).includes('arriving'),
    flat: () => stage.children.some(item => item.tag === 'canvas'),
  }
}
const faded = () => vi.advanceTimersByTimeAsync(320)

it('shows her flat portrait until her first picture in 3D is ready, in the look she has by then', async () => {
  const { props, host, flat, fading } = await open()
  expect([flat(), host.children.length]).toEqual([true, 0])
  props.look = { ...props.look, palette: 'orchid' }
  await nextTick()
  await arrive()
  expect(made.dress.mock.calls).toEqual([[props.look, false]])
  // Drawn once at her full size, before the player sees the stage.
  expect([made.resize.mock.calls, made.render.mock.calls.length]).toEqual([[[400, 400, 2, false]], 1])
  expect(made.render.mock.invocationCallOrder[0]).toBeLessThan(made.drawn.mock.invocationCallOrder[0])
  // Her portrait fades out over the stage.
  expect([flat(), fading(), host.children]).toEqual([true, true, [made.canvas]])
  await faded()
  expect([flat(), fading(), host.children]).toEqual([false, false, [made.canvas]])
  await play(100)
  expect(made.render.mock.calls.length).toBeGreaterThan(3)
})

it('swaps without a fade when the player wants less motion', async () => {
  const { flat, fading } = await open(true)
  await arrive()
  expect([flat(), fading()]).toEqual([false, false])
})

it('answers every tap before the 3D is there, and comes in facing the player whatever the hand did', async () => {
  const { hand } = await open()
  for (let tap = 1; tap <= 3; tap++) {
    hand('down', 100, tap * 1000)
    hand('up', 100, tap * 1000 + 60)
    expect(say).toHaveBeenCalledTimes(tap)
  }
  hand('down', 100, 5000)
  for (let x = 120; x <= 400; x += 20) hand('move', x, 5000 + x)
  hand('up', 400, 5410)
  // Another drag is still going on as the stage arrives.
  hand('down', 100, 6000)
  hand('move', 200, 6050)
  await arrive()
  hand('move', 400, 6100)
  hand('up', 400, 6110)
  await play(500)
  expect(new Set(made.pose.mock.calls.map(([, yaw]) => yaw))).toEqual(new Set([0]))
  // Nothing that she did as a portrait holds her back now.
  hand('down', 100, 8000)
  hand('up', 100, 8060)
  expect(say).toHaveBeenCalledTimes(4)
  // From here on a hand turns her.
  hand('down', 100, 9000)
  hand('move', 200, 9050)
  await play(50)
  expect(made.pose.mock.lastCall![1]).not.toBe(0)
})

it('tries again when the player comes back to the tab after a failure, and only then', async () => {
  const view = await open(), look = (hidden: boolean) => {
    Object.assign(document, { hidden })
    document.dispatchEvent(new Event('visibilitychange'))
  }
  await arrive(false)
  await play(500)
  expect(createScene).toHaveBeenCalledTimes(1)
  look(true)
  look(false)
  await play(200)
  // The browser may take an unfinished stage back while nobody looks.
  look(true)
  expect(plan.wanted()).toBe(false)
  look(false)
  // This one was finished just then, so it is the one she gets.
  await arrive()
  await play(200)
  for (let i = 0; i < 9; i++) await nextTick()
  expect(view.host.children[0]).toBe(made.canvas)
  expect(createScene).toHaveBeenCalledTimes(2)
})

it.each([
  ['closes her cards', true, () => { close!(); close = undefined }],
  ['chooses 2D', false, ({ props }: Awaited<ReturnType<typeof open>>) => { props.use2d = true }],
])('stops building her stage when the player %s', async (_, keeps, go) => {
  const view = await open()
  expect(plan.wanted()).toBe(true)
  go(view)
  await nextTick()
  expect(plan.wanted()).toBe(false)
  await arrive()
  // One that was finished just then waits for the next page. In 2D there is none.
  expect([made.park.mock.calls.length, made.dispose.mock.calls.length]).toEqual(keeps ? [1, 0] : [0, 1])
  expect(view.host.children).toEqual([])
})

it('opens her cards again with the same stage, which drew nothing meanwhile', async () => {
  await open()
  await arrive()
  const first = made, drawn = first.render.mock.calls.length
  close!()
  expect([first.park.mock.calls.length, first.dispose.mock.calls.length, frames.length]).toEqual([1, 0, 0])
  const view = await open()
  expect(view.host.children).toEqual([first.canvas])
  await faded()
  expect(view.flat()).toBe(false)
  expect(first.render.mock.calls.length).toBeGreaterThan(drawn)
  expect(createScene).toHaveBeenCalledTimes(1)
})

it('keeps her flat portrait when 3D fails, now or later', async () => {
  const view = await open()
  await arrive(false)
  expect([view.flat(), view.host.children.length]).toEqual([true, 0])
  view.props.use2d = true
  await nextTick()
  view.props.use2d = false
  await nextTick()
  await play(200)
  await arrive()
  await faded()
  expect(view.flat()).toBe(false)
  made.canvas.dispatchEvent(new Event('webglcontextlost'))
  await nextTick()
  expect([view.flat(), view.host.children.length, made.dispose.mock.calls.length]).toEqual([true, 0, 1])
})

it('draws nothing on a slow device until its simpler shaders are ready', async () => {
  await open()
  await arrive()
  let ready!: () => void
  made.lighten.mockReturnValueOnce(new Promise<void>(done => { ready = done }))
  await play(8000, 60)
  expect([made.lighten.mock.calls.length, frames.length]).toEqual([1, 0])
  const drawn = made.render.mock.calls.length
  ready()
  for (let i = 0; i < 4; i++) await nextTick()
  expect(made.resize).toHaveBeenLastCalledWith(400, 400, 1, false)
  expect([made.render.mock.calls.length, frames.length]).toEqual([drawn + 1, 1])
})
