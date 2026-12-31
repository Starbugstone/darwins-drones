import type { LevelView, Point } from '../types'

const masks = new WeakMap<LevelView, Path2D>()

// Read-only, in game coordinates. Opposing winding subtracts the islands.
export function roomMask(level: LevelView) {
  let mask = masks.get(level)
  if (!mask) {
    mask = new Path2D()
    for (const ring of level.rings) {
      mask.moveTo(...ring[0])
      for (let i = 1; i < ring.length; i++) mask.lineTo(...ring[i])
      mask.closePath()
    }
    masks.set(level, mask)
  }
  return mask
}

interface Segment {
  a: Point
  b: Point
  edge: Point[]
  index: number
}

// Index horizontal strips once per immutable layout. One strip contains
// both the crossings for point inclusion and the nearby edges for a disc.
const outlines = new WeakMap<LevelView, { strips: Segment[][], walls: Segment[] }>()
const step = 8
function boundaries(level: LevelView) {
  let outline = outlines.get(level)
  if (!outline) {
    const strips: Segment[][] = [], walls: Segment[] = []
    for (const ring of level.rings) {
      const edge = [...ring, ring[0]]
      for (let index = 1; index < edge.length; index++) {
        const a = edge[index - 1], b = edge[index]
        const segment = { a, b, edge, index }
        walls.push(segment)
        const lo = Math.floor(Math.min(a[1], b[1]) / step)
        const hi = Math.floor(Math.max(a[1], b[1]) / step)
        for (let i = Math.max(0, lo - 1); i <= hi + 1; i++) (strips[i] ??= []).push(segment)
      }
    }
    outline = { strips, walls }
    outlines.set(level, outline)
  }
  return outline
}

function fraction(a: Point, b: Point, x: number, y: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const d = dx * dx + dy * dy
  return d ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / d)) : 0
}

function tooClose(a: Point, b: Point, x: number, y: number, r: number) {
  if (x + r < Math.min(a[0], b[0]) || x - r > Math.max(a[0], b[0])) return false
  const t = fraction(a, b, x, y)
  return (a[0] + (b[0] - a[0]) * t - x) ** 2 + (a[1] + (b[1] - a[1]) * t - y) ** 2 < r * r
}

// f32 tangency at the far end of a large cave.
const rounding = 1e-4

/** Whether a disc is in the open. Its centre has to be too: a chord can run
 * through an island even when its midpoint is far from every edge. */
export function clearRoomPose(level: LevelView, x: number, y: number, radius: number) {
  let inside = false
  for (const { a, b } of boundaries(level).strips[Math.floor(y / step)] ?? []) {
    if ((a[1] > y) !== (b[1] > y) && x < a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) inside = !inside
    if (tooClose(a, b, x, y, radius - rounding)) return false
  }
  return inside
}

/** Whether a disc can move straight between two poses that are both clear.
 * It then meets a wall only at a corner beside its path, or right across it. */
export function clearRoomPath(level: LevelView, from: Point, to: Point, radius: number) {
  const [x, y] = from, dx = to[0] - x, dy = to[1] - y
  const side = (p: Point) => dx * (p[1] - y) - dy * (p[0] - x)
  const { strips } = boundaries(level)
  const lo = Math.max(0, Math.floor(Math.min(y, to[1]) / step)), hi = Math.floor(Math.max(y, to[1]) / step)
  for (let i = lo; i <= hi; i++) {
    for (const { a, b } of strips[i] ?? []) {
      if (tooClose(from, to, a[0], a[1], radius - rounding)) return false
      const ex = b[0] - a[0], ey = b[1] - a[1]
      const beyond = (p: Point) => ex * (p[1] - a[1]) - ey * (p[0] - a[0])
      if (side(a) * side(b) < 0 && beyond(from) * beyond(to) < 0) return false
    }
  }
  return true
}

/** The height of the rock straight above a point. */
export function roofOver(level: LevelView, x: number, y: number) {
  let roof = level.size[1]
  for (const { a, b } of boundaries(level).walls) {
    if ((a[0] > x) === (b[0] > x)) continue
    const at = a[1] + (x - a[0]) * (b[1] - a[1]) / (b[0] - a[0])
    if (at > y && at < roof) roof = at
  }
  return roof
}

/** Resolve a recorded impact against a local boundary for the damage art. */
export function closestRoomSurface(level: LevelView, x: number, y: number) {
  let best = { x, y, distance: Infinity, edge: undefined as Point[] | undefined, index: 0 }
  for (const { a, b, edge, index } of boundaries(level).walls) {
    const t = fraction(a, b, x, y)
    const u = a[0] + (b[0] - a[0]) * t, v = a[1] + (b[1] - a[1]) * t
    const distance = Math.hypot(u - x, v - y)
    if (distance < best.distance) best = { x: u, y: v, distance, edge, index }
  }
  return best
}
