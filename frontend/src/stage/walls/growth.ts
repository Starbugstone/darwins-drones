import { wallAt } from '../replay'
import { facet, glint, light, minerals, oval, shape, wash, type Brush, type Random, type Theme } from './paint'
import { details, intersects, type Bank } from './stone'

// A curling frond, with the leaves progressively closing around the stem.
function fern(ctx: Brush, random: Random, edge: string, shadow: string) {
  const count = 6 + Math.floor(random() * 5)
  shape(ctx, shadow, 'M-2 0 Q-8 -55 33 -74 Q-4 -55 2 0')
  for (let i = 0; i < count; i++) {
    const t = i / count, r = (.52 + .64 * Math.sin(t * Math.PI)) * (1 - .52 * t)
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.translate(39 * t * t - 6 * t, 36 * t * t - 110 * t)
      ctx.rotate(.92 * t - .08 + side * (.14 + random() * .28))
      ctx.scale(side * r, r * (.67 + .57 * random()))
      shape(ctx, wash(ctx, 3, 0, 15, -12, shadow, shadow, edge),
        'M-1 0 C7 -9 14 -6 21 -14 Q14 1 -1 0')
      ctx.restore()
    }
  }
}

function fan(ctx: Brush, random: Random, edge: string) {
  const lean = random() - .5
  for (let i = 0; i < 9; i++) {
    ctx.save()
    ctx.rotate(lean + (i - 4) * .32)
    ctx.scale(.49 + random() * .85, .32 + random() * .74)
    shape(ctx, wash(ctx, 0, -67, 1, -24, edge, '#0f1232', '#040617'),
      'M0 0 Q-17 -33 4 -61 Q4 -49 10 -41 L5 -42 L11 -36 Q13 -16 0 0')
    shape(ctx, '#04051bc7', 'M0 0 Q-2 -31 4 -61 Q-4 -21 0 0')
    ctx.restore()
  }
}

// Bent roots drape over the nearer rock and the cut ends of the foliage.
function roots(ctx: Brush, bank: Bank) {
  const { w, h, unit, edge, theme, random: scatter } = bank
  const { bounce, rim } = minerals[theme]
  for (let x = scatter() * unit; x < w; x += (2.1 + scatter() * 2.7) * unit) {
    if (!intersects(bank, x, 2 * unit)) continue
    const random = details(bank, x)
    const length = unit * (1.15 + random() * 1.53)
    const height = Math.min(h - wallAt(edge, x), unit * 1.6)
    if (height < 48) continue
    ctx.save()
    ctx.translate(x, h + random() * height * .11)
    ctx.scale((random() > .5 ? 1 : -1) * length / 182, height * (.65 + random() * .51) / 108)
    ctx.rotate((random() - .5) * .28)
    light(ctx, 22, -18, 83, 56, bounce + '48')
    shape(ctx, wash(ctx, 0, -31, 0, -11, '#202244', '#080924', '#030515'),
      'M-94 1 Q-53 -45 -3 -20 C32 -2 41 -36 84 -16 Q107 -6 99 10 Q72 -21 38 -5 Q9 4 -14 -14 Q-36 -14 -45 -32 Q-41 -21 -34 -19 Q-69 -20 -84 9')
    shape(ctx, wash(ctx, -60, 0, 76, 0, bounce + '00', rim + '5c', bounce + '00'),
      'M-76 -13 Q-36 -38 -3 -20 C32 -2 41 -36 84 -16 Q65 -22 44 -16 Q17 -3 -4 -18 Q-40 -35 -76 -13')
    shape(ctx, '#04051a', 'M-39 4 Q-28 -27 -1 -26 Q19 -27 13 -46 Q22 -37 14 -29 Q33 -32 38 -42 Q34 -26 4 -22 Q-20 -21 -22 7')
    for (let i = 0; i < 7; i++) {
      ctx.save()
      ctx.translate(24 + i * 7, -11 - i * 1.4)
      ctx.rotate(random() * 1.54 - .7)
      const r = .3 + random() * .85
      ctx.scale(r, r)
      shape(ctx, wash(ctx, 0, -29, 0, -9, bounce, '#09122a', '#03061a'),
        'M0 0 Q-11 -18 13 -30 Q4 -18 5 -11 L8 -14 Q8 -5 0 0')
      ctx.restore()
    }
    ctx.restore()
  }
}

function lanterns(ctx: Brush, random: Random, theme: Theme) {
  const { bounce, rim } = minerals[theme]
  const petal = theme === 'thorns' ? '#ff5aa3' : theme === 'crystal' ? '#39f9e3' : rim
  const n = Math.floor(3 + 5 * random())
  light(ctx, 1, -24, 68, 51, bounce + '65')
  for (let i = 0; i < n; i++) {
    ctx.save()
    ctx.rotate((i / n - .42) * 1.86)
    const s = .35 + .71 * random()
    ctx.scale(s, s)
    shape(ctx, wash(ctx, 0, 0, 0, -55, '#080d28', bounce, rim),
      'M-1 2 Q-6 -26 9 -49 Q-2 -26 2 3')
    shape(ctx, wash(ctx, 0, -24, 14, -34, '#10113b', bounce),
      'M0 -16 Q1 -28 15 -31 Q7 -19 0 -16')
    light(ctx, 9, -49, 22, 24, petal + '96')
    shape(ctx, wash(ctx, 6, -55, 11, -42, '#fffdd8', petal, bounce),
      'M7 -42 Q-1 -54 12 -57 Q17 -49 7 -42')
    oval(ctx, '#fffedd', 8, -52, 1.8, 2.8, .36)
    ctx.restore()
  }
}

// A pocket of ore seen end-on. The larger planes grow inwards from
// the dark geode, with a much finer necklace of grains on its rim.
function pocket(ctx: Brush, random: Random, theme: Theme) {
  const { bounce, rim, shade } = minerals[theme]
  ctx.rotate(random() * 1.14 - .57)
  ctx.scale(1.1 + random() * .36, .44 + random() * .67)
  light(ctx, -8, 4, 94, 58, bounce + '7b')
  oval(ctx, '#070926', 0, 0, 52, 21)
  light(ctx, 0, 0, 46, 22, bounce + 'bc')
  const count = 11 + Math.floor(random() * 7)
  for (let i = 0; i < count; i++) {
    const a = i * 2 * Math.PI / count
    ctx.save()
    ctx.translate(44 * Math.cos(a), 20 * Math.sin(a))
    ctx.rotate(a - Math.PI / 2 + random() * .72 - .36)
    const r = .47 + random() * .84
    ctx.scale(r, r)
    if (theme === 'magma') {
      light(ctx, 0, -3, 21, 21, '#ff342672')
      oval(ctx, wash(ctx, 0, -10, 0, 8, '#ffd248', bounce, '#551037'), 0, -4, 8, 6)
      facet(ctx, '#29122e', -10, 4, -7, -6, -1, -4, 7, -6, 11, 6)
    } else {
      facet(ctx, wash(ctx, -7, 0, 1, -19, shade, bounce, rim),
        -11, 6, -7, -12, 0, -18, 8, -10, 10, 6)
      facet(ctx, wash(ctx, 6, 4, 1, -15, shade, bounce), 0, -18, 8, -10, 10, 6, -2, 1)
      facet(ctx, '#fffcdba8', -7, -12, 0, -18, 5, -12, -1, -9)
    }
    ctx.restore()
  }
  light(ctx, -5, -4, 39, 20, bounce + 'a8')
  for (let i = 0; i < 32; i++) {
    const a = random() * 6.28, r = .77 + random() * .58
    const n = .42 + random() ** 2 * 1.84
    oval(ctx, i % 3 ? bounce : rim, 51 * r * Math.cos(a), 22 * r * Math.sin(a), n, n)
  }
  glint(ctx, -23, -8, 5.6)
}

function vein(ctx: Brush, random: Random, theme: Theme) {
  const { bounce, rim } = minerals[theme]
  ctx.rotate((.12 + random() * .36) * (random() < .5 ? 1 : -1))
  light(ctx, 0, 0, 101, 28, bounce + '65')
  const ridge = wash(ctx, -76, 0, 68, 0, bounce + '00', bounce, rim, bounce, bounce + '00')
  let x = -76, y = 5
  while (x < 68) {
    const u = x + 7 + random() * 24, v = random() * 14 - 7
    const d = 13 * random()
    facet(ctx, '#06051fcd', x, y, u, v, u - 5, v + d, x - 5, y + 3)
    facet(ctx, ridge, x, y, u, v, u - 3, v + .43 * d, x + 2, y + 1)
    if (random() < .4) facet(ctx, ridge, x, y, x + 10, y - 16, x + 3, y)
    for (let j = 0; j < 5; j++) {
      const size = .5 + random() * random() * 2
      oval(ctx, ridge, x + random() * 16, y + (random() - .45) * 28, size, size * .72)
    }
    x = u
    y = v
  }
}

// Banded agate exposed in a fracture. The nested layers share a broken
// outline, but accrete more heavily on one side of the cavity.
export function agate(ctx: Brush, bank: Bank, screen: number, markers: number[]) {
  const { crop, unit, edge, theme, h } = bank
  if (!crop) return
  const { rim, bounce, shade } = minerals[theme]
  for (let i = Math.floor(crop.from / screen); i * screen < crop.to; i++) {
    const random = details(bank, (i + .5) * screen)
    const x = (i + .34 + .32 * random()) * screen
    const lip = wallAt(edge, x)
    const r = Math.min((h - lip) * .17, unit * (.22 + random() * .14))
    if (r < 10 || markers.some(u => Math.abs(x - u) < 3 * r)) continue
    ctx.save()
    ctx.translate(x, lip + 1.8 * r)
    ctx.rotate((random() - .5) * .85)
    ctx.scale(r * 1.47, r)
    light(ctx, 0, 0, 1.9, 1.36, bounce + '65')
    const ring = new Path2D()
    for (let j = 0; j < 19; j++) {
      const a = j * Math.PI * 2 / 19
      const cut = .84 + random() * .22
      ring.lineTo(Math.cos(a) * cut, Math.sin(a) * (cut + .16 * Math.cos(3 * a)))
    }
    ring.closePath()
    for (const color of [shade, bounce + 'a4', shade, rim + 'bd', bounce, shade, bounce + 'b8', '#06102e']) {
      ctx.fillStyle = color
      ctx.fill(ring)
      ctx.translate(-.024, .031)
      ctx.scale(.88, .85)
    }
    light(ctx, -.1, .34, 1, .68, rim + 'ac')
    glint(ctx, .41, .21, .5)
    ctx.restore()
  }
}

// Group lights into pools and leave stretches of rock in between.
// Keep ornament away from the plate in the upper left and the gates.
export function understory(ctx: Brush, bank: Bank, markers: number[]) {
  const { edge, theme, random: scatter, roof, unit, w, h } = bank
  const { bounce, rim, shade } = minerals[theme]
  let x = scatter() * unit * .64, lastPocket = -Infinity
  for (; x < w; x += (.72 + scatter() * 1.39) * unit) {
    const d = h - wallAt(edge, x)
    if (d < 26 || markers.some(u => Math.abs(x - u) < unit * .55)) continue
    if (roof && x < 198 && d < 145) continue
    const random = details(bank, x)
    const size = Math.min(d, unit * 1.5) * (.36 + .36 * random())
    const mineral = random() < (theme === 'thorns' ? .22 : .64)
    const y = h - d * (mineral ? .42 + random() * .22 : .3)
    const geode = mineral && x - lastPocket >= unit * 3 && random() >= .41
    if (geode) lastPocket = x
    if (!intersects(bank, x, 2 * unit)) continue
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(size / 88, size / 88)
    if (!mineral) lanterns(ctx, random, theme)
    else if (geode) pocket(ctx, random, theme)
    else vein(ctx, random, theme)
    ctx.restore()
  }
  // The unlit, nearest lip crosses in front of the light pockets.
  for (let x = -unit; x < w;) {
    const random = details(bank, x)
    const d = Math.max(0, h - wallAt(edge, x))
    const y = h - d * (.12 + .28 * random())
    const length = (.48 + random() * 1.41) * unit
    if (!intersects(bank, x, 3 * unit)) {
      x += length * .87
      continue
    }
    const lift = (.025 + .13 * random()) * d
    const u = x + length * (.3 + random() * .41)
    const end = x + length
    facet(ctx, wash(ctx, x, y - lift, x, h, shade, '#04061a', '#030515'),
      x - .24 * length, h + 1, x, y, u, y - lift, end, y + lift, end + .31 * length, h + 1)
    facet(ctx, wash(ctx, x, y, end, y + lift, bounce + '1a', rim + '48', bounce + '05'),
      x, y, u, y - lift, end, y + lift, u + length * .09, y - lift * .45)
    if (random() < (theme === 'thorns' ? .98 : .77) && d > 38) {
      ctx.save()
      ctx.translate(u, y + d * .09)
      const scale = Math.min(unit * 1.35, d) * (.43 + random() * .46) / 100
      ctx.scale(scale * (random() < .5 ? 1 : -1), scale)
      light(ctx, 0, -24, 66, 52, bounce + '43')
      if (random() < .49) fan(ctx, random, rim + 'ab')
      else {
        fern(ctx, random, bounce + '7d', '#060a20')
        ctx.rotate(-.8)
        ctx.scale(-.58, .7)
        fern(ctx, random, rim + '59', '#040819')
      }
      ctx.restore()
    }
    x += length * .87
  }
  roots(ctx, bank)
  if (roof) light(ctx, 75, h - 24, 172, 70, '#04061bcc')
}
