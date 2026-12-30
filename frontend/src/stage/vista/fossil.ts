import { mix } from '../mesh'
import { css, type Pen } from './brush'
import { bridge, cascade, house, ladder, lantern, mist, pane, rock } from './forms'
import type { Landmark } from './geode'


function tent(p: Pen, x: number, y: number, s: number, color: number) {
  const { tone, mood: { dark, lamp } } = p
  p.at(x, y, s, s, () => {
    p.glow(0, -8, 30, 22, lamp, .42)
    p.poly(tone(mix(color, 0xffffff, .3)), -21, 3, -3, -27, 5, 3)
    p.poly(tone(mix(color, dark, .3)), 5, 3, -3, -27, 21, 1)
    p.poly(tone(lamp), -8, 3, -4, -16, 1, 3)
    p.line(tone(dark), 1.3, -4, -31, -2, -24)
  })
}

export const ammonite: Landmark = p => {
  const { ctx, tone, mood: { a, b, lit, stone, dark } } = p
  rock(p, 40, -96, 300, 340)
  rock(p, -140, -190, 110, 420)
  const cx = 22, cy = -168
  p.glow(cx, cy, 190, 170, b, .26)
  const pearl = [mix(lit, 0xffffff, .45), mix(lit, a, .3), mix(stone, lit, .35), mix(stone, dark, .5)].map(c => tone(c))
  // Whorls from the outside in. Ribs turn with each chamber.
  const turns = 3.2, n = 92, tighten = 1.62
  const point = (t: number, k: number) => {
    const angle = .5 - t * turns * Math.PI * 2, r = 134 * Math.exp(-t * tighten)
    return [cx + Math.cos(angle) * r * k, cy + Math.sin(angle) * r * k * .96] as const
  }
  p.poly(tone(dark, .55), ...Array.from({ length: 30 }, (_, i) => point(i / 30 / turns, 1.03)).flatMap(([x, y]) => [x + 5, y + 8]))
  for (let i = 0; i < n; i++) {
    const t = i / n, u = (i + 1.12) / n, k = Math.exp(-tighten / turns) * .97
    const angle = .5 - t * turns * Math.PI * 2, light = .5 - .5 * Math.cos(angle - .75)
    p.poly(tone(mix(mix(stone, dark, .45), mix(lit, i % 2 ? a : 0xffffff, .22), .12 + .8 * light)), ...point(t, 1), ...point(u, 1), ...point(u, k), ...point(t, k))
    p.line(tone(i % 2 ? dark : 0xffffff, i % 2 ? .42 : .35 * light), Math.max(.8, 3.4 * Math.exp(-t * tighten)), ...point(t, 1), ...point(t + .008, (1 + k) / 2), ...point(t, k))
  }
  p.oval(p.lin(cx - 14, cy - 14, cx + 14, cy + 14, ...pearl), cx, cy, 27, 26)
  ctx.lineCap = 'round'
  // The suture between whorls, dark in the groove and lit on its shoulder.
  for (const [k, color, width] of [[1.004, dark, 5], [.965, mix(lit, 0xffffff, .5), 2]] as const) {
    p.curve(tone(color, .85), width, ...Array.from({ length: 80 }, (_, i) => point(i / 80, k)).flat())
  }
  // Later strata closed over its feet. A dig camp keeps it company.
  rock(p, -34, -44, 210, 260)
  rock(p, 140, -58, 130, 280)
  tent(p, -58, -46, 1, a)
  tent(p, -14, -44, .8, b)
  ladder(p, 84, -44, 74)
  house(p, 146, -60, .86, a)
  lantern(p, -92, -188, 26)
  bridge(p, -112, -188, -64, -200, 5)
}

// The great swimmer, laid out along a ledge it once swam over.
export const leviathan: Landmark = p => {
  const { ctx, span, tone, mood: { a, b, lit, stone, dark, lamp } } = p
  rock(p, -96, -62, 220, 300)
  rock(p, 112, -52, 230, 300)
  p.glow(0, -140, 230, 130, lamp, .24)
  const bone = mix(lit, 0xfff8e8, .6), shaded = mix(bone, stone, .55)
  ctx.lineCap = 'round'
  const spine = (t: number) => [-112 + t * 286, -232 + 118 * t ** 1.7 - 26 * Math.sin(t * Math.PI)] as const
  for (const back of [true, false]) {
    for (let i = 0; i < 9; i++) {
      const [x, y] = spine(.06 + i * .078), h = 168 - Math.abs(i - 3.2) * 15, dx = back ? 15 : 0
      const xy = [x + dx, y + 4, x + dx - 34, y + h * .34, x + dx - 30, y + h * .74, x + dx + 2, y + h - (back ? 22 : 8)]
      p.curve(tone(mix(back ? stone : shaded, dark, back ? .3 : .5)), back ? 7 : 9.5, ...xy)
      p.curve(tone(back ? mix(shaded, stone, .4) : bone), back ? 4.4 : 6, ...xy)
      if (!back) p.curve(tone(0xffffff, .55), 1.6, ...xy.map((v, k) => k % 2 ? v : v - 1.8))
    }
  }
  for (let i = 0; i < 26; i++) {
    const [x, y] = spine(i / 25), r = 10.5 * (1 - i / 34)
    p.oval(tone(mix(shaded, dark, .4)), x + 1, y + 2, r * .95, r)
    p.oval(p.lin(0, y - r, 0, y + r, tone(mix(bone, 0xffffff, .4)), tone(shaded)), x, y, r * .8, r * .92)
    p.poly(tone(bone), x - r * .4, y - r * .5, x + r * .9, y - r * 2, x + r * .7, y - r * .3)
  }
  // Skull, long jaw, and the lamp someone set in its eye so it would not feel left out.
  p.at(-126, -222, 1, 1, () => {
    p.blob(p.lin(0, -40, 0, 34, tone(mix(bone, 0xffffff, .4)), tone(bone), tone(shaded)), 28, -22, 0, -40, -38, -28, -88, 8, -96, 20, -60, 22, -14, 26, 22, 22, 36, 2)
    p.blob(p.lin(0, 20, 0, 48, tone(bone), tone(mix(shaded, stone, .4))), 20, 24, 14, 42, -30, 40, -88, 34, -92, 28, -40, 30)
    for (let i = 0; i < 7; i++) p.poly(tone(0xffffff), -80 + i * 10, 20, -74 + i * 10, 20, -77 + i * 10, 28)
    p.oval(tone(dark), -10, -6, 12, 10)
    p.glow(-10, -5, 30, 26, lamp, .7)
    p.oval(tone(lamp), -10, -5, 5, 6)
    p.curve(tone(shaded), 2, -34, -14, -56, -2, -78, 12)
  })
  for (const [x, y, s, c] of [[-38, -64, .9, a], [16, -58, 1.05, b], [66, -56, .8, a]] as const) tent(p, x, y, s, c)
  for (let i = 0; i < 4; i++) {
    const [x, y] = spine(.16 + i * .14)
    lantern(p, x, y + 6, span(20, 46), .8)
  }
  mist(p, 0, 20, 240, .4)
}

// Long ears, round cheeks. Nobody remembers who carved it, or why it smiles.
export const colossus: Landmark = p => {
  const { ctx, tone, mood: { a, b, lit, stone, dark, lamp } } = p
  rock(p, -148, -128, 120, 380)
  rock(p, 152, -108, 124, 360)
  p.glow(0, -190, 210, 210, p.mood.glow, .34)
  const light = tone(mix(stone, lit, .72)), mid = tone(mix(stone, lit, .22)), low = tone(mix(stone, dark, .56))
  for (const [s, tilt, h] of [[-1, -.2, 142], [1, .3, 112]] as const) {
    p.at(s * 40, -218, 1, 1, () => {
      p.blob(p.lin(-24, 0, 26, 0, light, mid, low), -21, 16, -27, -h * .5, -17, -h * .93, 4, -h, 23, -h * .84, 27, -h * .42, 21, 16)
      p.blob(tone(mix(stone, dark, .4), .75), -9, 6, -13, -h * .5, -6, -h * .8, 5, -h * .84, 12, -h * .45, 9, 6)
    }, tilt)
  }
  const head = [-98, -138, -94, -208, -52, -246, 0, -254, 54, -246, 96, -206, 100, -138, 74, -84, 0, -66, -74, -84]
  p.blob(p.lin(-90, -240, 90, -80, light, mid, low), ...head)
  p.within(head, true, () => {
    for (const y of [-214, -178, -128, -96]) p.curve(tone(dark, .24), 2, -110, y, 0, y + 9, 110, y - 2)
    p.line(tone(dark, .4), 1.8, 46, -250, 38, -222, 54, -204, 46, -178)
    p.glow(-56, -206, 60, 50, 0xffffff, .3)
  })
  const visor = [-70, -146, -62, -192, 0, -202, 62, -192, 70, -146, 46, -112, 0, -104, -46, -112]
  p.blob(tone(mix(dark, 0x0a0a28, .3)), ...visor)
  p.curve(tone(lit, .55), 2, -68, -140, -44, -112, 0, -104, 44, -112, 68, -140)
  for (const x of [-29, 29]) {
    p.glow(x, -154, 34, 36, a, .7)
    p.oval(tone(mix(a, 0xffffff, .4)), x, -154, 9, 15)
  }
  p.curve(tone(mix(a, 0xffffff, .3)), 3.4, -13, -130, 0, -122, 13, -130)
  // Shoulders, folded paws, and a doorway between them.
  p.blob(p.lin(-110, 0, 110, 0, light, mid, low), -132, 60, -122, -30, -84, -76, 0, -84, 84, -76, 124, -30, 134, 60)
  p.blob(p.lin(0, -60, 0, 10, light, mid), -84, 14, -80, -26, -52, -46, -24, -28, -22, 14)
  p.blob(p.lin(0, -60, 0, 10, mid, low), 22, 14, 24, -28, 52, -46, 80, -26, 84, 14)
  for (const x of [-62, -44, 42, 60]) p.line(tone(dark, .5), 2.2, x, -8, x, 12)
  p.glow(0, -20, 40, 40, lamp, .5)
  p.path(tone(lamp), 'M-13 16V-26Q0 -44 13 -26V16Z')
  p.path(tone(0xfff6cf), 'M-7 16V-20Q0 -30 7 -20V16Z')
  for (const [x, y] of [[-88, -96], [88, -92]] as const) lantern(p, x, y, 22)
  const green = mix(b, 0x4a9a6a, .6)
  p.blob(tone(green), -92, -206, -54, -249, -8, -258, -14, -240, -34, -234, -40, -214, -56, -226, -72, -198, -84, -192)
  p.curve(tone(green), 2.6, -58, -226, -64, -196, -58, -176)
  ctx.lineCap = 'butt'
  bridge(p, -118, -128, -92, -120, 3)
  house(p, 158, -110, .82, a)
  tent(p, -152, -130, .9, b)
}

export const mesaTown: Landmark = p => {
  const { tone, mood: { a, b, lit, stone, dark } } = p
  rock(p, -106, -196, 150, 460)
  rock(p, 128, -244, 122, 500)
  rock(p, 20, -58, 130, 300)
  // Cliff rooms cut in rows, with a stair nobody measured first.
  for (const [x, y, w, h] of [[-138, -146, 13, 18], [-112, -148, 13, 18], [-84, -142, 12, 16], [-130, -104, 14, 18], [-98, -100, 13, 18], [106, -196, 12, 17], [132, -198, 13, 18], [118, -150, 13, 18], [146, -146, 12, 16]] as const) {
    p.path(tone(dark, .7), `M${x - w * .8} ${y + h * .7}V${y - h * .3}Q${x} ${y - h} ${x + w * .8} ${y - h * .3}V${y + h * .7}Z`)
    pane(p, x, y + 1, w, h, true)
  }
  p.line(tone(mix(lit, stone, .2)), 3, -150, -122, -72, -122)
  p.line(tone(mix(lit, stone, .2)), 3, 92, -172, 164, -172)
  bridge(p, -42, -194, 78, -242, 26, 3)
  bridge(p, -46, -120, 90, -138, 24)
  cascade(p, 62, -224, 15, 210)
  house(p, -128, -198, 1, b)
  house(p, -90, -196, .8, a)
  house(p, 126, -246, 1.06, a)
  const cloth = [css(a), css(b), css(mix(a, 0xffffff, .5))]
  for (const [x, y, k] of [[-60, -198, 0], [160, -240, 1], [92, -240, 2]] as const) {
    p.line(tone(dark), 2.4, x, y, x, y - 64)
    p.at(x, y - 62, 1, 1, () => p.live((ctx, t) => {
      ctx.fillStyle = cloth[k]!
      ctx.beginPath()
      ctx.moveTo(0, 0)
      const w = Math.sin(t * 1.7 + k) * 3
      ctx.bezierCurveTo(12, -5 + w, 22, 6 - w, 36, 2 + w)
      ctx.lineTo(28, 9 + w)
      ctx.lineTo(35, 17 + w)
      ctx.bezierCurveTo(22, 20 - w, 12, 10 + w, 0, 16)
      ctx.fill()
    }))
  }
  ladder(p, 30, -58, 74, 1.1)
  tent(p, 6, -60, .86, b)
  mist(p, 10, 14, 210, .5)
}

export const fossil: readonly Landmark[] = [ammonite, colossus, leviathan, mesaTown]
