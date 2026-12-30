import { mix } from '../mesh'
import { clamp } from '../replay'
import type { Biome, Scenery } from './biomes'

type Context = CanvasRenderingContext2D
export type Ink = string | CanvasGradient
// Something that moves. Drawn between the planes, always behind the rock,
// and a pure function of the replay clock. Zero is a valid resting pose.
export type Motion = (ctx: Context, t: number) => void
export interface Living { at: DOMMatrix, draw: Motion }

export const css = (color: number, alpha = 1) =>
  '#' + color.toString(16).padStart(6, '0') + Math.round(clamp(alpha, 0, 1) * 255).toString(16).padStart(2, '0')

export function stream(seed: number) {
  let n = seed >>> 0
  return () => {
    n = (n + 0x6d2b79f5) >>> 0
    let t = Math.imul(n ^ (n >>> 15), n | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// One pen per picture. `depth` pulls every tone towards the haze, so the same
// drawing reads near or far without a second palette.
export function pen(ctx: Context, { biome, mood }: Scenery, seed: number, depth = 0) {
  const random = stream(seed)
  const living: Living[] = []
  const origin = ctx.getTransform().inverse()

  const span = (a: number, b: number) => a + (b - a) * random()
  const shade = (color: number) => mix(color, mood.haze, depth)
  const tone = (color: number, alpha = 1) => css(shade(color), alpha)

  function at(x: number, y: number, sx: number, sy: number, draw: () => void, angle = 0) {
    ctx.save()
    ctx.translate(x, y)
    if (angle) ctx.rotate(angle)
    ctx.scale(sx, sy)
    draw()
    ctx.restore()
  }

  function lin(x: number, y: number, u: number, v: number, ...inks: string[]) {
    const paint = ctx.createLinearGradient(x, y, u, v)
    inks.forEach((ink, i) => paint.addColorStop(i / (inks.length - 1), ink))
    return paint
  }

  function trace(xy: number[], closed: boolean, soft: boolean) {
    const n = xy.length / 2
    ctx.beginPath()
    if (!soft || n < 3) {
      for (let i = 0; i < n; i++) ctx.lineTo(xy[2 * i]!, xy[2 * i + 1]!)
    } else if (closed) {
      const mx = (i: number) => (xy[2 * (i % n)]! + xy[2 * ((i + 1) % n)]!) / 2
      const my = (i: number) => (xy[2 * (i % n) + 1]! + xy[2 * ((i + 1) % n) + 1]!) / 2
      ctx.moveTo(mx(n - 1), my(n - 1))
      for (let i = 0; i < n; i++) ctx.quadraticCurveTo(xy[2 * i]!, xy[2 * i + 1]!, mx(i), my(i))
    } else {
      ctx.moveTo(xy[0]!, xy[1]!)
      for (let i = 1; i < n - 1; i++) {
        const last = i === n - 2
        ctx.quadraticCurveTo(xy[2 * i]!, xy[2 * i + 1]!,
          last ? xy[2 * i + 2]! : (xy[2 * i]! + xy[2 * i + 2]!) / 2,
          last ? xy[2 * i + 3]! : (xy[2 * i + 1]! + xy[2 * i + 3]!) / 2)
      }
    }
    if (closed) ctx.closePath()
  }

  function poly(ink: Ink, ...xy: number[]) {
    trace(xy, true, false)
    ctx.fillStyle = ink
    ctx.fill()
  }
  function blob(ink: Ink, ...xy: number[]) {
    trace(xy, true, true)
    ctx.fillStyle = ink
    ctx.fill()
  }
  function line(ink: Ink, width: number, ...xy: number[]) {
    trace(xy, false, false)
    ctx.strokeStyle = ink
    ctx.lineWidth = width
    ctx.stroke()
  }
  function curve(ink: Ink, width: number, ...xy: number[]) {
    trace(xy, false, true)
    ctx.strokeStyle = ink
    ctx.lineWidth = width
    ctx.stroke()
  }
  function path(ink: Ink, d: string) {
    ctx.fillStyle = ink
    ctx.fill(new Path2D(d))
  }
  function etch(ink: Ink, width: number, d: string) {
    ctx.strokeStyle = ink
    ctx.lineWidth = width
    ctx.stroke(new Path2D(d))
  }
  function oval(ink: Ink, x: number, y: number, rx: number, ry: number, angle = 0) {
    ctx.beginPath()
    ctx.ellipse(x, y, Math.abs(rx), Math.abs(ry), angle, 0, Math.PI * 2)
    ctx.fillStyle = ink
    ctx.fill()
  }
  function glow(x: number, y: number, rx: number, ry: number, color: number, alpha: number) {
    at(x, y, rx, ry, () => {
      const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
      light.addColorStop(0, css(color, alpha))
      light.addColorStop(.45, css(color, alpha * .38))
      light.addColorStop(1, css(color, 0))
      ctx.fillStyle = light
      ctx.fillRect(-1, -1, 2, 2)
    })
  }
  // Clip a drawing to a closed soft outline, for bands and inlays.
  function within(xy: number[], soft: boolean, draw: () => void) {
    ctx.save()
    trace(xy, true, soft)
    ctx.clip()
    draw()
    ctx.restore()
  }

  return {
    ctx, mood, depth, biome: biome as Biome, random, span, shade, tone, at, lin, poly, blob, line, curve, path, etch, oval, glow, within, living,
    chance: (p: number) => random() < p,
    pick: <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!,
    live(draw: Motion) { living.push({ at: origin.multiply(ctx.getTransform()), draw }) },
  }
}
export type Pen = ReturnType<typeof pen>
