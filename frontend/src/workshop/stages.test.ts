import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createScene, type WorkshopScene } from './scene'
import { dropStage, endStage, keepStage, openStage, spareStages } from './stages'

vi.mock('./scene', () => ({ createScene: vi.fn() }))
vi.mock('./steps', () => ({ pageDrawn: async () => {} }))

const all: WorkshopScene[] = []
const stage = () => {
  const made = {
    canvas: new EventTarget(), lost: vi.fn(() => false), park: vi.fn(), dispose: vi.fn(),
    ready: vi.fn(async () => {}), drawn: vi.fn(async () => {}),
  }
  all.push(made as typeof made & WorkshopScene)
  return made as typeof made & WorkshopScene
}
const look = { palette: 'mint', accessory: 'none' }, draw = vi.fn()
const open = (wanted = () => true) => openStage({ look, wanted }, draw)
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('document', Object.assign(new EventTarget(), { createElement: () => new EventTarget() }))
  vi.mocked(createScene).mockImplementation(async () => stage())
})
afterEach(() => {
  spareStages(false)
  spareStages(true)
  for (const made of all.splice(0)) endStage(made)
  vi.unstubAllGlobals()
})

it('keeps one stage at most, and gives it to one page only', async () => {
  const [first, second] = [stage(), stage()]
  keepStage(first)
  keepStage(second)
  expect([first.dispose.mock.calls.length, second.park.mock.calls.length]).toEqual([1, 1])
  expect(await open()).toBe(second)
  expect(createScene).not.toHaveBeenCalled()
  // The page that shows it answers for it now.
  second.canvas.dispatchEvent(new Event('webglcontextlost'))
  document.dispatchEvent(new Event('webglcontextlost'))
  expect(second.dispose).not.toHaveBeenCalled()
  expect(await open()).not.toBe(second)
  expect(createScene).toHaveBeenCalledTimes(1)
})

it.each([
  ['its own context', (kept: WorkshopScene) => kept.canvas.dispatchEvent(new Event('webglcontextlost'))],
  ['the flights’ context', () => document.dispatchEvent(new Event('webglcontextlost'))],
])('releases the kept stage when the browser takes %s', (_, take) => {
  const kept = stage()
  keepStage(kept)
  take(kept)
  expect(kept.dispose).toHaveBeenCalledTimes(1)
})

it('has one stage at most when the player leaves during her first picture and comes back', async () => {
  let drawn!: () => void, here = true
  const [first, second] = [stage(), stage()]
  first.drawn.mockReturnValueOnce(new Promise(done => { drawn = done }))
  vi.mocked(createScene).mockResolvedValueOnce(first).mockResolvedValueOnce(second)
  const left = open(() => here)
  await new Promise(done => setTimeout(done))
  here = false
  // The next visit builds its own, and the first one is finished before its picture.
  let shown!: () => void
  second.drawn.mockReturnValueOnce(new Promise(done => { shown = done }))
  const back = open()
  await new Promise(done => setTimeout(done))
  drawn()
  expect(await left).toBeUndefined()
  expect(first.park).toHaveBeenCalledTimes(1)
  shown()
  expect(await back).toBe(second)
  expect([first.dispose.mock.calls.length, second.dispose.mock.calls.length]).toEqual([1, 0])
})

it('keeps none beside the one that another page shows by now', async () => {
  const late = stage(), shown = (await open())!
  keepStage(late)
  expect([late.park.mock.calls.length, late.dispose.mock.calls.length]).toEqual([0, 1])
  // Once that page is left, its own stage is the one to keep.
  keepStage(shown)
  expect(await open()).toBe(shown)
  endStage(shown)
  expect(shown.dispose).toHaveBeenCalledTimes(1)
  const next = stage()
  keepStage(next)
  expect(next.dispose).not.toHaveBeenCalled()
})

it('keeps none with 2D graphics, not even one that is finished later', () => {
  const [kept, late] = [stage(), stage()]
  keepStage(kept)
  spareStages(false)
  keepStage(late)
  expect([kept.dispose.mock.calls.length, late.dispose.mock.calls.length]).toEqual([1, 1])
})

it('keeps none that is lost already', () => {
  const kept = stage()
  kept.lost.mockReturnValue(true)
  keepStage(kept)
  expect([kept.park.mock.calls.length, kept.dispose.mock.calls.length]).toEqual([0, 1])
})

it('builds another one when the kept one turns out to be lost', async () => {
  const kept = stage()
  keepStage(kept)
  kept.drawn.mockRejectedValueOnce(new Error('lost'))
  const made = await open()
  expect(made).toBeDefined()
  expect(made).not.toBe(kept)
  expect(kept.dispose).toHaveBeenCalledTimes(1)
})

it('draws a kept stage only once its simpler shaders are ready, and not for a page that has gone by then', async () => {
  const kept = stage()
  let ready!: () => void, here = true
  kept.ready.mockReturnValueOnce(new Promise(done => { ready = done }))
  keepStage(kept)
  const opened = open(() => here)
  await new Promise(done => setTimeout(done))
  expect(draw).not.toHaveBeenCalled()
  here = false
  ready()
  expect(await opened).toBeUndefined()
  expect(draw).not.toHaveBeenCalled()
  // It waits for the next page again.
  expect(await open()).toBe(kept)
  expect([draw.mock.calls.length, createScene]).toEqual([1, expect.objectContaining({ mock: expect.objectContaining({ calls: [] }) })])
})
