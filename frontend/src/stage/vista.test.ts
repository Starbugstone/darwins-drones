import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Hazard } from '../types'
import { landmarkOrder } from './vista'
import { hash, moods, sceneryFor, type Biome } from './vista/biomes'
import { stream } from './vista/brush'
import { plane } from './vista/planes'

const kinds = ['ice', 'magma', 'thorns'] as const
const seeds = Array.from({ length: 200 }, (_, i) => hash(`course ${i}`))

describe('scenery', () => {
  it('gives the same course the same place and light', () => {
    for (const seed of seeds) expect(sceneryFor([], seed)).toEqual(sceneryFor([], seed))
  })

  it('shows every calm place, in both lights, and none of the obstacle places', () => {
    const seen = seeds.map(seed => sceneryFor([], seed))
    const places = new Set<Biome>(seen.map(({ biome }) => biome))
    expect([...places].sort()).toEqual(['fossil', 'geode', 'glowcap', 'karst', 'mine'])
    for (const biome of places)
      expect(new Set(seen.filter(s => s.biome === biome).map(s => moods[biome].indexOf(s.mood)))).toEqual(new Set([0, 1]))
  })

  it('takes the place from an obstacle on the course', () => {
    for (const kind of kinds) for (const seed of seeds) expect(sceneryFor([{ kind }], seed).biome).toBe(kind)
    const mixed: Pick<Hazard, 'kind'>[] = [{ kind: 'ice' }, { kind: 'thorns' }]
    expect(new Set(seeds.map(seed => sceneryFor(mixed, seed).biome))).toEqual(new Set(['ice', 'thorns']))
  })
})

it.each(Object.keys(moods) as Biome[])('never repeats a %s landmark on a six-screen course', biome => {
  const openings = new Set<unknown>()
  for (const seed of seeds) {
    const order = landmarkOrder(biome, stream(seed))
    expect(new Set(order.slice(0, 6)).size).toBe(6)
    openings.add(order[0])
  }
  expect(openings.size).toBe(4)
})

describe('backdrop plane', () => {
  afterEach(() => vi.unstubAllGlobals())

  // A bitmap one row high. Each column remembers the plane column painted there.
  function bitmap() {
    let columns: (number | undefined)[] = [], offset = 0
    const canvas = {
      height: 0,
      get width() { return columns.length },
      set width(n: number) { columns = Array.from({ length: n }) },
      getContext: () => ctx,
    }
    const ctx = {
      resetTransform() { offset = 0 },
      setTransform(_a: number, _b: number, _c: number, _d: number, e: number) { offset = Math.round(e) },
      clearRect() { columns.fill(undefined) },
      drawImage(_source: unknown, dx: number) {
        const old = columns
        columns = old.map((_, i) => old[i - dx])
      },
      save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
    }
    return {
      canvas,
      paint(from: number, to: number, scale: number) {
        for (let i = Math.max(0, Math.round(from * scale) + offset); i < Math.min(columns.length, Math.round(to * scale) + offset); i++) columns[i] = i - offset
      },
      seen: () => columns,
    }
  }

  it.each([[968, 557, 1], [968, 557, 1.5], [390, 320, 1.5], [1400, 480, 1.25], [335, 270, .75]])('holds what the camera sees after any seek at %ix%i, density %d', (w, h, density) => {
    const width = w * 4.6, height = h * 1.6
    const map = bitmap()
    vi.stubGlobal('document', { createElement: () => map.canvas })
    let scale = density, fills = 0
    const layer = plane(w, width, height, density, (_ctx, from, to) => {
      fills++
      map.paint(from, to, scale)
    })
    scale = map.canvas.width / Math.min(width, w * 2)
    expect(map.canvas.width).toBeLessThanOrEqual(4096)
    expect(map.canvas.height).toBeLessThanOrEqual(4096)
    expect(map.canvas.width * map.canvas.height).toBeLessThan(5.1e6)

    const random = stream(w)
    const steady = Array.from({ length: 200 }, (_, i) => i / 199)
    for (const at of [...steady, ...steady.slice().reverse(), ...Array.from({ length: 100 }, random)]) {
      const left = at * (width - w)
      layer.cover(left, left + w)
      let drawn = 0
      layer.draw({ getTransform: () => ({ a: 1 }), drawImage: (_: unknown, x: number) => { drawn = x } } as never, left, 0, 1)
      const first = Math.ceil(-drawn * scale), last = Math.floor((w - drawn) * scale) - 1
      const columns = map.seen().slice(first, last)
      expect(columns).not.toContain(undefined)
      expect(columns.every((column, i) => column! - columns[0]! === i)).toBe(true)
      expect(Math.abs(columns[0]! / scale - left)).toBeLessThan(2 / scale)
    }
    // Steady travel refills in steps, not on every frame.
    expect(fills).toBeLessThan(150)
  })
})
