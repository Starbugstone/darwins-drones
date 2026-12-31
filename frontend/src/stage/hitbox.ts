import type { Course, FlightEvent, Frame, LevelView } from '../types'
import { clamp, frameIndex, readPose, type Pose, type View } from './replay'
import { clearRoomPath, clearRoomPose, roomMask } from './roomGeometry'

// The round reference chassis in engine/experiment/src/game/cave.rs.
export const radius = 1.25
type Corridor = Pick<Course, 'floor' | 'roof' | 'length'>
export type Outline = Corridor | { level: LevelView }

export function flightRadius(view: View) {
  return Math.abs(view.x(radius) - view.x(0))
}

// Cache the actual contour in game coordinates. Joining the two ends of
// the polylines also clips the markers at the vertical ends of the room.
export function caveMask(course: Outline) {
  if ('level' in course) return roomMask(course.level)
  const path = new Path2D()
  for (const [x, y] of course.roof) path.lineTo(x!, y!)
  for (let i = course.floor.length - 1; i >= 0; i--) {
    const [x, y] = course.floor[i]!
    path.lineTo(x!, y!)
  }
  path.closePath()
  return path
}

export function clipFlight(ctx: CanvasRenderingContext2D, view: View, mask: Path2D) {
  const transform = ctx.getTransform()
  const x = view.x(0), y = view.y(0)
  ctx.transform(view.x(1) - x, 0, 0, view.y(1) - y, x, y)
  ctx.clip(mask)
  ctx.setTransform(transform)
}

const clearance2 = (radius - 1e-5) ** 2
// Beyond x=256 half a float32 step is 2^-16, against at most 2^-19
// vertically. Bound rounding of measured endpoints by the diagonal.
const lateClearance2 = (radius - Math.hypot(2 ** -16, 2 ** -19)) ** 2

// The straight line between sparse observations can cut through a crest.
// Check only facets under the interpolated disc, allowing for f32 rounding
// at tangency. The separate WebGL layer must also have a valid centre.
function clears(edge: number[][], x: number, y: number, side: number, limit: number) {
  let lo = 1, hi = edge.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (edge[mid]![0]! < x - radius) lo = mid + 1
    else hi = mid
  }
  for (let i = lo; i < edge.length; i++) {
    const a = edge[i - 1]!, b = edge[i]!
    if (a[0]! > x + radius) break
    const dx = b[0]! - a[0]!, dy = b[1]! - a[1]!
    const u = x - a[0]!, v = y - a[1]!
    if (u >= 0 && u <= dx && side * (dx * v - dy * u) < 0) return false
    const t = clamp((u * dx + v * dy) / (dx * dx + dy * dy), 0, 1)
    if ((u - t * dx) ** 2 + (v - t * dy) ** 2 < limit) return false
  }
  return true
}

function fits(course: Outline, x: number, y: number, measured = false) {
  if ('level' in course) return clearRoomPose(course.level, x, y, radius)
  const limit = measured && x >= 256 ? lateClearance2 : clearance2
  return x >= radius && x <= course.length - radius && clears(course.floor, x, y, 1, limit) &&
    clears(course.roof, x, y, -1, limit)
}

export function measuredContact(course: Outline, hit: FlightEvent): hit is FlightEvent & Required<Pick<FlightEvent, 'pose' | 'hp'>> {
  return !!hit.pose && hit.hp !== undefined && fits(course, hit.pose[0], hit.pose[1], true)
}

// Both endpoint discs already clear every facet. For the sweep between
// them also check each wall vertex against the path, including a peak
// that crosses all the way through to the wrong side of the centre line.
function clearPath(edge: number[][], side: number, from: Pose, x: number, y: number) {
  const dx = x - from.x, dy = y - from.y, length2 = dx * dx + dy * dy
  if (!length2) return true
  const left = Math.min(from.x, x), right = Math.max(from.x, x)
  for (const [px, py] of edge) {
    if (px < left - radius) continue
    if (px > right + radius) break
    if (dx && px >= left && px <= right && side * (from.y + (px - from.x) * dy / dx - py) < 0) return false
    const u = px - from.x, v = py - from.y
    const f = clamp((u * dx + v * dy) / length2, 0, 1)
    // fits already checked these measured endpoints with float32 rounding.
    if (f === 0 || f === 1) continue
    if ((u - f * dx) ** 2 + (v - f * dy) ** 2 < clearance2) return false
  }
  return true
}

function fitsBetween(course: Outline, from: Pose, x: number, y: number) {
  if ('level' in course) return clearRoomPath(course.level, [from.x, from.y], [x, y], radius)
  return clearPath(course.floor, 1, from, x, y) && clearPath(course.roof, -1, from, x, y)
}

// Use corrected contacts as extra position samples. The sensor index and
// HP still belong to their original clocks, including on a reverse seek.
export function readFlightPose(out: Pose, track: Frame[] | number[][], ms: number, smooth: boolean, course: Outline,
  events?: FlightEvent[]) {
  readPose(out, track, ms, smooth)
  if (out.index < 0 || out.ended) return
  const p = track[out.index]!, next = track[out.index + 1]!
  const hp = Array.isArray(p) ? p[4] : p.hp
  if (!events?.length || hp === (Array.isArray(next) ? next[4] : next.hp)) {
    if (smooth && !fits(course, out.x, out.y)) readPose(out, track, ms, false)
    return
  }

  const start = Array.isArray(p) ? p[0]! : p.t
  const end = Array.isArray(next) ? next[0]! : next.t
  let from = start, to = end
  let x = Array.isArray(next) ? next[1]! : next.x
  let y = Array.isArray(next) ? next[2]! : next.y
  let angle = Array.isArray(next) ? next[3]! : next.a
  let recorded = false
  for (let i = frameIndex(events, start) + 1; i < events.length; i++) {
    const hit = events[i]!
    if (hit.t > end) break
    if (hit.kind !== 'impact') continue
    if (!measuredContact(course, hit)) return
    recorded = true
    if (hit.t > ms) {
      to = hit.t
      ;[x, y, angle] = hit.pose
      break
    }
    from = hit.t
    ;[out.x, out.y, out.angle] = hit.pose
  }
  if (!smooth || !recorded || from === ms || end - start > 200) return
  if (!fits(course, out.x, out.y, true) || !fits(course, x, y, true) || !fitsBetween(course, out, x, y)) return
  const f = (ms - from) / (to - from)
  out.x += (x - out.x) * f
  out.y += (y - out.y) * f
  const delta = angle - out.angle
  out.angle += Math.atan2(Math.sin(delta), Math.cos(delta)) * f
}
