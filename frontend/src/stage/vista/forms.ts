import { mix } from '../mesh'
import type { Biome } from './biomes'
import { css, type Pen } from './brush'

// Standing rock. Each takes the centre of its crown and grows downwards well
// past the frame, so no base ever reads as a second floor.
type Mass = (p: Pen, x: number, top: number, w: number, h: number) => void

const crag: Mass = (p, x, top, w, h) => {
  const { span, random, tone, mood: { lit, stone, dark, a } } = p
  const n = Math.max(4, Math.round(h / 44))
  const L: number[][] = [], M: number[][] = [], R: number[][] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n, half = w * (.3 + .26 * t ** .8)
    const y = top + t * h
    L.push([x - half * span(.84, 1.14), y + (i ? span(-9, 9) : 4)])
    M.push([x + w * (span(-.1, .1) - .04), y + (i ? span(-9, 9) : 8)])
    R.push([x + half * span(.84, 1.14), y + (i ? span(-9, 9) : 1)])
  }
  for (let i = 0; i < n; i++) {
    const [a0, b0, c0] = [L[i]!, M[i]!, R[i]!], [a1, b1, c1] = [L[i + 1]!, M[i + 1]!, R[i + 1]!]
    const left = mix(stone, lit, span(.12, .5) * (1 - .4 * i / n)), low = mix(stone, dark, span(0, .4))
    p.poly(tone(left), ...a0, ...b0, ...b1)
    p.poly(tone(mix(left, stone, .55)), ...a0, ...b1, ...a1)
    p.poly(tone(low), ...b0, ...c0, ...b1)
    p.poly(tone(mix(low, dark, .5)), ...c0, ...c1, ...b1)
    // A chipped ledge catches the light where two courses meet.
    if (random() < .7) {
      p.poly(tone(mix(left, lit, .6)), ...a1, a1[0]! + (b1[0]! - a1[0]!) * span(.5, .9), a1[1]! + (b1[1]! - a1[1]!) * .6 - 2,
        b1[0]! - 4, b1[1]! + 5, a1[0]! + 6, a1[1]! + span(5, 11))
    }
    p.line(tone(dark, .5), 1.4, ...b0, ...b1)
  }
  const [l, m, r] = [L[0]!, M[0]!, R[0]!]
  p.poly(tone(mix(lit, stone, .18)), ...l, l[0]! + w * .12, l[1]! - 6, r[0]! - w * .1, r[1]! - 7, ...r, ...m)
  p.line(tone(lit), 1.8, ...l, l[0]! + w * .12, l[1]! - 6, r[0]! - w * .1, r[1]! - 7, ...r)
  p.line(tone(mix(a, stone, .35), .6), 1.6, ...R.slice(0, 4).flat())
}

const columns: Mass = (p, x, top, w, h) => {
  const { span, tone, mood: { lit, stone, dark } } = p
  const n = Math.max(3, Math.round(w / 21)), cw = w / n
  for (const row of [0, 1]) {
    for (let i = -1; i <= n; i++) {
      const u = (i + .5 * row) / n - .5 + .25 / n
      if (Math.abs(u) > .56) continue
      const cx = x + u * w + cw / 2, half = cw * .56
      const ty = top + Math.abs(u) ** 1.6 * h * .62 + span(-14, 16) + row * span(12, 34) - (row ? 0 : 8)
      const fall = top + h
      const deep = row ? 0 : .32
      const face = mix(mix(stone, lit, span(.16, .42)), dark, deep), side = mix(stone, dark, .45 + deep * .6)
      p.poly(p.lin(0, ty, 0, ty + h * .7, tone(face), tone(mix(face, stone, .7)), tone(dark)),
        cx - half, ty, cx + half * .28, ty + 5, cx + half * .28, fall, cx - half, fall)
      p.poly(p.lin(0, ty, 0, ty + h * .7, tone(side), tone(dark)),
        cx + half * .28, ty + 5, cx + half, ty, cx + half, fall, cx + half * .28, fall)
      p.poly(tone(mix(lit, stone, .12 + deep)), cx - half, ty, cx - half * .4, ty - 5, cx + half * .5, ty - 5.5, cx + half, ty,
        cx + half * .28, ty + 5)
      p.line(tone(lit, .7), 1.1, cx - half, ty, cx - half * .4, ty - 5, cx + half * .5, ty - 5.5, cx + half, ty)
      for (let y = ty + span(18, 44); y < ty + h * .62; y += span(26, 62)) {
        p.line(tone(dark, .7), 1.6, cx - half, y, cx + half * .28, y + 5, cx + half, y)
        p.line(tone(lit, .22), 1, cx - half, y + 2, cx + half * .28, y + 7)
      }
    }
  }
}

const slabs: Mass = (p, x, top, w, h) => {
  const { span, random, tone, mood: { lit, stone, dark, b } } = p
  let y = top, half = w * .3
  for (let i = 0; y < top + h; i++) {
    const thick = span(9, 27), next = Math.min(w * .58, half + span(-.045, .09) * w)
    const l = x - next + span(-4, 4), r = x + next + span(-4, 4)
    const warm = random() < .3 ? mix(stone, b, .22) : mix(stone, lit, random() * .3)
    const bend = span(-3, 3)
    p.poly(p.lin(l, 0, r, 0, tone(mix(warm, lit, .42)), tone(warm), tone(mix(warm, dark, .62))),
      l, y + 2, l + 5, y, r - 6, y + bend, r, y + bend + 3, r - 2, y + thick - 2, r - 8, y + thick + 2, l + 4, y + thick + 1, l - 1, y + thick - 4)
    p.line(tone(mix(lit, warm, .2), .85), 1.7, l + 1, y + 2, l + 5, y + .4, r - 6, y + bend)
    p.line(tone(dark, .62), 2, l + 3, y + thick, r - 7, y + thick + 1)
    for (let k = 0; k < 2; k++) {
      const u = span(l + 8, r - 10)
      p.line(tone(dark, .38), 1.3, u, y + 3, u + span(-3, 3), y + thick * span(.4, .95))
    }
    half = next
    y += thick
  }
}

const flow: Mass = (p, x, top, w, h) => {
  const { span, tone, mood: { lit, stone, dark } } = p
  const n = Math.max(5, Math.round(h / 38)), left: number[] = [], right: number[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n, half = w * (.1 + .46 * t ** .66) + (i % 2 ? 1 : -1) * w * .035
    left.push(x - half + span(-2, 2), top + t * h)
    right.unshift(x + half + span(-2, 2), top + t * h + 5)
  }
  const outline = [x - w * .05, top - 6, ...left, ...right, x + w * .06, top - 5]
  p.blob(p.lin(x - w * .5, 0, x + w * .5, 0, tone(mix(stone, lit, .62)), tone(mix(stone, lit, .2)), tone(stone), tone(mix(stone, dark, .72))), ...outline)
  p.within(outline, true, () => {
    // Ribs of flowstone, then scalloped lips where the water once paused.
    for (let i = 0; i < 9; i++) {
      const u = i / 8 - .5, bright = i % 2 === 0
      p.curve(tone(bright ? lit : dark, bright ? .42 - .3 * u : .2 + .2 * u), w * span(.018, .045),
        x + u * w * .16, top - 4, x + u * w * .55, top + h * .3, x + u * w * .86, top + h * .66, x + u * w * 1.06, top + h)
    }
    for (let y = top + span(24, 40); y < top + h * .8; y += span(34, 58)) {
      const t = (y - top) / h, half = w * (.12 + .5 * t ** .66), k = 5
      for (let i = 0; i < k; i++) {
        const u = x - half + (i + .5) * 2 * half / k, r = half / k * 1.14
        p.oval(tone(dark, .28), u + 1, y + r * .55, r, r * .9)
        p.oval(p.lin(0, y - r, 0, y + r, tone(mix(lit, stone, .1 + .1 * i)), tone(mix(stone, dark, .1 * i))), u, y, r, r * .74)
      }
    }
  })
}

const bergs: Mass = (p, x, top, w, h) => {
  const { span, tone, mood: { lit, stone, dark, a } } = p
  const n = Math.max(2, Math.round(w / 52))
  // Outer blocks first. The middle one stands in front, at exactly `top`.
  for (let i = n - 1; i >= 0; i--) {
    const u = (i % 2 ? -1 : 1) * Math.ceil(i / 2) / n
    const cx = x + u * w * .72, cw = w / n * span(1.05, 1.5), ty = top + 6 + (i ? Math.abs(u) * h * .5 + span(4, 18) : 0)
    const l = cx - cw / 2, r = cx + cw / 2, m = cx + cw * span(-.12, .16), low = top + h
    const tip = cx + cw * span(-.3, .1)
    p.poly(p.lin(0, ty, 0, low, tone(mix(stone, lit, .72)), tone(mix(stone, a, .28)), tone(stone), tone(dark)),
      l, ty + 26, tip, ty - 4, m, ty + 22, m + cw * .06, low, l - cw * .12, low)
    p.poly(p.lin(0, ty, 0, low, tone(mix(stone, a, .5)), tone(mix(stone, dark, .4)), tone(dark)),
      tip, ty - 4, r, ty + 34, r + cw * .1, low, m + cw * .06, low, m, ty + 22)
    // Trapped air and old fractures, seen through the clear face.
    for (let k = 0; k < 4; k++) {
      const y = ty + span(38, h * .55), s = span(.2, .8)
      p.poly(tone(lit, span(.12, .34)), l + cw * .06, y, l + cw * s * .6, y - span(8, 26), l + cw * s * .6 + 5, y - 4, l + cw * .1, y + span(6, 12))
    }
    p.line(tone(lit, .8), 1.6, tip, ty - 2, m, ty + 22, m + cw * .02, ty + h * .4)
    p.blob(tone(mix(lit, 0xffffff, .5)), l - 3, ty + 33, l + cw * .1, ty + 14, tip - 4, ty - 9, tip + cw * .2, ty - 5, r + 3, ty + 31,
      r - cw * .12, ty + 38, r - cw * .22, ty + 27, m + 3, ty + 25, m - cw * .1, ty + 35, l + cw * .2, ty + 26, l + cw * .1, ty + 42)
    p.blob(tone(mix(stone, lit, .5), .7), m, ty + 23, r - cw * .22, ty + 24, r + 2, ty + 32, r - cw * .12, ty + 38, r - cw * .22, ty + 29)
  }
}

const mound: Mass = (p, x, top, w, h) => {
  const { span, random, tone, mood: { lit, stone, dark, b } } = p
  const half = w * .56
  const body = [x - half, top + h, x - half * .96, top + h * .4, x - half * .72, top + 14, x - half * .2, top - 7, x + half * .3, top - 4,
    x + half * .8, top + 18, x + half, top + h * .44, x + half * 1.04, top + h]
  p.blob(p.lin(x - half, top, x + half, top + h * .3, tone(mix(stone, lit, .22)), tone(stone), tone(dark)), ...body)
  p.within(body, true, () => {
    for (let i = 0; i < 11; i++) {
      const u = x + span(-half, half), y = top + span(34, h * .6), r = span(5, 15)
      p.oval(tone(dark, .55), u + 1.5, y + 2.5, r, r * .72)
      p.oval(p.lin(u - r, y - r, u + r, y + r, tone(mix(stone, lit, .5)), tone(mix(stone, dark, .3))), u, y, r, r * .68, span(-.3, .3))
    }
  })
  // A thick quilt of moss, pulled down over the shoulders in tongues.
  const moss: number[] = [], k = 9
  for (let i = 0; i <= k; i++) {
    const u = i / k * 2 - 1
    moss.push(x + u * half * .93, top + 10 + Math.abs(u) ** 3 * 26 + (i % 2 ? span(14, 34) : span(0, 7)))
  }
  const cover = [x - half * .9, top + 24, x - half * .6, top + 1, x - half * .1, top - 12, x + half * .4, top - 7, x + half * .9, top + 26]
  const green = mix(b, stone, .5)
  p.blob(tone(mix(green, dark, .62)), ...cover, ...moss.map((v, i) => i % 2 ? v + 5 : v).reduce<number[]>((o, v, i, all) => (i % 2 ? [all[i - 1]!, v, ...o] : o), []))
  p.blob(p.lin(x, top - 12, x, top + 40, tone(mix(green, lit, .5)), tone(green), tone(mix(green, dark, .42))), ...cover,
    ...moss.reduce<number[]>((o, v, i, all) => (i % 2 ? [all[i - 1]!, v, ...o] : o), []))
  p.curve(tone(mix(b, lit, .5), .75), 2, x - half * .74, top + 7, x - half * .4, top - 5, x, top - 9, x + half * .4, top - 5, x + half * .72, top + 9)
  for (let i = 0; i < 5; i++) if (random() < .8) tuft(p, x + span(-.66, .66) * half, top - 3, span(.5, 1))
}

const tangle: Mass = (p, x, top, w, h) => {
  const { span, tone, mood: { lit, stone, dark } } = p
  mound(p, x, top + 12, w * .92, h)
  for (let i = 0; i < 5; i++) {
    const s = i % 2 ? 1 : -1, reach = w * span(.3, .62), width = span(5, 12)
    const xy = [x + s * w * .08 * i * .5, top + 14, x + s * reach * .3, top - span(2, 26), x + s * reach, top + span(16, 40),
      x + s * reach * .86, top + h * .42, x + s * reach * 1.2, top + h * .8]
    p.curve(tone(dark), width + 3, ...xy)
    p.curve(tone(mix(stone, 0x6a4a5a, .45)), width, ...xy)
    p.curve(tone(mix(lit, 0xd8a890, .35), .6), width * .26, ...xy.map((v, k) => v - (k % 2 ? width * .24 : width * .1)))
  }
}

export const masses: Record<Biome, Mass> = {
  geode: crag, glowcap: mound, mine: slabs, karst: flow, fossil: slabs, ice: bergs, magma: columns, thorns: tangle,
}

// A landmark stands on whatever the cave around it is made of.
export const rock: Mass = (p, x, top, w, h) => masses[p.biome](p, x, top, w, h)

export function tuft(p: Pen, x: number, y: number, s: number) {
  const { span, tone, mood: { b, stone, lit, dark } } = p
  for (let i = -2; i <= 2; i++) {
    const h = s * span(10, 24), lean = i * s * 5 + span(-2, 2)
    p.poly(p.lin(0, y - h, 0, y, tone(mix(b, lit, .3)), tone(mix(stone, dark, .3))), x + i * 2 * s - 2 * s, y + 3, x + lean, y - h, x + i * 2 * s + 1.6 * s, y + 3)
  }
}

// A single terminated prism with a lit, a middle and a turned face.
export function gem(p: Pen, x: number, y: number, h: number, w: number, angle: number, color: number) {
  const { span, tone, mood: { dark } } = p
  const cut = h * span(.72, .8), m = span(-.16, .1) * w
  p.at(x, y, 1, 1, () => {
    const pale = mix(color, 0xffffff, .62), deep = mix(color, dark, .6)
    p.poly(p.lin(0, -h, 0, 0, tone(pale), tone(color), tone(mix(color, dark, .45)), tone(dark)), -w / 2, -cut, m, -cut + w * .3, m, 6, -w * .4, 6)
    p.poly(p.lin(0, -h, 0, 0, tone(mix(color, pale, .3)), tone(deep), tone(dark)), m, -cut + w * .3, w / 2, -cut + w * .06, w * .4, 6, m, 6)
    p.poly(tone(mix(pale, color, .16)), -w / 2, -cut, w * .02, -h, m, -cut + w * .3)
    p.poly(tone(mix(color, pale, .46)), w * .02, -h, w / 2, -cut + w * .06, m, -cut + w * .3)
    const y = -cut * span(.35, .7)
    p.poly(tone(pale, .34), -w * .44, y, m, y - w * .4, m, y - w * .06, -w * .43, y + w * .4)
    p.poly(tone(pale, .2), m + 1, y + w * .7, w * .4, y + w * .2, w * .4, y + w * .42, m + 1, y + w * .95)
    p.line(tone(0xffffff, .82), Math.max(.8, w * .035), -w / 2, -cut, w * .02, -h, w / 2, -cut + w * .06)
    p.line(tone(pale, .8), Math.max(.8, w * .04), -w / 2, -cut, m, -cut + w * .3, w / 2, -cut + w * .06)
    p.line(tone(pale, .55), Math.max(.7, w * .03), m, -cut + w * .3, m, -cut * .2)
  }, angle)
}

export function gems(p: Pen, x: number, y: number, size: number, colors: number[], count = 6) {
  const { span, pick } = p
  p.glow(x, y - size * .4, size * 1.2, size, colors[0]!, .3)
  const order = Array.from({ length: count }, (_, i) => (i + .5) / count - .5).sort((u, v) => Math.abs(v) - Math.abs(u))
  for (const u of order) {
    const h = size * (1.06 - 1.1 * Math.abs(u)) * span(.8, 1.12)
    gem(p, x + u * size * .8, y + Math.abs(u) * 8, h, h * span(.2, .29) + 3, u * span(1, 1.5), pick(colors))
  }
}

export function lantern(p: Pen, x: number, y: number, drop: number, s = 1) {
  const { span, tone, mood: { dark, lamp, lit } } = p
  const phase = span(0, 6), pace = span(.7, 1.1), ink = tone(mix(dark, 0x0a0d22, .4)), rim = tone(lit, .7)
  p.at(x, y, s, s, () => p.live((ctx, t) => {
    ctx.rotate(.06 * Math.sin(t * pace + phase) * Math.min(1, t))
    const light = ctx.createRadialGradient(0, drop + 8, 1, 0, drop + 8, 34)
    light.addColorStop(0, css(lamp, .62 + .1 * Math.sin(t * 2.3 + phase)))
    light.addColorStop(1, css(lamp, 0))
    ctx.fillStyle = light
    ctx.fillRect(-34, drop - 26, 68, 68)
    ctx.strokeStyle = ink
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(0, drop)
    ctx.stroke()
    ctx.fillStyle = css(lamp)
    ctx.fillRect(-4.4, drop + 3, 8.8, 11)
    ctx.fillStyle = '#fffbe4'
    ctx.fillRect(-2, drop + 5, 4, 7)
    ctx.fillStyle = ink
    ctx.beginPath()
    ctx.moveTo(-6.5, drop + 4)
    ctx.lineTo(0, drop - 3)
    ctx.lineTo(6.5, drop + 4)
    ctx.fill()
    ctx.fillRect(-5.6, drop + 13, 11.2, 2.6)
    ctx.fillStyle = rim
    ctx.fillRect(-5, drop + 3, 10, .9)
  }))
}

export function pane(p: Pen, x: number, y: number, w: number, h: number, arch = false) {
  const { tone, mood: { lamp, dark } } = p
  const { ctx } = p
  // Light doesn't fade into the air the way stone does.
  p.glow(x, y, w * 2.6, h * 2.1, lamp, .46)
  ctx.beginPath()
  ctx.roundRect(x - w * .64, y - h * .62, w * 1.28, h * 1.24, arch ? [w * .64, w * .64, 1, 1] : 1)
  ctx.fillStyle = tone(dark, .72)
  ctx.fill()
  ctx.beginPath()
  ctx.roundRect(x - w / 2, y - h / 2, w, h, arch ? [w / 2, w / 2, 1, 1] : 1)
  ctx.fillStyle = p.lin(0, y - h / 2, 0, y + h / 2, css(0xfffae0), css(mix(lamp, 0xffffff, .12)), css(mix(lamp, 0xf07a2c, .42)))
  ctx.fill()
  p.line(tone(dark, .8), Math.max(.8, w * .1), x, y - h / 2, x, y + h / 2)
  p.line(tone(dark, .8), Math.max(.8, w * .1), x - w / 2, y, x + w / 2, y)
}

// A crooked little house. Everyone who lives down here built their own.
export function house(p: Pen, x: number, y: number, s: number, roof: number) {
  const { span, tone, mood: { dark, lit, stone } } = p
  const lean = span(-.05, .05), tall = span(26, 36)
  p.at(x, y, s, s, () => {
    p.poly(p.lin(-15, 0, 15, 0, tone(mix(stone, lit, .5)), tone(mix(stone, dark, .15)), tone(mix(stone, dark, .7))), -14, 4, -15, -tall, 15, -tall, 14, 4)
    p.line(tone(dark, .6), 1.6, -14, -tall * .48, 14, -tall * .48)
    p.line(tone(dark, .6), 1.6, -5, -tall, -9, -tall * .5)
    pane(p, -6, -tall * .72, 7, 8, true)
    pane(p, 6.5, -tall * .68, 6, 7)
    p.path(tone(mix(dark, roof, .2)), 'M1 4V-9Q5 -14 9 -9V4Z')
    p.blob(tone(mix(roof, dark, .55)), -21, -tall + 5, 21, -tall + 5, 17, -tall - 2, 5, -tall - 23, 1, -tall - 27, -6, -tall - 18, -18, -tall - 1)
    p.blob(p.lin(-18, 0, 18, 0, tone(mix(roof, 0xffffff, .3)), tone(roof), tone(mix(roof, dark, .5))),
      -20, -tall + 2, 20, -tall + 2, 15, -tall - 5, 4, -tall - 24, 0, -tall - 28, -6, -tall - 19, -17, -tall - 4)
    for (let i = 0; i < 3; i++) p.curve(tone(dark, .32), 1.3, -15 + i * 3.4, -tall - 3 - i * 6, 0, -tall + 1 - i * 6, 15 - i * 3.4, -tall - 3 - i * 6)
    p.poly(tone(mix(stone, dark, .4)), 7, -tall - 13, 7, -tall - 27, 13, -tall - 27, 13, -tall - 6)
    p.line(tone(lit, .7), 1.6, 6, -tall - 27, 14, -tall - 27)
  }, lean)
}

export function bridge(p: Pen, x: number, y: number, u: number, v: number, sag: number, lamps = 0) {
  const { span, tone, mood: { dark, lit } } = p
  const wood = tone(mix(dark, 0x3c2438, .5)), n = Math.max(6, Math.round(Math.abs(u - x) / 9))
  const bow = (t: number, up: number): [number, number] => [x + (u - x) * t, y + (v - y) * t + 4 * sag * t * (1 - t) - up]
  const rope = (up: number) => Array.from({ length: 13 }, (_, i) => bow(i / 12, up)).flat()
  p.curve(wood, 1.4, ...rope(15))
  for (let i = 0; i <= n; i++) {
    const [a, b] = bow(i / n, 0)
    if (i % 3 === 0) p.line(wood, 1.7, a, b, a, b - 15)
    p.line(wood, 3.4, a - 2.4, b + span(-.7, .7), a + 2.6, b + span(-.7, .7))
  }
  p.curve(tone(lit, .5), .9, ...rope(1.8))
  for (let i = 1; i <= lamps; i++) {
    const [a, b] = bow(i / (lamps + 1), 14)
    lantern(p, a, b, 3, .62)
  }
}

export function ladder(p: Pen, x: number, y: number, h: number, s = 1) {
  const ink = p.tone(mix(p.mood.dark, 0x3c2438, .4))
  p.line(ink, 1.6 * s, x - 4 * s, y, x - 4 * s, y - h)
  p.line(ink, 1.6 * s, x + 4 * s, y, x + 4 * s, y - h)
  for (let k = 4; k < h; k += 7 * s) p.line(ink, 1.4 * s, x - 4 * s, y - k, x + 4 * s, y - k)
}

// Water or melt. The sheet is painted; only the bright threads travel.
export function cascade(p: Pen, x: number, y: number, w: number, h: number, molten = false) {
  const { span, tone, mood: { a, b, glow } } = p
  const body = molten ? a : mix(a, glow, .25), crest = molten ? 0xffe28a : 0xf2ffff
  p.glow(x, y + h * .5, w * 1.6, h * .7, body, molten ? .5 : .26)
  p.blob(p.lin(0, y, 0, y + h, tone(crest, .95), tone(body, .85), tone(body, .55), tone(body, 0)),
    x - w * .5, y - 3, x + w * .5, y - 3, x + w * .52, y + h * .3, x + w * .7, y + h * 1.02, x - w * .7, y + h * 1.02, x - w * .54, y + h * .3)
  for (let i = 0; i < 7; i++) {
    const u = span(-.44, .44), end = span(.45, .95)
    p.curve(p.lin(0, y, 0, y + h * end, tone(crest, .85), tone(crest, 0)), span(.8, w * .07 + 1), x + u * w, y, x + u * w * 1.04, y + h * end * .5, x + u * w * 1.35, y + h * end)
  }
  p.curve(tone(crest), 2.4, x - w * .52, y + 1, x - w * .2, y - 4, x + w * .2, y - 3, x + w * .52, y + 1)
  const ink = css(crest, .75), phase = random7(p)
  p.at(x, y, 1, 1, () => p.live((ctx, t) => {
    ctx.strokeStyle = ink
    ctx.lineCap = 'round'
    for (let i = 0; i < 7; i++) {
      const f = (t * (molten ? .16 : .5) + phase[i]!) % 1
      const u = ((i + .5) / 7 - .5) * w * (.86 + .4 * f)
      ctx.globalAlpha = Math.sin(f * Math.PI) * .7
      ctx.lineWidth = 1 + phase[6 - i]! * w * .05
      ctx.beginPath()
      ctx.moveTo(u, h * f * .9)
      ctx.lineTo(u * 1.03, h * (f * .9 + .09))
      ctx.stroke()
    }
  }))
  p.glow(x, y + h, w * 1.5, molten ? 18 : 24, molten ? crest : 0xe8ffff, .42)
}
const random7 = (p: Pen) => Array.from({ length: 7 }, () => p.random())

// Stalactites, icicles, roots and lamp-moss. Anchored above the frame.
export function drape(p: Pen, biome: Biome, x: number, y: number, w: number, len: number) {
  const { span, random, tone, pick, mood: { lit, stone, dark, a, b } } = p
  if (biome === 'geode') {
    p.at(x, y, 1, -1, () => crag(p, 0, -len * .42, w, len))
    p.at(x, y + len * .36, 1, -1, () => gems(p, 0, 0, len * .5, [a, b, mix(a, b, .5)], 5))
  } else if (biome === 'magma') {
    p.at(x, y, 1, -1, () => columns(p, 0, -len, w, len * 1.5))
  } else if (biome === 'karst' || biome === 'ice') {
    // Folds of flowstone, or ice that has already dropped its points. They end
    // blunt and pale. Only an obstacle hangs to a sharp tip.
    const n = Math.max(3, Math.round(w / 21)), cold = biome === 'ice'
    const air = (color: number) => mix(color, p.mood.haze, .3)
    for (let i = 0; i < n; i++) {
      const u = (i * 3 % n + .5) / n - .5, h = len * .82 * (1 - 1.2 * Math.abs(u)) * span(.6, 1.05), r = w / n * span(.62, .95)
      const cx = x + u * w
      const ink = p.lin(cx - r, 0, cx + r, 0, tone(air(mix(stone, lit, cold ? .8 : .6))), tone(air(cold ? mix(stone, a, .4) : mix(stone, lit, .3))), tone(air(mix(stone, dark, .3))))
      if (cold) p.poly(ink, cx - r, y - 60, cx + r, y - 60, cx + r * .82, y + h * .7, cx + r * .4, y + h * .84, cx - r * .34, y + h * .78, cx - r * .84, y + h * .62)
      else p.blob(ink, cx - r, y - 60, cx + r, y - 60, cx + r, y + h * .5, cx + r * .82, y + h * .94, cx, y + h * 1.04, cx - r * .82, y + h * .9, cx - r, y + h * .5)
      p.line(tone(air(lit), .5), 1.4, cx - r * .72, y - 40, cx - r * .6, y + h * .56)
      if (!cold) for (let k = 0; k < 3; k++) p.curve(tone(dark, .16), 1.4, cx - r * .8, y + h * k * .2, cx, y + h * k * .2 + 6, cx + r * .8, y + h * k * .2)
    }
  } else if (biome === 'mine') {
    const wood = tone(mix(dark, 0x4a2c34, .55))
    p.line(wood, 9, x - w * .5, y - 60, x - w * .44, y + len * .36)
    p.line(wood, 9, x + w * .5, y - 60, x + w * .46, y + len * .3)
    p.line(wood, 10, x - w * .62, y + len * .26, x + w * .62, y + len * .22)
    p.line(tone(lit, .5), 1.8, x - w * .62, y + len * .26 - 5, x + w * .62, y + len * .22 - 5)
    p.line(wood, 5, x - w * .46, y + len * .1, x - w * .16, y + len * .24)
    lantern(p, x + w * .16, y + len * .26, len * .34, 1.1)
    p.line(wood, 1.6, x - w * .2, y + len * .25, x - w * .2, y + len * .74)
    p.at(x - w * .2, y + len * .74, 1, 1, () => p.path(wood, 'M-11 0H11L8 17H-8ZM-1.5 0V-7H1.5V0Z'))
  } else if (biome === 'fossil') {
    // Prayer flags strung between two hanging shelves.
    p.at(x - w * .5, y, 1, -1, () => slabs(p, 0, -len * .34, w * .42, len * .7))
    p.at(x + w * .5, y, 1, -1, () => slabs(p, 0, -len * .24, w * .36, len * .6))
    const left = x - w * .44, right = x + w * .44, sag = len * .34, top = y + len * .26
    p.curve(tone(dark), 1.4, left, top, x, top + sag * 2, right, top - 4)
    for (let i = 1; i < 9; i++) {
      const t = i / 9, u = left + (right - left) * t, v = top + sag * 4 * t * (1 - t) - 4 * t
      p.poly(tone([a, b, lit][i % 3]!), u - 5, v - 1, u + 5, v - 1, u + 4, v + 11, u, v + 7, u - 4, v + 11)
    }
  } else {
    const thorn = biome === 'thorns'
    for (let i = 0; i < Math.max(4, w / 13); i++) {
      const u = x + span(-.5, .5) * w, h = len * span(.35, 1), s = span(-14, 14)
      p.curve(tone(mix(stone, dark, .4)), span(1.4, 3), u, y - 60, u + s, y + h * .4, u - s * .4, y + h)
      if (thorn && random() < .6) {
        for (let k = 1; k < 7; k++) {
          const t = k / 7, lx = u + s * 2 * t * (1 - t) - s * .4 * t * t, ly = y - 40 + (h + 40) * t, dir = k % 2 ? 1 : -1, r = span(5, 10)
          p.blob(tone(mix(mix(b, stone, .55), k % 2 ? lit : dark, .3)), lx, ly, lx + dir * r * .5, ly - r * .5, lx + dir * r * 1.3, ly + r * .3, lx + dir * r * .4, ly + r * .3)
        }
      } else {
        const color = pick([a, b]), ex = u - s * .4, ey = y + h
        p.glow(ex, ey, 20, 20, color, .4)
        p.blob(p.lin(0, ey - 7, 0, ey + 8, tone(mix(color, dark, .4)), tone(color), tone(mix(color, 0xffffff, .6))), ex - 6, ey + 7, ex - 4, ey - 5, ex + 4, ey - 5, ex + 6, ey + 7, ex, ey + 4)
      }
    }
  }
}

export function mist(p: Pen, x: number, y: number, w: number, alpha = .5) {
  p.glow(x, y, w, w * .17, mix(p.mood.haze, p.mood.glow, .3), alpha)
}
