import type { Sample, Tape } from '../../types'
import { mix } from '../mesh'
import type { View } from '../replay'
import { css } from '../vista/brush'
import { oval, pigment, wash, type Brush, type Minerals } from './paint'

/** The upright rock at either end of a course, where the flight model stops Pip too.
 * Only the close view looks past it, to keep her clear of the edge of the screen. */
export function endWalls(ctx: Brush, view: View, course: Tape | Sample, ink: Minerals, seed: number) {
  for (const [edge, inward] of [[0, 1], [course.length, -1]] as const) {
    const x = view.x(edge), room = inward > 0 ? x : view.width - x
    if (room <= 0) continue
    const top = view.y(inward > 0 ? course.roof[0]![1]! : course.roof.at(-1)![1]!)
    const bottom = view.y(inward > 0 ? course.floor[0]![1]! : course.floor.at(-1)![1]!)
    const outside = x - inward * room
    ctx.save()
    ctx.beginPath()
    ctx.rect(Math.min(x, outside), 0, room, view.height)
    ctx.clip()
    ctx.fillStyle = ink.shade
    ctx.fillRect(Math.min(x, outside), 0, room, view.height)
    // Stones keep their places in the cave while the camera moves.
    const r = 3.4 * (view.x(1) - view.x(0)), origin = view.y(0)
    for (let i = Math.floor((origin - view.height) / r) - 1; origin - i * r > -r; i++) {
      const random = pigment(seed ^ Math.imul(i + 64, 0x9e3779b1) ^ (inward > 0 ? 0 : 0x51f15e))
      for (const depth of [2.1, 1.1, .15]) {
        random()
        const cx = x - inward * r * (depth + .3 * random()), cy = origin - r * (i + .5 * random())
        const w = r * (.62 + .22 * random()), h = r * (.5 + .16 * random()), tilt = (random() - .5) * .6
        oval(ctx, css(ink.dark), cx, cy + h * .12, w * 1.06, h * 1.08, tilt)
        oval(ctx, wash(ctx, cx, cy - h, cx, cy + h, css(mix(ink.stone, ink.lit, .3)), css(mix(ink.stone, ink.dark, .35)), css(ink.dark)), cx, cy, w, h, tilt)
      }
    }
    // It loses itself in the dark towards the edge of the screen.
    ctx.fillStyle = wash(ctx, outside, 0, x, 0, css(0x060818, .82), css(0x060818, .08))
    ctx.fillRect(Math.min(x, outside), 0, room, view.height)
    // The same grazing light as on the floor and the roof. The clip keeps it out of the way she flies.
    ctx.beginPath()
    ctx.moveTo(x, top)
    ctx.lineTo(x, bottom)
    ctx.lineWidth = r * .28
    ctx.strokeStyle = css(ink.glow, .5)
    ctx.stroke()
    ctx.lineWidth = r * .15
    ctx.strokeStyle = ink.rim
    ctx.stroke()
    ctx.restore()
  }
}
