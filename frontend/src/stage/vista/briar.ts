import { mix } from '../mesh'
import { css, type Pen } from './brush'
import { bridge, house, ladder, lantern, mist, pane, rock, tuft } from './forms'
import type { Landmark } from './geode'


function leaf(p: Pen, x: number, y: number, size: number, angle: number) {
  const { tone, mood: { b, dark, lit, stone } } = p
  const green = mix(b, stone, .52)
  p.at(x, y, size, size, () => {
    p.blob(tone(mix(green, dark, .5)), 0, 2, 9, -9, 24, -10, 33, 1, 22, 9, 8, 9)
    p.blob(tone(mix(green, lit, .35)), 0, 0, 9, -9, 24, -10, 32, 0)
    p.line(tone(mix(b, 0xffffff, .2), .6), 1.1, 2, 0, 28, 0)
  }, angle)
}

// Old rose wood. Rounded knuckles, never points: the spikes in this cave are
// reserved for the things that can actually hurt.
function bough(p: Pen, width: number, ...xy: number[]) {
  const { ctx, tone, mood: { stone, dark, lit } } = p
  const bark = mix(stone, 0x75465e, .5)
  ctx.lineCap = 'round'
  p.curve(tone(dark), width + 5, ...xy)
  p.curve(tone(bark), width, ...xy)
  p.curve(tone(mix(bark, dark, .5), .7), width * .4, ...xy.map((v, i) => i % 2 ? v + width * .26 : v + width * .12))
  p.curve(tone(mix(bark, lit, .6), .85), width * .2, ...xy.map((v, i) => i % 2 ? v - width * .26 : v - width * .12))
}

function rose(p: Pen, x: number, y: number, r: number, color: number) {
  const { tone, mood: { dark, lamp } } = p
  const pale = mix(color, 0xffffff, .55), deep = mix(color, dark, .5)
  p.glow(x, y, r * 2, r * 1.9, color, .4)
  p.at(x, y, r / 50, r / 50, () => {
    for (let i = 0; i < 7; i++) {
      p.at(0, 0, 1, 1, () => {
        p.blob(tone(deep), -24, -20, -31, -46, 0, -61, 31, -46, 24, -18)
        p.blob(p.lin(-20, -60, 22, -10, tone(pale), tone(color), tone(deep)), -22, -20, -29, -44, 0, -58, 29, -44, 21, -18)
      }, i * Math.PI * 2 / 7 + .2)
    }
    for (let i = 0; i < 5; i++) {
      p.at(0, 0, .72, .72, () => {
        p.blob(tone(deep), -26, -12, -32, -40, 0, -54, 32, -40, 26, -10)
        p.blob(p.lin(-20, -52, 22, -8, tone(mix(pale, 0xffffff, .3)), tone(mix(color, pale, .25)), tone(mix(color, dark, .3))), -24, -12, -29, -38, 0, -51, 29, -38, 23, -10)
      }, i * Math.PI * 2 / 5 + .7)
    }
    p.oval(tone(deep), 0, 0, 20, 19)
    p.glow(0, 0, 26, 26, lamp, .8)
    for (const [k, c] of [[15, color], [10, pale], [5, lamp]] as const) p.oval(tone(c), -1, -1, k, k * .92)
  })
}

export const greatRose: Landmark = p => {
  const { ctx, tone, mood: { a, b, dark } } = p
  rock(p, 0, -34, 310, 270)
  p.glow(0, -220, 220, 180, a, .3)
  bough(p, 26, -36, 10, -44, -60, 16, -104, 0, -178)
  bough(p, 14, 90, 4, 104, -90, 44, -130, 22, -166)
  bough(p, 11, -100, 4, -140, -110, -96, -190, -126, -252)
  bough(p, 9, 96, -84, 140, -150, 118, -214)
  for (const [x, y, s, t] of [[-30, -72, 1.7, 2.7], [18, -112, 1.9, -.5], [-8, -150, 1.6, 3.6], [92, -60, 1.4, .2], [-126, -130, 1.4, 3.3], [-108, -196, 1.3, -.4], [126, -150, 1.4, -.3], [60, -138, 1.3, .8]] as const) leaf(p, x, y, s, t)
  rose(p, 0, -226, 84, a)
  rose(p, -128, -266, 34, mix(a, 0xffffff, .3))
  rose(p, 118, -226, 30, mix(a, 0xffd080, .4))
  // The gardener keeps a ladder handy, and a bell for the bees.
  ladder(p, 40, -30, 128)
  house(p, 78, -34, .92, b)
  lantern(p, 98, -124, 18)
  lantern(p, -122, -168, 20)
  const wing = css(0xffffff, .75), body = css(0xffc44e), stripe = css(mix(dark, 0x2a1420, .5))
  for (const [x, y, k] of [[-60, -310, 0], [74, -290, 2], [-86, -200, 4]] as const) {
    p.live((ctx, t) => {
      ctx.translate(x + 16 * Math.sin(t * .8 + k), y + 9 * Math.sin(t * 1.3 + k * 2))
      ctx.fillStyle = wing
      ctx.beginPath()
      ctx.ellipse(-3, -6, 4, 6 - 2 * Math.abs(Math.sin(t * 9 + k)), -.4, 0, 7)
      ctx.ellipse(3, -6, 4, 6 - 2 * Math.abs(Math.sin(t * 9 + k)), .4, 0, 7)
      ctx.fill()
      ctx.fillStyle = body
      ctx.beginPath()
      ctx.ellipse(0, 0, 7, 5, 0, 0, 7)
      ctx.fill()
      ctx.fillStyle = stripe
      ctx.fillRect(-2.6, -4.6, 2, 9)
      ctx.fillRect(1.6, -4.6, 2, 9)
    })
  }
  ctx.lineCap = 'butt'
  tuft(p, -78, -30, 1.4)
}

export const glasshouse: Landmark = p => {
  const { ctx, tone, mood: { a, b, lit, stone, dark, lamp } } = p
  rock(p, 0, -44, 330, 280)
  p.glow(0, -160, 220, 190, lamp, .32)
  const dome = [-118, -46, -118, -120, -100, -200, -56, -256, 0, -276, 56, -256, 100, -200, 118, -120, 118, -46]
  p.blob(p.lin(-110, -260, 110, -50, tone(mix(lamp, 0xffffff, .5), .85), tone(mix(lamp, b, .4), .7), tone(mix(b, stone, .5), .75)), ...dome)
  p.within(dome, true, () => {
    // Everything inside has outgrown its pot.
    for (const [x, h, r] of [[-70, 86, 30], [66, 104, 34], [0, 150, 46], [-34, 60, 26], [38, 54, 24]] as const) {
      p.curve(tone(mix(stone, dark, .3)), 5, x, -40, x + 5, -40 - h * .5, x, -40 - h)
      for (let i = 0; i < 7; i++) leaf(p, x, -40 - h + 6, r / 26, -Math.PI * (i / 6) + .02)
    }
    for (const [x, y] of [[-78, -96], [-46, -84], [24, -130], [74, -110], [-8, -160]] as const) rose(p, x, y, 11, a)
    p.poly(css(0xffffff, .26), -96, -40, -108, -160, -60, -250, -34, -264, -76, -140, -66, -40)
  })
  const iron = mix(dark, 0x3a5a5a, .4)
  for (const k of [-1, -.62, -.24, .24, .62, 1]) p.curve(tone(iron), 3.4, k * 116, -44, k * 118, -120, k * 98, -200, k * 50, -256, 0, -276)
  for (const [y, w] of [[-96, 118], [-146, 114], [-196, 101], [-236, 74]] as const) p.line(tone(iron), 2.8, -w, y, w, y)
  p.curve(tone(lit, .85), 2, -119, -60, -119, -120, -101, -201, -56, -257, 0, -277)
  p.blob(tone(iron), -15, -272, -10, -292, 0, -298, 10, -292, 15, -272)
  p.line(tone(iron), 3, 0, -296, 0, -324)
  p.poly(tone(a), -15, -318, 3, -324, 3, -312)
  p.poly(tone(mix(stone, dark, .1)), -126, -34, -122, -54, 122, -54, 126, -34)
  p.line(tone(lit, .7), 2.4, -122, -54, 122, -54)
  p.path(tone(iron), 'M-22 -40V-84Q0 -108 22 -84V-40Z')
  p.path(tone(mix(lamp, 0xffffff, .3)), 'M-16 -40V-80Q0 -98 16 -80V-40Z')
  p.line(tone(iron), 2.6, 0, -40, 0, -92)
  // One bough found the broken pane and moved back in.
  bough(p, 13, 150, 10, 166, -110, 118, -196, 84, -226)
  bough(p, 7, 142, -150, 160, -204, 146, -246)
  for (const [x, y, t] of [[158, -80, .1], [128, -182, -1], [150, -214, -.6], [104, -212, 3.8], [156, -34, 2.8]] as const) leaf(p, x, y, 1.4, t)
  rose(p, 148, -254, 22, a)
  rose(p, 96, -222, 17, mix(a, 0xffffff, .3))
  ctx.lineCap = 'butt'
  lantern(p, -138, -70, 6)
  p.line(tone(iron), 3, -138, -34, -138, -72)
  tuft(p, -104, -36, 1.2)
  tuft(p, 96, -36, 1.4)
}

export const stumpHome: Landmark = p => {
  const { span, tone, mood: { a, b, lit, stone, dark } } = p
  rock(p, 0, -26, 330, 260)
  p.glow(0, -170, 190, 180, p.mood.lamp, .24)
  const bark = mix(stone, 0x7c5060, .5)
  for (const [u, v] of [[-150, 26], [-104, 30], [112, 30], [158, 22]] as const) bough(p, 22, u * .4, -70, u * .7, -30, u, v)
  const trunk = [-98, -16, -78, -90, -84, -176, -96, -224, 92, -236, 80, -170, 78, -90, 104, -16]
  p.blob(p.lin(-90, 0, 90, 0, tone(mix(bark, lit, .55)), tone(bark), tone(mix(bark, dark, .7))), ...trunk)
  p.within(trunk, true, () => {
    for (let i = 0; i < 15; i++) {
      const x = -90 + i * 13
      p.curve(tone(i % 2 ? dark : lit, i % 2 ? .34 : .2), span(2, 5), x, -240, x * .86 + span(-6, 6), -160, x * .88, -90, x * 1.12, 0)
    }
  })
  // Cut long ago. The rings make a perfectly good terrace.
  p.oval(tone(dark), 0, -224, 97, 24)
  p.oval(p.lin(-90, 0, 90, 0, tone(mix(bark, 0xffe8c8, .7)), tone(mix(bark, lit, .5)), tone(mix(bark, dark, .1))), 0, -229, 95, 22)
  for (let i = 1; i < 5; i++) {
    p.ctx.beginPath()
    p.ctx.ellipse(-6, -229, 92 - i * 19, 21 - i * 4.4, 0, 0, 7)
    p.ctx.strokeStyle = tone(mix(bark, dark, .4), .5)
    p.ctx.lineWidth = 1.6
    p.ctx.stroke()
  }
  house(p, -30, -226, 1.14, a)
  house(p, 34, -230, .86, b)
  bough(p, 12, 80, -190, 122, -238, 112, -300)
  bough(p, 7, 110, -250, 146, -276, 152, -312)
  for (const [x, y, t] of [[110, -300, -2.4], [116, -292, -.7], [150, -312, -2], [152, -302, -.4], [122, -262, .3], [138, -276, 2.6]] as const) leaf(p, x, y, 1.6, t)
  rose(p, 112, -312, 18, a)
  p.glow(-10, -58, 50, 50, p.mood.lamp, .5)
  p.path(tone(dark), 'M-34 -18V-66Q-10 -96 14 -66V-18Z')
  p.path(tone(mix(a, dark, .3)), 'M-28 -18V-64Q-10 -86 8 -64V-18Z')
  pane(p, -10, -60, 14, 16, true)
  for (const [x, y, s] of [[-46, -132, 17], [2, -154, 15], [44, -120, 16]] as const) {
    p.oval(tone(mix(bark, dark, .6)), x, y, s * .82, s * .92)
    pane(p, x, y, s, s * 1.1, true)
  }
  ladder(p, 66, -40, 176)
  lantern(p, 128, -244, 34)
  lantern(p, -84, -206, 28)
  tuft(p, -120, -20, 1.5)
  tuft(p, 128, -18, 1.3)
}

export const wreathGate: Landmark = p => {
  const { ctx, tone, mood: { a, b, glow } } = p
  p.glow(0, -180, 180, 180, glow, .5)
  p.oval(p.lin(0, -290, 0, -70, tone(mix(glow, 0xffffff, .4), .75), tone(glow, .4), tone(glow, 0)), 0, -182, 98, 104)
  rock(p, -128, -40, 150, 280)
  rock(p, 132, -44, 150, 280)
  // Three boughs plaited into a ring. Lamps mark the hours.
  for (let k = 0; k < 3; k++) {
    const xy: number[] = []
    for (let i = 0; i <= 28; i++) {
      const t = i / 28 * Math.PI * 2 + 1.7, r = 116 + 13 * Math.sin(t * 5 + k * 2.1)
      xy.push(Math.cos(t) * r, -180 + Math.sin(t) * r * 1.04)
    }
    bough(p, 14 - k * 2, ...xy)
  }
  bough(p, 18, -150, 30, -128, -40, -84, -92)
  bough(p, 18, 156, 26, 134, -46, 84, -94)
  for (let i = 0; i < 18; i++) {
    const t = i / 18 * Math.PI * 2, r = 118 + (i % 3) * 9
    leaf(p, Math.cos(t) * r, -180 + Math.sin(t) * r, 1.15 + (i % 3) * .2, t + (i % 2 ? .9 : -.7))
  }
  for (const [t, r] of [[-2.2, 24], [-1.75, 17], [-.5, 20], [.4, 15], [2.7, 21], [2.25, 14]] as const) rose(p, Math.cos(t) * 122, -180 + Math.sin(t) * 124, r, r % 2 ? a : mix(a, 0xffffff, .35))
  for (let i = 0; i < 5; i++) {
    const x = -72 + i * 36
    lantern(p, x, -180 - Math.sqrt(104 ** 2 - x * x), 14 + (i % 2) * 16, .86)
  }
  ctx.lineCap = 'butt'
  bridge(p, -98, -58, 98, -60, 18)
  house(p, 146, -48, .96, b)
  tuft(p, -152, -38, 1.5)
  mist(p, 0, 16, 210, .5)
}

export const briar: readonly Landmark[] = [greatRose, stumpHome, glasshouse, wreathGate]
