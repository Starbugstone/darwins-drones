import { afterEach, expect, it, vi } from 'vitest'
import { gateRay, lookCount, lookRange, ringRange, sensorActivity, sensorColor, travelRay } from '../sensors'
import type { FlightEvent, Frame, Sample, Tape } from '../types'
import { groupRays } from './groupRays'
import { flightRadius, radius, readFlightPose } from './hitbox'
import { rays as drawRays } from './markers'
import * as mesh from './mesh'
import { makePip } from './pip'
import { projection } from './projection'
import { amber, emptyPose, fitCave, makeCamera, type Camera, type Pose } from './replay'
import { createStage } from './stage'
import { chassis } from '../bot-ui/chassis'
import { starters } from '../workshop/entitlements'

// The flat launch in the 968 × 557 recording, followed by sloped banks.
const room: Sample = {
  generation: 1, length: 96, height: 44, gate: 78, finish: 88,
  floor: [[0, 4], [68, 4], [76, 6], [80, 6], [88, 4], [96, 4]],
  roof: [[0, 35], [68, 35], [76, 38.6], [80, 38.6], [88, 35], [96, 35]],
  tracks: [[[0, 62.4, 5.25, 0, 100]], [[0, 62.4, 5.25, 1.1, 100]]],
}

it.each(chassis)('keeps the complete %s silhouette in the round hitbox at every roll', body => {
  for (const [i, expression] of starters.expression.entries()) {
    for (const accessory of [...starters.accessory, 'scarf', 'goggles', 'laurel']) {
      const { positions } = makePip({ name: '', palette: 'sunrise', expression, accessory,
        chassis: body, scarf: starters.scarf[i], badge: starters.badge[i] }, true)
      let outer = 0
      for (let i = 0; i < positions.length; i += 3) {
        outer = Math.max(outer, Math.hypot(positions[i]! - 50, positions[i + 1]! - 50))
      }
      // Distance from the rotation centre bounds every triangle, at any angle.
      expect(outer).toBeLessThan(50)
      expect(outer).toBeGreaterThan(45)
    }
  }
})

it('projects tangent contacts at the ledge, both slopes and both vertical end faces', () => {
  for (const [w, h] of [[968, 557], [280, 270], [390, 320], [1440, 720]] as const) {
    const camera = makeCamera(fitCave(w, h, room))
    for (const [x, y, slope] of [[62.4, 4, 0], [72, 5, .25], [84, 36.8, -.45]] as const) {
      const centre = y + (y < 10 ? 1 : -1) * 1.25 * Math.hypot(1, slope)
      const contact = { ...emptyPose(), index: 0, x, y: centre }
      for (const target of [undefined, contact, undefined]) {
        camera.focus(target)
        const { view } = camera
        const r = flightRadius(view)
        expect(r).toBeCloseTo(Math.abs(view.y(y) - view.y(centre)) / Math.hypot(1, slope))
        expect(view.x(1.25) - r).toBeCloseTo(view.x(0))
        expect(view.x(room.length - 1.25) + r).toBeCloseTo(view.x(room.length))
      }
    }
  }
})

function frame([t, x, y, a, hp]: number[]): Frame {
  return { t: t!, x: x!, y: y!, a: a!, hp: hp!, rays: [], memory: [] }
}

function hit(t: number, x: number, y: number, hp = 20, a = -.794): FlightEvent {
  return { t, kind: 'impact', pose: [x, y, a], hp }
}

it('uses the corrected impact pose between samples without changing sensor indices or entering the rock', () => {
  const pose = emptyPose()
  const points = [[7200, 93, 14.93, -.79, 100], [7333, 94.63, 14.46, -.8, 20]]
  for (const track of [points, points.map(frame)]) {
    for (const smooth of [false, true]) {
      readFlightPose(pose, track, 7257, smooth, room)
      expect(pose).toMatchObject({ x: 93, index: 0 })
      readFlightPose(pose, track, 7258, smooth, room, [hit(7258, 94.75, 14.6)])
      expect(pose).toMatchObject({ x: 94.75, y: 14.6, angle: -.794, index: 0, ended: false })
      readFlightPose(pose, track, 7330, smooth, room, [hit(7258, 94.76, 14.6)])
      expect(pose).toMatchObject({ x: 93, index: 0 })
      readFlightPose(pose, track, 7330, smooth, room, [hit(7258, 94.75, 5)])
      expect(pose).toMatchObject({ x: 93, index: 0 })
      readFlightPose(pose, track, 7333, smooth, room)
      expect(pose).toMatchObject({ x: 94.63, index: 1, ended: true })
    }
  }
})

it('blends through successive impacts on clear paths and holds only measured poses without motion', () => {
  const pose = emptyPose()
  const points = [[7200, 93, 14, -.79, 100], [7333, 94, 13, -.8, 20]]
  const hits = [hit(7258, 94.75, 14, 50), hit(7283, 94.75, 13.5)]
  for (const track of [points, points.map(frame)]) {
    for (const [ms, x, y, held] of [[7229, 93.875, 14, 93], [7258, 94.75, 14, 94.75],
      [7268, 94.75, 13.8, 94.75], [7308, 94.375, 13.25, 94.75], [7229, 93.875, 14, 93]]) {
      readFlightPose(pose, track, ms, true, room, hits)
      expect(pose).toMatchObject({ x, y, index: 0 })
      readFlightPose(pose, track, ms, false, room, hits)
      expect(pose).toMatchObject({ x: held, index: 0 })
    }
    readFlightPose(pose, track, 7229, true, room, [{ t: 7258, kind: 'impact', hp: 20 }])
    expect(pose.x).toBe(93)
  }
})

// G4 custom seed 8, plan Glow, screen six.
const lateCave = { length: 384, floor: [[0, 0], [384, 0]],
  roof: [[0, 35], [344, 22.43374252319336], [348, 14.899627685546875], [384, 35]] }

it('accepts a measured late-course float32 tangency while enforcing the roof and end wall', () => {
  // The corrected centre from Pip.step is 0.00001359 short of mathematical tangency after rounding.
  const cave = lateCave
  const from = 344.55828857421875, x = 344.5094299316406, y = 18.808584213256836
  const track = [[0, from, 18.673877716064453, 0, 100], [67, 344.4, 18.7, 0, 86]]
  const pose = emptyPose()
  for (const smooth of [true, false]) {
    const hits = [hit(8, x, y, 86, 0)]
    readFlightPose(pose, track, 4, smooth, cave, hits)
    expect(pose.x).toBe(smooth ? (from + x) / 2 : from)
    readFlightPose(pose, track, 8, smooth, cave, hits)
    expect(pose).toMatchObject({ x, y, index: 0 })
    for (const bad of [hit(8, Math.fround(x + .00003), y, 86), hit(8, 382.750001, 12, 86)]) {
      readFlightPose(pose, track, 8, smooth, cave, [bad])
      expect(pose.x).toBe(from)
    }
  }
})

it('blends up to and away from a rounded late crest contact, keeping interior chords strict', () => {
  const [px, py] = lateCave.roof[2]!
  // Construct an exact tangent on the tip, then round the centre as on
  // the tape. Its nearest point on both the approach and departure is the hit.
  const dy = .75 - 21 * 2 ** -20
  const x = Math.fround(px - Math.sqrt(1.25 ** 2 - dy ** 2)), y = Math.fround(py - dy)
  const shortfall = 1.25 - Math.hypot(px - x, py - y)
  expect(shortfall).toBeGreaterThan(1e-5)
  expect(shortfall).toBeLessThan(Math.hypot(2 ** -16, 2 ** -19))
  const points = [[0, x - .25, y - .1875, 0, 100], [67, x - .125, y - .125, 0, 86]]
  const hits = [hit(33, x, y, 86)]
  const pose = emptyPose()
  for (const track of [points, points.map(frame)]) {
    readFlightPose(pose, track, 33, true, lateCave, hits)
    expect(pose).toMatchObject({ x, y, index: 0 })
    readFlightPose(pose, track, 16.5, true, lateCave, hits)
    expect.soft(pose.x).toBe(x - .125)
    readFlightPose(pose, track, 50, true, lateCave, hits)
    expect.soft(pose.x).toBe(x - .0625)
  }

  // Halfway along a chord, the same shortfall still blocks the blend.
  const high = py - 1.25 + shortfall
  readFlightPose(pose, [[0, px - .5, high, 0, 100], [67, px + .6, high, 0, 86]], 16.5,
    true, lateCave, [hit(33, px + .5, high, 86)])
  expect(pose.x).toBe(px - .5)
})

it('refuses the whole contact blend if the swept disc would pass through or graze a crest', () => {
  for (const peak of [9, 12]) {
    const cave = { ...room, floor: [[0, 4], [8, 4], [12, peak], [16, 4], [96, 4]] }
    const pose = emptyPose()
    const track = [[0, 8, 10, 0, 100], [150, 8, 10, 0, 20]]
    const hits = [hit(100, 16, 10)]
    for (const ms of [10, 50, 90, 100, 120, 149, 10]) {
      readFlightPose(pose, track, ms, true, cave, hits)
      expect(pose.x).toBe(ms < 100 ? 8 : 16)
    }
  }
})

it('holds the recorded pose if a sparse blend would cut through a floor or roof tip', () => {
  const cave = { ...room, floor: [[0, 4], [8, 4], [12, 8], [16, 4], [96, 4]],
    roof: [[0, 30], [8, 30], [12, 26], [16, 30], [96, 30]] }
  const pose = emptyPose()
  for (const y of [6, 9, 17, 25, 28]) {
    const track = [[0, 8, y, 0, 100], [150, 16, y, 1.8, 100]]
    for (const tape of [track, track.map(frame)]) {
      readFlightPose(pose, tape, 75, true, cave)
      expect(pose).toMatchObject({ x: y === 17 ? 12 : 8, y, index: 0 })
      expect(pose.angle).toBeCloseTo(y === 17 ? .9 : 0)
      readFlightPose(pose, tape, 150, true, cave)
      expect(pose).toMatchObject({ x: 16, y, index: 1, angle: 1.8 })
    }
  }
})

// Keep the real stage, camera, mesh and marker code. Skip static scenery
// and record the draw calls going to the two independent layers.
const buffer = vi.fn(), clear = vi.fn(), dispose = vi.fn()
const construct = vi.fn(), forceContextLoss = vi.fn()
const drawScene = vi.fn(), drawInset = vi.fn()
vi.mock('three', async importOriginal => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: class {
    constructor() { construct() }
    setDrawingBufferSize = buffer
    clear = clear
    render() {}
    dispose = dispose
    forceContextLoss = forceContextLoss
  },
}))
vi.mock('./overview', () => ({ overview: () => drawInset }))
vi.mock('./cavern', async importOriginal => ({
  ...await importOriginal<typeof import('./cavern')>(),
  paintCavern(_v: unknown, _w: unknown, w: number, h: number, _project: unknown, _key: string, course = room) {
    const camera = makeCamera(fitCave(w, h, course))
    return {
      camera,
      draw(_ctx: unknown, p: Pose, follow: boolean, _effects: boolean, _ms: number, full: boolean) {
        camera.focus(follow ? p : undefined)
        drawScene(camera, full)
      },
    }
  },
}))

function context() {
  return {
    fillStyle: '', save() {}, restore() {}, rotate() {}, clearRect() {}, fillRect() {}, fillText() {}, beginPath() {},
    closePath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {}, setLineDash() {}, putImageData() {},
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    setTransform() {}, getTransform() { return {} }, quadraticCurveTo() {},
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    transform: vi.fn(), clip: vi.fn(), translate: vi.fn(), arc: vi.fn(), drawImage: vi.fn(),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  drawScene.mockReset()
  drawInset.mockClear()
  clear.mockClear()
  construct.mockReset()
  dispose.mockReset()
  forceContextLoss.mockReset()
})

function surface(gl = { isContextLost: () => false }) {
  return Object.assign(new EventTarget(), {
    style: {}, getContext: vi.fn(() => gl),
  }) as unknown as HTMLCanvasElement
}

it('retains the WebGL buffer when panning changes the last bits of a projected diameter', () => {
  const gpu = projection(surface())!
  buffer.mockClear()
  gpu.resize(468, 557, 2)
  gpu.pose(200, 150, 24.5, 0)
  gpu.pose(210, 150, 24.500000000000057, 1.4)
  expect(buffer.mock.calls).toEqual([[98, 98, 1]])
  gpu.dispose()
})

function testStage(gl = surface(), options?: Parameters<typeof createStage>[4]) {
  const ctx = context()
  const canvas = (c = context()) => ({ getContext: () => c }) as unknown as HTMLCanvasElement
  vi.stubGlobal('document', { createElement: () => canvas() })
  vi.stubGlobal('Path2D', class { lineTo = vi.fn(); closePath = vi.fn() })
  const stage = createStage(canvas(), canvas(), canvas(ctx), gl, options)
  const props = { reduced: false, showTrail: false, showRays: false, lang: 'en', timeMs: 0 } as const
  const names = { early: 'First', latest: 'Latest' }
  return { ctx, gl, stage, props, names }
}

it('keeps both pilots together on identical recordings but never borrows a hit for a tied pilot', () => {
  const { stage, props, names } = testStage()
  // Generation one on cave 898340890, with the banks simplified to
  // isolate the hit on the end wall between these two recorded samples.
  const tape: Tape = {
    length: 128, screenWidth: 64, height: 44, gate: 64, finish: 123,
    floor: [[0, 4], [128, 4]], roof: [[0, 35], [128, 35]],
    frames: [[9267, 126.08560180664062, 26.835458755493164, -.6006466746330261, 100],
      [9333, 126.66755676269531, 26.7336368560791, -.6042767763137817, 43]].map(frame),
  }
  const run = { finished: false, checkpoint: false, progress: 0, ms: 9333, hp: 43, tape }
  const impact = hit(9300, 126.75, 26.74232292175293, 43, -.6025035977363586)
  const latest = { ...run, tape: { ...tape, leadEvents: [impact] } }
  const stats = { trials: 1, completion: 0, progress: 0, meanHp: 43, medianMs: null }
  const comparison = { seed: 898340890, early: structuredClone(run), latest, earlyStats: stats, latestStats: stats }
  const positions = (timeMs: number, reduced: boolean, pair = comparison) => {
    stage.render({ ...props, comparison: pair, timeMs, reduced }, 968, 557, 1, true, true, names)
    return (drawInset.mock.lastCall![1] as Pose[]).slice(0, 2).map(p => p.x)
  }
  for (const reduced of [true, false]) {
    for (const ms of [9299, 9300, 9301, 9333, 9300, 9299]) {
      const [x, other] = positions(ms, reduced)
      expect(other).toBe(x)
      if (ms === 9300) expect(x).toBe(126.75)
    }
  }
  for (const change of [{ x: 126 }, { a: 1 }, { hp: 90 }, { choices: [.8, .2] as [number, number] }, { jets: [1, 0, 0, 0] },
    { memory: [.1] }, { rays: [[1, 2]] }]) {
    const early = structuredClone(run)
    Object.assign(early.tape.frames[0]!, change)
    expect(positions(9300, true, { ...comparison, early })).toEqual([126.75, early.tape.frames[0]!.x])
  }
  stage.dispose()
})

it.each([undefined, { use2d: true }])('paints the puffs under the look lines and pilots, once for a flight in both roles (%o)', options => {
  const { ctx, stage, props, names } = testStage(surface(), options)
  const order: string[] = []
  // Only a puff is cut out of a larger picture.
  ctx.drawImage.mockImplementation((...args) => { order.push(args.length === 9 ? 'puff' : 'pip') })
  ctx.arc.mockImplementation(() => { order.push('outline') })
  ctx.fillRect = () => { order.push('look line') }
  const frames = [0, 67, 133].map((t): Frame => ({ ...frame([t, 40, 20, -.2, 100]), rays: [[60, 20]], jets: [.5, 0, 0, 1] }))
  const run = { finished: false, checkpoint: false, progress: 0, ms: 133, hp: 100, tape: { ...room, frames } }
  const stats = { trials: 1, completion: 0, progress: 0, meanHp: 100, medianMs: null }
  const puffs = (early: Frame[], latest: Frame[], timeMs: number, moving = true) => {
    const comparison = { seed: 1, earlyStats: stats, latestStats: stats,
      early: { ...run, tape: { ...run.tape, frames: early } }, latest: { ...run, tape: { ...run.tape, frames: latest } } }
    order.length = 0
    stage.render({ ...props, comparison, timeMs, showRays: true, reduced: !moving }, 968, 557, 1, false, true, names)
    const count = order.filter(what => what === 'puff').length
    expect(order.slice(0, count).every(what => what === 'puff')).toBe(true)
    expect(order.filter(what => what === 'outline')).toHaveLength(1)
    return count
  }
  const older = frames.map(({ jets: _, ...rest }): Frame => ({ ...rest, choices: [.5, .5] }))
  const shared = puffs(structuredClone(frames), frames, 100)
  expect(shared).toBeGreaterThan(4)
  expect(puffs(frames.map(p => ({ ...p, x: 50 })), frames, 100)).toBe(2 * shared)
  expect(puffs(older, frames, 100)).toBe(shared)
  // Two jets, each with its hot middle, and a glow behind the strong one.
  expect(puffs(older, frames, 100, false)).toBe(5)
  expect(puffs(older, older, 100)).toBe(0)
  expect(puffs(structuredClone(frames), frames, 133)).toBe(0)
  // The replay stops with the solid flight, and the jets of a longer dashed one stop too.
  const longer = [...frames, { ...frames[2]!, t: 200 }].map(p => ({ ...p, x: 50 }))
  expect(puffs(longer, frames, 132)).toBe(2 * shared)
  expect(puffs(longer, frames, 133)).toBe(0)
  stage.dispose()
})

it('keeps Pip and her puffs on the same recorded sample while her sensors show', () => {
  const { ctx, stage, props, names } = testStage()
  const puffs: string[] = []
  ctx.drawImage.mockImplementation((...args) => { if (args.length === 9) puffs.push(args.slice(1).map(n => (n as number).toFixed(3)).join()) })
  const frames = [0, 67, 133].map((t, i): Frame => ({ ...frame([t, 40 + i, 20, 0, 100]), rays: [[60, 20]], jets: [.3 + .3 * i, 0, 0, 0] }))
  const tape: Tape = { length: 128, screenWidth: 64, height: 44, gate: 64, finish: 123, floor: [[0, 4], [128, 4]], roof: [[0, 35], [128, 35]], frames }
  const run = { finished: false, checkpoint: false, progress: 0, ms: 133, hp: 100, tape }
  const stats = { trials: 1, completion: 0, progress: 0, meanHp: 100, medianMs: null }
  const comparison = { seed: 1, early: run, latest: run, earlyStats: stats, latestStats: stats }
  const draw = (timeMs: number, showRays: boolean) => {
    puffs.length = 0
    stage.render({ ...props, comparison, timeMs, showRays }, 968, 557, 1, false, true, names)
    return { x: (drawInset.mock.lastCall![1] as Pose[])[0]!.x, puffs: puffs.join(' ') }
  }
  // Between two samples nothing moves, not even the flicker. The next sample moves both.
  const held = draw(67, true)
  expect(held.puffs).not.toBe('')
  for (const ms of [80, 100, 132]) expect(draw(ms, true)).toEqual(held)
  expect(draw(0, true).puffs).not.toBe(held.puffs)
  // Without the sensors, both move on.
  const moved = draw(100, false)
  expect(moved.x).toBeGreaterThan(held.x)
  expect(moved.puffs).not.toBe(held.puffs)
  stage.dispose()
})

it('bounds the puffs of a large group and leaves the pilot in front hers', () => {
  const { ctx, stage, props, names } = testStage()
  const pen = ctx as unknown as CanvasRenderingContext2D
  let puffs: string[] = [], pilots = 0
  ctx.drawImage.mockImplementation((...args) => {
    if (args.length === 9) puffs.push([pen.globalAlpha, ...args.slice(1)].join())
    else pilots++
  })
  // The mesh draws the pilot in front. Everyone is on screen with two jets at work.
  const tracks = Array.from({ length: 400 }, (_, i) => [0, 100, 200, 300].map(t => [t, 40 + i * .1 + t / 100, 20, 0, 100, 50, 0, 0, 50]))
  const draw = (visible: number, timeMs: number, reduced = false) => {
    puffs = []
    pilots = 0
    stage.render({ ...props, sample: { ...room, generation: 1, tracks }, visible, timeMs, reduced }, 968, 557, 1, false, true, names)
    expect(pilots).toBe(visible - 1)
    return puffs
  }
  for (const reduced of [false, true]) {
    const lead = draw(1, 150, reduced)
    expect(lead.length).toBeGreaterThan(3)
    expect(draw(128, 150, reduced)).toHaveLength(lead.length + 127 * 2)
    const crowd = draw(400, 150, reduced)
    expect(crowd).toHaveLength(lead.length + 127 * 2)
    expect(crowd.slice(0, lead.length)).toEqual(lead)
    draw(400, 250, reduced)
    expect(draw(400, 150, reduced)).toEqual(crowd)
  }
  stage.dispose()
})

it('draws the others from a few small pictures and makes those only once', () => {
  const { ctx, stage, props, names } = testStage()
  const create = vi.spyOn(document, 'createElement'), pen = ctx as unknown as CanvasRenderingContext2D
  const drawn: { image: HTMLCanvasElement; wide: number; quality: string }[] = []
  ctx.drawImage.mockImplementation((image, _x, _y, wide) => {
    drawn.push({ image: image as HTMLCanvasElement, wide: wide as number, quality: pen.imageSmoothingQuality })
  })
  const tracks = Array.from({ length: 30 }, (_, i) => [0, 100, 200, 300].map(t => [t, 40 + i + t / 100, 20, 0, 100]))
  const draw = (width: number, density: number, timeMs: number) => {
    drawn.length = 0
    stage.render({ ...props, sample: { ...room, generation: 1, tracks }, visible: 30, timeMs }, width, width * .575, density, false, true, names)
    expect(drawn).toHaveLength(29)
    const pictures = new Set(drawn.map(({ image }) => image))
    expect(pictures.size).toBe(3)
    // Never blurred up, and never so large that the browser has to shrink it well.
    for (const { image, wide, quality } of drawn) {
      expect(quality).toBe('low')
      expect(image.width).toBeGreaterThanOrEqual(wide * density)
      expect(image.width).toBeLessThan(2 * wide * density)
    }
    return pictures
  }
  const small = draw(600, 1, 100)
  const made = create.mock.calls.length
  expect(draw(600, 1, 150)).toEqual(small)
  expect([...draw(600, 1, 200)].every(image => small.has(image))).toBe(true)
  expect(create.mock.calls.length).toBe(made)
  expect([...draw(968, 2, 200)][0]!.width).toBeGreaterThan([...small][0]!.width)
  stage.dispose()
})

it('keeps the trails below the puffs, and leaves the order in older recordings alone', () => {
  const { ctx, stage, props, names } = testStage()
  const pen = ctx as unknown as CanvasRenderingContext2D
  const modes: GlobalCompositeOperation[] = []
  let order: string[] = []
  pen.globalCompositeOperation = 'source-over'
  pen.save = () => { modes.push(pen.globalCompositeOperation) }
  pen.restore = () => { pen.globalCompositeOperation = modes.pop()! }
  pen.stroke = () => { order.push(`${pen.strokeStyle} ${pen.globalCompositeOperation}`) }
  ctx.drawImage.mockImplementation((...args) => { if (args.length === 9) order.push('puff') })
  const strokes = (jets?: Frame['jets']) => {
    const frames = [0, 67, 133].map((t): Frame => ({ ...frame([t, 40 + t / 20, 20, -.2, 100]), jets }))
    const run = { finished: false, checkpoint: false, progress: 0, ms: 133, hp: 100, tape: { ...room, frames } }
    const stats = { trials: 1, completion: 0, progress: 0, meanHp: 100, medianMs: null }
    const early = { ...run, tape: { ...run.tape, frames: frames.map(p => ({ ...p, x: p.x + 9 })) } }
    order = []
    stage.render({ ...props, comparison: { seed: 1, early, latest: run, earlyStats: stats, latestStats: stats },
      timeMs: 100, showTrail: true }, 968, 557, 1, false, true, names)
    const edge = order.findIndex(what => what.startsWith('#031329c9'))
    return order.slice(jets ? edge - 1 : edge).slice(0, 4)
  }
  // Under the canvas the first line painted ends up on top.
  const line = '#6de8ff', dashes = '#ffce75', edge = '#031329c9'
  expect(strokes([.5, 0, 0, 1])).toEqual([line, edge, dashes, edge].map(style => `${style} destination-over`))
  expect(order.lastIndexOf('puff')).toBeLessThan(order.indexOf(`${line} destination-over`))
  expect(order).toContain('puff')
  expect(strokes()).toEqual([edge, dashes, edge, line].map(style => `${style} source-over`))
  expect(order).not.toContain('puff')
  expect(modes).toEqual([])
  stage.dispose()
})

function sharedWallCrash() {
  const tape: Tape = {
    length: 128, screenWidth: 64, height: 44, gate: 64, finish: 123,
    floor: [[0, 4], [128, 4]], roof: [[0, 35], [128, 35]],
    frames: [[7000, 124, 20, 0, 100], [7200, 126.75, 19, 0, 0]].map(frame),
  }
  const run = { finished: false, checkpoint: false, progress: 0, ms: 7200, hp: 0, tape }
  const leadEvents = [hit(7200, 126.75, 19, 0, 0), { t: 7200, kind: 'loss' as const }]
  const latest = { ...run, tape: { ...tape, leadEvents } }
  const stats = { trials: 1, completion: 0, progress: 0, meanHp: 0, medianMs: null }
  return { seed: 1, early: structuredClone(run), latest, earlyStats: stats, latestStats: stats }
}

it('marks a crash once when both roles show the same recording', () => {
  const { ctx, stage, props, names } = testStage()
  const styles: string[] = []
  Object.defineProperty(ctx, 'fillStyle', { set: (style: string) => { styles.push(style) } })
  const same = sharedWallCrash()
  const tied = structuredClone(same)
  tied.early.tape.frames[0]!.x = 123
  const poofs = (comparison: typeof same) => {
    styles.length = 0
    stage.render({ ...props, comparison, timeMs: 7200 }, 968, 557, 1, true, true, names)
    return styles.filter(style => style === '#b9a4ea').length
  }
  for (const [pair, expected] of [[same, 1], [tied, 2], [same, 1]] as const) expect(poofs(pair)).toBe(expected)
  stage.dispose()
})

it('clears the shared crash burst in Follow and keeps both names on a short stage', () => {
  const { ctx, stage, props, names } = testStage()
  const comparison = sharedWallCrash()
  const contact = { ...emptyPose(), index: 1, x: 126.75, y: 19, ended: true }
  drawScene.mockImplementation((camera: Camera) => camera.focus(contact, true))
  const labels: [number, number][] = []
  vi.spyOn(ctx, 'fillText').mockImplementation(() => { labels.push(ctx.translate.mock.lastCall!.slice(0, 2) as [number, number]) })
  for (const height of [489, 352, 489]) {
    labels.length = 0
    stage.render({ ...props, comparison, timeMs: 7200 }, 848, height, 1, true, true, names)
    const { view } = drawScene.mock.lastCall![0] as Camera
    const y = view.y(contact.y), radius = flightRadius(view)
    expect(view.x(contact.x) + radius).toBeCloseTo(view.x(128))
    expect(labels).toHaveLength(2)
    // Both plates are 80 by 22. Neither touches the star, the other name or the edges.
    const [[dashedX, dashedY], [solidX, solidY]] = labels as [[number, number], [number, number]]
    for (const [at, down] of labels) {
      const dx = Math.max(0, Math.abs(at - view.x(contact.x)) - 40), dy = Math.max(0, Math.abs(down - y) - 11)
      expect(Math.hypot(dx, dy)).toBeGreaterThan(3.2 * radius + 2)
      expect(at - 40).toBeGreaterThan(0)
      expect(at + 40).toBeLessThan(848)
      expect(down - 11).toBeGreaterThan(60)
      expect(down + 11).toBeLessThan(height)
    }
    expect(Math.abs(dashedX - solidX) > 80 || Math.abs(dashedY - solidY) > 22).toBe(true)
    // With room above, the dashed name is below the solid one.
    if (height === 489) {
      expect(dashedY).toBeGreaterThan(y)
      expect(solidY).toBeLessThan(y)
    }
  }
  stage.dispose()
})

it.each(['manual', 'unavailable', 'failed'])('uses a visible 2D portrait with %s graphics', reason => {
  const gl = surface()
  if (reason === 'unavailable') vi.mocked(gl.getContext).mockReturnValue(null)
  if (reason === 'failed') vi.mocked(gl.getContext).mockImplementation(() => { throw Error('unavailable') })
  const { ctx, stage, props, names } = testStage(gl, { use2d: reason === 'manual' })
  expect(gl.getContext).toHaveBeenCalledTimes(reason === 'manual' ? 0 : 1)
  expect(stage.renderer).toBe('2d')
  expect(gl.hidden).toBe(true)
  stage.render(props, 280, 270, 1, false, false, names)
  expect(ctx.drawImage).toHaveBeenCalledOnce()
  stage.dispose()
})

it('releases the acquired context once and draws in 2D if Three fails to construct', () => {
  const loseContext = vi.fn(), onLoss = vi.fn()
  const context = { isContextLost: () => false, getExtension: vi.fn(() => ({ loseContext })) }
  construct.mockImplementationOnce(() => { throw Error('renderer unavailable') })
  const { ctx, gl, stage, props, names } = testStage(surface(context), { onLoss })
  expect(gl.getContext).toHaveBeenCalledOnce()
  expect(context.getExtension).toHaveBeenCalledWith('WEBGL_lose_context')
  expect(loseContext).toHaveBeenCalledOnce()
  expect(stage.renderer).toBe('2d')
  expect(gl.hidden).toBe(true)
  gl.dispatchEvent(new Event('webglcontextlost'))
  expect(onLoss).not.toHaveBeenCalled()
  stage.render(props, 280, 270, 1, false, false, names)
  expect(ctx.drawImage).toHaveBeenCalledOnce()
  stage.dispose()
  expect(loseContext).toHaveBeenCalledOnce()
  expect(forceContextLoss).not.toHaveBeenCalled()
})

it('releases the constructed renderer once and draws in 2D if canvas setup fails', () => {
  const gl = surface(), onLoss = vi.fn()
  const setWidth = vi.fn().mockImplementationOnce(() => { throw Error('width unavailable') })
  Object.defineProperty(gl.style, 'width', { set: setWidth })
  const { ctx, stage, props, names } = testStage(gl, { onLoss })
  expect(gl.getContext).toHaveBeenCalledOnce()
  expect(construct).toHaveBeenCalledOnce()
  expect(construct).toHaveBeenCalledBefore(setWidth)
  expect(setWidth).toHaveBeenCalledOnce()
  expect(dispose).toHaveBeenCalledOnce()
  expect(forceContextLoss).toHaveBeenCalledOnce()
  expect(stage.renderer).toBe('2d')
  expect(gl.hidden).toBe(true)
  gl.dispatchEvent(new Event('webglcontextlost'))
  stage.render(props, 280, 270, 1, false, false, names)
  expect(ctx.drawImage).toHaveBeenCalledOnce()
  stage.dispose()
  expect(dispose).toHaveBeenCalledOnce()
  expect(forceContextLoss).toHaveBeenCalledOnce()
  expect(onLoss).not.toHaveBeenCalled()
})

it('detaches the loss listener and releases a live context even if disposal throws', () => {
  const onLoss = vi.fn()
  const { gl, stage } = testStage(surface(), { onLoss })
  expect(stage.renderer).toBe('webgl2')
  expect(forceContextLoss).not.toHaveBeenCalled()
  dispose.mockImplementationOnce(() => { throw Error('dispose failed') })
  forceContextLoss.mockImplementationOnce(() => { gl.dispatchEvent(new Event('webglcontextlost')) })
  stage.dispose()
  stage.dispose()
  expect(dispose).toHaveBeenCalledOnce()
  expect(forceContextLoss).toHaveBeenCalledOnce()
  expect(onLoss).not.toHaveBeenCalled()
})

it('drops old listeners and falls back once even if the lost renderer fails to dispose', () => {
  const onLoss = vi.fn()
  const first = testStage(surface(), { onLoss })
  expect(first.stage.renderer).toBe('webgl2')
  expect(first.gl.hidden).toBe(false)
  first.stage.dispose()
  expect(forceContextLoss).toHaveBeenCalledOnce()
  const manual = testStage(surface(), { use2d: true, onLoss })
  first.gl.dispatchEvent(new Event('webglcontextlost'))
  manual.gl.dispatchEvent(new Event('webglcontextlost'))
  expect(onLoss).not.toHaveBeenCalled()
  manual.stage.dispose()
  let lost = false
  const next = testStage(surface({ isContextLost: () => lost }), { onLoss })
  expect(next.stage.renderer).toBe('webgl2')
  dispose.mockImplementationOnce(() => { throw Error('lost') })
  lost = true
  next.gl.dispatchEvent(new Event('webglcontextlost'))
  next.gl.dispatchEvent(new Event('webglcontextlost'))
  expect(onLoss).toHaveBeenCalledOnce()
  expect(next.stage.renderer).toBe('2d')
  expect(next.gl.hidden).toBe(true)
  next.stage.dispose()
  expect(dispose).toHaveBeenCalledTimes(2)
  expect(forceContextLoss).toHaveBeenCalledOnce()
})

it('waits for context loss before rasterizing the WebGL lead and reuses its 2D portrait', () => {
  const raster = vi.spyOn(mesh, 'rasterize')
  const { ctx, gl, stage, props, names } = testStage(surface(), { onLoss: () => draw() })
  stage.render(props, 280, 270, 2, false, false, names)
  const draw = () => stage.render({ ...props, sample: room, visible: 1 }, 280, 270, 2, false, false, names)
  draw()
  expect(raster).not.toHaveBeenCalled()
  gl.dispatchEvent(new Event('webglcontextlost'))
  expect(ctx.drawImage).toHaveBeenCalledOnce()
  draw()
  expect(raster).toHaveBeenCalledOnce()
  expect(raster).toHaveBeenCalledWith(expect.anything(), 100, 100, 5)
  expect(ctx.drawImage).toHaveBeenCalledTimes(2)
  expect(ctx.drawImage.mock.calls[0]![0]).toBe(ctx.drawImage.mock.calls[1]![0])
  const look = { name: 'Pip', palette: 'mint', accessory: 'bow', expression: 'wink' }
  stage.render({ ...props, look, sample: room, visible: 1 }, 280, 270, 2, false, false, names)
  expect(raster).toHaveBeenCalledTimes(2)
  expect(ctx.drawImage.mock.lastCall![0]).not.toBe(ctx.drawImage.mock.calls[0]![0])
  stage.dispose()
})

it('culls offscreen pilots during ordinary scrolling and forwards Full even with no visible pilots', () => {
  const { ctx, stage, props, names } = testStage()
  const sample = { ...room, tracks: [room.tracks[0]!, [[0, 1.25, 5.25, 0, 100]]] }
  let pan = 300
  drawScene.mockImplementation((camera: Camera, full: boolean) => {
    const scale = full ? .5 : 1
    Object.defineProperty(camera, 'scrolling', { configurable: true, value: !full })
    Object.defineProperty(camera, 'zoom', { configurable: true, value: scale })
    camera.view.x = x => camera.base.x(x) * scale - (full ? 0 : pan)
    camera.view.y = y => camera.base.y(y) * scale
  })

  stage.render({ ...props, sample, showRays: true }, 968, 557, 1, false, false, names)
  expect(drawScene.mock.lastCall![1]).toBe(false)
  expect(drawInset).toHaveBeenCalledOnce()
  expect(ctx.drawImage).not.toHaveBeenCalled()
  const radius = ctx.arc.mock.lastCall![2]
  pan = 1200
  stage.render({ ...props, sample, showRays: true }, 968, 557, 1, false, false, names)
  expect(clear).toHaveBeenCalledOnce()
  expect(ctx.arc).toHaveBeenCalledOnce()

  stage.render({ ...props, sample, showRays: true }, 968, 557, 1, false, false, names, true)
  expect(drawScene.mock.lastCall![1]).toBe(true)
  expect(drawInset).toHaveBeenCalledTimes(2)
  expect(ctx.drawImage).toHaveBeenCalledOnce()
  expect(ctx.arc.mock.lastCall![2]).toBeCloseTo(radius / 2)
  stage.render({ ...props, sample, visible: 0 }, 968, 557, 1, false, false, names, true)
  expect(drawScene).toHaveBeenCalledTimes(4)
  expect(drawScene.mock.lastCall![1]).toBe(true)
  stage.dispose()
})

it('uses the same measured circle and cached cave clip for WebGL, the fleet and 2D comparisons', () => {
  const { ctx, gl, stage, props, names } = testStage()
  const camera = makeCamera(fitCave(968, 557, room))
  const { view } = camera
  for (const follow of [false, true]) {
    camera.focus(follow ? { ...emptyPose(), index: 0, x: 62.4, y: 5.25 } : undefined)
    ctx.arc.mockClear()
    stage.render({ ...props, sample: room }, 968, 557, 1, follow, true, names)
    expect(ctx.arc).not.toHaveBeenCalled()
    const before = gl.style.transform
    stage.render({ ...props, sample: room, showRays: true }, 968, 557, 1, follow, true, names)
    expect(gl.style.transform).toBe(before)
    expect(ctx.arc).toHaveBeenCalledOnce()
    expect(ctx.arc.mock.lastCall!.slice(0, 2)).toEqual([view.x(62.4), view.y(5.25)])
    const r = view.y(4) - view.y(5.25)
    const size = 2 * flightRadius(view)
    expect(gl.style.transform).toBe(`translate(${view.x(62.4)}px, ${view.y(5.25)}px) rotate(0rad) scale(${size / 100}) translate(-50%, -50%)`)
    expect(ctx.arc.mock.lastCall![2]).toBeCloseTo(r)
    expect(ctx.drawImage.mock.lastCall!.slice(3)).toEqual([size, size])
    expect(ctx.transform).toHaveBeenLastCalledWith(view.x(1) - view.x(0), 0, 0, view.y(1) - view.y(0), view.x(0), view.y(0))
    expect(ctx.clip.mock.lastCall![0]).toBe(ctx.clip.mock.calls[0]![0])
  }
  const path = ctx.clip.mock.calls[0]![0]
  expect(path.lineTo.mock.calls).toEqual([...room.roof, ...room.floor.slice().reverse()])
  expect(path.closePath).toHaveBeenCalledOnce()

  ctx.drawImage.mockClear()
  stage.render({ ...props, sample: room, visible: 1 }, 280, 270, 2, false, false, names)
  const narrow = fitCave(280, 270, room)
  expect(gl.style.transform).toContain(`scale(${2 * flightRadius(narrow) / 100})`)
  expect(ctx.drawImage).not.toHaveBeenCalled()
  stage.render(props, 280, 270, 2, false, false, names)
  expect(gl.style.transform).toContain(`scale(${280 * .54 / 100})`)

  ctx.drawImage.mockClear()
  const run = { finished: false, checkpoint: false, progress: 0, ms: 0, hp: 100,
    tape: { ...room, frames: room.tracks[1]!.map(frame) } }
  const stats = { trials: 1, completion: 0, progress: 0, meanHp: 100, medianMs: null }
  const comparison = { seed: 1, early: run, latest: run, earlyStats: stats, latestStats: stats }
  stage.render({ ...props, sample: room, visible: 1 }, 968, 557, 1, true, false, names)
  const raster = vi.spyOn(mesh, 'rasterize')
  ctx.arc.mockClear()
  stage.render({ ...props, comparison }, 968, 557, 1, true, false, names)
  expect(ctx.arc).not.toHaveBeenCalled()
  expect(ctx.drawImage).toHaveBeenCalledOnce() // The early champion uses a 2D ghost even with WebGL.
  gl.dispatchEvent(new Event('webglcontextlost'))
  ctx.drawImage.mockClear()
  stage.render({ ...props, comparison, showRays: true }, 968, 557, 1, true, false, names)
  expect(ctx.arc).toHaveBeenCalledOnce()
  expect(ctx.arc.mock.lastCall![2]).toBeCloseTo(flightRadius(view))
  expect(raster).toHaveBeenCalledOnce()
  expect(ctx.drawImage).toHaveBeenCalledTimes(2)
  for (const draw of ctx.drawImage.mock.calls) {
    expect(draw[3]).toBeCloseTo(2 * flightRadius(view))
    expect(draw[4]).toBe(draw[3])
  }
  stage.dispose()
})

it('keeps the measured centre, roll and pose across the shared portrait and live WebGL threshold', () => {
  const { ctx, gl, stage, props, names } = testStage()
  const sample = { ...room, tracks: [room.tracks[1]!] }
  const motion = { mood: 'surprised', timeMs: 40, ageMs: 40, intensity: 1, ended: false, animated: true } as const
  let pixels = 128
  drawScene.mockImplementation((camera: Camera) => {
    camera.view.x = x => 400 + (x - 62.4) * pixels / 5
    camera.view.y = y => 200 + (5.25 - y) * pixels / 5
  })
  const draw = () => stage.render({ ...props, sample }, 800, 450, 2, false, true, names, false, motion)
  draw()
  expect(ctx.drawImage.mock.lastCall!.slice(1)).toEqual([-32, -32, 64, 64])
  expect(ctx.translate).toHaveBeenCalledWith(400, 200)
  pixels += 1e-10
  draw()
  expect(ctx.drawImage).toHaveBeenCalledTimes(2)
  expect(clear).toHaveBeenCalledOnce()
  pixels = 130
  draw()
  expect(ctx.drawImage).toHaveBeenCalledTimes(2)
  expect(gl.style.transform).toBe('translate(400px, 200px) rotate(-1.1rad) scale(0.65) translate(-50%, -50%)')
  pixels = 128
  draw()
  expect(clear).toHaveBeenCalledTimes(2)
  expect(ctx.drawImage.mock.lastCall![0]).toBe(ctx.drawImage.mock.calls[0]![0])
  stage.dispose()
})

it('clips the group fan to sloping banks and end walls, and only draws one fan when asked', () => {
  const { rays } = groupRays(room, { x: 90, y: 22 })
  expect(rays[0]).toEqual([96, 22])
  expect(rays[4][1]).toBeCloseTo(35)
  expect(groupRays(room, { x: 72, y: 22 }).rays[12][1]).toBeCloseTo(5)
  const { ctx, stage, props, names } = testStage()
  const endpoints = vi.fn()
  ctx.fillRect = endpoints
  // Keep the pilots in flight so their end-of-flight squares are absent.
  const sample = { ...room, tracks: room.tracks.map(track => [...track, [150, 64, 6, 0, 100]]) }
  const render = (showRays: boolean) => stage.render({ ...props, sample, showRays }, 968, 557, 1, false, true, names)
  render(false)
  expect(endpoints).not.toHaveBeenCalled()
  render(true)
  expect(endpoints).toHaveBeenCalledTimes(22)
  stage.dispose()
})

it('marks the followed pilot in white and a pending switch in gold, without filling the contact outline', () => {
  const { ctx, stage, props, names } = testStage()
  const fills: string[] = []
  ctx.fill = () => fills.push(ctx.fillStyle)
  const render = (showRays: boolean, reduced: boolean) => {
    fills.length = 0
    ctx.arc.mockClear()
    stage.render({ ...props, sample: room, highlight: 1, showRays, reduced }, 968, 557, 1, false, true, names)
    expect(ctx.arc).toHaveBeenCalledTimes(showRays ? 1 : 0)
    return fills
  }
  expect(render(false, false)).toEqual([amber, '#efffff'])
  expect(render(true, false)).toEqual([amber, '#efffff'])
  expect(render(false, true)).toEqual(['#efffff'])
  stage.dispose()
})

it('shifts sensor rays along a cool-to-hot gradient as walls get closer and paints active rays on top', () => {
  expect(sensorActivity(1, ringRange, radius)).toBe(0)
  expect(sensorActivity(radius / ringRange, ringRange, radius)).toBe(1)
  expect(sensorActivity(.2, ringRange, radius)).toBeGreaterThan(sensorActivity(.6, ringRange, radius))
  expect(sensorColor(0)).toBe('rgb(75, 195, 247)')
  expect(sensorColor(1)).toBe('rgb(255, 48, 76)')

  const drawn: Array<{ fill: string; size: number; x: number; y: number }> = []
  const accents: string[] = []
  const state = {
    strokeStyle: '', fillStyle: '', lineWidth: 1,
    save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(),
    stroke() {
      if (state.strokeStyle === '#ffa0d5' || state.strokeStyle === '#74ffaf') accents.push(state.strokeStyle)
    },
    fillRect(x: number, y: number, w: number) { drawn.push({ fill: state.fillStyle, size: w, x, y }) },
  }
  const ctx = state as unknown as CanvasRenderingContext2D
  const view = { x: (v: number) => v, y: (v: number) => v } as unknown as Camera['view']
  const frameRays = Array.from({ length: lookCount }, (_, i) => {
    const range = lookRange(i)!
    // Ray 0 touches a wall, ray 1 sits mid-range, and the rest are completely clear.
    const dist = i === 0 ? radius : i === 1 ? range * .35 : range
    return [dist, i]
  })
  drawRays(ctx, view, { x: 0, y: 0, rays: frameRays })
  expect(drawn).toHaveLength(lookCount)
  // Cooler clear rays paint first; mid-range and touching rays paint last with larger dots and hotter colours.
  expect(drawn[0]!.fill).toContain('rgba(75, 195, 247')
  expect(drawn.at(-1)!.fill).toBe('rgb(255, 48, 76)')
  expect(drawn.at(-1)!.size).toBeGreaterThan(drawn[0]!.size)
  expect(accents).toEqual(['#ffa0d5', '#74ffaf'])

  // Speed-adjusted clearance in Great cavern heats a ray even when its endpoint is still far away.
  drawn.length = 0
  const clearance = Array.from({ length: lookCount }, () => 1)
  clearance[travelRay] = .05
  clearance[gateRay] = 1
  drawRays(ctx, view, { x: 0, y: 0, rays: Array.from({ length: lookCount }, (_, i) => [lookRange(i)!, i]), clearance })
  expect(drawn.at(-1)!.fill).toMatch(/^rgb\(255, (4[89]|5\d|6\d|7\d|8\d), /)
})
