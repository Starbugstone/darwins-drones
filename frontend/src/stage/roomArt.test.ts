import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { exposed, roomCache, windowAt } from './roomArt/cache'
import { danger } from './roomArt/dangers'
import { finds, lumps } from './roomArt/ledge'
import { course, near, outline, solid } from './roomArt/level'
import type { Camera } from './replay'
import { pigment } from './walls/paint'

type P = [number, number]
// A tall room with a ledge, and one island. Air is on the left of each edge.
const room: P[] = [[0, 0], [60, 0], [60, 20], [40, 20], [40, 90], [0, 90]]
const island: P[] = [[12, 40], [12, 52], [26, 52], [26, 40]]
const flat = (n: number) => n, down = (n: number) => 100 - n

beforeEach(() => vi.stubGlobal('Path2D', class { rect() {} moveTo() {} lineTo() {} closePath() {} addPath() {} }))
afterEach(() => vi.unstubAllGlobals())

describe('rock faces', () => {
  it('turns every face so that its rock is away from the air', () => {
    const { edges } = outline([room, island], flat, down)
    expect(edges.map(({ up }) => Math.round(up) + 0)).toEqual([1, 0, -1, 0, -1, 0, 0, 1, 0, -1])
    const inside = (x: number, y: number) => x > 0 && x < 60 && y > 0 && y < 90 && !(x > 40 && y > 20) && !(x > 12 && x < 26 && y > 40 && y < 52)
    for (const { x, y, dx, dy, length } of edges) {
      const u = x + dx * length / 2, v = y + dy * length / 2
      expect(inside(u - dy, 100 - (v + dx))).toBe(false)
      expect(solid(edges, u - dy, v + dx)).toBe(true)
      expect(solid(edges, u + dy, v - dx)).toBe(false)
      expect(inside(u + dy, 100 - (v - dx))).toBe(true)
    }
  })

  it('joins neighbours on one shared line at every corner', () => {
    const { edges } = outline([room, island], flat, down), rings = [edges.slice(0, 6), edges.slice(6)]
    for (const ring of rings) ring.forEach((edge, i) => {
      const next = ring[(i + 1) % ring.length]!, depth = 4
      const world = (e: typeof edge, [x, y]: readonly [number, number]) => [e.x + e.dx * x - e.dy * y, e.y + e.dy * x + e.dx * y]
      const end = world(edge, course(edge, 0, depth)![2]), start = world(next, course(next, 0, depth)![3])
      expect(end[0]).toBeCloseTo(start[0]!)
      expect(end[1]).toBeCloseTo(start[1]!)
    })
  })

  it('stops a face where its neighbours meet', () => {
    const { edges } = outline([island], flat, down)
    for (const edge of edges) {
      expect(course(edge, 0, 100)![2][1]).toBeCloseTo(edge.length / 2)
      expect(course(edge, 60, 100)).toBeUndefined()
    }
  })

  it('keeps tongues on their own face and finds inside thick rock', () => {
    const { edges } = outline([room, island], flat, down)
    for (const edge of edges) for (const [x, wide, deep] of lumps(edge, { step: 15, thick: 25 }, .1, pigment(4))) {
      const corners = course(edge, 0, deep)!
      expect(x - wide / 2).toBeGreaterThanOrEqual(Math.min(corners[0][0], corners[3][0]) - 1e-6 + Math.max(0, corners[3][0]))
      expect(x + wide / 2).toBeLessThanOrEqual(edge.length + 1e-6)
    }
    const list = finds({ edges, air: new Path2D(), rock: new Path2D() }, 5, 8)
    expect(list.length).toBeGreaterThan(0)
    for (const { x, y } of list) expect(solid(edges, x, y)).toBe(true)
    for (const { x, y, r } of list) expect(Math.min(...edges.map(edge => near(edge, x, y)))).toBeGreaterThanOrEqual(r)
  })
})

describe('hazard drawing', () => {
  const shapes: [string, [P, P, P]][] = [
    ['floor', [[10, 50], [18, 40], [30, 50]]], ['roof', [[30, 10], [18, 22], [10, 10]]],
    ['wall', [[50, 40], [42, 28], [50, 20]]], ['leaning', [[10, 50], [6, 38], [30, 50]]],
    ['read backwards', [[30, 50], [18, 40], [10, 50]]],
  ]
  it.each(shapes)('meets all three recorded corners on a %s', (_, shape) => {
    const { matrix: [a, b, c, d, e, f], width, tip, rise, out } = danger('ice', shape)
    const at = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f]
    const drawn = [at(0, 0), at(tip, -rise), at(width, 0)]
    const ends = [shape[0], shape[2]].sort((p, q) => p[0] - q[0] || p[1] - q[1])
    const found = [drawn[0]!, drawn[2]!].sort((p, q) => Math.round(p[0]! - q[0]!) || p[1]! - q[1]!)
    ends.forEach((p, i) => p.forEach((n, k) => expect(found[i]![k]).toBeCloseTo(n)))
    shape[1].forEach((n, k) => expect(drawn[1]![k]).toBeCloseTo(n))
    // Its light and sparks leave the rock, and the drawing is never mirrored.
    expect((shape[1][0] - shape[0][0]) * out[0] + (shape[1][1] - shape[0][1]) * out[1]).toBeGreaterThan(0)
    expect(a * d - b * c).toBeGreaterThan(0)
  })
})

describe('rock cache', () => {
  it('always covers the view, and holds still through a reversal', () => {
    let at: number | undefined
    for (const offset of [0, 300, 900, 1500, 1400, 1300, 2600, 0, 2000]) {
      at = windowAt(at, 500, 3130, offset, 1)
      expect(at * 250).toBeLessThanOrEqual(offset + .01)
      expect(at * 250 + 1000).toBeGreaterThanOrEqual(offset + 500 - .01)
    }
    const held = windowAt(undefined, 500, 3130, 1500, 1)
    for (const offset of [1500, 1650, 1450]) expect(windowAt(held, 500, 3130, offset, 1)).toBe(held)
    expect(windowAt(3, 500, 900, 100, 2.2)).toBe(0)
  })

  it('repaints each missing part once', () => {
    for (const [dx, dy] of [[2, 0], [0, -3], [2, 3], [-2, 1], [-4, -4], [10, 0], [3, 9]] as const) {
      const areas = exposed(10, 8, 100, 200, dx, dy)
      for (let i = 0; i < 10; i++) for (let j = 0; j < 8; j++) {
        const x = 100 + i + .5, y = 200 + j + .5
        const old = x - 100 + dx >= 0 && x - 100 + dx < 10 && y - 200 + dy >= 0 && y - 200 + dy < 8
        const hits = areas.filter(a => x > a.x && x < a.x + a.w && y > a.y && y < a.y + a.h).length
        expect(hits).toBe(old ? 0 : 1)
      }
    }
  })

  it('stays bounded on the largest cave and paints nothing on a held frame', () => {
    const canvas = { width: 0, height: 0, style: { transform: '' } }
    const ctx = new Proxy({ canvas } as Record<PropertyKey, unknown>, { get: (o, key) => o[key] ?? (() => {}), set: (o, key, value) => { o[key] = value; return true } })
    const camera = {
      base: { width: 968, height: 557, worldWidth: 11616, worldHeight: 8470 }, left: 0, top: 0, zoom: 1, scrolling: true,
    }
    const paint = vi.fn(), full = vi.fn()
    const place = roomCache(ctx as never, camera as unknown as Camera, 2, paint, full)
    for (const [left, top] of [[0, 0], [2000, 900], [9000, 7913], [10648, 0]] as const) {
      Object.assign(camera, { left, top })
      place()
      const count = paint.mock.calls.length, held = canvas.style.transform
      place()
      expect(paint).toHaveBeenCalledTimes(count)
      expect(canvas.style.transform).toBe(held)
      expect(canvas.width * canvas.height).toBeLessThan(8.1e6)
      expect(Math.max(canvas.width, canvas.height)).toBeLessThanOrEqual(4096)
    }
    Object.assign(camera, { left: -20, top: -10, zoom: .08, scrolling: false })
    place()
    place()
    expect(full).toHaveBeenCalledTimes(1)
  })
})
