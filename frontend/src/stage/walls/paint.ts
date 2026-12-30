import { mix } from '../mesh'
import type { Biome, Mood, Scenery } from '../vista/biomes'
import { css } from '../vista/brush'

export type Brush = CanvasRenderingContext2D
export type Point = [number, number]
export type Random = () => number
export type Finish = string | CanvasGradient

// The rock in front is the same stone as the landmarks behind it, without the
// air in between. Bounce is what the place itself throws back at the walls.
export function minerals({ biome, mood }: Scenery) {
  const { a, b, lit, stone, dark } = mood
  const bounce: Record<Biome, number> = { geode: b, glowcap: b, mine: a, karst: a, fossil: b, ice: a, magma: a, thorns: b }
  return {
    lit, stone, dark: mix(dark, 0x060818, .35), glow: bounce[biome], a, b,
    bounce: css(bounce[biome]).slice(0, 7),
    rim: css(mix(lit, 0xffffff, .55)).slice(0, 7),
    shade: css(mix(dark, 0x060818, .45)).slice(0, 7),
  }
}
export type Minerals = ReturnType<typeof minerals>
export type { Biome, Mood }

export function pigment(seed: number): Random {
  let n = seed >>> 0
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
}

export function wash(ctx: Brush, x: number, y: number, u: number, v: number, ...colors: string[]) {
  const g = ctx.createLinearGradient(x, y, u, v)
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c))
  return g
}

export function light(ctx: Brush, x: number, y: number, w: number, h: number, color: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(w, h)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(1, color.slice(0, 7) + '00')
  ctx.fillStyle = g
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

export function facet(ctx: Brush, paint: Finish, ...xy: number[]) {
  ctx.fillStyle = paint
  ctx.beginPath()
  for (let i = 0; i < xy.length; i += 2) ctx.lineTo(xy[i]!, xy[i + 1]!)
  ctx.fill()
}

export function shape(ctx: Brush, paint: Finish, path: string) {
  ctx.fillStyle = paint
  ctx.fill(new Path2D(path))
}

export function oval(ctx: Brush, paint: Finish, x: number, y: number, w: number, h: number, tilt = 0) {
  ctx.fillStyle = paint
  ctx.beginPath()
  ctx.ellipse(x, y, w, h, tilt, 0, Math.PI * 2)
  ctx.fill()
}

export function glint(ctx: Brush, x: number, y: number, r: number) {
  light(ctx, x, y, r * 2, r * 2, '#c6ffff81')
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(r, r)
  shape(ctx, '#f4ffff', 'M0 -1Q.05 -.06 .83 0Q.06 .06 0 1Q-.06 .06 -.83 0Q-.05 -.06 0 -1')
  ctx.restore()
}
