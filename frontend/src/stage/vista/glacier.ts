import { mix } from '../mesh'
import { css, type Pen } from './brush'
import { bridge, cascade, drape, gem, house, lantern, mist, pane, rock } from './forms'
import type { Landmark } from './geode'


function snow(p: Pen, ...xy: number[]) {
  p.blob(p.tone(mix(p.mood.lit, 0xffffff, .55)), ...xy)
}

// A palace of pack ice. The turrets are icicles that grew the wrong way up.
export const icePalace: Landmark = p => {
  const { tone, mood: { a, b, lit, stone, dark } } = p
  p.glow(0, -190, 200, 210, a, .36)
  rock(p, 0, -46, 330, 300)
  const tower = (x: number, y: number, w: number, h: number, color: number) => {
    p.poly(p.lin(x - w, 0, x + w, 0, tone(mix(color, 0xffffff, .75)), tone(mix(color, stone, .3)), tone(mix(stone, dark, .5))), x - w, y, x - w * .84, y - h, x + w * .84, y - h, x + w, y)
    p.poly(tone(0xffffff, .3), x - w * .8, y - 6, x - w * .66, y - h, x - w * .3, y - h, x - w * .38, y - 6)
    p.poly(tone(mix(stone, dark, .2)), x - w * 1.12, y - h + 4, x - w * 1.12, y - h - 9, x + w * 1.12, y - h - 9, x + w * 1.12, y - h + 4)
    p.line(tone(0xffffff, .85), 2, x - w * 1.12, y - h - 9, x + w * 1.12, y - h - 9)
    p.poly(p.lin(x - w, 0, x + w, 0, tone(0xffffff), tone(color), tone(mix(color, dark, .6))), x - w * 1.2, y - h - 8, x - w * .1, y - h - w * 3.1, x + w * 1.2, y - h - 8)
    p.poly(tone(mix(color, dark, .5), .6), x - w * .1, y - h - w * 3.1, x + w * 1.2, y - h - 8, x + w * .2, y - h - 8)
    p.line(tone(0xffffff, .9), 1.6, x - w * 1.2, y - h - 8, x - w * .1, y - h - w * 3.1)
    for (let v = y - h + 24; v < y - 18; v += 40) pane(p, x, v, w * .42, w * .7, true)
  }
  tower(-104, -42, 19, 92, b)
  tower(108, -42, 20, 112, a)
  tower(-58, -44, 23, 142, a)
  tower(62, -44, 22, 128, b)
  tower(0, -44, 34, 168, mix(a, b, .3))
  p.poly(p.lin(-130, 0, 130, 0, tone(mix(lit, 0xffffff, .5)), tone(mix(stone, a, .4)), tone(mix(stone, dark, .4))), -128, -20, -122, -78, 124, -78, 130, -20)
  for (let i = -6; i <= 6; i++) p.poly(tone(mix(lit, 0xffffff, .3)), i * 19 - 6, -76, i * 19 - 6, -87, i * 19 + 6, -87, i * 19 + 6, -76)
  p.glow(0, -44, 54, 50, p.mood.lamp, .6)
  p.path(tone(dark), 'M-22 -18V-52Q0 -78 22 -52V-18Z')
  p.path(tone(p.mood.lamp), 'M-14 -18V-48Q0 -66 14 -48V-18Z')
  for (const x of [-92, -62, 60, 92]) pane(p, x, -48, 11, 17, true)
  snow(p, -146, -16, -112, -28, -30, -20, 0, -10, 40, -21, 116, -28, 150, -14, 90, 0, -80, 2)
  lantern(p, -30, -78, 8, .8)
  lantern(p, 30, -78, 8, .8)
}

// Fast asleep, perfectly warm, and not at all interested in thawing.
export const frozenGiant: Landmark = p => {
  const { ctx, tone, mood: { a, b, lit, stone, dark, lamp } } = p
  rock(p, -150, -160, 100, 380)
  rock(p, 0, -34, 300, 280)
  const block = [-128, -30, -136, -188, -96, -286, 18, -318, 116, -276, 140, -150, 132, -28]
  p.glow(0, -170, 210, 190, a, .4)
  p.poly(p.lin(-120, -300, 120, -40, tone(mix(a, 0xffffff, .72)), tone(mix(a, stone, .35)), tone(stone), tone(mix(stone, dark, .5))), ...block)
  p.within(block, false, () => {
    p.glow(-10, -170, 130, 120, mix(a, 0xffffff, .5), .7)
    // Woolly shoulders and curled tusks, softened by the depth of the ice.
    const fur = mix(0x7a5872, stone, .42), far = mix(fur, dark, .3)
    ctx.globalAlpha = .86
    p.blob(css(far), -98, -42, -104, -120, -86, -190, -34, -236, 20, -250, 62, -232, 92, -180, 98, -110, 90, -42)
    p.blob(css(fur), -96, -44, -98, -120, -82, -186, -36, -230, 12, -240, 44, -214, 60, -160, 40, -96, 30, -42)
    p.blob(css(mix(fur, lit, .16)), 8, -128, 6, -188, 30, -226, 66, -228, 92, -198, 94, -150, 74, -116, 36, -108)
    p.blob(css(mix(fur, 0xffc0b0, .3)), 4, -168, -8, -196, 8, -214, 26, -202, 28, -170)
    for (let i = 0; i < 12; i++) p.curve(css(mix(fur, lit, .4), .55), 3, -84 + i * 12, -186 - 28 * Math.sin(i / 3.6), -88 + i * 12, -160 + i % 3 * 8, -80 + i * 12, -128 + i % 2 * 14)
    p.curve(css(fur), 24, 76, -140, 88, -92, 76, -58, 52, -52)
    ctx.lineCap = 'round'
    p.curve(css(mix(fur, dark, .3), .7), 2, 70, -104, 90, -102)
    p.curve(css(mix(fur, dark, .3), .7), 2, 70, -88, 90, -84)
    p.curve(css(0xfff6e2), 10, 58, -130, 52, -84, 86, -66, 112, -92)
    p.curve(css(0xffffff, .7), 3, 56, -128, 50, -86, 84, -70, 108, -92)
    p.curve(css(dark), 3, 52, -176, 60, -170, 69, -176)
    p.oval(css(0xff9aa8, .5), 48, -160, 9, 6)
    ctx.globalAlpha = 1
    p.poly(css(0xffffff, .28), -136, -188, -96, -286, -58, -298, -96, -40, -128, -30)
    p.poly(css(0xffffff, .16), -30, -306, 4, -315, -44, -30, -78, -30)
    p.poly(css(mix(stone, dark, .4), .42), 116, -276, 140, -150, 132, -28, 104, -28, 100, -160)
    for (let i = 0; i < 16; i++) p.oval(css(0xffffff, .62), p.span(-110, 110), p.span(-290, -50), p.span(1, 3.4), p.span(1, 3.4))
  })
  p.line(css(0xffffff, .9), 2.6, -136, -188, -96, -286, 18, -318, 116, -276)
  p.line(css(0xffffff, .4), 1.6, -58, -298, -96, -40)
  p.line(css(0xffffff, .34), 1.6, 116, -276, 100, -160, 104, -28)
  snow(p, -100, -280, -60, -301, 18, -326, 80, -304, 122, -276, 96, -272, 70, -284, 40, -276, 8, -296, -28, -280, -60, -284, -80, -266)
  // A night watch with a fire, a flask and an igloo.
  p.at(158, -34, 1, 1, () => {
    p.blob(p.lin(-34, 0, 30, 0, tone(0xffffff), tone(mix(lit, stone, .3)), tone(mix(stone, dark, .2))), -36, 8, -34, -24, 0, -44, 34, -24, 36, 8)
    for (const y of [-8, -20, -32]) p.curve(tone(stone, .5), 1.4, -34 - y * .2, y, 0, y + 5, 34 + y * .2, y)
    p.glow(-12, -4, 24, 22, lamp, .6)
    p.path(tone(lamp), 'M-20 8V-6Q-12 -17 -4 -6V8Z')
  })
  lantern(p, 118, -148, 24)
  p.line(tone(mix(dark, 0x4a2c34, .5)), 5, 96, -148, 128, -150)
  p.at(-154, -160, .9, .9, () => gem(p, 14, 6, 60, 18, .2, b))
  house(p, -160, -158, .8, b)
}

export const stillFalls: Landmark = p => {
  const { span, tone, mood: { a, b, lit, stone, dark } } = p
  rock(p, -140, -226, 130, 480)
  rock(p, 146, -250, 120, 500)
  p.glow(0, -170, 150, 210, a, .5)
  // The river stopped mid-fall. Only the newest channel still moves.
  p.blob(p.lin(-90, 0, 90, 0, tone(mix(lit, 0xffffff, .4)), tone(mix(stone, a, .6)), tone(mix(stone, a, .3)), tone(mix(stone, dark, .2))), -106, -250, 104, -262, 98, -150, 116, 20, 90, 120, -90, 120, -112, 20, -92, -140)
  for (let i = 0; i < 17; i++) {
    const x = -88 + i * 11 + span(-3, 3), w = span(7, 13), end = span(-120, 40)
    p.poly(p.lin(0, -250, 0, end, tone(mix(lit, 0xffffff, .5)), tone(mix(a, stone, span(.1, .5))), tone(i % 2 ? stone : mix(stone, a, .5))), x - w, -252, x + w, -252, x + w * .7, end - 34, x + span(-2, 3), end, x - w * .7, end - 40)
    p.line(tone(0xffffff, .6), 1.5, x - w * .5, -246, x - w * .4, end - 44, x, end - 4)
  }
  cascade(p, 24, -254, 24, 262)
  snow(p, -122, -246, -80, -266, 0, -272, 78, -276, 116, -262, 70, -248, 40, -258, 0, -244, -40, -256, -84, -238)
  p.oval(p.lin(0, -2, 0, 28, tone(0xffffff, .9), tone(a, .8), tone(stone)), 0, 14, 126, 15)
  // Two skaters, a lamp post and one lost scarf.
  for (const [x, phase, scarf] of [[-52, 0, 0xff7a6a], [6, 2.2, b]] as const) {
    const coat = css(mix(dark, scarf, .35)), face = css(0xffe0cc), red = css(scarf)
    p.at(x, 12, 1, 1, () => p.live((ctx, t) => {
      ctx.translate(26 * Math.sin(t * .42 + phase), 2 * Math.cos(t * .42 + phase))
      ctx.rotate(.12 * Math.cos(t * .42 + phase))
      ctx.fillStyle = coat
      ctx.beginPath()
      ctx.ellipse(0, -11, 6, 10, 0, 0, 7)
      ctx.fill()
      ctx.fillStyle = face
      ctx.beginPath()
      ctx.arc(0, -24, 5, 0, 7)
      ctx.fill()
      ctx.fillStyle = red
      ctx.fillRect(-5, -20, 10, 3.4)
      ctx.fillRect(-12, -19, 9, 3)
      ctx.beginPath()
      ctx.arc(0, -26, 5, Math.PI, 0)
      ctx.fill()
    }))
  }
  p.line(tone(dark), 3, 82, 12, 82, -56)
  lantern(p, 82, -58, 1, 1.1)
  bridge(p, -86, -226, 96, -250, 22, 2)
  house(p, -148, -228, .96, b)
  house(p, 156, -252, .82, a)
  mist(p, 0, 34, 220, .5)
}

export const auroraArch: Landmark = p => {
  const { ctx, tone, mood: { a, b, lit, stone, dark, glow } } = p
  p.glow(0, -170, 170, 180, glow, .4)
  const ribbon = [css(glow, 0), css(glow, .5), css(b, .34), css(b, 0)]
  p.live((ctx, t) => {
    for (let k = 0; k < 2; k++) {
      const ink = ctx.createLinearGradient(0, -260 + k * 34, 0, -90 + k * 30)
      ribbon.forEach((c, i) => ink.addColorStop(i / 3, c))
      ctx.fillStyle = ink
      ctx.beginPath()
      for (let i = 0; i <= 10; i++) ctx.lineTo(-104 + i * 21, -238 + k * 40 + 17 * Math.sin(i * .8 + t * .34 + k * 2))
      for (let i = 10; i >= 0; i--) ctx.lineTo(-104 + i * 21, -120 + k * 34 + 22 * Math.sin(i * .7 + t * .27 + k * 3))
      ctx.fill()
    }
  })
  for (const [x, y, h] of [[-66, -206, 44], [-40, -230, 74], [-14, -232, 50], [16, -234, 88], [44, -222, 46], [66, -204, 60]] as const) {
    p.poly(p.lin(x - 7, 0, x + 7, 0, tone(0xffffff), tone(mix(a, stone, .3)), tone(stone)), x - 8, y - 40, x + 8, y - 40, x + 1, y + h, x - 3, y + h * .6)
  }
  const arch = [-192, 130, -186, -120, -150, -262, -48, -328, 66, -318, 160, -250, 186, -110, 196, 130, 104, 130, 108, -90, 84, -188, 24, -236, -44, -230, -94, -178, -108, -70, -102, 130]
  p.poly(p.lin(-190, -250, 190, 0, tone(mix(lit, 0xffffff, .4)), tone(mix(stone, a, .5)), tone(stone), tone(mix(stone, dark, .5))), ...arch)
  p.within(arch, false, () => {
    p.poly(tone(0xffffff, .42), -192, 130, -186, -120, -150, -262, -122, -210, -146, -90, -144, 130)
    p.poly(tone(0xffffff, .3), -150, -262, -48, -328, 66, -318, 30, -276, -44, -276, -122, -210)
    p.poly(tone(dark, .3), 66, -318, 160, -250, 186, -110, 196, 130, 150, 130, 146, -96, 116, -216, 30, -276)
    for (let i = 0; i < 9; i++) {
      const x = p.span(-180, 170), y = p.span(-310, 40), s = p.span(16, 46)
      p.poly(tone(0xffffff, p.span(.12, .3)), x, y, x + s, y - s * .5, x + s * 1.1, y - s * .3, x + s * .1, y + s * .4)
    }
  })
  p.line(tone(0xffffff, .85), 3, -102, 60, -108, -70, -94, -178, -44, -230, 24, -236, 84, -188, 108, -90, 106, 60)
  snow(p, -154, -254, -110, -296, -46, -336, 60, -328, 120, -292, 164, -246, 126, -262, 96, -290, 62, -302, 20, -300, -20, -318, -70, -296, -96, -272)
  ctx.lineCap = 'round'
  rock(p, -30, -26, 150, 260)
  rock(p, 66, 2, 90, 230)
  // A small observatory with a very large opinion of the view.
  p.at(-34, -30, 1, 1, () => {
    p.poly(p.lin(-28, 0, 28, 0, tone(0xffffff), tone(mix(lit, stone, .4)), tone(mix(stone, dark, .3))), -27, 4, -25, -30, 25, -30, 27, 4)
    p.line(tone(mix(b, dark, .3)), 9, 6, -50, 44, -84)
    p.line(tone(mix(b, 0xffffff, .3)), 3, 5, -53, 42, -87)
    p.blob(p.lin(-28, -60, 28, -30, tone(mix(b, 0xffffff, .5)), tone(b), tone(mix(b, dark, .5))), -31, -28, -28, -54, 0, -68, 28, -54, 31, -28)
    pane(p, -10, -14, 10, 14, true)
    pane(p, 10, -14, 10, 14, true)
  })
  drape(p, 'ice', -150, -330, 40, 60)
  mist(p, 0, 26, 220, .5)
}

export const glacier: readonly Landmark[] = [frozenGiant, icePalace, stillFalls, auroraArch]
