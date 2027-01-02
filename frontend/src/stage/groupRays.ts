import { gateRay, longRange, lookAngle, lookCount, lookRange, travelRay } from '../sensors'
import type { Geometry, Point } from '../types'
import { wallAt } from './replay'

function aim(course: Geometry, next: number): Point {
  if ('level' in course) {
    const gates = course.level.gates
    const { a, b } = gates[Math.min(next, gates.length - 1)]
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  }
  const gates = course.checkpoints ?? [{ x: course.gate, window: course.gateWindow }]
  const { x, window } = gates[next] ?? { x: course.finish, window: course.finishWindow }
  const [low, high] = window ?? [wallAt(course.floor, x), wallAt(course.roof, x)]
  return [x, (low + high) / 2]
}

function along(dx: number, dy: number): Point {
  const d = Math.hypot(dx, dy)
  return d ? [dx / d * longRange, dy / d * longRange] : [longRange, 0]
}

const fan = Array.from({ length: lookCount }, (_, i) => {
  const angle = (lookAngle(i) ?? 0) * Math.PI / 180
  return [Math.cos(angle) * lookRange(i)!, Math.sin(angle) * lookRange(i)!] as const
})

// The group tape has no sensor samples. Cast from the displayed centre against
// the same static outlines, including room islands and both ends of a corridor.
// This is a geometric view between recorded poses, never a new brain reading.
export function groupRays(course: Geometry, { x, y }: { x: number; y: number }, next = 0, heading: Point = [1, 0]) {
  const rings = 'level' in course ? course.level.rings : [[...course.roof, ...course.floor.slice().reverse()]]
  const [gx, gy] = aim(course, Math.max(0, next))
  const rays = fan.map((fixed, i) => {
    const [dx, dy] = i === gateRay ? along(gx - x, gy - y) : i === travelRay ? along(...heading) : fixed
    let fraction = 1
    for (const ring of rings) {
      let a = ring[ring.length - 1]
      for (const b of ring) {
        const ex = b[0] - a[0], ey = b[1] - a[1]
        const determinant = dx * ey - dy * ex
        if (determinant !== 0) {
          const ax = a[0] - x, ay = a[1] - y
          const t = (ax * ey - ay * ex) / determinant
          if (t >= 0 && t < fraction) {
            const u = (ax * dy - ay * dx) / determinant
            if (u >= -1e-9 && u <= 1 + 1e-9) fraction = t
          }
        }
        a = b
      }
    }
    return [x + dx * fraction, y + dy * fraction]
  })
  return { x, y, rays }
}
