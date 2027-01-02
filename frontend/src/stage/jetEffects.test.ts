import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Frame, Jets, Sample } from '../types'
import { flightRadius } from './hitbox'
import { hasPuffs, jetEffects, nozzles, puffCrowd, type JetRole } from './jetEffects'
import { blend, hasJets, readJets } from './jets'
import { emptyPose, fitCave, makeCamera, readPose } from './replay'

const cave: Sample = {
  generation: 1, length: 96, height: 44, gate: 78, finish: 88,
  floor: [[0, 4], [96, 4]], roof: [[0, 35], [96, 35]], tracks: [],
}
const { view } = makeCamera(fitCave(968, 557, cave))
const jetNames = ['up', 'down', 'left', 'right'] as const

/** A pilot in a group, sampled every 100 ms, drifting right and leaning. */
const group = (powers: number[][]) => powers.map((jets, i) => [i * 100, 40 + i * .4, 20, -.02 * i, 100, ...jets])
const frames = (powers: number[][]) => powers.map((jets, i): Frame =>
  ({ t: i * 100, x: 40 + i * .4, y: 20, a: -.02 * i, hp: 100, memory: [], rays: [], jets: jets.map(n => n / 100) as Jets }))
const steady = (jets: number[]) => Array.from({ length: 12 }, () => jets)
const only = (jet: number, power: number) => [0, 1, 2, 3].map(i => i === jet ? power : 0)

interface Picture { alpha: number, row: number, kind: 'cone' | 'hot' | 'wisp' | 'flare', x: number, y: number, w: number, h: number }
let log: string[] = []

function context(pictures: Picture[] = []) {
  const store: Record<string, unknown> = { globalAlpha: 1, globalCompositeOperation: 'source-over' }
  const saved: Record<string, unknown>[] = []
  return new Proxy(store, {
    get(_, key: string) {
      if (key in store) return store[key]
      if (key.startsWith('create')) return () => ({ addColorStop() {} })
      return (...args: number[]) => {
        for (const n of args) if (typeof n === 'number') expect(n).not.toBeNaN()
        log.push(`${key} ${args.join()}`)
        if (key === 'save') saved.push({ ...store })
        if (key === 'restore') Object.assign(store, saved.pop())
        if (key !== 'drawImage') return
        expect(store.globalCompositeOperation).toBe('destination-over')
        const [, sx, sy, , , x, y, w, h] = args as [number, number, number, number, number, number, number, number, number]
        pictures.push({ alpha: store.globalAlpha as number, row: Math.floor(sy / 192),
          kind: sx < 320 ? 'cone' : sx < 640 ? 'hot' : sy % 192 ? 'flare' : 'wisp', x: x + w / 2, y: y + h / 2, w, h })
      }
    },
    set(_, key: string, value) {
      store[key] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
}

beforeEach(() => {
  log = []
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context() }) })
})
afterEach(() => vi.unstubAllGlobals())

const radius = flightRadius(view)
type Track = number[][] | Frame[]

function draw(track: Track, ms: number, { role = 'latest' as JetRole, moving = true, size = radius, opacity = 1 } = {}) {
  const pictures: Picture[] = [], ctx = context(pictures)
  const effects = jetEffects(), pose = emptyPose()
  readPose(pose, track, ms, true)
  effects.begin(ctx, view, size, cave, ms, moving)
  effects.add(track, pose, role, opacity)
  effects.end()
  expect(ctx.globalCompositeOperation).toBe('source-over')
  const body = { x: view.x(pose.x), y: view.y(pose.y) }
  return Object.assign(pictures, { body, cones: pictures.filter(p => p.kind === 'cone'), wisps: pictures.filter(p => p.kind === 'wisp') })
}

it('reads the applied power of both formats, blended only between close samples', () => {
  const powers = [[0, 0, 0, 0], [100, 0, 0, 20], [0, 100, 20, 0]]
  const out = [9, 9, 9, 9]
  for (const track of [group(powers), frames(powers)]) {
    expect(hasJets(track)).toBe(true)
    const at = (ms: number, smooth = true) => {
      const on = readJets(out, track, ms, smooth)
      return [on, ...out.map(n => +n.toFixed(6))]
    }
    expect(at(0)).toEqual([false, 0, 0, 0, 0])
    expect(at(50)).toEqual([true, .5, 0, 0, .1])
    expect(at(50, false)).toEqual([false, 0, 0, 0, 0])
    expect(at(100)).toEqual([true, 1, 0, 0, .2])
    expect(at(150)).toEqual([false, 0, 0, 0, 0])
    expect(at(175)).toEqual([true, 0, .5, .1, 0])
    for (const ms of [-1, 200, 5000]) expect(at(ms)).toEqual([false, 0, 0, 0, 0])
  }
  const sparse = group(powers).map(([t, ...rest]) => [t! * 3, ...rest])
  readJets(out, sparse, 450, true)
  expect(out[0]).toBe(1)
})

it('never blends past a sample when two of them share a moment or run backwards', () => {
  const out = [0, 0, 0, 0]
  for (const make of [group, frames]) {
    const [first, second, last] = [[20, 0, 0, 0], [80, 0, 0, 0], [40, 0, 0, 0]]
    const track = make([first!, second!, last!]), times = (a: number, b: number, c: number) => {
      [a, b, c].forEach((t, i) => {
        const p = track[i]!
        if (Array.isArray(p)) p[0] = t
        else p.t = t
      })
      return track
    }
    for (const [a, b, c, ms] of [[0, 0, 100, 0], [0, 100, 100, 100], [100, 50, 200, 120], [0, 200, 100, 150]] as const) {
      readJets(out, times(a, b, c), ms, true)
      expect(out.every(n => n >= 0 && n <= .8), `${a} ${b} ${c} at ${ms}: ${out}`).toBe(true)
    }
  }
})

it('blends only between samples in order and close together', () => {
  for (const [from, next, ms, share] of [
    [0, 100, 25, .25], [0, 200, 200, 1], [0, 201, 100, 0], [100, 100, 100, 0], [100, 50, 75, 0], [100, 200, 50, 0], [100, 200, 250, 1],
  ] as const) expect(blend(from, next, ms), `${from} ${next} at ${ms}`).toBe(share)
})

it('plays a recording without puffs when it is older or holds one bad value', () => {
  const tracks: Track[] = [[], group(steady([50, 0, 0, 0])).map(p => p.slice(0, 5)), frames(steady([50, 0, 0, 0])).map(({ jets: _, ...p }) => p)]
  for (const bad of [-1, 101, 33.5, NaN, null, '40', undefined]) {
    const track = group(steady([50, 0, 0, 0]))
    ;(track[7] as unknown[])[6] = bad
    tracks.push(track)
  }
  for (const count of [8, 10]) {
    const track = group(steady([50, 0, 0, 0]))
    track[3] = Array.from({ length: count }, (_, i) => track[3]![i] ?? 0)
    tracks.push(track)
  }
  for (const missing of [null, undefined]) for (const make of [group, frames]) {
    const track = make(steady([50, 0, 0, 0]))
    ;(track as unknown[])[7] = missing
    tracks.push(track)
  }
  for (const bad of [[.5, 0, 0], [.5, 0, 0, 0, 0], [.5, 0, 0, 1.01], [.5, 0, -.1, 0], [.5, NaN, 0, 0], [.5, '0', 0, 0], .5, null]) {
    const track = frames(steady([50, 0, 0, 0]))
    ;(track[7] as unknown as Record<string, unknown>).jets = bad
    tracks.push(track)
  }
  for (const track of tracks) {
    expect(hasJets(track)).toBe(false)
    expect(draw(track, 500)).toHaveLength(0)
  }
})

it.each(jetNames.map((name, jet) => ({ name, jet })))('blows opposite to the push of the $name jet, longer, wider and brighter with its power', ({ name, jet }) => {
  const push = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[name]
  for (const make of [group, frames]) {
    for (const moving of [true, false]) {
      let last = { length: 0, width: 0, alpha: 0 }
      for (const power of [20, 50, 100]) {
        const { cones, body, wisps } = draw(make(steady(only(jet, power))), 510, { moving })
        expect(cones).toHaveLength(1)
        const [{ x, y, w, h, alpha }] = cones as [Picture]
        const length = push[0] ? w : h, width = push[0] ? h : w
        // Straight out of the nozzle on the far side, starting at the lip.
        const along = -push[0]! * (x - body.x) - push[1]! * (y - body.y)
        const across = push[1]! * (x - body.x) + push[0]! * (y - body.y)
        expect(across).toBeCloseTo(0)
        expect(along - length * 104 / 128 / 2).toBeCloseTo(radius * .94)
        expect(length).toBeGreaterThan(1.5 * last.length)
        expect(width).toBeGreaterThan(1.3 * last.width)
        expect(alpha).toBeGreaterThan(last.alpha)
        last = { length, width, alpha }
        for (const wisp of wisps) expect(-push[0]! * (wisp.x - body.x) - push[1]! * (wisp.y - body.y)).toBeGreaterThan(radius)
        expect(wisps.length > 0).toBe(moving)
      }
    }
  }
})

it('shows the weakest push that a group can record as a small, faint puff', () => {
  for (const make of [group, frames]) {
    for (const moving of [true, false]) {
      const [weak, clear] = [1, 20].map(power => {
        const { cones } = draw(make(steady(only(3, power))), 500, { moving })
        expect(cones).toHaveLength(1)
        return cones[0]!
      })
      expect(weak!.alpha).toBeGreaterThan(.25)
      expect(weak!.alpha).toBeLessThan(.5 * clear!.alpha)
      expect(weak!.w).toBeLessThan(.7 * clear!.w)
    }
  }
})

it('draws nothing at zero, before the flight and from its last sample', () => {
  for (const make of [group, frames]) {
    for (const moving of [true, false]) {
      expect(draw(make(steady([0, 0, 0, 0])), 500, { moving })).toHaveLength(0)
      const full = make(steady([100, 0, 100, 0]))
      expect(draw(full, 1099, { moving }).length).toBeGreaterThan(0)
      for (const ms of [-1, 1100, 1101, 9000]) expect(draw(full, ms, { moving })).toHaveLength(0)
    }
  }
})

it('starts at once, then thins out and clears after the power drops', () => {
  const burst = frames([[0, 0, 0, 0], [0, 0, 0, 0], [100, 0, 0, 0], [100, 0, 0, 0], [0, 0, 0, 0], ...steady([0, 0, 0, 0])])
  expect(draw(burst, 100)).toHaveLength(0)
  expect(draw(burst, 115).cones).toHaveLength(1)
  const after = [400, 500, 600].map(ms => draw(burst, ms))
  for (const picture of after) expect(picture.cones).toHaveLength(0)
  const glow = after.map(({ wisps }) => wisps.reduce((sum, p) => sum + p.alpha, 0))
  expect(glow[0]).toBeGreaterThan(glow[1]!)
  expect(glow[1]).toBeGreaterThan(glow[2]!)
  expect(draw(burst, 700)).toHaveLength(0)
  // Without motion the flame goes out with the power itself.
  expect(draw(burst, 400, { moving: false })).toHaveLength(0)
})

it('repeats every moment exactly, in any order', () => {
  const track = frames(Array.from({ length: 12 }, (_, i) => [90 - i * 5, i * 8, 30, i % 2 ? 80 : 10]))
  const times = [40, 233, 234, 500, 777, 1050]
  const played = times.map(ms => [...draw(track, ms)])
  expect(new Set(played.map(p => JSON.stringify(p))).size).toBe(times.length)
  for (const i of [4, 0, 5, 2, 1, 3]) expect([...draw(track, times[i]!)]).toEqual(played[i])
})

it('keeps a steady flame without motion, and level nozzles however she leans', () => {
  const track = group(steady([0, 50, 0, 100])).map(p => [p[0]!, 40, ...p.slice(2)])
  const still = draw(track, 300, { moving: false })
  expect(still.filter(p => p.kind === 'wisp')).toHaveLength(0)
  expect(still.cones).toHaveLength(2)
  for (const ms of [301, 350, 399, 420, 666]) expect([...draw(track, ms, { moving: false })]).toEqual([...still])
  const upright = track.map(p => [...p.slice(0, 3), 0, ...p.slice(4)])
  expect([...draw(upright, 500)]).toEqual([...draw(track, 500)])
})

it('gives the dashed pilot its own shape and the others one plain puff for each jet', () => {
  const track = group(steady([60, 0, 60, 0]))
  const rows = (role: JetRole) => new Set(draw(track, 510, { role }).map(p => p.row))
  expect([rows('latest'), rows('early'), rows('other')]).toEqual([new Set([0]), new Set([1]), new Set([2])])
  const other = draw(track, 510, { role: 'other', opacity: .5 })
  expect(other).toHaveLength(2)
  expect(other.cones).toHaveLength(2)
  for (const p of other) expect(p.alpha).toBeLessThan(.5)
})

it('stays visible in the smallest views and skips pilots outside the picture', () => {
  const track = group(steady([100, 0, 0, 0]))
  const [{ h }] = draw(track, 500, { size: 2, moving: false }).cones as [Picture]
  expect(h).toBeGreaterThan(12)
  const away = track.map(([t, , ...rest]) => [t!, 400, ...rest])
  expect(draw(away, 500)).toHaveLength(0)
})

it('bounds the work of a full group and paints its one sheet of pictures once', () => {
  const create = vi.fn(() => ({ getContext: () => context() }))
  vi.stubGlobal('document', { createElement: create })
  const pictures: Picture[] = [], ctx = context(pictures)
  const effects = jetEffects(), pose = emptyPose()
  const tracks = Array.from({ length: 64 }, () => group(steady([100, 0, 100, 0])))
  for (const ms of [500, 520, 480]) {
    pictures.length = 0
    effects.begin(ctx, view, radius, cave, ms, true)
    tracks.forEach((track, i) => {
      readPose(pose, track, ms, true)
      effects.add(track, pose, i ? 'other' : 'latest')
    })
    effects.end()
    expect(pictures.length).toBeLessThan(63 * 4 + 60)
  }
  expect(create).toHaveBeenCalledOnce()
})

it('gives puffs to everyone in a group of 128 and to exactly 128 in any larger one, evenly', () => {
  for (let count = 1; count <= 1024; count++) {
    const chosen = Array.from({ length: count }, (_, i) => i).filter(i => hasPuffs(i, count))
    expect(chosen).toHaveLength(Math.min(count, puffCrowd))
    expect(chosen[0]).toBe(0)
    if (count < 2 * puffCrowd) continue
    // The pilots behind the first one wear three colours in turn.
    const colours = [0, 1, 2].map(colour => chosen.filter(i => i && (i - 1) % 3 === colour).length)
    expect(Math.max(...colours) - Math.min(...colours)).toBeLessThanOrEqual(1)
    // Each eighth of the recording has about its share.
    for (let part = 0; part < 8; part++) {
      const share = chosen.filter(i => Math.floor(i * 8 / count) === part).length
      expect(Math.abs(share - puffCrowd / 8)).toBeLessThanOrEqual(3)
    }
  }
})

it.each([7, 20, 66])('roots all four nozzles under the shell at radius %i and meets the exhaust inside the hitbox', size => {
  nozzles(context(), 200, 100, size)
  expect(log).toContain(`transform ${size},0,0,${size},200,100`)
  expect(log.filter(line => line === `rotate ${Math.PI / 2}`)).toHaveLength(4)
  const points = log.filter(line => /^(move|line)To/.test(line)).map(line => line.split(' ')[1]!.split(',').map(Number))
  expect(points.filter(([x]) => x! < .4)).toHaveLength(8) // Both edges start inside the body.
  expect(points.filter(([x]) => x === .94)).toHaveLength(16) // Two rim corners and two light ends per jet.
  for (const [x, y] of points) expect(Math.hypot(x!, y!)).toBeLessThan(1)
})
