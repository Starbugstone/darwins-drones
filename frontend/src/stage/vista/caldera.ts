import { mix } from '../mesh'
import { css } from './brush'
import { bridge, cascade, house, ladder, lantern, mist, pane, rock } from './forms'
import type { Landmark } from './geode'


export const forge: Landmark = p => {
  const { ctx, tone, mood: { a, b, lit, stone, dark, lamp } } = p
  rock(p, -150, -186, 120, 440)
  rock(p, 156, -214, 116, 460)
  p.glow(0, -150, 220, 200, a, .42)
  cascade(p, 112, -210, 22, 220, true)
  rock(p, 0, -44, 260, 280)
  // Furnace hall. Heavy shoulders, three stacks, one very hot mouth.
  const metal = mix(stone, 0x5a5878, .35)
  for (const [x, w, h] of [[-62, 15, 292], [-22, 18, 334], [24, 15, 306]] as const) {
    p.poly(p.lin(x - w, 0, x + w, 0, tone(mix(metal, lit, .6)), tone(metal), tone(mix(metal, dark, .72))), x - w, -180, x - w * .78, -h, x + w * .78, -h, x + w, -180)
    p.poly(tone(mix(metal, lit, .35)), x - w, -h + 4, x - w, -h - 8, x + w, -h - 8, x + w, -h + 4)
    p.line(tone(b, .9), 2, x - w, -h - 8, x + w, -h - 8)
    for (let y = -h + 34; y < -190; y += 34) p.line(tone(dark, .5), 3, x - w, y, x + w, y)
    const smoke = css(mix(p.mood.haze, 0xffffff, .22), .3), phase = p.random()
    p.live((ctx, t) => {
      ctx.fillStyle = smoke
      for (let i = 0; i < 5; i++) {
        const f = (t * .08 + i / 5 + phase) % 1
        ctx.globalAlpha = Math.sin(f * Math.PI)
        ctx.beginPath()
        ctx.arc(x + f * 30 + Math.sin(f * 6 + phase * 9) * 6, -h - 12 - f * 84, 7 + f * 19, 0, 7)
        ctx.fill()
      }
    })
  }
  p.poly(p.lin(-120, 0, 120, 0, tone(mix(metal, lit, .5)), tone(metal), tone(mix(metal, dark, .66))), -116, -36, -106, -160, -76, -206, 72, -206, 104, -160, 116, -36)
  p.poly(tone(mix(metal, lit, .3)), -114, -156, -80, -212, 76, -212, 112, -156, 96, -156, 66, -196, -70, -196, -98, -156)
  p.line(tone(lit, .9), 2, -114, -156, -80, -212, 76, -212)
  for (const x of [-92, -80, 78, 90]) for (const y of [-130, -96, -62]) p.oval(tone(mix(lit, b, .4)), x, y, 2.6, 2.6)
  p.glow(0, -84, 90, 80, a, .9)
  p.path(tone(dark), 'M-54 -36V-96Q0 -164 54 -96V-36Z')
  p.path(p.lin(0, -140, 0, -36, css(0xff5a24), css(a), css(0xffe48a), css(0xfffbd8)), 'M-42 -36V-90Q0 -144 42 -90V-36Z')
  for (const x of [-26, -9, 9, 26]) p.line(tone(dark), 4.6, x, -36, x, -122)
  p.line(tone(dark), 4.6, -42, -78, 42, -78)
  for (const x of [-66, 66]) pane(p, x, -176, 16, 12)
  p.live((ctx, t) => {
    ctx.fillStyle = '#ffd884'
    for (let i = 0; i < 9; i++) {
      const f = (t * .23 + i * .618) % 1
      ctx.globalAlpha = (1 - f) * .9
      ctx.fillRect(Math.sin(i * 5 + f * 4) * (20 + f * 34), -96 - f * 110, 2.4, 2.4)
    }
  })
  // An anvil on the doorstep, just big enough to nap on.
  p.path(tone(mix(dark, metal, .4)), 'M82 -34H112V-40Q104 -44 104 -52H120V-62H74Q78 -52 92 -52Q92 -44 82 -40Z')
  p.line(tone(lit, .9), 2, 74, -62, 120, -62)
  house(p, -156, -188, .92, a)
  bridge(p, -114, -190, -90, -166, 4)
  lantern(p, -112, -152, 16)
  lantern(p, 114, -152, 16)
  mist(p, 0, 14, 220, .4)
}

// Curled round the warmest column for a nap that has outlasted three maps.
export const emberDragon: Landmark = p => {
  const { ctx, tone, mood: { a, b, lit, stone, dark } } = p
  p.glow(0, -150, 210, 190, a, .4)
  const hide = mix(stone, 0x7a3a5a, .5), belly = mix(b, stone, .35)
  ctx.lineCap = 'round'
  const coil = (width: number, ...xy: number[]) => {
    p.curve(tone(dark), width + 5, ...xy)
    p.curve(tone(hide), width, ...xy)
    p.curve(tone(mix(hide, lit, .6), .85), width * .3, ...xy.map((v, i) => i % 2 ? v - width * .26 : v))
    p.curve(tone(belly, .75), width * .2, ...xy.map((v, i) => i % 2 ? v + width * .34 : v))
  }
  const ridge = (...xy: number[]) => {
    for (let i = 0; i + 3 < xy.length; i += 2) {
      for (let k = 0; k < 3; k++) {
        const t = k / 3, x = xy[i]! + (xy[i + 2]! - xy[i]!) * t, y = xy[i + 1]! + (xy[i + 3]! - xy[i + 1]!) * t
        p.poly(css(k % 2 ? a : b, .95), x - 5, y + 2, x - 1, y - 13, x + 6, y + 2)
      }
    }
  }
  // The turns that pass behind the column go down before it does.
  coil(34, 20, -246, -70, -252, -132, -236, -118, -204, -76, -196)
  coil(38, 76, -206, 124, -204, 140, -164, 116, -134, 84, -128)
  rock(p, 6, -226, 124, 480)
  rock(p, -132, -44, 130, 280)
  rock(p, 138, -58, 126, 290)
  coil(18, 150, -72, 122, -110, 74, -122)
  p.poly(tone(b), 142, -70, 170, -84, 162, -50)
  coil(32, 84, -204, 36, -178, -46, -180, -84, -206)
  ridge(56, -208, 16, -202, -30, -204, -62, -212)
  coil(46, 92, -132, 40, -92, -48, -94, -104, -132)
  ridge(72, -146, 26, -124, -36, -124, -82, -146)
  // Folded wing, then the head resting on its own tail.
  p.blob(p.lin(-60, -190, 60, -80, tone(mix(hide, a, .55)), tone(mix(hide, dark, .2))), -72, -156, -30, -204, 40, -210, 84, -168, 60, -150, 40, -118, 14, -138, -10, -106, -30, -138, -56, -120)
  for (const [x, y] of [[40, -118], [-10, -106], [-56, -120]] as const) p.curve(tone(dark, .6), 2.2, 40, -206, (40 + x) / 2 - 8, -164, x, y)
  p.curve(tone(lit, .8), 2.4, -72, -156, -30, -203, 40, -209, 84, -168)
  p.at(-118, -132, 1, 1, () => {
    p.blob(tone(dark), 40, 6, 26, -30, -12, -34, -58, -12, -66, 8, -48, 22, 12, 24)
    p.blob(p.lin(0, -34, 0, 24, tone(mix(hide, lit, .55)), tone(hide), tone(mix(hide, dark, .4))), 38, 4, 24, -28, -12, -31, -55, -10, -62, 7, -46, 18, 12, 20)
    p.blob(tone(mix(lit, b, .5)), 18, -24, 34, -44, 60, -48, 44, -32, 34, -14)
    p.curve(tone(dark), 3, -18, -8, -8, -3, 3, -9)
    p.curve(tone(dark, .6), 2, -58, 8, -36, 11, -14, 6)
    p.oval(tone(dark), -52, -3, 2.6, 2)
    p.oval(tone(a, .4), 4, 4, 9, 6)
  })
  p.live((ctx, t) => {
    // Breath, one slow puff at a time.
    ctx.fillStyle = css(mix(b, 0xffffff, .4), .5)
    const f = (t * .15) % 1
    for (let i = 0; i < 4; i++) {
      const k = Math.max(0, f - i * .08)
      ctx.globalAlpha = Math.sin(Math.min(1, k * 1.2) * Math.PI) * .6
      ctx.beginPath()
      ctx.arc(-178 - k * 38 - i * 5, -140 - k * 34, 3 + k * 10, 0, 7)
      ctx.fill()
    }
  })
  house(p, 8, -230, .9, a)
  lantern(p, 54, -222, 10, .8)
  house(p, 146, -60, .72, b)
  mist(p, 0, 16, 220, .42)
}

export const causeway: Landmark = p => {
  const { tone, mood: { a, b, lit, stone, dark } } = p
  // A far cone breathing over a causeway of six-sided steps.
  p.glow(20, -210, 210, 170, a, .55)
  p.poly(p.lin(-150, 0, 180, 0, tone(mix(stone, lit, .6)), tone(stone), tone(mix(stone, dark, .7))), -190, 70, -92, -120, -36, -226, -22, -232, 58, -234, 74, -226, 122, -120, 214, 70)
  p.poly(tone(mix(stone, dark, .5), .6), 30, -200, 58, -234, 74, -226, 122, -120, 214, 70, 84, 70)
  p.blob(css(0xffe08a), -34, -227, 18, -236, 70, -227, 18, -219)
  for (const [d, w] of [['M8 -226C2 -190 22 -170 6 -130S30 -80 14 -20', 11], ['M36 -226C52 -180 40 -160 62 -120S80 -60 72 -10', 8], ['M-20 -226C-40 -190 -26 -160 -50 -120', 6]] as const) {
    p.etch(css(a, .5), w + 9, d)
    p.etch(css(a), w, d)
    p.etch(css(0xffe08a), w * .4, d)
  }
  p.live((ctx, t) => {
    for (let i = 0; i < 8; i++) {
      const f = (t * .17 + i * .37) % 1, u = Math.sin(i * 7.3)
      ctx.globalAlpha = (1 - f) * .95
      ctx.fillStyle = i % 2 ? '#ffd078' : '#ff8848'
      ctx.beginPath()
      ctx.arc(18 + u * f * 70, -232 - f * 96 + f * f * 52, 3.4 - f * 2, 0, 7)
      ctx.fill()
    }
  })
  rock(p, -156, -128, 110, 370)
  rock(p, 160, -150, 110, 380)
  rock(p, -76, -58, 90, 290)
  rock(p, 84, -46, 96, 280)
  rock(p, 4, -14, 110, 250)
  house(p, -160, -132, .96, b)
  house(p, 166, -154, .82, a)
  bridge(p, 116, -152, -110, -132, 54, 3)
  mist(p, 0, 18, 230, .45)
}

export const obsidianGate: Landmark = p => {
  const { ctx, tone, mood: { a, b, lit, stone, dark, lamp } } = p
  p.glow(0, -160, 190, 210, a, .5)
  cascade(p, 0, -300, 58, 330, true)
  // Twin pylons of black glass with inlaid veins, joined by a lintel.
  for (const s of [-1, 1]) {
    const glass = [s * 58, 120, s * 62, -210, s * 84, -262, s * 128, -274, s * 150, -218, s * 166, 120]
    p.poly(p.lin(-166, 0, 166, 0, tone(mix(lit, stone, .3)), tone(mix(dark, stone, .6)), tone(dark), tone(mix(dark, stone, .5))), ...glass)
    p.within(glass, false, () => {
      p.poly(tone(lit, s < 0 ? .5 : .18), s * 84, -262, s * 128, -274, s * 118, -140, s * 96, -120)
      p.poly(tone(mix(lit, 0xffffff, .4), .2), s * 64, -180, s * 94, -120, s * 88, 40, s * 60, 20)
      p.poly(tone(dark, .5), s * 118, -140, s * 150, -218, s * 166, 120, s * 130, 120)
      const vein = [s * 104, -236, s * 96, -196, s * 116, -160, s * 98, -110, s * 112, -62, s * 100, 20]
      p.line(css(a, .5), 11, ...vein)
      p.line(css(a), 5, ...vein)
      p.line(css(0xffe48a), 2, ...vein)
    })
    p.line(tone(a, .9), 2.4, s * 58, 40, s * 62, -210, s * 84, -262)
    p.glow(s * 104, -140, 44, 110, a, .3)
  }
  p.poly(p.lin(0, -330, 0, -262, tone(mix(lit, stone, .3)), tone(mix(stone, dark, .5))), -146, -268, -158, -300, -96, -326, 0, -338, 96, -326, 158, -300, 146, -268, 0, -276)
  p.line(tone(lit, .9), 2.4, -158, -300, -96, -326, 0, -338, 96, -326, 158, -300)
  p.oval(tone(dark), 0, -304, 22, 20)
  p.glow(0, -304, 44, 42, b, .8)
  p.oval(css(b), 0, -304, 11, 14)
  p.oval(tone(dark), 0, -304, 3.4, 12)
  ctx.lineCap = 'round'
  bridge(p, -64, -92, 64, -92, 15)
  ladder(p, -76, -92, 86)
  rock(p, -146, -40, 96, 280)
  rock(p, 146, -30, 100, 280)
  house(p, -152, -44, .92, a)
  house(p, 152, -34, .76, b)
  for (const x of [-52, 52]) lantern(p, x, -104, 2, .8)
  p.oval(css(lamp, .5), 0, 34, 70, 7)
  mist(p, 0, 26, 220, .4)
}

export const caldera: readonly Landmark[] = [emberDragon, forge, obsidianGate, causeway]
