import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { pacer, pageDrawn } from './steps'

// Frames come when the test plays them, and take as long as it says.
let clock = 0, frames: FrameRequestCallback[] = []
beforeEach(() => {
  clock = 0
  frames = []
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
async function play(...lengths: number[]) {
  for (const ms of lengths) {
    clock += ms
    for (const run of frames.splice(0)) run(clock)
    // The work goes on in a timer of its own, set after the first of these.
    for (let i = 0; i < 2; i++) await new Promise(done => setTimeout(done))
  }
}
/** Whether it has finished yet. */
function watch(work: Promise<unknown>) {
  const seen = { done: false, error: undefined as Error | undefined }
  work.then(() => { seen.done = true }, error => { seen.error = error })
  return seen
}

it('waits until a page that has just opened runs smoothly', async () => {
  const seen = watch(pageDrawn(() => true))
  await play(16, 16, 900, 16, 300, 16, 33)
  expect(seen.done).toBe(false)
  await play(33)
  expect(seen.done).toBe(true)
})

it('gives a page that never runs smoothly its stage as well, and stops for one that is gone', async () => {
  const seen = watch(pageDrawn(() => true))
  await play(...Array(30).fill(100))
  expect(seen.done).toBe(false)
  await play(100)
  expect(seen.done).toBe(true)

  let here = true
  const left = watch(pageDrawn(() => here))
  await play(100, 100)
  here = false
  await play(100)
  expect(left.done).toBe(true)
  expect(frames).toHaveLength(0)
})

/** A graphics card that is done when the test says so, and notes what would have frozen the page. */
function card() {
  const state = { busy: true, compiling: false, lost: false, wanted: true, linked: true, asked: [] as string[] }
  const shader = (name: string) => ({
    program: name, isReady: () => !state.compiling,
    getUniforms: () => { state.asked.push('uniforms of ' + name) },
  })
  const programs = [shader('coat'), shader('glow')]
  const gl = {
    LINK_STATUS: 1, TIMEOUT_EXPIRED: 2, isContextLost: () => state.lost, fenceSync: vi.fn(() => ({})), flush: vi.fn(), deleteSync: vi.fn(),
    clientWaitSync: vi.fn((_fence: object, _flags: number, _wait: number) => state.busy ? 2 : 3),
    getProgramParameter(name: string) { state.asked.push('link of ' + name); return state.linked },
  }
  const pace = pacer(gl as unknown as WebGL2RenderingContext, { info: { programs } } as unknown as WebGLRenderer, () => state.wanted)
  return { state, gl, programs, shader, pace }
}

it('asks a shader nothing before the browser has it ready, and then only once', async () => {
  const { state, gl, programs, shader, pace } = card()
  state.compiling = true
  const seen = watch(pace.done())
  expect(gl.flush).toHaveBeenCalledTimes(1)
  await play(16, 16)
  state.busy = false
  await play(16, 16)
  expect([seen.done, state.asked]).toEqual([false, []])
  state.compiling = false
  await play(16)
  expect(seen.done).toBe(true)
  expect(state.asked).toEqual(['link of coat', 'uniforms of coat', 'link of glow', 'uniforms of glow'])
  // The page would wait with the fence if it were given any time.
  expect(new Set(gl.clientWaitSync.mock.calls.map(([, , wait]) => wait))).toEqual(new Set([0]))
  expect(gl.deleteSync).toHaveBeenCalledTimes(1)

  programs.push(shader('spark'))
  state.asked = []
  void pace.done()
  await play(16)
  expect(state.asked).toEqual(['link of spark', 'uniforms of spark'])
})

it('lets the page answer once a piece of work has taken a while', async () => {
  const { pace } = card()
  await pace.step()
  expect(frames).toHaveLength(0)
  clock += 9
  const seen = watch(pace.step())
  await Promise.resolve()
  expect([frames.length, seen.done]).toEqual([1, false])
  await play(16)
  expect(seen.done).toBe(true)
  await pace.step()
  expect(frames).toHaveLength(0)
})

it('goes on without a shader that never says it is ready, once its work must be done, and asks it only once', async () => {
  const { state, pace } = card()
  state.compiling = true
  const seen = watch(pace.done())
  await play(16, 20_000, 16)
  // The card is still busy, so the shader may be as well.
  expect(seen.done).toBe(false)
  state.busy = false
  await play(16, 9_900)
  expect([seen.done, state.asked]).toEqual([false, []])
  await play(200)
  expect(seen.done).toBe(true)
  expect(state.asked).toContain('link of coat')
  // The next pictures don't wait for it again.
  const next = watch(pace.done())
  await play(16)
  expect(next.done).toBe(true)
})

it.each([
  ['nobody wants the stage any more', { wanted: false }], ['the browser took the context back', { lost: true }],
  ['a shader failed', { linked: false, busy: false }],
])('gives up when %s', async (_, change) => {
  const { state, pace } = card()
  const seen = watch(pace.done())
  Object.assign(state, change)
  await play(16)
  expect(seen.error).toBeInstanceOf(Error)
  expect(frames).toHaveLength(0)
})
