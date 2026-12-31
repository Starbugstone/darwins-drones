import { expect, it } from 'vitest'
import type { FlightEvent, Frame, LevelView, Sample } from '../types'
import { bodyAt, readDamage } from './damage'
import { damageEffects, effectClock } from './damageEffects'
import { flightTimeline } from './flightTimeline'
import { flightRadius } from './hitbox'
import { emptyPose, fitCave, makeCamera } from './replay'
import type { PipPerformance } from './reaction'

const cave: Sample = {
  generation: 1, length: 96, height: 44, gate: 78, finish: 88,
  floor: [[0, 4], [68, 4], [76, 6], [80, 6], [88, 4], [96, 4]],
  roof: [[0, 35], [96, 35]], tracks: [],
}
// A scrape along the floor, a blunt drop, then a fatal hit on the last tick.
const track = [
  [0, 40, 8, 0, 100], [200, 44, 6, 0, 100], [400, 48, 5.6, .2, 92], [1000, 52, 9, 0, 92],
  [1200, 52, 5.5, 0, 52], [2000, 56, 7, 0, 52], [2200, 57, 5.25, .4, 0],
]
const events = (): FlightEvent[] => [
  { t: 300, kind: 'impact', hp: 92, pose: [46, 5.25, .1] },
  { t: 1100, kind: 'impact', hp: 52, pose: [52, 5.25, 0] },
  { t: 2200, kind: 'impact', hp: 0, pose: [57, 5.25, .4] }, { t: 2200, kind: 'loss' },
]
const copy = () => track.map(p => [...p])

it('places recorded hits on the wall and reads the direction of a scrape', () => {
  const { hits, crash } = readDamage(copy(), cave, events())
  expect(crash).toBe(true)
  expect(hits.map(h => [h.t, h.hp, h.loss])).toEqual([[300, 92, 8], [1100, 52, 40], [2200, 0, 52]])
  for (const [i, x] of [46, 52, 57].entries()) {
    const hit = hits[i]!
    for (const [value, expected] of [[hit.x, x], [hit.y, 4], [hit.nx, 0], [hit.ny, 1]]) expect(value).toBeCloseTo(expected!)
    expect(hits[i]!.grooves).toHaveLength(3)
    for (const line of hits[i]!.grooves!) for (let k = 1; k < line.length; k += 2) expect(line[k]).toBeCloseTo(4)
  }
  expect(hits[0]!.slide).toBeGreaterThan(.8)
  expect(hits[0]!.drift).toBeCloseTo(.02) // 2 units along the floor in 100 ms
  expect(Math.abs(hits[1]!.slide)).toBeLessThan(.2)
  expect(hits.map(h => h.burst)).toEqual([false, true, true])
  // The struck side is below Pip and keeps turning with her.
  expect(hits[0]!.scuff).toBeCloseTo(Math.PI / 2 + .1)
})

it('keeps the sparks of a fast scrape ahead of the pilot who made them', () => {
  const line = [[0, 20, 6, 0, 100], [200, 29, 5.4, 0, 100], [400, 38, 5.25, 0, 97], [800, 56, 5.25, 0, 97]]
  const damage = readDamage(line, cave, [{ t: 300, kind: 'impact', hp: 97, pose: [33.5, 5.25, 0] }])
  const { view } = makeCamera(fitCave(968, 557, cave))
  for (const age of [60, 150]) {
    const body = emptyPose()
    bodyAt(body, damage, 300 + age)
    const heads = draw([damage], 300 + age).filter(entry => entry.startsWith('lineTo')).map(entry => Number(entry.split(/[ ,]/)[1]))
    expect(heads.filter(x => x > view.x(body.x) + 12).length).toBeGreaterThan(2)
  }
})

it('never claims a wall or direction for other pilots, older recordings or incomplete events', () => {
  const frames = track.map(([t, x, y, a, hp]): Frame => ({ t, x, y, a, hp, rays: [], memory: [] }))
  const bare = events().map(({ t, kind }) => ({ t, kind }))
  for (const { hits, crash } of [readDamage(copy(), cave), readDamage(frames, cave), readDamage(copy(), cave, bare)]) {
    expect(crash).toBe(true)
    expect(hits.map(h => [h.t, h.loss])).toEqual([[400, 8], [1200, 40], [2200, 52]])
    for (const hit of hits) {
      expect(hit).toMatchObject({ nx: 0, ny: 0, slide: 0 })
      expect(hit.grooves).toBeUndefined()
      expect(hit.scuff).toBeUndefined()
    }
  }
})

it.each([[94.76, 14.6], [94.75, 5]])('rejects a contact that puts the body in the rock at (%s, %s)', (x, y) => {
  const poses = [[7200, 93, 14.93, -.79, 100], [7333, 94.63, 14.46, -.8, 20]]
  const damage = readDamage(poses, cave, [{ t: 7258, kind: 'impact', hp: 20, pose: [x, y, -.794] }])
  // Use the same fallback as an older track without measured contacts.
  expect(damage.hits).toEqual(readDamage(poses.map(p => [...p]), cave).hits)
})

it('spaces starbursts and still cues through a rattling landing and bounds the scuffs', () => {
  const rattle = Array.from({ length: 80 }, (_, i): FlightEvent =>
    ({ t: 300 + i * 9, kind: 'impact', hp: 99 - i, pose: [46 + i * .1, 5.25, i] }))
  rattle.push({ t: 1100, kind: 'impact', hp: 2, pose: [52, 5.25, 0] }, { t: 1300, kind: 'impact', hp: 0, pose: [52, 5.25, 0] })
  const { hits } = readDamage(copy(), cave, rattle)
  const cues = hits.filter(h => h.cue)
  for (let i = 1; i < cues.length; i++) expect(cues[i]!.t - cues[i - 1]!.t).toBeGreaterThanOrEqual(420)
  expect(hits.filter(h => h.burst)).toHaveLength(1)
  expect(hits.filter(h => h.scuff !== undefined).length).toBeLessThanOrEqual(7)
})

const face = (p: Partial<PipPerformance>): PipPerformance =>
  ({ mood: 'sad', timeMs: 2200, ageMs: 0, animated: true, ended: true, intensity: 1, ...p })

it('follows the ending beat for the lead and rests where a seek lands', () => {
  expect(effectClock(2200, 900, face({ ended: false }))).toBe(900)
  expect(effectClock(2200, 2200, face({ mood: 'surprised', endingBeat: true, ageMs: 90 }))).toBe(2290)
  expect(effectClock(2200, 2200, face({}))).toBe(Infinity)
  expect(effectClock(2200, 2200, face({ endingBeat: true, animated: false }))).toBe(Infinity)
  expect(effectClock(2200, 2500)).toBe(2500)
})

it.each([
  ['a hit on the last tick', 2200, 'loss'], ['a hit 8 ms before the end', 2192, 'loss'],
  ['a hit 219 ms before the end', 1981, 'timeout'], ['a finish 8 ms after a hit', 2192, 'finish'],
  ['a gasp that is already over', 1980, 'timeout'], ['no hit at all', undefined, 'timeout'],
] as const)('runs the ending clock forward without a jump after %s', (_, hitAt, kind) => {
  const hp = kind === 'loss' ? 0 : 60
  const poses = [...copy().slice(0, 1), [2200, 57, 5.25, .4, hitAt ? hp : 100]]
  const leadEvents: FlightEvent[] = hitAt ? [{ t: hitAt, kind: 'impact', hp, pose: [57, 5.25, .4] }] : []
  leadEvents.push({ t: 2200, kind })
  const { end, endingMs, at } = flightTimeline({ ...cave, tracks: [poses], leadEvents })!
  expect(endingMs).toBeGreaterThanOrEqual(600)
  for (let age = 0; age < endingMs; age++) expect(effectClock(end, end, at(end, true, age))).toBe(end + age)
  expect(effectClock(end, end, at(end, true, endingMs))).toBe(Infinity)
  expect(effectClock(end, end, at(end, true))).toBe(Infinity)
})

function recorder() {
  const log: string[] = []
  const store: Record<string, unknown> = { globalAlpha: 1 }
  const ctx = new Proxy(store, {
    get: (_, key: string) => key in store ? store[key] : (...args: number[]) => {
      for (const n of args) if (typeof n === 'number') expect(n).not.toBeNaN()
      log.push(`${key} ${args.join()}`)
    },
    set(_, key: string, value) {
      log.push(`${key}=${value}`)
      store[key] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, log }
}

const poofInk = '#b9a4ea'
const kept: NonNullable<Parameters<typeof damageEffects>[0]> = []
const effects = damageEffects(kept)
const camera = makeCamera(fitCave(968, 557, cave))
function draw(flights: ReturnType<typeof readDamage>[], ms: number, moving = true, performance?: PipPerformance, secondaryTimeMs?: number) {
  const { ctx, log } = recorder()
  effects.begin(ms, moving, flights.length, secondaryTimeMs)
  flights.forEach((damage, i) => effects.add(damage, i ? undefined : performance))
  effects.behind(ctx, camera.view, 12)
  effects.around(ctx, camera.view, 12, { ...emptyPose(), index: 0, x: 50, y: 8 })
  effects.scuffs(ctx, 300, 200, 12, .3)
  return log
}

it.each([0, 50])('finishes a second crash %i ms before the last pose without moving the lead', gap => {
  const ms = 2200 + gap
  const lead = readDamage([[0, 40, 8, 0, 100], [ms, 42, 8, 0, 100]], cave)
  const flights = [lead, readDamage(copy(), cave)]
  const at = (clock: number) => draw(flights, ms, true, face({ timeMs: ms }), clock)
  const burst = at(ms)
  expect(String(burst)).toContain('#ff7a4a')
  expect(at(ms + 120)).not.toEqual(burst)
  const settled = at(2200 + 600)
  expect(String(settled)).not.toContain('#ff7a4a')
  expect(String(settled)).toContain(poofInk)
  expect(at(Infinity)).toEqual(settled)
  expect(draw(flights, ms, false, face({ timeMs: ms }), Infinity)).toEqual(settled)
  expect(at(ms)).toEqual(burst)
})

it('holds a pilot who is still flying when the replay ends, and lets that smoke clear without a crash', () => {
  const lead = readDamage([[0, 40, 8, 0, 100], [1700, 42, 8, 0, 100]], cave)
  // Low on HP at 1700 ms, and lost only at 2200 ms.
  const other = readDamage(copy(), cave)
  const smoke = (log: string[]) => log.filter(line => line.startsWith('arc '))
  const at = (clock: number) => draw([lead, other], 1700, true, face({ timeMs: 1700 }), clock)
  const held = at(1700)
  expect(smoke(held).length).toBeGreaterThan(0)
  expect(held).toEqual(draw([lead, other], 1700))
  // Every cloud was already there when the pilot stopped. None appears further along the flight.
  expect(smoke(at(1900)).length).toBeGreaterThan(0)
  expect(smoke(at(1900)).length).toBeLessThanOrEqual(smoke(held).length)
  expect(smoke(at(2299)).length).toBeLessThanOrEqual(smoke(held).length)
  for (const clock of [2300, 2800, Infinity]) {
    expect(smoke(at(clock))).toEqual([])
    expect(String(at(clock))).not.toContain(poofInk)
  }
})

it('draws nothing before the first hit and repeats every moment exactly after seeking', () => {
  const lead = readDamage(copy(), cave, events()), other = readDamage(copy(), cave)
  expect(draw([lead, other], 299)).toEqual([])
  const times = [300, 330, 420, 1100, 1180, 1900]
  const played = times.map(ms => draw([lead, other], ms))
  for (const log of played) expect(log.length).toBeGreaterThan(0)
  expect(new Set(played.map(String)).size).toBe(times.length)
  for (const i of [4, 0, 5, 2, 1, 3]) expect(draw([lead, other], times[i]!)).toEqual(played[i])
  expect(draw([lead, other], 299)).toEqual([])
})

it('saves the poof for zero HP after the gasp and never for a timeout, finish or landing', () => {
  const lead = readDamage(copy(), cave, events())
  const beat = (p: Partial<PipPerformance>) => String(draw([lead], 2200, true, face({ endingBeat: true, ...p })))
  expect(String(draw([lead], 2199, true, face({ ended: false })))).not.toContain(poofInk)
  expect(beat({ mood: 'surprised', ageMs: 219 })).not.toContain(poofInk)
  const seek = draw([lead], 2200, true, face({}))
  expect(String(seek)).toContain(poofInk)
  expect(draw([lead], 2900, true, face({}))).toEqual(seek)
  for (const kind of ['finish', 'timeout'] as const) {
    const alive = copy().slice(0, 6)
    const damage = readDamage(alive, cave, [...events().slice(0, 2), { t: 2000, kind }])
    for (const ms of [2000, 2300, 9000]) expect(String(draw([damage], ms))).not.toContain(poofInk)
  }
  const gentle = readDamage([[0, 40, 8, 0, 100], [900, 42, 5.25, 0, 100]], cave, [{ t: 900, kind: 'timeout' }])
  expect(draw([gentle], 900)).toEqual([])
})

it('starts the poof when the gasp of a hit just before the end is over', () => {
  const poses = copy()
  poses.at(-1)![0] = 2208
  const leadEvents = events()
  leadEvents.at(-1)!.t = 2208 // The fatal hit stays at 2200.
  const { end, at } = flightTimeline({ ...cave, tracks: [poses], leadEvents })!
  const lead = readDamage(poses, cave, leadEvents)
  const ending = (age: number) => {
    const performance = at(end, true, age)
    return [performance.mood, String(draw([lead], end, true, performance)).includes(poofInk)]
  }
  for (const age of [211, 212, 0, 211]) expect(ending(age)).toEqual(age < 212 ? ['surprised', false] : ['sad', true])
})

// Everything drawn behind the pilot, as the bounds of each point or circle.
function reach(damage: ReturnType<typeof readDamage>, ms: number, moving: boolean, view: ReturnType<typeof fitCave>, part: 'behind' | 'around' = 'behind') {
  const { ctx, log } = recorder()
  const effects = damageEffects(), radius = flightRadius(view)
  effects.begin(ms, moving, 1)
  effects.add(damage)
  if (part === 'behind') effects.behind(ctx, view, radius)
  else effects.around(ctx, view, radius, { ...emptyPose(), index: 0, x: damage.x, y: damage.y })
  const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity, corners: [] as number[] }
  for (const entry of log) {
    const [name, args] = entry.split(' ')
    if (name !== 'arc' && name !== 'moveTo' && name !== 'lineTo') continue
    const [x, y, arc] = args!.split(',').map(Number), r = name === 'arc' ? arc! : 0
    if (name === 'lineTo') box.corners.push(x!)
    box.left = Math.min(box.left, x! - r)
    box.right = Math.max(box.right, x! + r)
    box.top = Math.min(box.top, y! - r)
    box.bottom = Math.max(box.bottom, y! + r)
  }
  return box
}

const route: Sample = { ...cave, length: 128, screenWidth: 64, gate: 64, finish: 123, floor: [[0, 4], [128, 4]], roof: [[0, 35], [128, 35]] }

it.each([
  ['left wall', 1.25, 20], ['right wall', 126.75, 20], ['floor', 64, 5.25], ['roof', 64, 33.75],
  ['corner', 126.75, 5.25],
] as const)('keeps the whole burst and poof in the picture on the %s', (place, x, y) => {
  const crash = readDamage([[0, 64, 20, 0, 100], [1000, x, y, 0, 0]], route,
    [{ t: 1000, kind: 'impact', hp: 0, pose: [x, y, 0] }, { t: 1000, kind: 'loss' }])
  for (const [width, height] of [[848, 489], [1280, 800], [640, 360], [360, 270]] as const) {
    const { focus, view } = makeCamera(fitCave(width, height, route))
    for (const follow of [false, true]) {
      focus({ ...emptyPose(), index: 0, x, y }, follow)
      const pilot = view.x(x), radius = flightRadius(view)
      for (const age of [0, 60, 120, 210, 300, 450, 600]) {
        for (const moving of [true, false]) {
          const box = reach(crash, 1000 + age, moving, view)
          expect(box.left).toBeGreaterThanOrEqual(.99)
          expect(box.right).toBeLessThanOrEqual(width - .99)
          expect(box.top).toBeGreaterThanOrEqual(0)
          expect(box.bottom).toBeLessThanOrEqual(height)
          // No spike is squared off against the wall.
          expect(box.corners.some((u, i) => i && Math.abs(u - box.corners[i - 1]!) < 1e-6)).toBe(false)
          // It still surrounds the pilot on every side that has room.
          if (place !== 'left wall') expect(box.left).toBeLessThan(pilot - 1.2 * radius)
          if (x < 100) expect(box.right).toBeGreaterThan(pilot + 1.2 * radius)
        }
      }
    }
  }
})

it('keeps the still smoke cue inside the cave at both end walls', () => {
  const { focus, view } = makeCamera(fitCave(848, 489, route))
  for (const x of [1.25, 126.75]) {
    const damage = readDamage([[0, 64, 20, 0, 100], [1000, x, 20, 0, 20], [2000, x, 20, 0, 20]], route)
    for (const follow of [false, true]) {
      focus({ ...emptyPose(), index: 0, x, y: 20 }, follow)
      const { left, right } = reach(damage, 1500, false, view, 'around')
      expect(left).toBeGreaterThanOrEqual(0)
      expect(right).toBeLessThanOrEqual(848)
    }
  }
})

it('holds one still picture without motion and keeps the lasting marks', () => {
  const lead = readDamage(copy(), cave, events())
  const still = draw([lead], 1100, false)
  expect(still.length).toBeGreaterThan(0)
  expect(draw([lead], 1300, false)).toEqual(still)
  expect(String(draw([lead], 1800, false))).not.toEqual(String(still))
  expect(String(draw([lead], 2200, false, face({ animated: false, endingBeat: true })))).toContain(poofInk)
})

it('lets smoke follow the body through a contact between samples', () => {
  // The verified end-wall hit: 80 HP lost at 7258, with samples 7200 and 7333.
  const hall = { ...cave, length: 128, floor: [[0, 4], [128, 4]], roof: [[0, 35], [128, 35]] }
  const poses = [[7067, 122.4, 15.2, 0, 100], [7200, 124.898, 14.9, 0, 100], [7333, 126.6, 14.46, .1, 20], [8000, 126, 10, .2, 20]]
  const damage = readDamage(poses, hall, [{ t: 7258, kind: 'impact', hp: 20, pose: [126.75, 14.53047, .05] }])
  expect(damage.hits[0]).toMatchObject({ x: 128, nx: -1, burst: true })
  expect(damage.hits[0]!.grooves).toBeUndefined()
  const at = (t: number) => {
    const body = emptyPose()
    bodyAt(body, damage, t)
    return body
  }
  expect(at(7258)).toMatchObject({ x: 126.75, y: 14.53047, angle: .05 })
  expect(at(7280).x).toBeCloseTo(126.706) // 22 of the 75 ms back towards the next sample.
  expect(at(7333).x).toBe(126.6)
  expect(at(7280)).toEqual(at(7280))
  // 7280 is the first puff. A pilot who stays at x = 50 gives the same puff
  // the same small offset, so only the two bodies may set them apart.
  const still = readDamage([[0, 50, 20, 0, 100], [7258, 50, 20, 0, 20], [8000, 50, 20, 0, 20]], hall)
  const [puff, reference] = [damage, still].map(flight => {
    const circles = draw([flight], 7280).filter(line => line.startsWith('arc') && line.endsWith(String(Math.PI * 2)))
    expect(circles).toHaveLength(2) // One cloud and its highlight.
    return Number(circles[0]!.split(/[ ,]/)[1])
  })
  const { view } = camera
  expect(puff! - reference!).toBeCloseTo(view.x(at(7280).x) - view.x(50))
})

it('lets go of hidden pilots when a group shrinks and draws like a fresh stage', () => {
  const group = Array.from({ length: 5 }, (_, i) => readDamage(copy(), cave, i ? undefined : events()))
  const alone = draw(group.slice(0, 1), 1180)
  draw(group, 1180)
  expect(kept).toHaveLength(5)
  expect(draw(group.slice(0, 1), 1180)).toEqual(alone)
  expect(kept.map(f => f.damage)).toEqual([group[0]])
  effects.begin(0, true, 0)
  expect(kept).toHaveLength(0)
})

it('keeps the worst frame of 64 crashing pilots bounded', () => {
  const crowd = Array.from({ length: 64 }, (_, i) => readDamage(copy(), cave, i ? undefined : events()))
  for (const ms of [1200, 2200, 2400]) expect(draw(crowd, ms).length).toBeLessThan(12000)
})

// A drop and a climb between two doors, an island whose ring starts halfway
// up its left face.
const level: LevelView = {
  layout: 5, size: [128, 96], start: [5, 21.25], timeLimitMs: 12000,
  rings: [
    [[0, 20], [40, 20], [40, 8], [90, 8], [90, 60], [128, 60], [128, 70], [50, 70], [50, 30], [0, 30]],
    [[64, 40], [64, 44], [72, 44], [72, 36], [64, 36]],
  ],
  rooms: [], gates: [], hazards: [],
}
const chamber: Sample = { generation: 1, level, tracks: [] }
type Spot = readonly [x: number, y: number]

it('ignores a contact inside an island', () => {
  const poses = [[0, 80, 20, 0, 100], [1000, 80, 20, 0, 80]]
  const damage = readDamage(poses, chamber, [{ t: 250, kind: 'impact', hp: 80, pose: [68, 40, 0] }])
  expect(damage.hits).toEqual(readDamage(poses.map(p => [...p]), chamber).hits)
})

// One recorded hit at `t`, reached from `from` at the start. A fatal hit
// shares its tick with the last sample.
function struck(pose: Spot, from: Spot, t = 100, hp = 80) {
  return readDamage([[0, ...from, 0, 100], [hp ? t + 50 : t, ...pose, 0, hp]], chamber, [{ t, kind: 'impact', hp, pose: [...pose, 0] }])
}

const faces = [
  ['a wall on the right', [90, 30], [-1, 0]], ['a wall on the left', [50, 50], [1, 0]],
  ['the floor', [60, 8], [0, 1]], ['the roof', [60, 70], [0, -1]],
  ['the left of an island', [64, 40.3], [-1, 0]], ['the right of an island', [72, 40], [1, 0]],
  ['the top of an island', [68, 44], [0, 1]], ['the bottom of an island', [68, 36], [0, -1]],
] as const

it.each(faces)('marks %s in the direction of the slide, both ways', (_, [x, y], [nx, ny]) => {
  for (const way of [1, -1]) {
    const dx = way * ny, dy = -way * nx // The direction of travel along the face.
    const pose = [x + 1.25 * nx, y + 1.25 * ny] as const
    const hit = struck(pose, [pose[0] - 2 * dx + .5 * nx, pose[1] - 2 * dy + .5 * ny]).hits[0]!
    for (const [value, expected] of [[hit.x, x], [hit.y, y], [hit.nx, nx], [hit.ny, ny], [hit.drift, way * .02]]) {
      expect(value).toBeCloseTo(expected!)
    }
    expect(hit.slide * way).toBeGreaterThan(.9)
    const lean = hit.grooves!.map(line => {
      for (let k = 0; k < line.length; k += 2) expect((line[k]! - x) * nx + (line[k + 1]! - y) * ny).toBeCloseTo(0)
      return ((line[0]! + line.at(-2)!) / 2 - x) * dx + ((line[1]! + line.at(-1)!) / 2 - y) * dy
    })
    expect(lean[0]).toBeCloseTo(0)
    expect(lean[1]).toBeGreaterThan(.1)
    expect(lean[2]).toBeGreaterThan(lean[1]!)
  }
})

it('carries a groove across the first point of a ring but never around a square corner', () => {
  const [longest] = struck([62.75, 40.3], [62.25, 38.3]).hits[0]!.grooves!
  const heights = longest!.filter((_, k) => k % 2)
  expect(Math.min(...heights)).toBeLessThan(39)
  expect(Math.max(...heights)).toBeGreaterThan(41.6)

  // 1.3 units from an upright wall she never touched.
  const [corner] = struck([88.7, 9.25], [86.7, 9.75]).hits[0]!.grooves!
  expect(corner!.at(-2)).toBeCloseTo(90)
  for (let k = 1; k < corner!.length; k += 2) expect(corner![k]).toBeCloseTo(8)

  // Struck on the very corner of the island, both faces are marked.
  const hit = struck([72.75, 45], [74, 47]).hits[0]!
  expect([hit.x, hit.y, hit.nx, hit.ny].map(n => +n.toFixed(6))).toEqual([72, 44, .6, .8])
  expect(hit.grooves![0]![0]).toBeLessThan(71.5)
  expect(hit.grooves![0]!.at(-1)).toBeLessThan(43.5)
})

it('draws nothing for a harmless touch in a chamber and claims no surface without a recorded contact', () => {
  const resting = [[0, 88.75, 30, 0, 100], [100, 88.75, 29, 0, 100], [200, 79.25, 20, 0, 100]]
  const harmless = readDamage(resting, chamber, [{ t: 150, kind: 'checkpoint' }, { t: 200, kind: 'finish' }])
  expect(harmless.hits).toEqual([])
  for (const ms of [0, 100, 250, 900]) expect(draw([harmless], ms)).toEqual([])
  const { hits } = readDamage([[0, 80, 20, 0, 100], [250, 79.25, 20, 0, 80]], chamber)
  expect(hits).toHaveLength(1)
  expect(hits[0]).toMatchObject({ t: 250, x: 79.25, y: 20, nx: 0, ny: 0, slide: 0 })
  expect(hits[0]!.grooves).toBeUndefined()
})

it('starts chamber smoke where the body is between two measured contacts, forwards and backwards', () => {
  const track = [[200, 81, 20, 0, 100], [350, 83, 20, .1, 40], [500, 84, 21, .1, 40]]
  const damage = readDamage(track, chamber, [
    { t: 250, kind: 'impact', hp: 60, pose: [79.25, 20, .2] }, { t: 258, kind: 'progress' },
    { t: 300, kind: 'impact', hp: 40, pose: [82, 20, .3] },
  ])
  const body = emptyPose()
  for (const [t, x] of [[225, 80.125], [250, 79.25], [280, 80.9], [300, 82], [325, 82.5], [350, 83], [280, 80.9], [225, 80.125]] as const) {
    bodyAt(body, damage, t)
    expect(body.x).toBeCloseTo(x)
    expect(body.y).toBe(20)
  }
})

const placed = (x: number, y: number) => ({ ...emptyPose(), index: 0, x, y })

it('throws the sparks of a scrape up or down an upright wall', () => {
  const { focus, view } = makeCamera(fitCave(968, 557, chamber))
  for (const way of [1, -1]) {
    const damage = struck([88.75, 30], [88.25, 30 - 2 * way], 100, 92)
    focus(placed(88.75, 30))
    const { ctx, log } = recorder()
    const effects = damageEffects()
    effects.begin(160, true, 1)
    effects.add(damage)
    effects.around(ctx, view, flightRadius(view), placed(88.75, 30))
    const heads = log.filter(line => line.startsWith('lineTo')).map(line => line.split(/[ ,]/).slice(1).map(Number))
    expect(heads.length).toBeGreaterThan(4)
    for (const [x, y] of heads) {
      expect(x).toBeLessThan(view.x(90))
      expect(way * (view.y(30) - y!)).toBeGreaterThan(0)
    }
  }
})

it.each([
  ...faces.map(([name, [x, y], [nx, ny]]) => [name, x + 1.25 * nx, y + 1.25 * ny] as const), ['left end', 1.25, 25], ['right end', 126.75, 65],
] as const)('keeps a chamber burst and poof whole at the %s, moving or still, and the same after a seek', (_, x, y) => {
  const crash = struck([x, y], [x, y + .5], 1000, 0)
  for (const [width, height] of [[848, 489], [1280, 800], [360, 270]] as const) {
    const { focus, view } = makeCamera(fitCave(width, height, chamber))
    for (const follow of [false, true]) {
      focus(placed(x, y), follow)
      for (const moving of [true, false]) {
        const played = [0, 120, 300, 600].map(age => reach(crash, 1000 + age, moving, view))
        for (const box of played) {
          expect(box.left).toBeGreaterThanOrEqual(.99)
          expect(box.right).toBeLessThanOrEqual(width - .99)
          expect(box.top).toBeGreaterThanOrEqual(0)
          expect(box.bottom).toBeLessThanOrEqual(height)
        }
        expect(reach(crash, 1120, moving, view)).toEqual(played[1])
      }
    }
  }
})

it('shows the still smoke cue on the open side of an upright wall', () => {
  const { focus, view } = makeCamera(fitCave(848, 489, chamber))
  for (const [x, y, right] of [[51.25, 50, true], [88.75, 30, false], [73.25, 40, true], [62.75, 40, false], [80, 40, false]] as const) {
    const damage = readDamage([[0, 80, 40, 0, 100], [1000, x, y, 0, 20], [2000, x, y, 0, 20]], chamber)
    focus(placed(x, y))
    const box = reach(damage, 1500, false, view, 'around')
    if (right) expect(box.left).toBeGreaterThan(view.x(x))
    else expect(box.right).toBeLessThan(view.x(x))
  }
})
