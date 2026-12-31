import { mix } from '../mesh'
import { css } from '../vista/brush'
import type { Scenery } from '../vista/biomes'
import { facet, light, minerals, oval, pigment, wash, type Brush, type Minerals, type Random } from '../walls/paint'
import { face, near, solid, touches, type Area, type Edge, type Outline } from './level'

interface Cover { step: number, thin: number, thick: number, round: boolean, top: number, body: number, under: number }

// What has settled on the rock face. Lengths are hundredths of a unit. The
// colours are the ones used on the single-corridor caves.
function cover({ biome }: Scenery, { lit, stone, dark, a, b }: Minerals): Cover {
  switch (biome) {
    case 'geode': return { step: 9, thin: 4, thick: 13, round: false, top: mix(b, 0xffffff, .5), body: b, under: mix(b, dark, .7) }
    case 'ice': return { step: 21, thin: 8, thick: 20, round: true, top: 0xffffff, body: mix(lit, a, .3), under: mix(stone, a, .4) }
    case 'glowcap': return { step: 15, thin: 8, thick: 23, round: true, top: mix(b, lit, .5), body: mix(b, stone, .5), under: mix(b, dark, .72) }
    case 'thorns': return { step: 12, thin: 8, thick: 26, round: true, top: mix(b, lit, .35), body: mix(b, stone, .56), under: mix(b, dark, .78) }
    case 'mine': return { step: 17, thin: 5, thick: 11, round: false, top: mix(lit, a, .3), body: mix(stone, a, .24), under: mix(stone, dark, .6) }
    case 'fossil': return { step: 26, thin: 7, thick: 16, round: true, top: mix(lit, 0xffffff, .35), body: mix(lit, stone, .4), under: mix(stone, dark, .4) }
    case 'karst': return { step: 14, thin: 6, thick: 18, round: true, top: mix(lit, 0xffffff, .6), body: mix(lit, a, .16), under: mix(stone, dark, .3) }
    case 'magma': return { step: 12, thin: 6, thick: 14, round: false, top: mix(stone, lit, .5), body: mix(stone, dark, .4), under: a }
  }
}

type Lump = readonly [x: number, wide: number, deep: number]

/** Tongues along one face. None crosses the line it shares with a neighbour. */
export function lumps({ length, start, end }: Edge, kind: Pick<Cover, 'step' | 'thick'>, s: number, random: Random): Lump[] {
  const list: Lump[] = []
  for (let x = kind.step * s * random(); x < length;) {
    const wide = kind.step * s * (.8 + random() * .8), deep = kind.thick * s * (.45 + random() * .65)
    const middle = x + wide / 2
    if (x >= Math.max(0, -start) * deep && x + wide <= length - Math.max(0, -end) * deep) list.push([middle, wide, deep])
    x += wide * .86
  }
  return list
}

function tongue(ctx: Brush, [x, wide, deep]: Lump, round: boolean, drop: number) {
  const r = wide / 2, d = deep + drop
  ctx.moveTo(x - r * 1.1, -1)
  if (round) ctx.bezierCurveTo(x - r, d * 1.25, x + r, d * 1.25, x + r * 1.1, -1)
  else {
    ctx.lineTo(x - r * .5, d * .8)
    ctx.lineTo(x + r * .1, d)
    ctx.lineTo(x + r * .7, d * .7)
    ctx.lineTo(x + r * 1.1, -1)
  }
}

export function paintLedge(ctx: Brush, { edges, air }: Outline, scenery: Scenery, seed: number, unit: number, area: Area) {
  const ink = minerals(scenery), kind = cover(scenery, ink), s = unit / 100
  const seen: { edge: Edge, list: Lump[], random: Random }[] = []
  edges.forEach((edge, i) => {
    // Each face has its own stream, so any part repaints the same on its own.
    const random = pigment(seed ^ Math.imul(i + 1, 0x9e3779b1)), list = lumps(edge, kind, s, random)
    if (touches(edge, area, unit)) seen.push({ edge, list, random })
  })
  ctx.lineJoin = 'round'
  // A continuous coat closes every corner, then tongues break up its hem.
  for (const [drop, color] of [[7, ink.shade + 'b0'], [3, css(kind.under)], [0, css(kind.body)]] as const) {
    ctx.strokeStyle = ctx.fillStyle = color
    ctx.lineWidth = 2 * (kind.thin + drop) * s
    ctx.stroke(air)
    for (const { edge, list } of seen) {
      ctx.save()
      face(ctx, edge)
      ctx.beginPath()
      for (const lump of list) tongue(ctx, lump, kind.round, drop * s)
      ctx.fill()
      ctx.restore()
    }
  }
  for (const { edge, list, random } of seen) {
    ctx.save()
    face(ctx, edge)
    for (const [i, [x, wide, deep]] of list.entries()) {
      const r = wide / 2
      if (scenery.biome === 'geode') {
        facet(ctx, wash(ctx, 0, 0, 0, deep, '#ffffff', css(mix(i % 3 ? ink.b : ink.a, 0xffffff, .3)), css(kind.under)), x - r * .8, -1, x + r * .5, -1, x + r * .3, deep * .7, x, deep, x - r * .5, deep * .6)
        facet(ctx, css(ink.dark, .35), x + r * .5, 0, x + r * .3, deep * .7, x, deep, x + r * .08, 1)
      } else if (kind.round) {
        oval(ctx, css(kind.top, .66), x - r * .2, deep * .36, r * .8, deep * .24, -.1)
        if (random() < .4) oval(ctx, css(kind.under, .5), x + r * (random() - .5), deep * .62, r * .28, deep * .12)
      } else {
        const d = deep * .62
        facet(ctx, css(mix(kind.body, ink.lit, .2 + random() * .4)), x - r, 0, x + r * .8, 0, x + r * .5, d * .6, x - r * .5, d)
      }
    }
    ctx.restore()
  }
  // The contact line is the edge itself. The clip keeps its outer half out of
  // the air, so it never looks closer than it is.
  ctx.lineWidth = Math.max(5.6, s * 7.4)
  ctx.strokeStyle = css(mix(kind.top, ink.glow, .35), .62)
  ctx.stroke(air)
  ctx.lineWidth = Math.max(2.8, s * 3.8)
  ctx.strokeStyle = css(mix(ink.lit, 0xffffff, .75))
  ctx.stroke(air)
}

interface Find { x: number, y: number, angle: number, r: number, kind: number, seed: number }

// Old workings and minerals, set only where the rock is thick enough to hold
// them. They stay clear of every face, so none can look like a ledge.
export function finds({ edges }: Outline, seed: number, unit: number): Find[] {
  const random = pigment(seed ^ 0x2f6b1d), list: Find[] = []
  for (const edge of edges) {
    for (let x = unit * (.4 + random() * 1.4); x < edge.length - unit * .4; x += unit * (1.7 + random() * 1.8)) {
      const depth = unit * (.78 + random() * .3), large = unit * (.42 + random() * .12), kind = random(), own = Math.floor(random() * 2 ** 31)
      const u = edge.x + edge.dx * x - edge.dy * depth, v = edge.y + edge.dy * x + edge.dx * depth
      // Behind a thin wall there may be another passage.
      if (!solid(edges, u, v)) continue
      // Shrink to fit a thin wall between two passages, or leave it plain.
      const r = Math.min(large, Math.min(...edges.map(other => near(other, u, v))) / 1.1)
      if (r < unit * .22) continue
      if (list.some(other => Math.hypot(other.x - u, other.y - v) < unit * 1.5)) continue
      list.push({ x: u, y: v, angle: Math.atan2(edge.dy, edge.dx), r, kind, seed: own })
    }
  }
  return list
}

function gems(ctx: Brush, random: Random, { a, b, dark }: Minerals) {
  light(ctx, 0, 0, 110, 90, css(b, .4))
  for (const [x, turn, h] of [[-34, -.62, 62], [32, .58, 66], [-15, -.24, 88], [14, .26, 82], [0, 0, 104]] as const) {
    const color = random() < .5 ? a : b, w = 13 + random() * 5
    ctx.save()
    ctx.translate(x * .5, 46)
    ctx.rotate(turn)
    facet(ctx, wash(ctx, 0, -h, 0, 0, css(mix(color, 0xffffff, .7)), css(color), css(mix(color, dark, .7))), -w, 0, -w, -h * .76, -w * .1, -h, w * .2, 0)
    facet(ctx, wash(ctx, 0, -h, 0, 0, css(mix(color, dark, .1)), css(mix(color, dark, .8))), w * .2, 0, -w * .1, -h, w, -h * .72, w, 0)
    ctx.restore()
  }
}

function seam(ctx: Brush, random: Random, { glow, dark }: Minerals) {
  light(ctx, 0, 0, 130, 60, css(glow, .4))
  ctx.rotate(random() * .7 - .35)
  const xy = Array.from({ length: 8 }, (_, i) => [i * 24 - 84, random() * 40 - 20] as const)
  for (const [width, color] of [[17, css(dark)], [9, css(glow)], [3.4, css(mix(glow, 0xffffff, .7))]] as const) {
    ctx.beginPath()
    for (const [x, y] of xy) ctx.lineTo(x, y)
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke()
  }
}

// A service hatch from whoever flew here first: brass, rivets and a lamp that
// still works.
function hatch(ctx: Brush, random: Random, { stone, lit, dark, a }: Minerals) {
  const metal = mix(stone, 0x8b93a8, .5)
  light(ctx, 0, 0, 120, 100, css(a, .3))
  ctx.beginPath()
  ctx.roundRect(-72, -50, 144, 104, 26)
  ctx.fillStyle = css(mix(dark, 0x05060f, .5))
  ctx.fill()
  ctx.beginPath()
  ctx.roundRect(-67, -50, 134, 94, 22)
  ctx.fillStyle = wash(ctx, 0, -50, 0, 44, css(mix(metal, lit, .5)), css(metal), css(mix(metal, dark, .6)))
  ctx.fill()
  ctx.beginPath()
  ctx.roundRect(-44, -24, 88, 42, 21)
  ctx.fillStyle = css(mix(dark, 0x05060f, .4))
  ctx.fill()
  ctx.beginPath()
  ctx.roundRect(-36, -16, 72, 26, 13)
  ctx.fillStyle = wash(ctx, -36, 0, 36, 0, css(a), css(mix(a, 0xffffff, .7)), css(a))
  ctx.fill()
  const on = Math.floor(random() * 3)
  for (let i = 0; i < 3; i++) oval(ctx, css(i === on ? mix(a, 0xffffff, .5) : mix(metal, dark, .5)), (i - 1) * 17, 31, 4.6, 4.6)
  for (const [x, y] of [[-53, -37], [53, -37], [-53, 31], [53, 31]] as const) {
    oval(ctx, css(dark, .7), x, y + 1.6, 5, 5)
    oval(ctx, css(mix(metal, 0xffffff, .5)), x, y, 4, 4)
  }
}

export function paintFinds(ctx: Brush, list: readonly Find[], scenery: Scenery, area: Area) {
  const ink = minerals(scenery)
  const crystal = scenery.biome === 'geode' || scenery.biome === 'ice' ? .7 : scenery.biome === 'mine' || scenery.biome === 'fossil' ? .2 : .36
  for (const { x, y, angle, r, kind, seed } of list) {
    const reach = r * 2
    if (x + reach < area.x || x - reach > area.x + area.w || y + reach < area.y || y - reach > area.y + area.h) continue
    const random = pigment(seed)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.scale(r / 100, r / 100)
    ctx.lineJoin = ctx.lineCap = 'round'
    if (kind < crystal) gems(ctx, random, ink)
    else if (kind < crystal + .28) hatch(ctx, random, ink)
    else seam(ctx, random, ink)
    ctx.restore()
  }
}
