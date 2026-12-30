import { wallAt, type View } from '../replay'
import { facet, glint, light, oval, shape, wash, type Brush, type Random } from './paint'
import type { Bank } from './stone'

export interface Hazard {
  kind: 'ice' | 'magma' | 'thorns'
  side: 'roof' | 'floor'
  start: number
  tip: number
  end: number
}

// The measured obstacle: a straight run up to one knot and back down. Every
// spike, plate and horn is placed against that outline and stands upright, so
// a steep or lopsided one keeps its character instead of being sheared.
interface Peak {
  a: number
  b: number
  x: number
  y: number
  span: number
  rise: number
  unit: number
  top: (u: number) => number
  foot: (u: number) => number
  random: Random
}

// Outer pieces first. The tallest stands in front, at the recorded peak.
function ranks(n: number) {
  return Array.from({ length: n }, (_, i) => (i + .5) / n).sort((u, v) => Math.abs(v - .5) - Math.abs(u - .5))
}

function body(ctx: Brush, { a, b, x, y, top, foot, unit }: Peak, deep: number, ink: CanvasGradient) {
  ctx.beginPath()
  ctx.moveTo(a, top(a) - 2)
  ctx.lineTo(x, y - 3)
  ctx.lineTo(b, top(b) - 2)
  const low = unit * deep
  ctx.bezierCurveTo(b - (b - x) * .3, foot(b) + low, x + (b - x) * .3, foot(x) + low * 1.5, x, foot(x) + low * 1.4)
  ctx.bezierCurveTo(x - (x - a) * .3, foot(x) + low * 1.5, a + (x - a) * .3, foot(a) + low, a, top(a) - 2)
  ctx.fillStyle = ink
  ctx.fill()
}

function icicle(ctx: Brush, x: number, y: number, w: number, h: number, lean: number) {
  const ink = wash(ctx, 0, y, 0, y + h, '#ffffff', '#a5f7ff', '#3ba6f5', '#2347b4')
  const m = x + w * .1, foot = x + lean
  facet(ctx, wash(ctx, 0, y, 0, y + h, '#c9fbff', '#2b86e4', '#1c2f94', '#141f68'), x, y, x + w * .24, y + h * .36, foot + w * .5, y + h, foot + w * .08, y + h * 1.06, m, y + h * .4)
  facet(ctx, ink, x, y, m, y + h * .4, foot + w * .08, y + h * 1.06, foot - w * .5, y + h, x - w * .25, y + h * .38)
  facet(ctx, '#ffffffd0', x, y + 1, x - w * .06, y + h * .4, foot - w * .28, y + h * .86, x - w * .2, y + h * .42)
  facet(ctx, '#e4feff9c', x - w * .24, y + h * .5, m, y + h * .4, m + 1, y + h * .47, x - w * .28, y + h * .62)
}

function ice(ctx: Brush, peak: Peak) {
  const { x, y, span, rise, top, foot, unit, random } = peak
  light(ctx, x, y + rise * .7, span * .56, rise + unit * .5, '#38c9ffcc')
  body(ctx, peak, .16, wash(ctx, 0, y, 0, foot(x) + unit * .25, '#9ff4ff', '#2d7fe6', '#2338a8', '#1f3c98'))
  const n = Math.max(7, Math.round(span / unit * 5))
  for (const t of ranks(n)) {
    const u = peak.a + span * t, h = foot(u) - top(u) + unit * (.1 + random() * .16)
    icicle(ctx, u, top(u) - 1, span / n * (1 + random() * .5), h, (t - .5) * span * .05)
  }
  icicle(ctx, x, y - 3, span / n * 2.1, foot(x) - y + unit * .24, 0)
  // Broken ice heaped where the cluster meets the rock.
  for (let i = 0; i < 22; i++) {
    const u = peak.a + span * (.02 + .96 * random()), v = foot(u) + unit * (.04 + random() * .2), r = unit * (.06 + random() * .11)
    facet(ctx, wash(ctx, u, v - r, u, v + r, '#e8ffff', '#5cc3ff', '#2549a6'), u - r, v + r * .5, u - r * .3, v - r, u + r * .7, v - r * .5, u + r, v + r * .6)
  }
  glint(ctx, x - span * .02, y + rise * .34, unit * .11)
  glint(ctx, x + span * .17, top(x + span * .17) + unit * .13, unit * .06)
}

function magma(ctx: Brush, peak: Peak) {
  const { a, x, y, span, rise, top, foot, unit, random } = peak
  light(ctx, x, y + rise * .7, span * .6, rise + unit * .6, '#ff4a12e0')
  body(ctx, peak, .42, wash(ctx, 0, y, 0, foot(x) + unit * .5, '#fffbd0', '#ffd23e', '#ff8a1c', '#f43a14', '#8a1626'))
  // Slabs of crust ride the melt. The seams between them are the danger.
  const columns = Math.max(6, Math.round(span / unit * 3.4))
  for (let row = 2; row >= 0; row--) {
    for (let i = 0; i < columns; i++) {
      const u = a + span * (i + .5 + (row % 2 ? .4 : 0) + (random() - .5) * .3) / columns
      const deep = foot(u) - top(u) + unit * .26, v = top(u) + unit * .1 + deep * (row + .42) / 3
      if (u > a + span - 4 || deep < unit * .16) continue
      const w = span / columns * (.36 + random() * .12), h = Math.min(deep / 3.4, unit * .2) * (.8 + random() * .3), tilt = (wallAt([[a, top(a)], [x, y], [peak.b, top(peak.b)]], u + 4) - top(u)) / 4
      const at = (p: number, q: number) => [u + p * w, v + q * h + p * w * tilt * .8] as const
      const plate = [...at(-1, .1), ...at(-.55, -.8), ...at(.4, -.9), ...at(1, -.1), ...at(.6, .85), ...at(-.4, .9)]
      facet(ctx, '#2a0a1e', ...plate.map((k, j) => j % 2 ? k + unit * .022 : k))
      facet(ctx, wash(ctx, 0, v - h, 0, v + h, '#7c2c34', '#40162c', '#240d22'), ...plate)
      facet(ctx, '#ff9e4a', ...at(-1, .1), ...at(-.55, -.8), ...at(.4, -.9), ...at(.3, -.6), ...at(-.46, -.52))
    }
  }
  // Blisters about to burst along the crest.
  for (const t of [.16, .3, .43, .58, .71, .86]) {
    const u = a + span * (t + (random() - .5) * .04), r = unit * (.035 + random() * .05), v = top(u) + r * .8
    light(ctx, u, v, r * 4, r * 4, '#ffc23ca0')
    oval(ctx, wash(ctx, u - r, v - r, u + r, v + r, '#fffde0', '#ffd54a', '#ff7a1a'), u, v, r, r)
  }
  light(ctx, x, y + unit * .08, unit * .34, unit * .26, '#fff3a8c0')
  for (let i = 0; i < 16; i++) {
    const r = unit * (.006 + random() ** 3 * .02)
    oval(ctx, i % 2 ? '#ff7a2a' : '#ffe06a', a + span * random(), foot(x) + unit * (random() * .5 - .1), r, r * 1.4, -.4)
  }
}

function horn(ctx: Brush, x: number, y: number, w: number, h: number, bend: number) {
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.quadraticCurveTo(x + w * .16 + bend * .2, y + h * .5, x + bend + w * .62, y + h)
  ctx.lineTo(x + bend - w * .62, y + h)
  ctx.quadraticCurveTo(x - w * .34 + bend * .2, y + h * .5, x, y)
  ctx.fillStyle = wash(ctx, 0, y, 0, y + h, '#fffde0', '#ffd66a', '#ff5a72', '#a01458')
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(x, y + 1)
  ctx.quadraticCurveTo(x - w * .22 + bend * .2, y + h * .5, x + bend - w * .42, y + h * .94)
  ctx.strokeStyle = '#fff3c4b0'
  ctx.lineWidth = Math.max(1, w * .1)
  ctx.stroke()
}

function thorns(ctx: Brush, peak: Peak) {
  const { a, x, y, span, rise, top, foot, unit, random } = peak
  light(ctx, x, y + rise * .7, span * .56, rise + unit * .5, '#ff2c84b8')
  body(ctx, peak, .3, wash(ctx, 0, y, 0, foot(x) + unit * .4, '#8c1c54', '#54103f', '#2c0a30', '#160822'))
  // Canes that follow the outline from below, rolling over one another.
  const cane = (from: number, to: number, drop: number, width: number, turn: number) => {
    const xy = Array.from({ length: 25 }, (_, i) => {
      const t = from + (to - from) * i / 24, u = a + span * t
      return [u, top(u) + unit * (drop + .075 * Math.sin(i * .72 + turn))] as const
    })
    for (const [k, dy, color] of [[1.42, .04, '#1e0620'], [1, 0, '#8f1a50'], [.56, -.16, '#dc3a68'], [.16, -.3, '#ffb890']] as const) {
      ctx.beginPath()
      for (const [u, v] of xy) ctx.lineTo(u, v + dy * width)
      ctx.strokeStyle = color
      ctx.lineWidth = width * k
      ctx.lineCap = 'round'
      ctx.stroke()
    }
  }
  const count = Math.max(8, Math.round(span / unit * 5)), low = Math.min(1.6, (foot(x) - y) / unit * .72)
  for (let i = 1; i < count; i++) {
    const u = a + span * i / count
    if (foot(u) - top(u) > unit * .3) horn(ctx, u, top(u) + unit * .24, unit * .12, unit * .36, (.5 - i / count) * unit * .3)
  }
  // Fill a tall one to its foot, or the hollow reads as a doorway.
  for (let drop = low * 1.5, i = 0; drop > .3; drop -= .15, i++) {
    const inset = Math.min(.36, drop * .24)
    cane(inset, 1 - inset, drop, unit * (.09 + .02 * (i % 2)), i * 2.4)
  }
  for (const t of ranks(count)) {
    const u = a + span * t, h = Math.min(foot(u) - top(u) + unit * .16, unit * (.3 + random() * .14))
    horn(ctx, u, top(u) - 1, unit * (.12 + random() * .05), h, (.5 - t) * unit * .26)
  }
  cane(.02, .99, .25, unit * .125, 5.2)
  horn(ctx, x, y - 3, unit * .2, Math.max(rise * .56, unit * .3), unit * .03)
  // The leaves are honest about it: green stops where the bite begins.
  for (const [t, s, r] of [[.02, 1, -.5], [.13, .8, .2], [.88, -.8, -.2], [.98, -1, .5]] as const) {
    const u = a + span * t
    ctx.save()
    ctx.translate(u, foot(u) + unit * .16)
    ctx.rotate(r)
    ctx.scale(s * unit / 100, unit / 100)
    shape(ctx, '#0c2a30', 'M-3 5Q10 -21 41 -17L33 -5L39 -2Q20 17 -3 5Z')
    shape(ctx, wash(ctx, 0, -16, 34, 8, '#dbff74', '#4fc254', '#127048'), 'M0 2Q11 -18 37 -15L29 -5L34 -2Q17 12 0 2Z')
    ctx.restore()
  }
  for (const t of [.09, .19, .84, .93]) {
    const u = a + span * t, v = foot(u) + unit * (.02 + random() * .1), r = unit * (.03 + random() * .018)
    light(ctx, u, v, 4 * r, 4 * r, '#ff468fa0')
    oval(ctx, wash(ctx, u - r, v - r, u + r, v + r, '#ffc0d8', '#ff3f86', '#a80f50'), u, v, r, r)
    oval(ctx, '#fff6d8', u - r * .3, v - r * .4, r * .3, r * .24)
  }
}

export function paintHazard(ctx: Brush, bank: Bank, view: View, hazard: Hazard) {
  const { edge, random, unit } = bank
  const a = view.x(hazard.start), b = view.x(hazard.end), x = view.x(hazard.tip)
  const y = wallAt(edge, x), start = wallAt(edge, a), end = wallAt(edge, b)
  const base = (u: number) => start + (end - start) * (u - a) / (b - a)
  const rise = Math.max(base(x) - y, unit * .18)
  const peak: Peak = {
    a, b, x, y, span: b - a, rise, random,
    // Seen from far away the whole cluster shrinks with its outline.
    unit: Math.min(unit, (b - a) * .5),
    top: u => wallAt(edge, u),
    foot: u => Math.max(base(u), wallAt(edge, u)) + unit * .04,
  }
  ctx.save()
  ctx.lineJoin = 'round'
  if (hazard.kind === 'ice') ice(ctx, peak)
  else if (hazard.kind === 'magma') magma(ctx, peak)
  else thorns(ctx, peak)
  ctx.restore()

  // One hot line, a different colour from any ordinary ledge.
  ctx.lineJoin = 'round'
  for (const [color, width] of [[{ ice: '#1b6dffb0', magma: '#ff3b10c0', thorns: '#ff1f7ab8' }[hazard.kind], 9], [{ ice: '#f4ffff', magma: '#fff07a', thorns: '#ffe07a' }[hazard.kind], 4.2]] as const) {
    ctx.beginPath()
    ctx.moveTo(a, start)
    for (const p of edge) if (p[0] > a && p[0] < b) ctx.lineTo(...p)
    ctx.lineTo(b, end)
    ctx.strokeStyle = color
    ctx.lineWidth = Math.max(width * .7, unit * width / 100)
    ctx.stroke()
  }
}
