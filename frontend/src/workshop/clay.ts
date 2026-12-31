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

// The steps from here to `weave` run for every one of Pip's 50,000 points while
// the player waits. They keep to plain numbers and prepare what points share.

function rampOf(ramp: Ramp) {
  const colors = ramp.map(([, color]) => linear(color))
  return (t: number, into: number[]) => {
    let i = 1
    while (i < ramp.length - 1 && t > ramp[i][0]) i++
    const j = Math.min(i, ramp.length - 1), low = ramp[i - 1][0], high = ramp[j][0]
    const k = high > low ? Math.min(1, Math.max(0, (t - low) / (high - low))) : 0
    const a = colors[i - 1], b = colors[j]
    into.push(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k)
  }
}

export function placed(points: Point[], places: Placement[]) {
  let spots = points
  for (const { at = [0, 0, 0], turn = [0, 0, 0], scale = 1 } of places) {
    const [a, b, c] = turn.map(d => d * Math.PI / 180)
    const cosA = Math.cos(a), sinA = Math.sin(a), cosB = Math.cos(b), sinB = Math.sin(b), cosC = Math.cos(c), sinC = Math.sin(c)
    spots = spots.map(p => {
      const y = p[1] * cosA - p[2] * sinA, z = p[1] * sinA + p[2] * cosA
      const x = p[0] * cosB + z * sinB
      return [(x * cosC - y * sinC) * scale + at[0], (x * sinC + y * cosC) * scale + at[1], (z * cosB - p[0] * sinB) * scale + at[2]]
    })
  }
  return spots
}

function blend(points: Point[], weights: number[]) {
  const mixed: number[] = []
  for (let i = 0; i < points[0].length; i++) {
    let sum = 0
    for (let k = 0; k < points.length; k++) sum += points[k][i] * weights[k]
    mixed.push(sum)
  }
  return mixed
}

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
    for (const p of local) {
      low = Math.min(low, p[2])
      high = Math.max(high, p[2])
    }
    const spots = placed(local, places)
    const normals = spots.map(() => [0, 0, 0])
    const centers = loop ? [] : [0, count - 1].map(i => blend(spots.slice(i * n, i * n + n), Array(n).fill(1 / n)))
    const k = reverse ? -1 : 1
    const faceNormal = (a: Point, b: Point, c: Point) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
      return [k * (uy * vz - uz * vy), k * (uz * vx - ux * vz), k * (ux * vy - uy * vx)]
    }
    const add = (to: number[], from: Point) => {
      to[0] += from[0]
      to[1] += from[1]
      to[2] += from[2]
    }

    for (let i = 0; i < paints.length; i++) {
      const next = (i + 1) % count
      for (let j = 0; j < n; j++) {
        const q = (j + 1) % n
        const a = i * n + j, b = i * n + q, c = next * n + q, d = next * n + j
        // The diagonals span the whole quad, so uneven rows cannot skew it.
        const face = faceNormal(spots[a], spots[b], spots[c])
        add(face, faceNormal(spots[a], spots[c], spots[d]))
        add(normals[a], face)
        add(normals[b], face)
        add(normals[c], face)
        add(normals[d], face)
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

    function store(target: Part, spot: Point, normal: Point, z: number, fraction: number, along: number, p: Paint, tint?: ReturnType<typeof rampOf>) {
      const size = Math.hypot(normal[0], normal[1], normal[2]) || 1
      target.positions.push(spot[0] - pivot[0], spot[2] - pivot[2], -(spot[1] - pivot[1]))
      target.normals.push(normal[0] / size, normal[2] / size, -normal[1] / size)
      target.along.push(along)
      const climb = high > low ? (z - low) / (high - low) : 0
      if (p.finish === 'coat') target.tones.push(p.tone === 'body' ? climb : trims[p.tone])
      else {
        tint!(p.radial ? fraction : climb, target.colors)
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
      const target = part(parts, p.finish), tint = p.finish === 'coat' ? undefined : rampOf(p.ramp)
      const base = target.positions.length / 3
      for (let i = start; i <= end; i++) {
        const row = i % count
        for (let j = 0; j < n; j++) {
          const k = row * n + j
          store(target, spots[k], normals[k], local[k][2], i / paints.length, local[k][3] ?? fixed, p, tint)
        }
      }
      const face = (a: number, b: number, c: number) => reverse ? target.indices.push(a, c, b) : target.indices.push(a, b, c)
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
          const tip = store(target, center, caps[last], local[row][2], last, local[row][3] ?? fixed, p, tint)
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
