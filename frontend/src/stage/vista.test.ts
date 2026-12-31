import { afterEach, describe, expect, it, vi } from 'vitest'
import drawn from '../../../engine/experiment/src/game/rooms/drawn.json'
import { validLevelView } from '../rooms'
import type { Hazard, Sample } from '../types'
import { emptyPose, fitCave, makeCamera } from './replay'
import { depths, feather, landmarkOrder, makeVista, sectionsAt } from './vista'
import { hash, moods, sceneryFor, type Biome } from './vista/biomes'
import { pen, stream } from './vista/brush'
import { drape } from './vista/forms'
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

describe('with effects off', () => {
  afterEach(() => vi.unstubAllGlobals())

  const w = 968, h = 557, screens = 6
  const course: Sample = {
    generation: 1, length: screens * 64, screenWidth: 64, height: 44, timeLimitMs: 36000,
    checkpoints: Array.from({ length: screens - 1 }, (_, i) => ({ x: (i + 1) * 64, window: [16, 26] as [number, number] })),
    gate: 64, gateWindow: [16, 26], finish: screens * 64 - 5, finishWindow: [16, 26],
    floor: [[0, 4], [screens * 64, 4]], roof: [[0, 40], [screens * 64, 40]], tracks: [[[0, 5, 22, 0, 100]]],
  }

  // Swallows every drawing call. Only copies between canvases are kept.
  function surface() {
    const nothing: unknown = new Proxy(() => {}, {
      get: (_, key) => key === Symbol.toPrimitive ? () => 1 : nothing, apply: () => nothing, set: () => true,
    })
    const copies: { source: unknown, alpha: number, from: number, to: number }[] = []
    const canvas = { width: 0, height: 0, getContext: () => ctx }
    const own: Record<PropertyKey, unknown> = {
      canvas, globalAlpha: 1,
      drawImage(source: unknown, ...n: number[]) {
        const [x, width] = n.length === 8 ? [n[4]!, n[6]!] : [n[0]!, n[2]!]
        copies.push({ source, alpha: own.globalAlpha as number, from: x, to: x + width })
      },
    }
    const ctx = new Proxy(own, { get: (target, key) => key in target ? target[key] : nothing, set: (target, key, value) => { target[key] = value; return true } })
    return { canvas, ctx, copies }
  }

  it.each(['karst', 'ice'] as const)('uses every fold slot for %s drapes', biome => {
    const p = pen(surface().ctx as never, { biome, mood: moods[biome][0] }, 7)
    const fold = vi.spyOn(p, biome === 'ice' ? 'poly' : 'blob')
    for (const n of [3, 4, 6, 9]) {
      fold.mockClear()
      drape(p, biome, 100, 0, 21 * n, 90)
      const centres = fold.mock.calls.map(([, left, , right]) => (left + right) / 2).sort((a, b) => a - b)
      expect(centres).toHaveLength(n)
      centres.forEach((x, i) => expect(x).toBeCloseTo(100 + (i + .5 - n / 2) * 21))
    }
  })

  function scene() {
    const made: ReturnType<typeof surface>[] = []
    vi.stubGlobal('document', { createElement: () => { const next = surface(); made.push(next); return next.canvas } })
    vi.stubGlobal('Path2D', class {})
    const main = surface()
    main.canvas.width = w
    main.canvas.height = h
    const camera = makeCamera(fitCave(w, h, course))
    const draw = makeVista(main.ctx as never, camera, sceneryFor([], 7), 7, 1)
    const planes = made.length
    return {
      made, planes,
      show(x: number, follow = false, effects = false) {
        main.copies.length = 0
        camera.focus({ ...emptyPose(), index: 0, x, y: 22 }, follow)
        draw(effects, 0, { x: 0, y: 0 })
        return { copies: [...main.copies], left: camera.left, zoom: camera.zoom }
      },
    }
  }

  it.each([false, true])('never shows a landmark twice while paused anywhere, follow %s', follow => {
    const { show } = scene()
    let joins = 0
    for (let x = 5; x < screens * 64 - 5; x += .5) {
      const { copies, left, zoom } = show(x, follow)
      const [first, ...rest] = copies
      if (!first) continue
      expect(first.alpha).toBe(1)
      if (!rest.length) continue
      joins++
      expect(new Set(rest.map(copy => copy.source)).size).toBe(1)
      expect(rest[0]!.source).not.toBe(first.source)
      // The right of the join is covered to the edge, in one piece.
      rest.forEach((copy, i) => expect(copy.from).toBe(i ? rest[i - 1]!.to : copy.from))
      expect(rest[rest.length - 1]!.to).toBe(w)
      // The last strip that lets the first picture through ends the overlap.
      const through = rest.filter(copy => copy.alpha < 1)
      const overlap = through.length ? through[through.length - 1]!.to - through[0]!.from : 0
      for (const { drift, zoom: grow } of [depths.back, depths.near])
        expect(overlap).toBeLessThan(drift * w * (1 + (zoom - 1) * grow))
      // The soft edge sits on the checkpoint.
      const { join } = sectionsAt(left, zoom, w, screens)
      expect(Math.abs((rest[0]!.from + (through.length ? through[through.length - 1]!.to : rest[0]!.from)) / 2 - join!)).toBeLessThan(1.5)
    }
    expect(joins).toBeGreaterThan(100)
  })

  // Rock hides where a strip of scenery ends, but a cave of rooms is open at
  // every height. Follow the dark air of both nearer layers to the edges.
  it.each(drawn.map(view => [view.rooms.length, view] as const))('fills the whole cave of %i rooms with scenery', (_, level) => {
    if (!validLevelView(level)) throw new Error('The game would refuse this cave')
    vi.stubGlobal('document', { createElement: () => surface().canvas })
    vi.stubGlobal('Path2D', class {})
    for (const [w, h] of [[968, 557], [360, 420], [1900, 700]] as const) {
      const { canvas, ctx } = surface()
      Object.assign(canvas, { width: w, height: h })
      let at = { k: 1, x: 0, y: 0, mode: '' }
      const kept: typeof at[] = [], air: { left: number, right: number, top: number, bottom: number }[] = []
      Object.defineProperty(ctx, 'globalCompositeOperation', { set: (mode: string) => { at = { ...at, mode } } })
      Object.assign(ctx, {
        save() { kept.push(at) }, restore() { at = kept.pop()! },
        translate(x: number, y: number) { at = { ...at, x: at.x + x * at.k, y: at.y + y * at.k } },
        scale(k: number) { at = { ...at, k: at.k * k } },
        fillRect(x: number, y: number, width: number, height: number) {
          if (at.mode === 'source-atop')
            air.push({ left: at.x + x * at.k, right: at.x + (x + width) * at.k, top: at.y + y * at.k, bottom: at.y + (y + height) * at.k })
        },
      })
      const camera = makeCamera(fitCave(w, h, { generation: 1, level, tracks: [[[0, ...level.start, 0, 100]]] }))
      camera.focus({ ...emptyPose(), index: 0, x: level.start[0], y: level.start[1] }, true, true)
      makeVista(ctx as never, camera, sceneryFor([], 7), 7, 1)(false, 0, { x: 0, y: 0 })
      expect(air).toHaveLength(4)
      for (const { left, right } of air) {
        expect(left).toBeLessThan(.01)
        expect(right).toBeGreaterThan(w - .01)
      }
      for (const [low, high] of [air.slice(0, 2), air.slice(2)] as const) {
        expect(high!.top).toBeLessThan(.01)
        expect(low!.bottom).toBeGreaterThan(h - .01)
      }
    }
  })

  it('keeps two pictures at most and repaints nothing on a held frame', () => {
    const { show, made, planes } = scene()
    for (const x of [30, 60, 64, 128, 300, 70, 192, 5, 378]) {
      show(x)
      expect(show(x).copies).toEqual([])
    }
    expect(made.length - planes).toBeLessThanOrEqual(2)
    expect(feather).toBeLessThan(depths.back.drift)
  })

  it('comes back to the same two pictures after any seek', () => {
    const { show } = scene()
    const layout = (x: number) => show(x).copies.map(({ alpha, from, to }) => [alpha, from, to])
    const before = layout(60)
    for (const x of [300, 5, 190, 378]) show(x)
    expect(layout(60)).toEqual(before)
  })
})
