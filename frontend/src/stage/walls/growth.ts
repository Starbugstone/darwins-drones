import { mix } from '../mesh'
import { wallAt } from '../replay'
import type { Biome, Scenery } from '../vista/biomes'
import { css, pen, type Pen } from '../vista/brush'
import { gems, lantern, tuft } from '../vista/forms'
import { toadstool } from '../vista/glowcap'
import { facet, glint, light, oval, shape, wash, type Brush, type Minerals, type Random } from './paint'
import { details, intersects, type Bank } from './stone'

// Finds set into the rock face, about 100 units across, centred on zero.
type Find = (ctx: Brush, random: Random, ink: Minerals) => void

const pocket: Find = (ctx, random, { bounce, rim, shade, a, b }) => {
  ctx.rotate(random() * .8 - .4)
  ctx.scale(1 + random() * .3, .6 + random() * .4)
  light(ctx, 0, 0, 92, 62, bounce + '66')
  const ring = (r: number, k: number) => {
    ctx.beginPath()
    for (let j = 0; j < 17; j++) {
      const t = j / 17 * Math.PI * 2, c = r * (1 + .1 * Math.sin(j * 2.3 + k))
      ctx.lineTo(Math.cos(t) * c * 1.35, Math.sin(t) * c * .72)
    }
    ctx.closePath()
  }
  for (const [r, color] of [[44, shade], [40, css(mix(b, 0xffffff, .55))], [36.5, css(mix(b, 0x201040, .3))], [33, css(a)], [30, css(mix(a, b, .5))], [27.4, css(mix(a, 0xffffff, .6))], [25, '#0a0a2e']] as const) {
    ctx.fillStyle = color
    ring(r, r * .07)
    ctx.fill()
  }
  for (let i = 0; i < 13; i++) {
    const t = i * 2 * Math.PI / 13, size = .5 + random() * .55
    ctx.save()
    ctx.translate(30 * Math.cos(t), 16 * Math.sin(t))
    ctx.rotate(t - Math.PI / 2)
    ctx.scale(size, size)
    facet(ctx, wash(ctx, -7, 0, 1, 22, bounce, css(i % 2 ? a : b), rim), -8, -5, -7, 12, 0, 21, 7, 11, 8, -5)
    facet(ctx, css(0x141040, .4), 0, 21, 7, 11, 8, -5, 1, -3)
    ctx.restore()
  }
  glint(ctx, -20, -10, 7)
}

const vein = (color: (ink: Minerals) => number): Find => (ctx, random, ink) => {
  const c = color(ink)
  ctx.rotate((.1 + random() * .5) * (random() < .5 ? 1 : -1))
  light(ctx, 0, 0, 96, 34, css(c, .42))
  let x = -72, y = 0
  while (x < 66) {
    const u = x + 10 + random() * 20, v = random() * 22 - 11, d = 3 + random() * 7 * (1 - Math.abs(x) / 90)
    facet(ctx, css(ink.dark, .8), x, y - 2, u, v - 2, u, v + d + 3, x, y + 5)
    facet(ctx, wash(ctx, x, y - 4, x, y + d, '#fff6d0', css(c), css(mix(c, ink.dark, .4))), x, y, u, v, u, v + d * .8, x, y + 3)
    if (random() < .4) facet(ctx, css(c), x, y, x + 13, y - 16, x + 4, y + 2)
    x = u
    y = v
  }
}

const spiral: Find = (ctx, random, { lit, stone, dark, a }) => {
  ctx.rotate(random() * 6)
  const n = 46
  light(ctx, 2, 4, 52, 50, css(dark, .9))
  for (let i = 1; i <= n; i++) {
    const t = i / n, r = (k: number) => 37 * Math.exp(-k * 1.35), at = (k: number, q: number) => [Math.cos(k * 16) * r(k) * q, Math.sin(k * 16) * r(k) * q] as const
    facet(ctx, css(mix(mix(stone, lit, .35 + .5 * Math.max(0, Math.sin(t * 16 - 2))), i % 4 ? lit : a, .16)), ...at(t, 1), ...at(t - 1.15 / n, 1), ...at(t - 1.15 / n, .56), ...at(t, .56))
    ctx.beginPath()
    ctx.moveTo(...at(t, 1))
    ctx.lineTo(...at(t, .6))
    ctx.strokeStyle = css(dark, .42)
    ctx.lineWidth = 1.5
    ctx.stroke()
  }
}

const fish: Find = (ctx, random, { lit, dark }) => {
  ctx.rotate(random() * .6 - .3)
  oval(ctx, css(dark, .4), 0, 2, 54, 20)
  const bone = css(mix(lit, 0xffffff, .4))
  ctx.strokeStyle = bone
  ctx.lineCap = 'round'
  ctx.lineWidth = 3.4
  ctx.beginPath()
  ctx.moveTo(-24, 0)
  ctx.quadraticCurveTo(8, -7, 38, 1)
  ctx.stroke()
  ctx.lineWidth = 2
  for (let i = 0; i < 9; i++) {
    const x = -16 + i * 6, r = 14 - Math.abs(i - 2.6) * 1.7
    ctx.beginPath()
    ctx.moveTo(x + 5, -3 - r)
    ctx.quadraticCurveTo(x - 1, -3, x + 5, -2 + r)
    ctx.stroke()
  }
  shape(ctx, bone, 'M-22 -10Q-42 -13 -50 2Q-40 13 -22 10ZM38 1L54 -13Q48 1 54 14Z')
  oval(ctx, css(dark), -38, -2, 3.4, 3.4)
}

const imprint: Find = (ctx, random, { stone, lit, dark, b }) => {
  ctx.rotate(random() * 2 - 1)
  ctx.strokeStyle = css(dark, .6)
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(-42, 14)
  ctx.quadraticCurveTo(0, -4, 44, -16)
  ctx.stroke()
  for (let i = 0; i < 9; i++) {
    const t = i / 9, x = -34 + t * 74, y = 10 - t * 26, r = 19 * Math.sin((t * .8 + .18) * Math.PI)
    for (const s of [-1, 1]) {
      oval(ctx, css(dark, .5), x + 5, y + s * r * .52 + 1.4, r * .6, 3.2, s * .95)
      oval(ctx, css(mix(mix(stone, lit, .4), b, .28)), x + 4, y + s * r * .52, r * .56, 2.4, s * .95)
    }
  }
}

const nugget: Find = (ctx, random, { a, dark }) => {
  ctx.rotate(random() * .7 - .35)
  light(ctx, 0, 0, 82, 66, css(a, .6))
  facet(ctx, css(dark, .8), -36, 3, -25, -22, 6, -31, 33, -17, 38, 9, 15, 26, -20, 23)
  facet(ctx, wash(ctx, -24, -26, 22, 24, '#fff3bc', css(mix(a, 0xffe08a, .4)), css(a), css(mix(a, 0x7a2010, .6))), -31, 2, -21, -19, 5, -27, 29, -14, 33, 8, 13, 22, -17, 19)
  facet(ctx, css(0xffffff, .42), -31, 2, -21, -19, 5, -27, -8, -10)
  facet(ctx, css(0x8a2a10, .3), 29, -14, 33, 8, 13, 22, 10, 4)
  // A gnat, for company.
  const bug = css(0x4a1c14, .8)
  oval(ctx, bug, 3, 3, 3, 6, .5)
  oval(ctx, bug, 0, -4, 2.6, 2.6)
  oval(ctx, css(0xfff8e0, .55), 9, -1, 8, 2.8, -.5)
  oval(ctx, css(0xfff8e0, .55), -4, 7, 7, 2.6, 1.5)
}

const prop: Find = (ctx, random, { dark, lit, a }) => {
  const wood = mix(dark, 0x6a4034, .72), pale = mix(wood, lit, .4)
  const plank = (x: number, y: number, w: number, h: number, angle: number) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.fillStyle = css(dark, .7)
    ctx.fillRect(-w / 2 - 2, -h / 2 + 2, w + 5, h + 3)
    ctx.fillStyle = w > h ? wash(ctx, 0, -h / 2, 0, h / 2, css(pale), css(wood), css(mix(wood, dark, .5))) : wash(ctx, -w / 2, 0, w / 2, 0, css(pale), css(wood), css(mix(wood, dark, .5)))
    ctx.fillRect(-w / 2, -h / 2, w, h)
    ctx.restore()
  }
  light(ctx, 0, 6, 62, 54, css(a, .4))
  ctx.fillStyle = css(mix(dark, 0x05060f, .5))
  ctx.beginPath()
  ctx.roundRect(-30, -24, 60, 62, [16, 16, 0, 0])
  ctx.fill()
  light(ctx, 0, 4, 34, 34, css(a, .62))
  plank(-33, 10, 10, 72, .04)
  plank(33, 10, 10, 72, -.04)
  plank(0, -30, 88, 12, random() * .06 - .03)
  ctx.fillStyle = css(dark)
  ctx.fillRect(-.9, -24, 1.8, 15)
  ctx.fillStyle = css(0xffdc7a)
  ctx.fillRect(-5, -8, 10, 13)
  ctx.fillStyle = '#fffbe2'
  ctx.fillRect(-2, -5, 4, 8)
  facet(ctx, css(dark), -8, -7, 0, -14, 8, -7)
  facet(ctx, css(dark), -7, 5, 7, 5, 7, 8, -7, 8)
}

const mycelium: Find = (ctx, random, { a, b, lit, dark }) => {
  light(ctx, 0, 0, 84, 60, css(b, .4))
  ctx.lineCap = 'round'
  for (let i = 0; i < 7; i++) {
    const t = i / 7 * 6.28 + random(), r = 26 + random() * 30
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.quadraticCurveTo(Math.cos(t + .5) * r * .6, Math.sin(t + .5) * r * .4, Math.cos(t) * r * 1.3, Math.sin(t) * r * .7)
    ctx.strokeStyle = css(dark, .7)
    ctx.lineWidth = 5
    ctx.stroke()
    ctx.strokeStyle = css(mix(b, lit, .4), .9)
    ctx.lineWidth = 2
    ctx.stroke()
    oval(ctx, css(i % 2 ? a : b), Math.cos(t) * r * 1.3, Math.sin(t) * r * .7, 4, 4)
    oval(ctx, '#ffffffc0', Math.cos(t) * r * 1.3 - 1, Math.sin(t) * r * .7 - 1, 1.5, 1.5)
  }
  for (const [x, y, r] of [[-9, 3, 10], [10, 1, 12], [0, -6, 14]] as const) {
    shape(ctx, css(mix(lit, 0xffffff, .5)), `M${x - 3} ${y + 14}L${x - 2} ${y}H${x + 2}L${x + 3} ${y + 14}Z`)
    ctx.beginPath()
    ctx.ellipse(x, y, r, r * .84, 0, Math.PI, 0)
    ctx.fillStyle = wash(ctx, x - r, y - r, x + r, y, css(mix(a, 0xffffff, .5)), css(a), css(mix(a, dark, .5)))
    ctx.fill()
    oval(ctx, css(0xfff4dc, .8), x - r * .3, y - r * .4, 2, 1.5)
  }
}

const pearls: Find = (ctx, random, { a, b, lit, dark }) => {
  ctx.rotate(random() * .8 - .4)
  light(ctx, 0, 0, 74, 48, css(a, .42))
  // A scallop, still shut around something bright.
  for (const [s, color] of [[1, mix(b, dark, .4)], [.92, b]] as const) {
    ctx.fillStyle = s === 1 ? css(color) : wash(ctx, 0, -32, 0, 20, css(mix(b, 0xffffff, .65)), css(b), css(mix(b, dark, .34)))
    ctx.beginPath()
    ctx.moveTo(-7 * s, 20 * s)
    for (let i = 0; i <= 8; i++) {
      const t = Math.PI * (1.06 + .11 * i), r = 38 * s
      ctx.quadraticCurveTo(Math.cos(t - .055) * r * 1.13, Math.sin(t - .055) * r * 1.1 + 8, Math.cos(t) * r, Math.sin(t) * r + 8)
    }
    ctx.lineTo(7 * s, 20 * s)
    ctx.fill()
  }
  ctx.strokeStyle = css(mix(b, dark, .45), .6)
  ctx.lineWidth = 1.6
  for (let i = 1; i < 8; i++) {
    const t = Math.PI * (1.06 + .11 * i)
    ctx.beginPath()
    ctx.moveTo(0, 18)
    ctx.lineTo(Math.cos(t) * 33, Math.sin(t) * 33 + 8)
    ctx.stroke()
  }
  for (const [x, y, r] of [[42, 14, 6], [-44, 10, 4.6], [54, 5, 3.6]] as const) oval(ctx, wash(ctx, x - r, y - r, x + r, y + r, '#ffffff', css(lit), css(a)), x, y, r, r)
}

const bubbles: Find = (ctx, random, { a, lit, dark }) => {
  light(ctx, 0, 0, 78, 60, css(a, .4))
  for (let i = 0; i < 15; i++) {
    const x = (random() - .5) * 92, y = (random() - .5) * 58, r = 2 + random() ** 2 * 11
    oval(ctx, css(mix(a, dark, .3), .42), x, y, r, r * .92)
    ctx.beginPath()
    ctx.arc(x, y, r * .9, 2.6, 5)
    ctx.strokeStyle = css(mix(lit, 0xffffff, .6), .9)
    ctx.lineWidth = Math.max(.9, r * .16)
    ctx.stroke()
    oval(ctx, '#ffffff', x - r * .34, y - r * .36, r * .16, r * .13)
  }
}

const frozenLeaf: Find = (ctx, random, ink) => {
  light(ctx, 0, 0, 70, 56, css(ink.a, .5))
  facet(ctx, css(ink.a, .26), -46, 8, -30, -28, 16, -34, 46, -6, 30, 28, -22, 30)
  ctx.scale(.8, .8)
  if (random() < .5) fish(ctx, random, ink)
  else imprint(ctx, random, { ...ink, b: 0xffa070 })
  facet(ctx, css(0xffffff, .3), -52, 8, -36, -32, -8, -38, -34, 26)
}

const fissure: Find = (ctx, random, { a, dark }) => {
  light(ctx, 0, 0, 88, 66, css(a, .5))
  const crack = (x: number, y: number, angle: number, length: number, width: number) => {
    const xy = [x, y]
    for (let i = 0; i < 5; i++) {
      x += Math.cos(angle) * length / 5
      y += Math.sin(angle) * length / 5
      angle += random() * 1.1 - .55
      xy.push(x, y)
      if (width > 5 && i > 0 && i < 4) crack(x, y, angle + (i % 2 ? 1 : -1), length * .38, width * .5)
    }
    for (const [k, color] of [[2.2, css(dark, .9)], [1.1, css(a)], [.42, '#ffe79a']] as const) {
      ctx.beginPath()
      for (let i = 0; i < xy.length; i += 2) ctx.lineTo(xy[i]!, xy[i + 1]!)
      ctx.strokeStyle = color
      ctx.lineWidth = width * k
      ctx.stroke()
    }
  }
  ctx.lineCap = ctx.lineJoin = 'round'
  crack(-54, random() * 16 - 8, random() * .4 - .2, 108, 6)
}

const bulb: Find = (ctx, random, { a, b, lit, dark }) => {
  light(ctx, 0, 0, 66, 54, css(a, .42))
  ctx.lineCap = 'round'
  ctx.strokeStyle = css(mix(lit, 0xffffff, .3), .8)
  ctx.lineWidth = 1.7
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath()
    ctx.moveTo(i * 3, 16)
    ctx.quadraticCurveTo(i * 9, 26, i * 12 + random() * 8 - 4, 36 + random() * 14)
    ctx.stroke()
  }
  shape(ctx, css(dark, .8), 'M-25 6C-25 -14 -8 -18 0 -39C8 -18 25 -14 25 6C25 25 -25 25 -25 6Z')
  shape(ctx, wash(ctx, -20, -20, 20, 20, css(mix(a, 0xffffff, .6)), css(a), css(mix(a, dark, .55))), 'M-22 5C-22 -13 -6 -17 0 -34C6 -17 22 -13 22 5C22 22 -22 22 -22 5Z')
  for (const k of [-1, 0, 1]) shape(ctx, css(mix(a, dark, .5), .42), `M${k * 12} 17Q${k * 17} -6 0 -30Q${k * 11} -6 ${k * 8} 18Z`)
  shape(ctx, css(b), 'M0 -30Q-9 -46 -22 -45Q-15 -32 0 -30Q6 -48 20 -50Q14 -34 0 -30Z')
}

const finds: Record<Biome, readonly Find[]> = {
  geode: [pocket, vein(({ a }) => a), pocket], glowcap: [mycelium, bulb, vein(({ b }) => b)],
  mine: [nugget, prop, vein(({ a }) => a)], karst: [pearls, spiral, vein(({ a }) => a)],
  fossil: [spiral, fish, imprint, spiral], ice: [bubbles, frozenLeaf, bubbles],
  magma: [fissure, fissure, vein(({ b }) => b)], thorns: [bulb, mycelium, bulb],
}

// Finds are spaced so that two never share a glance, and they keep clear of
// the gates, the obstacles and the scene title.
export function inlays(ctx: Brush, bank: Bank, markers: number[]) {
  const { edge, biome, random: scatter, roof, unit, w, h, ink } = bank
  let previous = -1
  for (let x = scatter() * unit * 1.2; x < w; x += (1.7 + scatter() * 1.9) * unit) {
    const d = h - wallAt(edge, x), list = finds[biome]
    let k = Math.floor(scatter() * list.length)
    if (k === previous) k = (k + 1) % list.length
    if (d < 40 || markers.some(u => Math.abs(x - u) < unit * .62) || (roof && x < 210 && d < 150)) continue
    previous = k
    if (!intersects(bank, x, 1.4 * unit)) continue
    const random = details(bank, x), size = Math.min(unit * .86, d * .62) * (.72 + .28 * random()) / 100
    ctx.save()
    ctx.translate(x, wallAt(edge, x) + Math.min(d * .54, unit * (.62 + random() * .4)))
    ctx.scale(size, roof ? -size : size)
    list[k]!(ctx, random, ink)
    ctx.restore()
  }
  // The nearest lip is out of the light. It frames the view and stays plain.
  for (let x = -unit; x < w;) {
    const random = details(bank, x), d = Math.max(0, h - wallAt(edge, x)), length = (.9 + random() * 1.5) * unit
    if (intersects(bank, x, 3 * unit)) {
      const y = h - Math.min(d * .24, unit * .5) * (.3 + .7 * random()), u = x + length * (.3 + random() * .4)
      ctx.fillStyle = wash(ctx, 0, y - unit * .1, 0, h, css(mix(ink.dark, 0x050616, .4), .86), css(0x050616))
      ctx.beginPath()
      ctx.moveTo(x - .3 * length, h + 2)
      ctx.quadraticCurveTo(x, y + 4, u, y)
      ctx.quadraticCurveTo(x + length, y + 4, x + 1.3 * length, h + 2)
      ctx.fill()
    }
    x += length * .8
  }
  if (roof) light(ctx, 75, h - 24, 172, 70, '#04061bb0')
}

// Small residents of the back edge. They grow behind the lip in the colour of
// the air: low, blunt, soft and pale, so none can pass for an obstacle.
export function dressing(ctx: Brush, bank: Bank, scenery: Scenery, markers: number[], h: number) {
  const { edge, roof, unit, w, crop, biome } = bank
  const scatter = stagger(crop?.seed ?? 5)
  for (let x = scatter() * unit; x < w; x += (.5 + scatter() * 1.5) * unit) {
    const seed = Math.floor(scatter() * 2 ** 31), pick = scatter()
    if (markers.some(u => Math.abs(x - u) < unit * .9) || !intersects(bank, x, unit)) continue
    const s = unit / 100
    ctx.save()
    ctx.translate(x, roof ? h - wallAt(edge, x) : wallAt(edge, x))
    ctx.scale(s, s)
    const p = pen(ctx, scenery, seed, .4)
    ctx.globalAlpha = .82
    if (roof) hanging(p, biome, pick)
    else resting(p, biome, pick)
    ctx.restore()
  }
}

function stagger(seed: number) {
  let n = seed >>> 0
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
}

function still(p: Pen) {
  for (const { draw } of p.living) {
    p.ctx.save()
    draw(p.ctx, 0)
    p.ctx.restore()
  }
}

function stones(p: Pen) {
  const { tone, span, mood: { stone, lit, dark } } = p
  let y = 5
  for (let i = 0, r = span(12, 17); i < 3; i++, r *= .72) {
    y -= r * .6
    p.oval(tone(mix(stone, dark, .3)), 1, y + 1.5, r, r * .6)
    p.oval(p.lin(-r, y - r, r, y + r, tone(mix(stone, lit, .6)), tone(stone)), span(-2, 2), y, r, r * .56)
    y -= r * .5
  }
}

function resting(p: Pen, biome: Biome, pick: number) {
  const { mood: { a, b, lit, dark }, tone } = p
  if (pick < .16 && biome !== 'geode') return stones(p)
  if (pick < .26) {
    // A lamp on a short post. Somebody walks this way.
    p.line(tone(mix(dark, 0x4a2c34, .5)), 3, 0, 6, 0, -34)
    p.line(tone(mix(dark, 0x4a2c34, .5)), 2.4, 0, -33, 11, -36)
    p.at(11, -36, .8, .8, () => {
      const before = p.living.length
      lantern(p, 0, 0, 3)
      still({ ...p, living: p.living.slice(before) })
    })
    return
  }
  if (biome === 'glowcap') {
    toadstool(p, 0, 5, 30 + pick * 16, 15 + pick * 7, pick < .6 ? a : b, .05)
    toadstool(p, 21, 5, 16, 9, b, .1)
  } else if (biome === 'geode') gems(p, 0, 7, 28, [b, a], 5)
  else if (biome === 'ice') p.blob(p.lin(0, -18, 0, 8, tone(0xffffff), tone(mix(lit, a, .3))), -34, 9, -24, -7, -4, -18, 18, -10, 36, 9)
  else if (biome === 'magma') stones(p)
  else if (biome === 'karst' || biome === 'fossil') {
    p.at(0, 0, .9, .9, () => {
      p.blob(p.lin(-14, -20, 14, 4, tone(mix(b, 0xffffff, .6)), tone(mix(b, lit, .4))), -17, 5, -16, -11, 0, -22, 16, -11, 17, 5)
      for (let i = -2; i <= 2; i++) p.line(tone(dark, .3), 1.2, 0, 6, i * 6.4, -15 + Math.abs(i) * 3)
    })
    tuft(p, 24, 3, .8)
  } else {
    tuft(p, -10, 3, 1.3)
    tuft(p, 9, 3, 1.6)
    if (biome === 'thorns') p.oval(tone(a), 12, -20, 4, 4)
  }
}

function hanging(p: Pen, biome: Biome, pick: number) {
  const { mood: { a, b, stone, lit }, tone, span } = p
  if (pick < .3) {
    lantern(p, 0, -4, 16 + pick * 60, .8)
    p.at(0, -4, .8, .8, () => still(p))
    return
  }
  if (biome === 'ice' || biome === 'magma' || biome === 'fossil') return
  // Threads of root with a soft bead of light at the tip.
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 9 + span(-3, 3), h = span(12, 42), color = i % 2 ? a : b
    p.curve(tone(mix(stone, lit, .3)), 1.6, x, -5, x + span(-4, 4), h * .5, x, h)
    p.glow(x, h, 9, 9, color, .5)
    p.oval(tone(mix(color, 0xffffff, .3)), x, h, 2.6, 3.4)
  }
}
