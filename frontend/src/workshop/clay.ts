// Lofts for the workshop model. Shapes are written in the axes of
// arcade-source/pip/pip.py (x right, y away from the viewer, z up) so the
// sculpt stays comparable with the approved illustration, then turned into
// Three's axes (y up, z towards the viewer) as they are stored.
export type Point = readonly number[]
export type Finish = 'coat' | 'satin' | 'gloss' | 'gold' | 'glass' | 'aura'
export type CoatTone = 'body' | 'honey' | 'copper' | 'custard'
type Ramp = readonly (readonly [stop: number, color: number])[]

/** Coat colours follow the player's palette. Every other paint is fixed. */
export type Paint =
  | { finish: 'coat'; tone: CoatTone }
  | {
    finish: Exclude<Finish, 'coat'>
    ramp: Ramp
    /** Light given off, as a multiple of the painted colour. */
    gleam?: number
    /** Ramps climb the shape by default. A radial one runs from the first row to the last. */
    radial?: boolean
  }

export interface Part {
  positions: number[]
  normals: number[]
  indices: number[]
  /** Linear RGB, unused by the coat. */
  colors: number[]
  gleams: number[]
  /** Coat only. 0 to 1 climbs the body ramp, then one whole number for each trim. */
  tones: number[]
  /** 0 at the root of a flexible shape and 1 at its tip. */
  along: number[]
}
export type Parts = Map<Finish, Part>

export interface Placement { at?: Point; turn?: Point; scale?: number }
interface Weave {
  /** Cubic subdivision steps between rows and around each row. */
  refine?: number
  round?: number
  reverse?: boolean
  /** The last row joins the first, as in a ring. */
  loop?: boolean
  /** From the innermost parent outwards. Angles are XYZ degrees. */
  place?: Placement | Placement[]
  /** For a rigid shape fixed partway along a flexible one. */
  along?: number
}

export const tau = Math.PI * 2
export const angles = (n: number) => Array.from({ length: n }, (_, i) => tau * i / n)
export const unit = (v: Point) => v.map(n => n / Math.hypot(...v))
export const plus = (a: Point, b: Point, k = 1) => a.map((v, i) => v + k * b[i])
export const cross = ([a, b, c]: Point, [x, y, z]: Point) => [b * z - c * y, c * x - a * z, a * y - b * x]
const trims: Record<Exclude<CoatTone, 'body'>, number> = { honey: 2, copper: 3, custard: 4 }

/** A unit superellipse. Power 2 is a circle and higher powers square it off. */
export function oval(a: number, power = 2): [number, number] {
  const x = Math.cos(a), z = Math.sin(a)
  const k = (Math.abs(x) ** power + Math.abs(z) ** power) ** (-1 / power)
  return [x * k, z * k]
}

export function linear(color: number): [number, number, number] {
  const channel = (n: number) => n > 10 ? ((n / 255 + .055) / 1.055) ** 2.4 : n / 3294.6
  return [channel(color >> 16), channel((color >> 8) & 255), channel(color & 255)]
}

function sampleRamp(ramp: Ramp, t: number) {
  let i = 1
  while (i < ramp.length - 1 && t > ramp[i][0]) i++
  const [low, from] = ramp[i - 1], [high, to] = ramp[Math.min(i, ramp.length - 1)]
  const k = high > low ? Math.min(1, Math.max(0, (t - low) / (high - low))) : 0
  const a = linear(from), b = linear(to)
  return a.map((v, c) => v + (b[c] - v) * k)
}

function turned(p: Point, turn: Point) {
  let [x, y, z] = p
  const [a, b, c] = turn.map(d => d * Math.PI / 180)
  ;[y, z] = [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)]
  ;[x, z] = [x * Math.cos(b) + z * Math.sin(b), z * Math.cos(b) - x * Math.sin(b)]
  ;[x, y] = [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)]
  return [x, y, z]
}

export function placed(p: Point, places: Placement[]) {
  let q = p
  for (const { at = [0, 0, 0], turn = [0, 0, 0], scale = 1 } of places) {
    q = turned(q, turn).map((v, i) => v * scale + at[i])
  }
  return q
}

const blend = (points: Point[], weights: number[]) =>
  points[0].map((_, i) => points.reduce((sum, p, k) => sum + p[i] * weights[k], 0))

// One step of the cubic subdivision that Blender applies to the original.
function subdivide<T>(items: T[], loop: boolean, combine: (items: T[], weights: number[]) => T) {
  const n = items.length
  const at = (i: number) => items[(i + n) % n]
  return items.flatMap((item, i) => {
    const end = !loop && (i === 0 || i === n - 1)
    const kept = end ? item : combine([at(i - 1), item, at(i + 1)], [.125, .75, .125])
    return !loop && i === n - 1 ? [kept] : [kept, combine([item, at(i + 1)], [.5, .5])]
  })
}

function part(parts: Parts, finish: Finish) {
  let found = parts.get(finish)
  if (!found) {
    found = { positions: [], normals: [], indices: [], colors: [], gleams: [], tones: [], along: [] }
    parts.set(finish, found)
  }
  return found
}

/** Collects the shapes that move together. The pivot becomes the local origin. */
export function clay(pivot: Point = [0, 0, 0]) {
  const parts: Parts = new Map()

  /** Joins closed contours. Paint i covers the gap from row i to row i + 1. A
   * fourth coordinate on each point records how far along a flexible shape it is. */
  function weave(input: Point[][], paint: Paint | Paint[], options: Weave = {}) {
    const { refine = 1, round = 0, reverse = false, loop = false, along: fixed = 0 } = options
    const places = options.place ? [options.place].flat() : []
    let rows = input
    const bands = loop ? rows.length : rows.length - 1
    let paints = Array.isArray(paint) ? paint : Array.from({ length: bands }, () => paint)
    for (let i = 0; i < round; i++) rows = rows.map(row => subdivide([...row], true, blend))
    for (let i = 0; i < refine; i++) {
      rows = subdivide(rows, loop, (group, weights) => group[0].map((_, j) => blend(group.map(row => row[j]), weights)))
      paints = paints.flatMap(p => [p, p])
    }

    const n = rows[0].length, count = rows.length
    const local = rows.flat()
    let low = Infinity, high = -Infinity
    for (const [, , z] of local) {
      low = Math.min(low, z)
      high = Math.max(high, z)
    }
    const spots = local.map(p => placed(p, places))
    const normals = spots.map(() => [0, 0, 0])
    const centers = loop ? [] : [0, count - 1].map(i => blend(spots.slice(i * n, i * n + n), Array(n).fill(1 / n)))
    const faceNormal = (a: Point, b: Point, c: Point) => {
      const [ux, uy, uz] = b.map((v, i) => v - a[i]), [vx, vy, vz] = c.map((v, i) => v - a[i])
      const k = reverse ? -1 : 1
      return [k * (uy * vz - uz * vy), k * (uz * vx - ux * vz), k * (ux * vy - uy * vx)]
    }
    const add = (to: number[], from: Point) => { for (let i = 0; i < 3; i++) to[i] += from[i] }

    for (let i = 0; i < paints.length; i++) {
      const next = (i + 1) % count
      for (let j = 0; j < n; j++) {
        const q = (j + 1) % n
        const [a, b, c, d] = [i * n + j, i * n + q, next * n + q, next * n + j]
        // The diagonals span the whole quad, so uneven rows cannot skew it.
        const face = faceNormal(spots[a], spots[b], spots[c]).map((v, k) => v + faceNormal(spots[a], spots[c], spots[d])[k])
        for (const corner of [a, b, c, d]) add(normals[corner], face)
      }
    }
    const caps = centers.map((center, end) => {
      const total = [0, 0, 0]
      const row = end ? (count - 1) * n : 0
      for (let j = 0; j < n; j++) {
        const [a, b] = [spots[row + j], spots[row + (j + 1) % n]]
        const face = end ? faceNormal(a, b, center) : faceNormal(b, a, center)
        add(total, face)
        for (const corner of [row + j, row + (j + 1) % n]) add(normals[corner], face)
      }
      return total
    })

    function store(target: Part, spot: Point, normal: Point, z: number, fraction: number, along: number, p: Paint) {
      const [x, y, h] = spot.map((v, i) => v - pivot[i])
      const size = Math.hypot(...normal) || 1
      target.positions.push(x, h, -y)
      target.normals.push(normal[0] / size, normal[2] / size, -normal[1] / size)
      target.along.push(along)
      const climb = high > low ? (z - low) / (high - low) : 0
      if (p.finish === 'coat') target.tones.push(p.tone === 'body' ? climb : trims[p.tone])
      else {
        target.colors.push(...sampleRamp(p.ramp, p.radial ? fraction : climb))
        target.gleams.push(p.gleam ?? 0)
      }
      return target.positions.length / 3 - 1
    }

    // Bands with the same paint share vertices. A new paint starts on its own
    // copy of the row, so two colours meet at a clean edge with one normal.
    for (let start = 0; start < paints.length;) {
      const p = paints[start]
      let end = start
      while (end < paints.length && paints[end] === p) end++
      const target = part(parts, p.finish)
      const base = target.positions.length / 3
      for (let i = start; i <= end; i++) {
        const row = i % count
        for (let j = 0; j < n; j++) {
          const k = row * n + j
          store(target, spots[k], normals[k], local[k][2], i / paints.length, local[k][3] ?? fixed, p)
        }
      }
      const face = (a: number, b: number, c: number) => target.indices.push(...(reverse ? [a, c, b] : [a, b, c]))
      for (let i = 0; i < end - start; i++) {
        for (let j = 0; j < n; j++) {
          const a = base + i * n + j, b = base + i * n + (j + 1) % n
          face(a, b, b + n)
          face(a, b + n, a + n)
        }
      }
      if (!loop) {
        for (const [last, center] of centers.entries()) {
          if (last ? end !== paints.length : start !== 0) continue
          const row = last ? (count - 1) * n : 0
          const tip = store(target, center, caps[last], local[row][2], last, local[row][3] ?? fixed, p)
          const rim = base + (last ? (end - start) * n : 0)
          for (let j = 0; j < n; j++) {
            const a = rim + j, b = rim + (j + 1) % n
            if (last) face(a, b, tip)
            else face(b, a, tip)
          }
        }
      }
      start = end
    }
  }

  /** A soft ellipsoid. */
  function bean(at: Point, size: Point, paint: Paint, turn: Point = [0, 0, 0], place: Placement | Placement[] = [], along?: number) {
    const detail = Math.max(...size) > .3 ? 1 : 0
    const n = detail ? 14 : 8
    weave(Array.from({ length: n - 1 }, (_, i) => {
      const h = -Math.PI / 2 + (i + 1) * Math.PI / n
      return angles(detail ? 36 : 16).map(a =>
        [size[0] * Math.cos(h) * Math.cos(a), size[1] * Math.cos(h) * Math.sin(a), size[2] * Math.sin(h)])
    }), paint, { refine: detail, along, place: [{ at, turn }, ...[place].flat()] })
  }

  /** An embossed motif, listed from its outside edge to the centre. */
  function patch(curve: Point[], project: (u: number, v: number, depth: number) => Point,
    layers: [scale: number, depth: number, paint: Paint][], options: Weave = {}) {
    weave(layers.map(([scale, depth]) => curve.map(([u, v]) => project(u * scale, v * scale, depth))),
      layers.slice(0, -1).map(layer => layer[2]), options)
  }

  return { parts, weave, bean, patch }
}

export type Clay = ReturnType<typeof clay>

/** Cubic interpolation through hand-drawn cross sections. */
export function through(keys: Point[], t: number) {
  const s = Math.min(1, Math.max(0, t)) * (keys.length - 1)
  const i = Math.min(Math.floor(s), keys.length - 2)
  const f = s - i
  const at = (k: number) => keys[Math.max(0, Math.min(keys.length - 1, k))]
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
  return b.map((v, k) => v + .5 * f * (c[k] - a[k] + f * (2 * a[k] - 5 * v + 4 * c[k] - d[k] + f * (3 * (v - c[k]) + d[k] - a[k]))))
}
