import { mix } from '../mesh'
import { css, type Pen } from './brush'
import { house, ladder, lantern, mist, pane, rock, tuft } from './forms'
import type { Landmark } from './geode'


// Soft fluted cap over glowing gills. The stem leans into the light.
export function toadstool(p: Pen, x: number, y: number, h: number, r: number, color: number, lean = 0) {
  const { span, tone, mood: { lit, dark, lamp } } = p
  const cream = mix(lit, 0xfff4dc, .55), tx = x + lean * h, ty = y - h, stem = Math.max(4, r * .2)
  p.glow(tx, ty + r * .2, r * 1.7, r * 1.2, color, .3)
  p.blob(p.lin(tx - stem, 0, tx + stem, 0, tone(cream), tone(mix(cream, color, .3)), tone(mix(dark, color, .3))),
    x - stem * 1.5, y + 10, x - stem * .8, y - h * .3, tx - stem * .72, ty + r * .3, tx - stem * .8, ty - 2, tx + stem * .8, ty - 2,
    tx + stem * .8, ty + r * .3, x + stem * 1.1, y - h * .3, x + stem * 1.8, y + 10)
  for (let i = 0; i < 4; i++) p.curve(tone(mix(dark, color, .5), .3), 1.3, x + (i - 1.5) * stem * .5, y, x + (i - 1.5) * stem * .36 + lean * h * .3, y - h * .5, tx + (i - 1.5) * stem * .3, ty + 4)
  p.oval(p.lin(0, ty - r * .1, 0, ty + r * .26, tone(mix(dark, color, .5)), tone(mix(color, lamp, .6))), tx, ty + r * .06, r * .95, r * .2)
  for (let i = -8; i <= 8; i++) p.line(tone(mix(lamp, 0xffffff, .4), .5), Math.max(.7, r * .014), tx + i * r * .025, ty + r * .1, tx + i * r * .107, ty + r * (.2 - .0019 * i * i))
  const cap = [tx - r, ty + r * .1, tx - r * .98, ty - r * .26, tx - r * .6, ty - r * .68, tx, ty - r * .84, tx + r * .6, ty - r * .66, tx + r * .98, ty - r * .24, tx + r, ty + r * .1, tx + r * .5, ty + r * .02, tx, ty + r * .05, tx - r * .5, ty + r * .02]
  p.blob(p.lin(tx - r * .6, ty - r * .8, tx + r * .7, ty + r * .2, tone(mix(color, 0xffffff, .55)), tone(color), tone(mix(color, dark, .34)), tone(mix(color, dark, .66))), ...cap)
  p.within(cap, true, () => {
    for (let i = 0; i < 9; i++) {
      const u = span(-.8, .8), v = span(-.6, -.08), s = r * span(.05, .13)
      p.oval(tone(cream, .82), tx + u * r, ty + v * r * (1.1 - u * u * .4), s * (1.1 - Math.abs(u) * .45), s * .68, u * .5)
    }
    p.curve(tone(0xffffff, .42), r * .07, tx - r * .76, ty - r * .28, tx - r * .5, ty - r * .54, tx - r * .1, ty - r * .69)
  })
  p.curve(tone(mix(color, lamp, .7), .9), Math.max(1.2, r * .035), tx - r * .92, ty + r * .05, tx - r * .5, ty + r * .035, tx, ty + r * .06, tx + r * .5, ty + r * .035, tx + r * .92, ty + r * .05)
}

export const capTown: Landmark = p => {
  const { tone, mood: { a, b, dark } } = p
  rock(p, 0, -34, 330, 260)
  toadstool(p, 108, -36, 150, 66, b, .06)
  toadstool(p, -122, -30, 116, 54, mix(a, b, .5), -.1)
  toadstool(p, -4, -30, 210, 128, a)
  // Rooms in the stem and one attic in the cap.
  pane(p, -10, -84, 13, 17, true)
  pane(p, 8, -124, 12, 14, true)
  pane(p, -38, -274, 17, 18, true)
  pane(p, 22, -284, 15, 16, true)
  p.path(tone(mix(dark, 0x5a2c3a, .5)), 'M-14 -30V-50Q-6 -62 3 -50V-30Z')
  p.line(tone(mix(dark, a, .2)), 5, 44, -314, 44, -344)
  p.line(tone(0xffffff, .5), 6, 41, -345, 47, -345)
  p.live((ctx, t) => {
    ctx.fillStyle = '#eafaff'
    for (let i = 0; i < 4; i++) {
      const f = (t * .11 + i / 4) % 1
      ctx.globalAlpha = Math.sin(f * Math.PI) * .26
      ctx.beginPath()
      ctx.arc(44 + Math.sin(f * 5 + 1) * 9, -350 - f * 56, 4 + f * 11, 0, 7)
      ctx.fill()
    }
  })
  ladder(p, 26, -34, 126, .9)
  lantern(p, 82, -204, 24)
  lantern(p, -88, -206, 18)
  house(p, 74, -38, .68, b)
  for (const [x, h, r] of [[-70, 30, 17], [-54, 20, 11], [134, 24, 14]] as const) toadstool(p, x, -32, h, r, b)
  tuft(p, -36, -30, 1.1)
  tuft(p, 112, -34, 1.2)
}

export const capStair: Landmark = p => {
  const { mood: { a, b, lit } } = p
  p.glow(20, -190, 190, 220, b, .26)
  rock(p, -70, -20, 220, 260)
  rock(p, 104, -58, 170, 280)
  // Shelf after shelf, each with its own light, climbing out of the frame.
  toadstool(p, 90, -52, 262, 82, b, -.1)
  toadstool(p, 134, -52, 164, 60, a, .1)
  toadstool(p, 10, -30, 196, 66, mix(a, lit, .25), .04)
  toadstool(p, -66, -22, 146, 60, b, -.05)
  toadstool(p, -128, -14, 92, 48, a, -.12)
  toadstool(p, 58, -40, 88, 40, a, .1)
  for (const [x, y, h, r] of [[-28, -22, 36, 19], [-98, -16, 28, 14], [104, -56, 34, 18], [160, -50, 26, 14]] as const) toadstool(p, x, y, h, r, b, .06)
  lantern(p, -108, -160, 12, .8)
  house(p, -8, -24, .74, a)
  mist(p, 0, 6, 220, .45)
}

// The oldest resident. She has been asleep since before the lamps went up.
export const snail: Landmark = p => {
  const { ctx, tone, mood: { a, b, lit, stone, dark, lamp } } = p
  rock(p, 0, -42, 340, 270)
  toadstool(p, -142, -36, 168, 58, b, -.05)
  toadstool(p, 156, -34, 122, 46, a, .08)
  const skin = mix(lit, 0xffd2b8, .4)
  p.blob(p.lin(0, -110, 0, -34, tone(mix(skin, 0xffffff, .3)), tone(skin), tone(mix(skin, dark, .5))),
    -112, -36, -96, -58, -40, -68, 52, -66, 86, -96, 122, -108, 148, -88, 142, -56, 112, -38, 0, -32)
  p.curve(tone(mix(skin, dark, .5)), 5, 124, -100, 132, -122, 146, -132)
  p.curve(tone(mix(skin, dark, .34)), 5, 110, -102, 112, -128, 122, -142)
  p.oval(tone(mix(skin, 0xffffff, .3)), 147, -133, 5, 5)
  p.oval(tone(mix(skin, 0xffffff, .3)), 122, -143, 5, 5)
  p.curve(tone(dark), 2, 116, -80, 122, -75, 128, -79)
  p.curve(tone(dark), 2, 132, -70, 138, -67, 143, -72)
  p.oval(tone(0xff8f9a, .5), 116, -67, 6, 4)
  const cx = -14, cy = -142
  p.glow(cx, cy, 160, 150, a, .28)
  p.oval(p.lin(cx - 80, cy - 90, cx + 80, cy + 90, tone(mix(a, 0xffffff, .5)), tone(a), tone(mix(a, dark, .6))), cx, cy, 98, 94)
  ctx.lineCap = 'round'
  for (const [width, color, alpha] of [[17, mix(a, dark, .5), .8], [10, mix(b, a, .3), .85], [3, 0xffffff, .55]] as const) {
    const xy: number[] = []
    for (let i = 0; i < 40; i++) {
      const t = i / 39, r = 88 * (1 - t) ** .86 + 3, turn = -.4 + t * Math.PI * 4.6
      xy.push(cx + Math.cos(turn) * r, cy + Math.sin(turn) * r * .96)
    }
    p.curve(tone(color, alpha), width, ...xy)
  }
  p.curve(tone(0xffffff, .5), 5, cx - 76, cy - 40, cx - 52, cy - 70, cx - 14, cy - 86)
  // Moss, a flagpole and a rather good view.
  const green = mix(b, stone, .45)
  p.blob(tone(green), cx - 60, cy - 72, cx - 20, cy - 101, cx + 34, cy - 100, cx + 62, cy - 68, cx + 40, cy - 78, cx + 24, cy - 66, cx + 4, cy - 82, cx - 22, cy - 68, cx - 38, cy - 80)
  house(p, cx + 6, cy - 92, .92, mix(a, b, .5))
  toadstool(p, cx - 34, cy - 88, 26, 14, b)
  lantern(p, 104, -118, 8, .66)
  p.live((ctx, t) => {
    ctx.fillStyle = css(lamp, .8)
    ctx.font = '700 15px sans-serif'
    for (let i = 0; i < 3; i++) {
      const f = (t * .13 + i / 3) % 1
      ctx.globalAlpha = Math.sin(f * Math.PI) * .75
      ctx.save()
      ctx.translate(150 + f * 26 + Math.sin(f * 7) * 4, -122 - f * 62)
      ctx.scale(.5 + f * .7, .5 + f * .7)
      ctx.fillText('z', 0, 0)
      ctx.restore()
    }
  })
  tuft(p, -126, -36, 1.2)
  tuft(p, 70, -34, 1)
}

// A willow of lamp-moss, with a swing for anyone passing.
export const willow: Landmark = p => {
  const { span, tone, pick, mood: { a, b, lit, stone, dark } } = p
  rock(p, 4, -38, 310, 270)
  const bark = mix(stone, 0x7a5a66, .4)
  p.glow(0, -240, 230, 170, b, .32)
  const limb = (width: number, ...xy: number[]) => {
    p.curve(tone(dark), width + 4, ...xy)
    p.curve(tone(bark), width, ...xy)
    p.curve(tone(mix(bark, lit, .55), .7), width * .24, ...xy.map((v, i) => i % 2 ? v : v - width * .24))
  }
  p.blob(tone(mix(bark, dark, .4)), -44, -26, -22, -70, -18, -150, -30, -224, 20, -236, 18, -150, 26, -76, 58, -26)
  limb(27, -4, -30, -6, -110, -12, -180, 10, -246)
  limb(14, 4, -200, 52, -262, 110, -276)
  limb(15, -8, -186, -60, -250, -118, -262)
  limb(9, 8, -240, 26, -296, 66, -318)
  limb(9, -2, -236, -30, -300, -74, -314)
  for (let k = 0; k < 7; k++) {
    const x = -132 + k * 44, y = -292 - 34 * Math.sin((k + .5) / 7 * Math.PI)
    p.blob(tone(mix(b, dark, .6)), x - 44, y + 16, x - 24, y - 24, x + 22, y - 26, x + 46, y + 12, x, y + 26)
    p.blob(p.lin(0, y - 28, 0, y + 20, tone(mix(b, lit, .45)), tone(mix(b, stone, .42)), tone(mix(b, dark, .55))), x - 40, y + 9, x - 24, y - 26, x + 18, y - 29, x + 40, y + 5, x, y + 17)
  }
  for (let i = 0; i < 25; i++) {
    const x = -156 + i * 13 + span(-4, 4), y = -284 - 26 * Math.sin((i + .5) / 25 * Math.PI), h = span(60, 156)
    const color = pick([b, b, mix(b, lit, .5)])
    p.curve(p.lin(0, y, 0, y + h, tone(mix(b, stone, .5)), tone(color, .8), tone(color, .5)), span(1.6, 3.4), x, y, x + span(-7, 7), y + h * .5, x + span(-5, 5), y + h)
    if (i % 3 === 0) {
      const v = y + h
      p.glow(x, v, 17, 17, a, .5)
      p.blob(tone(mix(a, 0xffffff, .3)), x - 5, v + 7, x - 3, v - 5, x + 3, v - 5, x + 5, v + 7, x, v + 3)
    }
  }
  p.live((ctx, t) => {
    ctx.translate(84, -268)
    ctx.rotate(Math.sin(t * .9) * .09)
    ctx.strokeStyle = tone(dark)
    ctx.lineWidth = 1.6
    ctx.strokeRect(-9, 0, 18, 176)
    ctx.fillStyle = tone(mix(bark, lit, .5))
    ctx.fillRect(-14, 174, 28, 5)
  })
  toadstool(p, -116, -32, 38, 22, a)
  toadstool(p, -92, -32, 24, 13, b)
  toadstool(p, 134, -28, 48, 25, a, .1)
  tuft(p, 44, -36, 1.2)
}

export const glowcap: readonly Landmark[] = [capTown, snail, capStair, willow]
