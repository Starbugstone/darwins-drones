import { mix } from '../mesh'
import { clamp, wallAt } from '../replay'
import type { Biome } from '../vista/biomes'
import { css } from '../vista/brush'
import { facet, light, oval, pigment, wash, type Brush, type Minerals, type Point, type Random } from './paint'

// Work with both banks facing up. Only the final vertex or canvas transform
// flips the ceiling, so the key always comes from inside the tunnel, left.
export interface Bank {
  edge: Point[]
  roof: boolean
  biome: Biome
  ink: Minerals
  random: Random
  unit: number
  w: number
  h: number
  crop?: { from: number, to: number, seed: number }
}

export function intersects(bank: Bank, x: number, reach: number) {
  return !bank.crop || (x + reach >= bank.crop.from && x - reach <= bank.crop.to)
}

// Keep placement independent from the number of brush strokes culled in
// another tile. Each visible cluster gets the same detail on every visit.
export function details(bank: Bank, x: number) {
  return bank.crop ? pigment(bank.crop.seed ^ Math.imul(Math.round(x * 64), 0x9e3779b1)) : bank.random
}

interface Cover { step: number, thin: number, thick: number, round: boolean, top: number, body: number, under: number }

// What has settled on the ledge. Thickness is in hundredths of a unit.
function cover({ biome, ink }: Bank): Cover {
  const { lit, stone, dark, a, b } = ink
  switch (biome) {
    case 'geode': return { step: 9, thin: 3, thick: 13, round: false, top: mix(b, 0xffffff, .5), body: b, under: mix(b, dark, .7) }
    case 'ice': return { step: 21, thin: 7, thick: 22, round: true, top: 0xffffff, body: mix(lit, a, .3), under: mix(stone, a, .4) }
    case 'glowcap': return { step: 15, thin: 7, thick: 25, round: true, top: mix(b, lit, .5), body: mix(b, stone, .5), under: mix(b, dark, .72) }
    case 'thorns': return { step: 12, thin: 7, thick: 29, round: true, top: mix(b, lit, .35), body: mix(b, stone, .56), under: mix(b, dark, .78) }
    case 'mine': return { step: 17, thin: 4, thick: 11, round: false, top: mix(lit, a, .3), body: mix(stone, a, .24), under: mix(stone, dark, .6) }
    case 'fossil': return { step: 26, thin: 6, thick: 17, round: true, top: mix(lit, 0xffffff, .35), body: mix(lit, stone, .4), under: mix(stone, dark, .4) }
    case 'karst': return { step: 14, thin: 5, thick: 19, round: true, top: mix(lit, 0xffffff, .6), body: mix(lit, a, .16), under: mix(stone, dark, .3) }
    case 'magma': return { step: 12, thin: 5, thick: 14, round: false, top: mix(stone, lit, .5), body: mix(stone, dark, .4), under: a }
  }
}

export function shelf(ctx: Brush, bank: Bank) {
  const { w, edge, unit, biome, ink, crop } = bank
  const { rim, shade } = ink
  const s = unit / 100, kind = cover(bank)
  // Keep the entire survey, even two very close knots. The lower hem is an
  // independent, fixed walk, so both sides of a cut agree on every tongue.
  const walk = pigment((crop?.seed ?? 71) ^ 0x3b9a)
  const hem: Point[] = []
  for (let x = -kind.step * s; x < w + kind.step * s; x += kind.step * s * (.6 + walk() * .8)) {
    const long = hem.length % 2 ? kind.thick * (.45 + walk() * .7) : kind.thin * (.6 + walk() * .6)
    hem.push([x, wallAt(edge, x) + s * long])
  }
  const band = (drop: number) => {
    const path = new Path2D()
    for (const p of edge) path.lineTo(...p)
    for (let i = hem.length - 1; i >= 0; i--) {
      const [x, y] = hem[i]!, next = hem[Math.max(0, i - 1)]!
      if (kind.round) path.quadraticCurveTo(x, y + drop, (x + next[0]) / 2, (y + next[1]) / 2 + drop)
      else path.lineTo(x, y + drop)
    }
    path.closePath()
    return path
  }
  ctx.fillStyle = shade + 'b0'
  ctx.fill(band(7 * s))
  ctx.fillStyle = css(kind.under)
  ctx.fill(band(3 * s))
  if (biome === 'magma') {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = css(ink.a, .3)
    ctx.fill(band(11 * s))
    ctx.restore()
  }
  ctx.fillStyle = css(kind.body)
  ctx.fill(band(0))

  for (let i = 1; i < hem.length; i++) {
    const [x, y] = hem[i]!, u = hem[i - 1]![0], lip = wallAt(edge, x), wide = x - u
    if (!intersects(bank, x, wide + 30 * s)) continue
    const random = details(bank, x)
    if (biome === 'geode') {
      // A druse of small terminations packed along the break.
      const r = wide * (.5 + random() * .5), d = (y - lip) * (.7 + random() * .7)
      facet(ctx, wash(ctx, x, lip, x, lip + d, '#ffffff', css(mix(i % 3 ? ink.b : ink.a, 0xffffff, .3)), css(kind.under)), x - r * .5, lip - 1, x + r * .5, lip - 1, x + r * .3, lip + d * .7, x, lip + d, x - r * .36, lip + d * .6)
      facet(ctx, css(ink.dark, .4), x + r * .5, lip, x + r * .3, lip + d * .7, x, lip + d, x + r * .08, lip + 1)
    } else if (biome === 'ice' || biome === 'fossil' || biome === 'karst') {
      oval(ctx, css(kind.top, .7), x - wide * .1, lip + (y - lip) * .34, wide * .46, (y - lip) * .26, -.1)
      if (biome === 'karst') oval(ctx, css(0xffffff, .85), x - wide * .16, lip + (y - lip) * .5, wide * .1, (y - lip) * .13)
      if (biome === 'fossil' && i % 2) oval(ctx, css(kind.under, .5), x, y + 2 * s, wide * .4, 1.3 * s)
    } else if (biome === 'glowcap' || biome === 'thorns') {
      for (let k = 0; k < 4; k++) {
        const v = x + (random() - .5) * wide * 1.4, t = random()
        oval(ctx, css(k % 2 ? kind.top : kind.under, .5 + .3 * random()), v, lip + (y - lip) * t * .8 + s, s * (1.6 + random() * 2.6), s * (1.3 + random() * 1.4), random() * 3)
      }
    } else {
      // Loose stones, each with a lit top. Slag keeps some fire under it.
      const r = s * (3 + random() * 6), v = lip + r * .72
      const body = mix(kind.body, random() < .4 ? ink.lit : ink.dark, random() * .4)
      facet(ctx, css(mix(body, ink.dark, .5)), x - r, v, x - r * .5, v - r * .7, x + r * .6, v - r * .66, x + r, v + r * .1, x + r * .5, v + r * .7, x - r * .6, v + r * .7)
      facet(ctx, css(mix(body, ink.lit, .55)), x - r, v, x - r * .5, v - r * .7, x + r * .6, v - r * .66, x + r * .2, v - r * .1)
    }
  }
  for (let x = 0; x < w; x += s * (34 + walk() * 60)) {
    if (!intersects(bank, x, unit)) continue
    light(ctx, x, wallAt(edge, x), s * 62, s * 30, css(ink.glow, .26))
  }
  // Grazing light along the actual contact edge. The clip keeps the outside
  // half of each stroke out of the playable channel.
  ctx.beginPath()
  for (const p of edge) ctx.lineTo(...p)
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(5.6, s * 7.4)
  ctx.strokeStyle = css(mix(kind.top, ink.glow, .35), .62)
  ctx.stroke()
  ctx.lineWidth = Math.max(2.8, s * 3.8)
  const crest = ctx.createLinearGradient(0, 0, w, 0), stops = clamp(Math.round(w / unit / 1.6), 6, 40)
  for (let i = 0; i <= stops; i++) crest.addColorStop(i / stops, i % 2 ? rim : '#ffffff')
  ctx.strokeStyle = crest
  ctx.stroke()
}
