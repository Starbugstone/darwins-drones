import { mix } from '../mesh'
import { css, type Pen } from './brush'
import { bridge, cascade, house, ladder, lantern, mist, pane, rock } from './forms'
import type { Landmark } from './geode'

const timber = (p: Pen) => mix(p.mood.dark, 0x5a3434, .55)

function beam(p: Pen, width: number, ...xy: number[]) {
  const wood = timber(p)
  p.line(p.tone(mix(wood, p.mood.dark, .5)), width + 2, ...xy)
  p.line(p.tone(mix(wood, p.mood.lit, .16)), width, ...xy)
  p.line(p.tone(p.mood.lit, .5), Math.max(.8, width * .2), ...xy.map((v, i) => v - (i % 2 ? width * .3 : width * .12)))
}

function cog(p: Pen, x: number, y: number, r: number, teeth: number, rate: number, color: number) {
  const { tone, mood: { dark } } = p
  const inks = [tone(mix(color, dark, .5)), tone(color), tone(mix(color, 0xffffff, .5)), tone(mix(dark, color, .2))]
  p.at(x, y, 1, 1, () => p.live((ctx, t) => {
    ctx.rotate(t * rate)
    for (const [dy, ink] of [[2, inks[0]!], [0, inks[1]!]] as const) {
      ctx.fillStyle = ink
      ctx.beginPath()
      for (let i = 0; i < teeth * 4; i++) {
        const a = (i + (i % 4 < 2 ? .12 : -.12)) / teeth / 4 * Math.PI * 2, k = i % 4 < 2 ? r : r * .82
        ctx.lineTo(Math.cos(a) * k + dy * .4, Math.sin(a) * k + dy)
      }
      ctx.closePath()
      ctx.moveTo(r * .3, 0)
      for (let k = 0; k < 5; k++) {
        const a = k / 5 * Math.PI * 2
        ctx.moveTo(Math.cos(a) * r * .5 + r * .17, Math.sin(a) * r * .5)
        ctx.arc(Math.cos(a) * r * .5, Math.sin(a) * r * .5, r * .17, 0, Math.PI * 2, true)
      }
      ctx.fill('evenodd')
    }
    ctx.fillStyle = inks[3]!
    ctx.beginPath()
    ctx.arc(0, 0, r * .16, 0, 7)
    ctx.fill()
    ctx.strokeStyle = inks[2]!
    ctx.lineWidth = Math.max(1, r * .04)
    ctx.beginPath()
    ctx.arc(0, 0, r * .74, 0, 7)
    ctx.stroke()
  }))
}

export const waterMill: Landmark = p => {
  const { tone, mood: { a, b, dark, lit, stone } } = p
  rock(p, 88, -112, 200, 340)
  rock(p, -136, -196, 116, 420)
  const wood = tone(timber(p))
  // The tower, overhanging a race that has never run dry.
  p.poly(p.lin(38, 0, 128, 0, tone(mix(stone, lit, .5)), tone(stone), tone(mix(stone, dark, .7))), 44, -108, 50, -222, 118, -222, 126, -108)
  for (let i = 0; i < 7; i++) p.line(tone(dark, .3), 1.4, 47 + i, -120 - i * 15, 124 - i, -120 - i * 15)
  p.poly(tone(mix(stone, lit, .3)), 36, -222, 40, -262, 130, -262, 134, -222)
  p.poly(tone(mix(stone, dark, .5)), 98, -222, 100, -262, 130, -262, 134, -222)
  for (const x of [38, 62, 86, 110, 132]) beam(p, 3.4, x, -220, x, -264)
  beam(p, 5, 30, -221, 140, -221)
  p.poly(p.lin(30, 0, 140, 0, tone(mix(b, lit, .4)), tone(mix(b, stone, .5)), tone(mix(b, dark, .7))), 22, -258, 84, -322, 148, -258)
  for (let i = 1; i < 5; i++) p.line(tone(dark, .3), 1.4, 22 + i * 13, -258 - i * 13, 148 - i * 13, -258 - i * 13)
  p.line(tone(lit, .8), 2, 22, -258, 84, -322)
  p.line(wood, 2.4, 84, -320, 84, -346)
  p.poly(tone(a), 84, -346, 110, -339, 84, -331)
  pane(p, 72, -240, 14, 18)
  pane(p, 104, -240, 13, 17)
  pane(p, 84, -170, 14, 20, true)
  // Launder, then the wheel in front of the falling water.
  beam(p, 8, -112, -190, 20, -184)
  beam(p, 4, -78, -186, -66, -60)
  p.line(tone(mix(b, 0xffffff, .5)), 3, -108, -196, 18, -190)
  cascade(p, 16, -186, 20, 180)
  p.glow(-14, -96, 120, 110, b, .22)
  const rim = tone(mix(timber(p), lit, .35)), shadow = tone(mix(timber(p), dark, .3)), drop = css(0xe8ffff, .8)
  p.at(-14, -98, 1, 1, () => p.live((ctx, t) => {
    ctx.rotate(-t * .34)
    ctx.lineCap = 'butt'
    for (const [r, width, ink] of [[76, 9, shadow], [76, 5, rim], [55, 3.4, rim]] as const) {
      ctx.strokeStyle = ink
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, 7)
      ctx.stroke()
    }
    for (let i = 0; i < 12; i++) {
      ctx.rotate(Math.PI / 6)
      ctx.fillStyle = shadow
      ctx.fillRect(52, -5, 36, 9)
      ctx.fillStyle = rim
      ctx.fillRect(i % 2 ? 54 : 6, -1.7, i % 2 ? 33 : 80, 3.4)
      if (i % 3 === 0) {
        ctx.fillStyle = drop
        ctx.fillRect(82, -4, 5, 3)
      }
    }
    ctx.fillStyle = shadow
    ctx.beginPath()
    ctx.arc(0, 0, 11, 0, 7)
    ctx.fill()
  }))
  beam(p, 8, -14, -98, 60, -104)
  lantern(p, 24, -220, 20)
  house(p, 160, -106, .74, a)
  rock(p, -64, 10, 170, 220)
  mist(p, -10, 0, 180, .6)
}

export const trestle: Landmark = p => {
  const { tone, mood: { a, b, dark } } = p
  rock(p, -176, -166, 120, 380)
  rock(p, 180, -186, 116, 400)
  rock(p, -8, -8, 170, 220)
  const deck = -172
  for (let i = -2; i <= 2; i++) {
    const x = i * 56, foot = 40 - Math.abs(i) * 6
    beam(p, 6, x - 8, deck, x - 25, foot)
    beam(p, 6, x + 8, deck, x + 25, foot)
    for (let y = deck + 34; y < foot - 10; y += 42) beam(p, 3.6, x - 10 - (y - deck) * .075, y, x + 10 + (y - deck) * .075, y)
    beam(p, 2.8, x - 13, deck + 36, x + 20, deck + 116)
    if (i < 2) {
      beam(p, 3.4, x + 8, deck + 8, x + 48, deck + 54)
      beam(p, 3.4, x + 48, deck + 8, x + 8, deck + 54)
    }
  }
  beam(p, 8, -158, deck, 158, deck - 6)
  p.line(tone(mix(b, 0xffffff, .3), .8), 1.6, -170, deck - 8, 170, deck - 14)
  // One loaded cart, forever rattling between two sidings.
  const metal = tone(mix(dark, b, .35)), edge = tone(mix(b, 0xffffff, .4)), ore = [css(a), css(mix(a, 0xffffff, .5)), css(mix(a, 0xd05020, .4))]
  p.at(0, deck - 12, 1, 1, () => p.live((ctx, t) => {
    const x = 126 * Math.sin(t * .16 - .7)
    ctx.translate(x, -x * .018)
    const light = ctx.createRadialGradient(0, -24, 2, 0, -24, 52)
    light.addColorStop(0, css(a, .5))
    light.addColorStop(1, css(a, 0))
    ctx.fillStyle = light
    ctx.fillRect(-52, -76, 104, 104)
    for (const [u, v, r, k] of [[-10, -25, 8, 0], [2, -30, 10, 1], [12, -24, 7, 2]] as const) {
      ctx.fillStyle = ore[k]!
      ctx.beginPath()
      ctx.moveTo(u - r, v)
      ctx.lineTo(u - r * .3, v - r)
      ctx.lineTo(u + r * .7, v - r * .7)
      ctx.lineTo(u + r, v + 3)
      ctx.lineTo(u, v + 8)
      ctx.fill()
    }
    ctx.fillStyle = metal
    ctx.beginPath()
    ctx.moveTo(-23, -23)
    ctx.lineTo(23, -23)
    ctx.lineTo(17, -4)
    ctx.lineTo(-17, -4)
    ctx.fill()
    ctx.fillStyle = edge
    ctx.fillRect(-24, -25, 48, 2.6)
    for (const u of [-11, 11]) {
      ctx.fillStyle = metal
      ctx.beginPath()
      ctx.arc(u, -2, 5, 0, 7)
      ctx.fill()
      ctx.fillStyle = edge
      ctx.fillRect(u - 1.5 + 2 * Math.sin(x * .2), -3.5, 3, 3)
    }
  }))
  house(p, 180, -190, .98, a)
  house(p, -182, -168, .84, b)
  lantern(p, -122, -174, 26)
  lantern(p, 66, -176, 30)
  ladder(p, 128, -20, 150)
  mist(p, 0, 12, 210, .55)
}

// Something with very large wings stopped here for a rest, long ago.
export const amberWing: Landmark = p => {
  const { ctx, tone, mood: { a, b, lit, dark } } = p
  rock(p, 0, -38, 300, 260)
  p.glow(0, -178, 220, 210, a, .5)
  const block = [-92, -44, -122, -132, -104, -246, -34, -318, 48, -312, 112, -232, 122, -120, 88, -40]
  p.poly(p.lin(-110, -310, 110, -40, css(0xffe9a8), tone(mix(a, 0xffe08a, .4)), tone(a), tone(mix(a, 0x8a2c1c, .55))), ...block)
  p.within(block, false, () => {
    p.glow(-12, -190, 110, 120, 0xfff6c8, .75)
    ctx.globalAlpha = .5
    const wing = mix(b, 0xffffff, .55), body = mix(dark, 0x5a2418, .6)
    for (const [sx, tilt] of [[-1, .42], [1, .42], [-1, -.08], [1, -.08]] as const) {
      p.at(0, -196, sx, 1, () => {
        p.blob(css(wing, .8), 4, 0, 34, -20, 88, -18, 98, 0, 72, 13, 24, 9)
        p.curve(css(body), 1.4, 4, 0, 50, -9, 94, -4)
        for (let i = 0; i < 6; i++) p.curve(css(body, .7), 1, 18 + i * 12, -5, 26 + i * 12, 0, 24 + i * 11, 8)
      }, -tilt * sx)
    }
    ctx.globalAlpha = .82
    p.blob(css(body), -6, -210, 6, -210, 6, -170, 3, -92, 0, -84, -3, -92, -6, -170)
    for (let i = 0; i < 8; i++) p.line(css(a, .7), 1.4, -5, -170 + i * 10, 5, -170 + i * 10)
    p.oval(css(body), 0, -218, 11, 10)
    p.oval(css(mix(b, 0xffffff, .3)), -7, -221, 5, 6)
    p.oval(css(mix(b, 0xffffff, .3)), 7, -221, 5, 6)
    ctx.globalAlpha = 1
    p.poly(css(0xffffff, .26), -104, -246, -34, -318, -18, -262, -74, -140, -122, -132)
    p.poly(css(0x7a2010, .34), 112, -232, 122, -120, 88, -40, 58, -104, 74, -214)
    p.poly(css(0x9a3010, .22), -92, -44, -74, -140, 58, -104, 88, -40)
    for (let i = 0; i < 12; i++) p.oval(css(0xfffbe0, .7), p.span(-90, 90), p.span(-290, -60), p.span(1, 3), p.span(1, 3))
  })
  p.line(css(0xfffbe0, .9), 2.4, -122, -132, -104, -246, -34, -318, 48, -312)
  p.line(css(0xfff0b0, .5), 1.6, -104, -246, -18, -262, 48, -312)
  p.line(css(0xfff0b0, .4), 1.6, -18, -262, -74, -140, -122, -132)
  // Scaffold and careful people with small hammers.
  beam(p, 5, -150, -20, -138, -272)
  beam(p, 5, 150, -20, 140, -244)
  beam(p, 5, -158, -122, -92, -122)
  beam(p, 5, -154, -214, -102, -214)
  beam(p, 5, 98, -164, 158, -164)
  ladder(p, -130, -122, 92)
  ladder(p, 132, -30, 134)
  lantern(p, -138, -270, 22)
  lantern(p, 140, -242, 22)
  p.at(-138, -122, 1, 1, () => {
    p.blob(tone(mix(lit, b, .5)), -7, -3, -6, -20, 6, -20, 7, -3)
    p.oval(tone(mix(lit, 0xffffff, .3)), 1, -25, 7, 7)
    p.blob(tone(a), -8, -26, -6, -34, 6, -34, 10, -26)
  })
}

export const winchHouse: Landmark = p => {
  const { tone, mood: { a, b, lit, stone, dark } } = p
  rock(p, 40, -60, 260, 300)
  rock(p, -150, -112, 110, 340)
  p.glow(20, -200, 180, 170, p.mood.lamp, .22)
  // Headframe legs, sheave wheel and a gear train that fills the gable.
  for (const [x, u] of [[-54, -8], [98, 48]] as const) beam(p, 9, x, -56, u, -314)
  beam(p, 6, -42, -112, 92, -112)
  beam(p, 6, -30, -176, 80, -176)
  beam(p, 6, -18, -240, 66, -240)
  beam(p, 4, -42, -112, 80, -176)
  beam(p, 4, 92, -112, -30, -176)
  beam(p, 4, -30, -176, 66, -240)
  beam(p, 8, -22, -312, 62, -312)
  p.poly(p.lin(-40, 0, 90, 0, tone(mix(a, lit, .4)), tone(mix(a, stone, .4)), tone(mix(a, dark, .7))), -44, -310, 20, -350, 84, -310)
  p.line(tone(lit, .8), 2, -44, -310, 20, -350)
  cog(p, 20, -276, 32, 12, .3, mix(b, stone, .25))
  cog(p, 66, -226, 24, 9, -.4, mix(a, stone, .3))
  cog(p, 4, -206, 40, 15, -.24, mix(lit, a, .4))
  p.line(tone(dark), 2, 50, -276, 118, -76)
  p.line(tone(dark), 2, -12, -276, -12, -90)
  p.poly(tone(mix(timber(p), dark, .2)), -30, -92, 6, -92, 6, -58, -30, -58)
  p.line(tone(lit, .6), 2, -30, -92, 6, -92)
  pane(p, -12, -76, 20, 18)
  house(p, 122, -66, 1.08, b)
  house(p, -154, -114, .82, a)
  bridge(p, -118, -114, -34, -110, 9)
  lantern(p, -44, -308, 34)
  lantern(p, 84, -308, 30)
  p.poly(tone(mix(a, 0xffffff, .2)), 38, -54, 46, -76, 58, -72, 66, -54)
  p.poly(tone(mix(a, dark, .3)), 58, -72, 66, -54, 54, -54)
  p.glow(52, -64, 40, 28, a, .4)
}

export const mine: readonly Landmark[] = [waterMill, amberWing, trestle, winchHouse]
