import { lookAngle, lookCount, lookRange } from '../sensors'
import type { Geometry } from '../types'

const fan = Array.from({ length: lookCount }, (_, i) => {
  const angle = lookAngle(i)! * Math.PI / 180
  return [Math.cos(angle) * lookRange(i)!, Math.sin(angle) * lookRange(i)!] as const
})

// The group tape has no sensor samples. Cast from the displayed centre against
// the same static outlines, including room islands and both ends of a corridor.
// This is a geometric view between recorded poses, never a new brain reading.
export function groupRays(course: Geometry, { x, y }: { x: number; y: number }) {
  const rings = 'level' in course ? course.level.rings : [[...course.roof, ...course.floor.slice().reverse()]]
  const rays = fan.map(([dx, dy]) => {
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
