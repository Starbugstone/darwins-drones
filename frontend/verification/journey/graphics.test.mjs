import { afterEach, expect, it, vi } from 'vitest'
import { checkSceneClip, sceneClip } from './graphics.mjs'

const viewport = { width: 1440, height: 960 }
const initial = { x: 0, y: 56, width: 1008, height: 729 }
const wrapped = { ...initial, height: 685.25 }

// Run the journey's browser callback with a layout supplied for each paint.
function fixture(layout) {
  vi.useFakeTimers()
  vi.stubGlobal('document', { fonts: { ready: Promise.resolve() } })
  vi.stubGlobal('requestAnimationFrame', callback => setTimeout(callback, 16))
  vi.stubGlobal('cancelAnimationFrame', clearTimeout)
  let frames = 0
  const scene = {
    isConnected: true,
    scrollIntoView() {},
    getBoundingClientRect() {
      const box = layout(++frames)
      return { ...box, toJSON: () => box }
    },
  }
  const stage = { waitFor() {}, evaluate: read => read(scene), boundingBox: () => layout(frames) }
  return { page: { locator: () => stage, viewportSize: () => viewport }, scene, frames: () => frames }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('waits for two consecutive matching paints when the next group adds a row', async () => {
  const { page, frames } = fixture(i => i === 1 ? initial : wrapped)
  const result = sceneClip(page)
  await vi.advanceTimersByTimeAsync(48)
  expect(await result).toEqual({ ...initial, height: 686 })
  expect(frames()).toBe(3)
  expect(vi.getTimerCount()).toBe(0)
  await expect(checkSceneClip(page, initial, 'group-playing')).rejects.toThrow('Scene bounds changed during group-playing')
})

it('skips empty frames and compares positions before rounding the crop', async () => {
  const { page, frames } = fixture(i => ({ ...initial, x: i === 3 ? 0.25 : 0, width: i <= 2 ? 0 : 1007.5 }))
  const result = sceneClip(page)
  await vi.advanceTimersByTimeAsync(80)
  const clip = await result
  expect(clip).toEqual(initial)
  expect(frames()).toBe(5)
  await checkSceneClip(page, clip, 'group-playing')
})

it.each([{ x: -0.25 }, { y: -0.25 }, { width: 1440.25 }, { height: 904.25 }])(
  'rejects a stable scene outside the viewport by a fraction of a pixel %j', async edge => {
    const { page } = fixture(() => ({ ...initial, ...edge }))
    const failure = expect(sceneClip(page)).rejects.toThrow(/Scene would be clipped.*"clip":.*"viewport":/)
    await vi.advanceTimersByTimeAsync(32)
    await failure
  })

it('reports a detached scene independently of clipping', async () => {
  const { page, scene } = fixture(() => initial)
  const failure = expect(sceneClip(page)).rejects.toThrow('Scene detached')
  await vi.advanceTimersByTimeAsync(16)
  scene.isConnected = false
  await vi.advanceTimersByTimeAsync(16)
  await failure
})

it('stops measuring a perpetually moving scene at the deadline', async () => {
  const { page } = fixture(i => i % 2 ? initial : wrapped)
  const failure = expect(sceneClip(page)).rejects.toThrow('Scene did not settle')
  await vi.advanceTimersByTimeAsync(20_000)
  await failure
  expect(vi.getTimerCount()).toBe(0)
})
