import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import Stage from '../components/Stage.vue'
import drawn from '../../../engine/experiment/src/game/rooms/drawn.json'
import { validLevelView } from '../rooms'
import type { FlightEvent, LevelView, Point, Sample } from '../types'
import { groupRays } from './groupRays'
import { gateCue } from './gates'
import { caveMask, clipFlight, flightRadius, radius, readFlightPose } from './hitbox'
import { insetFit, roomAt } from './overview'
import { emptyPose, fitCave, makeCamera, sectionCount } from './replay'
import { nextRoomGate, roomGateAngle } from './roomGates'
import { clearRoomPath, clearRoomPose, closestRoomSurface, roofOver } from './roomGeometry'

// Two synthetic rooms with an island and windows facing all
// four ways. The gate order deliberately doubles back within each room.
const level: LevelView = {
  layout: 5, size: [192, 160], start: [7, 8], timeLimitMs: 30000,
  rings: [
    [[0, 0], [192, 0], [192, 160], [0, 160]],
    [[44, 56], [44, 64], [52, 64], [52, 56]],
  ],
  rooms: [
    { kind: 'hook-up', difficulty: 'hard', hazard: 'none',
      x0: 14, x1: 96, y0: 0, y1: 160, gates: [0, 3] },
    { kind: 'hook-down', difficulty: 'hard', hazard: 'none',
      x0: 96, x1: 184, y0: 0, y1: 160, gates: [3, 6] },
  ],
  gates: [
    { room: 0, turn: true, dir: [0, 1], a: [58, 110], b: [74, 110], span: [[55, 110], [77, 110]] },
    { room: 0, turn: true, dir: [-1, 0], a: [30, 116], b: [30, 124], span: [[30, 112], [30, 127]] },
    { room: 0, turn: false, dir: [1, 0], a: [96, 143], b: [96, 150], span: [[96, 140], [96, 153]] },
    { room: 1, turn: true, dir: [0, -1], a: [168, 60], b: [150, 60], span: [[172, 60], [146, 60]] },
    { room: 1, turn: true, dir: [-1, 0], a: [127, 54], b: [127, 46], span: [[127, 57], [127, 42]] },
    { room: 1, turn: false, dir: [1, 0], a: [184, 12], b: [184, 22], span: [[184, 10], [184, 24]] },
  ],
  hazards: [],
}

const sample: Sample = { generation: 1, level, tracks: [[[0, 7, 8, 0, 100], [150, 10, 9, 0, 100]]] }
const pose = (x: number, y: number) => ({ ...emptyPose(), index: 0, x, y })
const sizes = [[280, 270], [390, 320], [968, 557], [1280, 270]] as const

describe('room camera', () => {
  it.each(sizes)('covers a climb and a reversal at %i × %i without resizing a room', (w, h) => {
    const base = fitCave(w, h, sample), camera = makeCamera(base)
    const { view } = camera
    expect(base.x(64) - base.x(0)).toBeCloseTo(w)
    camera.focus()
    expect(view.y(level.start[1])).toBeGreaterThan(80)
    expect(view.y(level.start[1])).toBeLessThan(h - 80)
    for (const follow of [false, true]) {
      for (const lead of [pose(1.25, 1.25), pose(74, 110), pose(30, 120), pose(74, 110), pose(190.75, 158.75)]) {
        camera.focus(lead, follow)
        const r = flightRadius(view)
        expect(camera.left).toBeGreaterThanOrEqual(-1e-6)
        expect(camera.top).toBeGreaterThanOrEqual(-1e-6)
        expect(camera.left + w).toBeLessThanOrEqual(base.worldWidth * camera.zoom + 1e-6)
        expect(camera.top + h).toBeLessThanOrEqual(base.worldHeight * camera.zoom + 1e-6)
        expect(view.y(lead.y) - r).toBeGreaterThanOrEqual(80 - 1e-6)
        expect(view.y(lead.y) + r).toBeLessThanOrEqual(h - 80 + 1e-6)
        expect(view.x(lead.x) - r).toBeGreaterThanOrEqual(-1e-6)
        expect(view.x(lead.x) + r).toBeLessThanOrEqual(w + 1e-6)
      }
    }
    camera.focus(pose(70, 120), false, true)
    expect(camera.scrolling).toBe(false)
    expect(view.x(0)).toBeGreaterThanOrEqual(15.99)
    expect(view.x(192)).toBeLessThanOrEqual(w - 15.99)
    expect(view.y(160)).toBeGreaterThanOrEqual(79.99)
    expect(view.y(0)).toBeLessThanOrEqual(h - (w <= 540 ? 53.99 : 13.99))
    expect(flightRadius(view)).toBeCloseTo(view.y(0) - view.y(radius))
  })

  it('projects the aperture, not the span between banks, even for an upside-down or reversed gate', () => {
    const camera = makeCamera(fitCave(968, 557, sample))
    for (const [follow, full] of [[false, false], [true, false], [false, true]]) {
      camera.focus(pose(70, 110), follow, full)
      const { view } = camera
      level.gates.forEach((g, i) => {
        const { x, top, bottom, halfWidth, finish } = view.gates[i]
        expect(x - halfWidth!).toBeCloseTo(view.x(Math.min(g.a[0], g.b[0])))
        expect(x + halfWidth!).toBeCloseTo(view.x(Math.max(g.a[0], g.b[0])))
        expect(top).toBeCloseTo(view.y(Math.max(g.a[1], g.b[1])))
        expect(bottom).toBeCloseTo(view.y(Math.min(g.a[1], g.b[1])))
        expect(Math.cos(roomGateAngle(g))).toBeCloseTo(g.dir[0])
        expect(Math.sin(roomGateAngle(g))).toBeCloseTo(-g.dir[1])
        expect(finish).toBe(i === level.gates.length - 1)
      })
    }
  })

  it('advances the arrow on recorded crossings and restores it on a backward seek', () => {
    const events: FlightEvent[] = [
      { kind: 'progress', t: 10 }, { kind: 'impact', t: 20 }, { kind: 'checkpoint', t: 20 },
      { kind: 'checkpoint', t: 90 }, { kind: 'finish', t: 150 },
    ]
    expect([19, 20, 85, 100, 150, 0].map(t => nextRoomGate(events, t))).toEqual([0, 1, 1, 2, 3, 0])
    expect(nextRoomGate(undefined, 20)).toBe(-1)
    const lead = pose(70, 120)
    for (const [w, h] of sizes) {
      const camera = makeCamera(fitCave(w, h, sample))
      camera.focus(lead)
      expect(gateCue(camera, lead, 'en')).toBeUndefined()
      expect(gateCue(camera, lead, 'fr', 1)?.description).toBe('Point de contrôle 02 hors champ à gauche.')
      const low = pose(70, 32)
      camera.focus(low)
      expect(gateCue(camera, low, 'en', 0)?.description).toBe('Checkpoint 01 off screen above.')
      camera.focus(low, false, true)
      expect(gateCue(camera, low, 'en', 0)).toBeUndefined()
    }
  })

  it('fits the entire contour and locates by room boundaries, including the bays', () => {
    expect(sectionCount(sample)).toBe(2)
    expect([5, 95, 96, 189, 90].map(x => roomAt(level, x))).toEqual([0, 0, 1, 1, 0])
    for (const [width, height] of sizes) {
      const base = fitCave(width, height, sample)
      const { w, h, scale, dx, dy, header } = insetFit(sample, base)
      expect(dx + base.x(0) * scale).toBeGreaterThan(7.99)
      expect(dx + base.x(192) * scale).toBeLessThan(w - 7.99)
      expect(dy + base.y(160) * scale).toBeGreaterThan(header + 5.99)
      expect(dy + base.y(0) * scale).toBeLessThan(h - 5.99)
    }
  })

  it.each(['en', 'fr'] as const)('describes the actual rooms and direction changes in %s', async lang => {
    const html = await renderToString(h(Stage, { sample, lang, reduced: true, timeMs: 0, showTrail: false, showRays: false }))
    const fr = lang === 'fr'
    expect(html).toContain(fr ? '2 salles' : '2 rooms')
    expect(html).toContain(fr ? '5 points de contrôle lumineux' : '5 illuminated checkpoints')
    expect(html).toContain(fr ? 'sens des flèches' : 'Following the arrows')
    expect(html).not.toContain(fr ? 'de gauche à droite' : 'from left to right')
  })
})

describe('recorded room contacts', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keeps tangencies and rejects the rock, an island and the outside', () => {
    const clear = (x: number, y: number) => clearRoomPose(level, x, y, radius)
    expect(clear(0, 40)).toBe(false)
    expect(clear(30, 180)).toBe(false)
    expect(clear(radius, 80)).toBe(true)
    expect(clear(44 - radius, 60)).toBe(true)
    expect(clear(44 - radius + .01, 60)).toBe(false)
    expect(clear(48, 60)).toBe(false)
    expect(clear(43, 65)).toBe(true)
    expect(clear(43.2, 64.8)).toBe(false)
    const touch = closestRoomSurface(level, 44 - radius, 60)
    expect(touch).toMatchObject({ x: 44, y: 60, distance: radius, index: 1 })
    expect(touch.edge?.[0]).toEqual([44, 56])
  })

  it.each([
    ['along a face it touches', [44 - radius, 50], [44 - radius, 70], true],
    ['over the island', [40, 66], [56, 66], true],
    ['through the island', [42, 60], [54, 60], false],
    ['past a corner that is too close', [42.6, 64], [44, 65.4], false],
    ['across a corner that it cuts', [42, 58], [46, 54], false],
    ['through the island, straight up', [48, 54], [48, 66], false],
    ['nowhere', [40, 60], [40, 60], true],
  ] as const)('checks a straight move %s', (_, from, to, clear) => {
    expect(clearRoomPath(level, [...from], [...to], radius)).toBe(clear)
    expect(clearRoomPath(level, [...to], [...from], radius)).toBe(clear)
  })

  it('finds the rock above a point, below an island as well as below the roof', () => {
    expect(roofOver(level, 48, 30)).toBe(56)
    expect(roofOver(level, 48, 70)).toBe(160)
    expect(roofOver(level, 43, 30)).toBe(160)
  })

  it('holds a pose rather than drawing her inside an island, and uses each measured contact', () => {
    const p = emptyPose()
    for (const y of [60, 66]) {
      readFlightPose(p, [[0, 42, y, 0, 100], [150, 54, y, 0, 100]], 75, true, sample)
      expect(p.x).toBe(y === 60 ? 42 : 48)
    }
    // She climbs into the underside of the island, then falls back.
    const track = [[0, 48, 50, 0, 100], [150, 48, 50, 0, 80]]
    const hit = (y: number): FlightEvent[] => [{ kind: 'impact', t: 50, hp: 80, pose: [48, y, 0] }]
    for (const [t, y] of [[25, 52.375], [50, 54.75], [100, 52.375], [25, 52.375]]) {
      readFlightPose(p, track, t, true, sample, hit(56 - radius))
      expect(p).toMatchObject({ x: 48, y, index: 0 })
    }
    // A contact inside the rock is a damaged recording.
    readFlightPose(p, track, 50, true, sample, hit(60))
    expect(p.y).toBe(50)
  })

  it('clips once against the outline and its islands', () => {
    vi.stubGlobal('Path2D', class { moveTo = vi.fn(); lineTo = vi.fn(); closePath = vi.fn() })
    const mask = caveMask({ level })
    expect(mask).toBe(caveMask({ level }))
    expect(mask.moveTo).toHaveBeenCalledTimes(2)
    expect(mask.lineTo).toHaveBeenCalledTimes(6)
    expect(mask.closePath).toHaveBeenCalledTimes(2)
    const ctx = { getTransform: () => ({}), transform: vi.fn(), setTransform() {}, clip: vi.fn() }
    const camera = makeCamera(fitCave(968, 557, sample))
    camera.focus(pose(128, 12), true)
    clipFlight(ctx as unknown as CanvasRenderingContext2D, camera.view, mask)
    expect(ctx.clip.mock.calls).toEqual([[mask]])
  })
})

// Real caves of 2, 3 and 6 rooms. A test in the engine keeps this file as the engine draws it.
describe.each(drawn.map(view => [view.rooms.length, view] as const))('a cave of %i rooms from the engine', (count, view) => {
  if (!validLevelView(view)) throw new Error('The game would refuse this cave')
  const cave: Sample = { generation: 1, level: view, tracks: [[[0, ...view.start, 0, 100], [150, ...view.start, 0, 100]]] }
  const middle = ({ a, b }: LevelView['gates'][number]): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const stops = [view.start, ...view.gates.map(middle)]

  it('has room for her body at the start and at every gate', () => {
    expect(sectionCount(cave)).toBe(count)
    for (const [x, y] of stops) expect(clearRoomPose(view, x, y, radius)).toBe(true)
    // A gate may reach from wall to wall. Her body fits up to its own radius
    // from the rock, or a little less where the walls lean.
    for (const { a, b, span } of view.gates) for (const [end, rock] of [[a, span[0]], [b, span[1]]] as const) {
      const inset = Math.max(0, 1.3 * radius - Math.hypot(end[0] - rock[0], end[1] - rock[1]))
      const width = Math.hypot(b[0] - a[0], b[1] - a[1])
      const to = end === a ? b : a
      const at = (i: 0 | 1) => end[i] + (to[i] - end[i]) * inset / width
      expect(clearRoomPose(view, at(0), at(1), radius)).toBe(true)
    }
  })

  it('climbs or falls further than the screen shows, on a phone too', () => {
    const shafts = view.rooms.filter(room => room.kind.startsWith('shaft'))
    expect(shafts.length).toBeGreaterThan(0)
    for (const [w, h] of sizes) {
      const base = fitCave(w, h, cave)
      for (const room of shafts) {
        const [from] = room.gates
        const climb = Math.abs(stops[from + 1]![1] - stops[from]![1])
        expect(Math.abs(base.y(climb) - base.y(0))).toBeGreaterThan(h - 160)
      }
    }
  })

  it('keeps all of her between the panels wherever she goes', () => {
    for (const [w, h] of sizes) {
      const camera = makeCamera(fitCave(w, h, cave))
      for (const [x, y] of [...stops, ...stops.slice().reverse()]) {
        camera.focus(pose(x, y))
        const r = flightRadius(camera.view)
        expect(camera.view.x(x) - r).toBeGreaterThanOrEqual(0)
        expect(camera.view.x(x) + r).toBeLessThanOrEqual(w)
        expect(camera.view.y(y) - r).toBeGreaterThanOrEqual(80 - 1e-6)
        expect(camera.view.y(y) + r).toBeLessThanOrEqual(h - 80 + 1e-6)
      }
    }
  })

  it('refuses a damaged drawing', () => {
    const change = (part: object) => validLevelView({ ...view, ...part })
    expect(change({})).toBe(true)
    expect(change({ layout: 4 })).toBe(false)
    expect(change({ start: [-1, 5] })).toBe(false)
    expect(change({ timeLimitMs: 1000 })).toBe(false)
    expect(change({ rings: [] })).toBe(false)
    expect(change({ rings: [view.rings[0]!.slice(0, 2)] })).toBe(false)
    expect(change({ gates: view.gates.slice(1) })).toBe(false)
    expect(change({ gates: view.gates.map(gate => ({ ...gate, dir: [1, 1] })) })).toBe(false)
    expect(change({ rooms: view.rooms.map(room => ({ ...room, kind: 'cellar' })) })).toBe(false)
    expect(change({ hazards: [{ kind: 'none', room: 0, shape: [[1, 1], [2, 2], [3, 1]] }] })).toBe(false)
    expect(validLevelView(undefined)).toBe(false)
  })

  it('refuses a moving obstacle until the stage can draw it', () => {
    const lift = { kind: 'lift', a: [20, 20], b: [24, 20], r: .8, travel: [0, 12], period: 480, phase: 0, anchored: false, room: 0 }
    expect(validLevelView({ ...view, movers: [] })).toBe(true)
    expect(validLevelView({ ...view, movers: [lift] })).toBe(false)
    expect(validLevelView({ ...view, movers: lift })).toBe(false)
  })
})

it.each([[2, false], [3, true]])('sends Pip back to the left from three rooms on, not in the first cave: %i rooms', (count, back) => {
  const { gates } = drawn.find(({ rooms }) => rooms.length === count)!
  expect(gates.some(({ a }, i) => i > 0 && a[0]! < gates[i - 1]!.a[0]! - 2 * radius)).toBe(back)
})

it('casts a ring, four oblique rays and two directed rays from the selected position, stopping at islands and the outer wall', () => {
  const centre = { x: 90, y: 80 }
  const clear = { level: { ...level, rings: [[[-200, -200], [300, -200], [300, 300], [-200, 300]] as Point[]] } }
  const { rays } = groupRays(clear, centre, 0, [0, -32767])
  expect(rays).toHaveLength(22)
  for (const [i, [x, y]] of rays.entries()) {
    expect(Math.hypot(x - centre.x, y - centre.y)).toBeCloseTo(i < 16 ? 64 : 96)
    if (i >= 16 && i !== 17 && i !== 20) expect(Math.atan2(y - centre.y, x - centre.x) * 180 / Math.PI).toBeCloseTo(-37.5 + 15 * (i - 16))
  }
  expect(rays[17]).toEqual([90, -16])
  expect(Math.atan2(rays[20][1] - 80, rays[20][0] - 90)).toBeCloseTo(Math.atan2(110 - 80, 66 - 90))
  expect(groupRays(sample, { x: 80, y: 120 }, 1).rays[20][0]).toBeCloseTo(0)
  expect(groupRays(sample, { x: 38, y: 60 }).rays[0]).toEqual([44, 60])
  expect(groupRays(sample, { x: 190, y: 60 }).rays[19][0]).toBeCloseTo(192)
  expect(groupRays(sample, { x: 20, y: 60 }).rays[19][0]).toBeCloseTo(44)
})
