import type { LevelView } from '../../types'
import type { View } from '../replay'
import { css } from '../vista/brush'
import { minerals, pigment, type Brush } from '../walls/paint'
import { paintHazard } from '../walls/hazards'
import type { Scenery } from '../vista/biomes'
import type { Area } from './level'

type Pixel = readonly [number, number]

export interface Danger {
  kind: LevelView['hazards'][number]['kind']
  /** Maps the upright drawing onto the recorded triangle, corner for corner. */
  matrix: readonly [number, number, number, number, number, number]
  /** The upright triangle: base from 0 to width, and its peak at tip, -rise. */
  width: number
  tip: number
  rise: number
  peak: Pixel
  /** From the base towards the peak, and the size of its light. */
  out: Pixel
  reach: number
}

export function danger(kind: Danger['kind'], corners: readonly [Pixel, Pixel, Pixel]): Danger {
  const [, peak] = corners
  let [a, , b] = corners
  // The peak must be above the base. Otherwise read the base from its far end.
  if ((b[0] - a[0]) * (peak[1] - a[1]) - (b[1] - a[1]) * (peak[0] - a[0]) > 0) [a, b] = [b, a]
  const width = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / width, dy = (b[1] - a[1]) / width
  const u = (peak[0] - a[0]) * dx + (peak[1] - a[1]) * dy
  const rise = Math.max(1, (peak[0] - a[0]) * dy - (peak[1] - a[1]) * dx)
  // The drawing needs its peak over its base. Anything further out leans.
  const tip = Math.max(width * .2, Math.min(width * .8, u)), lean = (tip - u) / rise
  return {
    kind, width, tip, rise, peak, out: [dy, -dx], reach: Math.min(42, width * .42),
    matrix: [dx, dy, -dy + dx * lean, dx + dy * lean, a[0], a[1]],
  }
}

export function paintDangers(ctx: Brush, list: readonly Danger[], scenery: Scenery, seed: number, unit: number, area: Area) {
  list.forEach(({ kind, matrix, width, tip, rise, peak }, i) => {
    const far = width + rise + unit
    if (peak[0] + far < area.x || peak[0] - far > area.x + area.w || peak[1] + far < area.y || peak[1] - far > area.y + area.h) return
    ctx.save()
    ctx.transform(...matrix)
    paintHazard(ctx, {
      w: width, h: unit * 4, roof: false, biome: scenery.biome, ink: minerals(scenery), unit,
      edge: [[0, 0], [tip, -rise], [width, 0]], random: pigment(seed ^ Math.imul(i + 7, 0x9e3779b1)),
    }, { x: (n: number) => n } as View, { kind, side: 'floor', start: 0, tip, end: width })
    ctx.restore()
  })
}

const glows = { ice: 0x8feaff, magma: 0xff7a2e, thorns: 0xff5c9a }

export function lamp(color: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const halo = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  halo.addColorStop(0, '#fffdf0')
  halo.addColorStop(.1, css(color))
  halo.addColorStop(.36, css(color, .4))
  halo.addColorStop(1, css(color, 0))
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, 64, 64)
  return canvas
}

// Light and drifting sparks. Decoration only, and a function of the clock.
export function glowing(list: readonly Danger[]) {
  const lamps = new Map(list.map(({ kind }) => [kind, lamp(glows[kind])]))
  return (ctx: Brush, seconds: number, area: Area) => {
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    for (const { kind, peak: [x, y], out: [u, v], reach: r } of list) {
      if (x + r * 3 < area.x || x - r * 3 > area.x + area.w || y + r * 3 < area.y || y - r * 3 > area.y + area.h) continue
      const light = lamps.get(kind)!
      ctx.globalAlpha = .4 + .1 * Math.sin(seconds * 1.9 + x)
      ctx.drawImage(light, x - r, y - r, 2 * r, 2 * r)
      for (let i = 0; i < 7; i++) {
        const age = (seconds * (kind === 'magma' ? .55 : .34) + i * .618) % 1, far = r * (age * 1.6 - .1)
        const aside = r * (.5 * Math.cos(i * 7.5) + age * .3 * Math.sin(seconds * 1.5 + i)), size = 9 - 3 * age
        ctx.globalAlpha = Math.sin(age * Math.PI) * .75
        ctx.drawImage(light, x + u * far - v * aside - size / 2, y + v * far + u * aside - size / 2, size, size)
      }
    }
    ctx.restore()
  }
}
