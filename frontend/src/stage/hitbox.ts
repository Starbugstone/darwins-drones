import type { FlightEvent, Frame, Tape } from '../types'
import { clamp, readPose, type Pose, type View } from './replay'

// The round reference chassis in engine/experiment/src/game/cave.rs.
const radius = 1.25
type Outline = Pick<Tape, 'floor' | 'roof' | 'length'>

export function flightRadius(view: View) {
  return Math.abs(view.x(radius) - view.x(0))
}

// Cache the actual contour in game coordinates. Joining the two ends of
// the polylines also clips the markers at the vertical ends of the room.
export function caveMask(course: Outline) {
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

// The straight line between sparse observations can cut through a crest.
// Check only facets under the interpolated disc, allowing for f32 rounding
// at tangency. The separate WebGL layer must also have a valid centre.
function clears(edge: number[][], x: number, y: number, side: number) {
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
    if ((u - t * dx) ** 2 + (v - t * dy) ** 2 < (radius - 1e-5) ** 2) return false
  }
  return true
}

export function readFlightPose(out: Pose, track: Frame[] | number[][], ms: number, smooth: boolean, course: Outline,
  contact?: FlightEvent['pose']) {
  readPose(out, track, ms, smooth)
  if ((!smooth && !contact) || out.index < 0 || out.ended) return
  const x = contact?.[0] ?? out.x, y = contact?.[1] ?? out.y
  if (x < radius || x > course.length - radius || !clears(course.floor, x, y, 1) || !clears(course.roof, x, y, -1)) {
    readPose(out, track, ms, false)
  } else if (contact) {
    out.x = x
    out.y = y
    out.angle = contact[2]
  }
}
