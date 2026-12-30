import { mix } from '../mesh'
import { css, type Pen } from './brush'
import { bridge, gem, gems, house, ladder, lantern, mist, rock } from './forms'

// Every landmark stands on y = 0, rises about 320 and is centred on x = 0.
export type Landmark = (p: Pen) => void

// A cracked geode the size of a town hall, with someone living on its lip.
export const geodeEgg: Landmark = p => {
  const { tone, span, mood: { lit, stone, dark, a, b } } = p
  rock(p, -128, -74, 120, 320)
  rock(p, 132, -46, 130, 300)
  const shell = (r: number, wobble: number) => Array.from({ length: 22 }, (_, i) => {
    const t = i / 22 * Math.PI * 2, k = r * (1 + wobble * Math.sin(i * 2.7))
    return [Math.cos(t) * k * .98, -158 + Math.sin(t) * k * 1.08]
  }).flat()
  p.glow(0, -158, 230, 220, a, .34)
  p.blob(p.lin(-140, -270, 130, -30, tone(mix(stone, lit, .6)), tone(stone), tone(dark)), ...shell(148, .03))
  p.within(shell(147, .03), true, () => {
    for (let i = 0; i < 24; i++) {
      const t = span(0, 6.28), r = span(118, 146), s = span(8, 22)
      p.oval(tone(i % 2 ? mix(stone, lit, .4) : dark, .4), Math.cos(t) * r, -158 + Math.sin(t) * r * 1.06, s, s * .6, t)
    }
  })
  const bands = [mix(dark, b, .3), lit, mix(b, dark, .35), b, mix(a, 0xffffff, .5), mix(a, b, .5), mix(dark, a, .3), dark]
  bands.forEach((color, i) => p.blob(tone(color), ...shell(122 - i * 6.4, .035 + i * .004)))
  p.within(shell(77, .06), true, () => {
    p.glow(0, -158, 90, 96, a, .85)
    p.glow(-8, -150, 46, 50, 0xffffff, .6)
    for (let i = 0; i < 20; i++) {
      const t = i / 20 * Math.PI * 2 + span(-.08, .08), h = span(26, 54)
      gem(p, Math.cos(t) * 84, -158 + Math.sin(t) * 90, h, h * .42, t - Math.PI / 2, i % 3 ? a : b)
    }
  })
  p.curve(tone(0xffffff, .7), 2.6, -108, -238, -66, -286, -4, -308, 52, -296)
  house(p, 118, -46, .92, b)
  house(p, 154, -42, .68, a)
  ladder(p, 86, -40, 66)
  gems(p, -128, -70, 78, [b, a, mix(a, b, .5)], 6)
  lantern(p, 96, -128, 4, .8)
  p.live((ctx, t) => {
    // Light turning over inside the hollow.
    for (let i = 0; i < 6; i++) {
      const f = (t * .06 + i / 6) % 1, u = Math.sin(i * 4.1 + t * .4) * 34
      ctx.globalAlpha = Math.sin(f * Math.PI) * .8
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(u, -108 - f * 100, 1.7, 0, 7)
      ctx.fill()
    }
  })
}

// Prisms grown into a cathedral. The street lamps came much later.
export const prismSpires: Landmark = p => {
  const { tone, mood: { a, b, lit } } = p
  const c = mix(a, b, .5)
  p.glow(0, -170, 210, 220, a, .3)
  rock(p, 8, -40, 300, 300)
  for (const [x, h, w, tilt, color] of [[-96, 210, 48, -.24, b], [98, 236, 54, .2, a], [-52, 292, 60, -.09, a], [50, 268, 50, .1, c], [0, 336, 72, .015, b],
    [-132, 128, 34, -.42, c], [136, 140, 38, .4, b], [-28, 172, 42, -.16, c], [34, 154, 40, .2, a], [78, 98, 30, .42, b], [-80, 104, 30, -.5, a]] as const) {
    gem(p, x, -28, h, w, tilt, color)
  }
  p.glow(4, -66, 150, 60, lit, .34)
  rock(p, -168, -52, 84, 260)
  rock(p, 176, -84, 88, 300)
  bridge(p, -140, -52, 146, -84, 26, 3)
  house(p, 178, -84, .86, b)
  mist(p, 0, 4, 230, .5)
}

// Islands held up by nothing but their own crystals.
export const driftIsles: Landmark = p => {
  const { span, tone, mood: { a, b, lit, dark, stone } } = p
  p.glow(10, -190, 220, 170, b, .28)
  const isle = (x: number, y: number, w: number, rate: number, dress: () => void) => {
    p.glow(x, y + w * .5, w * .7, w * .6, a, .34)
    for (const [u, h, t] of [[-.26, .5, -.2], [.24, .56, .24], [0, .84, 0]] as const) {
      p.at(x + u * w, y + 12, 1, -1, () => gem(p, 0, 0, w * h, w * .2, t, u ? b : a))
    }
    const under = [x - w * .52, y, x - w * .34, y + w * .17, x - w * .1, y + w * .3, x + w * .16, y + w * .24, x + w * .4, y + w * .14, x + w * .52, y - 1]
    p.poly(p.lin(x - w / 2, 0, x + w / 2, 0, tone(mix(stone, lit, .55)), tone(stone), tone(dark)), ...under)
    for (let i = 0; i < 5; i++) {
      const u = x + span(-.36, .3) * w
      p.poly(tone(i % 2 ? dark : lit, .3), u, y + 3, u + w * .11, y + 4, u + w * .05, y + w * span(.09, .2))
    }
    p.blob(tone(mix(lit, stone, .2)), x - w * .54, y + 2, x - w * .3, y - 7, x + w * .3, y - 7, x + w * .54, y + 1, x, y + 8)
    dress()
    p.live((ctx, t) => {
      ctx.strokeStyle = css(a, .5)
      ctx.lineWidth = 1.4
      for (let k = 0; k < 2; k++) {
        const f = (t * rate + k / 2) % 1
        ctx.globalAlpha = (1 - f) * Math.min(1, f * 5) * .6
        ctx.beginPath()
        ctx.ellipse(x, y + w * (.5 + f * .4), w * (.1 + f * .32), w * (.03 + f * .06), 0, 0, 7)
        ctx.stroke()
      }
    })
  }
  isle(-116, -196, 128, .12, () => gems(p, -122, -196, 74, [b, a], 5))
  isle(118, -236, 104, .1, () => {
    house(p, 104, -238, .74, a)
    gem(p, 142, -236, 50, 16, .2, b)
  })
  isle(6, -118, 168, .09, () => {
    gems(p, 46, -118, 92, [a, mix(a, b, .5), b], 6)
    house(p, -38, -120, 1, b)
  })
  bridge(p, -62, -196, -30, -126, 8)
  bridge(p, 60, -124, 84, -232, 4)
  rock(p, -150, 6, 110, 220)
  rock(p, 160, -8, 124, 220)
  mist(p, 0, 0, 230, .5)
}

// A natural window onto a brighter hollow, with a hammock slung across it.
export const moonWindow: Landmark = p => {
  const { ctx, span, tone, mood: { a, b, lit, stone, dark, glow } } = p
  p.glow(0, -164, 210, 200, glow, .4)
  p.oval(p.lin(0, -284, 0, -50, tone(mix(glow, 0xffffff, .5), .95), tone(glow, .7), tone(mix(glow, a, .5), .55)), 0, -168, 96, 122)
  const opening = Array.from({ length: 20 }, (_, i) => [Math.cos(i / 10 * Math.PI) * 97, -168 + Math.sin(i / 10 * Math.PI) * 124]).flat()
  p.oval(tone(0xffffff, .5), 22, -206, 25, 25)
  p.oval(tone(mix(glow, a, .4), .35), 30, -200, 5, 4)
  p.oval(tone(mix(glow, a, .4), .35), 16, -212, 7, 5)
  p.within(opening, true, () => {
    for (const [x, h] of [[-54, 78], [-22, 48], [18, 60], [58, 92]] as const) p.poly(tone(mix(glow, stone, .5), .7), x - h * .3, -40, x, -58 - h, x + h * .34, -40)
  })
  const n = 15
  for (let side = 0; side < 2; side++) {
    // Tapered blocks turning through the arch, lit on their inner edge.
    for (let i = 0; i < n; i++) {
      const t = Math.PI * (1.12 - 1.24 * i / (n - 1)), next = Math.PI * (1.12 - 1.24 * (i + 1.08) / (n - 1))
      const inner = side ? 98 : 124, outer = side ? 128 : 160 + span(-10, 14)
      const at = (angle: number, r: number) => [Math.cos(angle) * r, -158 - Math.sin(angle) * r * 1.12] as const
      const light = .5 + .5 * Math.cos(t - 2.3)
      p.poly(tone(side ? mix(stone, lit, .16 + light * .5) : mix(dark, stone, .3 + light * .6)), ...at(t, inner), ...at(t, outer), ...at(next, outer), ...at(next, inner))
      p.line(tone(side ? mix(lit, glow, .5) : dark, side ? .8 : .5), side ? 2 : 1.4, ...at(t, inner), ...at(next, inner))
    }
  }
  rock(p, -142, -112, 104, 320)
  rock(p, 146, -96, 112, 320)
  gems(p, -146, -108, 92, [b, a], 6)
  gems(p, 156, -94, 70, [a, b], 5)
  p.at(-34, -284, 1, -1, () => gems(p, 0, 0, 52, [b, mix(a, b, .5)], 4))
  ctx.lineCap = 'round'
  p.curve(tone(dark), 1.6, -94, -130, -60, -96, 0, -76, 60, -92, 98, -128)
  p.blob(tone(0xf27a63), -58, -98, 0, -82, 56, -95, 40, -76, 0, -62, -42, -78)
  p.curve(tone(0xffd0a0, .8), 2, -52, -94, 0, -76, 50, -91)
  p.oval(tone(mix(stone, dark, .2)), -26, -90, 9, 8)
  p.path(tone(mix(stone, dark, .2)), 'M-33 -94L-35 -106L-28 -98M-22 -98L-17 -108L-18 -94Z')
  lantern(p, 60, -254, 26, .9)
}

export const geode: readonly Landmark[] = [geodeEgg, prismSpires, driftIsles, moonWindow]
