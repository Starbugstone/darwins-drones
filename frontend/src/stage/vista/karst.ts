import { mix } from '../mesh'
import { css, type Pen } from './brush'
import { cascade, drape, house, lantern, mist, pane, rock } from './forms'
import type { Landmark } from './geode'


function pool(p: Pen, x: number, y: number, w: number) {
  const { tone, mood: { a, glow } } = p
  p.oval(p.lin(0, y - w * .08, 0, y + w * .1, tone(mix(glow, 0xffffff, .4), .95), tone(a, .85), tone(mix(a, p.mood.dark, .5), .8)), x, y, w, w * .1)
  const ink = tone(0xffffff, .8)
  p.live((ctx, t) => {
    ctx.strokeStyle = ink
    ctx.lineWidth = 1.2
    for (let i = 0; i < 3; i++) {
      const f = (t * .12 + i / 3) % 1
      ctx.globalAlpha = Math.sin(f * Math.PI) * .6
      ctx.beginPath()
      ctx.ellipse(x + (i - 1) * w * .4, y + (i % 2) * 2, w * (.05 + f * .26), w * (.006 + f * .02), 0, 0, 7)
      ctx.stroke()
    }
  })
}

// Stalactite and stalagmite finally met, some time last age.
export const grandColumn: Landmark = p => {
  const { span, tone, mood: { a, b, lit, stone, dark } } = p
  p.glow(0, -170, 190, 220, a, .3)
  rock(p, -118, -150, 90, 340)
  rock(p, 124, -118, 100, 320)
  const profile = (s: number) => [[70, -460], [62, -330], [40, -262], [27, -206], [25, -168], [36, -118], [62, -64], [104, -10], [128, 90]].flatMap(([w, y]) => [s * w!, y!])
  const right = profile(1), left = profile(-1), outline: number[] = [...left]
  for (let i = right.length - 2; i >= 0; i -= 2) outline.push(right[i]!, right[i + 1]!)
  p.blob(p.lin(-90, 0, 90, 0, tone(mix(lit, 0xffffff, .3)), tone(mix(stone, lit, .5)), tone(stone), tone(mix(stone, dark, .74))), ...outline)
  p.within(outline, true, () => {
    for (let i = 0; i < 13; i++) {
      const u = (i / 12 - .5) * 2, light = i % 2 === 0
      p.curve(tone(light ? mix(lit, 0xffffff, .3) : dark, light ? .55 - .4 * u : .34), span(2.4, 6), u * 68, -460, u * 44, -290, u * 26, -190, u * 46, -100, u * 128, 60)
    }
    for (const [y, r] of [[-232, 34], [-134, 34], [-82, 54], [-30, 90]] as const) {
      for (let i = -3; i <= 3; i++) {
        const k = r / 3
        p.oval(tone(dark, .32), i * k + 1, y + k * .7, k * .66, k * .7)
        p.oval(p.lin(0, y - k, 0, y + k, tone(mix(lit, 0xffffff, .3)), tone(mix(stone, dark, .3))), i * k, y, k * .66, k * .54)
      }
    }
    p.glow(-40, -180, 50, 150, 0xffffff, .3)
  })
  for (const [x, w, h] of [[-124, 56, 150], [118, 62, 184], [-62, 34, 96]] as const) drape(p, 'karst', x, -330, w, h)
  pool(p, 0, 6, 150)
  // A pilot light for the ferryman and a paper boat for luck.
  p.at(70, 2, 1, 1, () => {
    p.poly(tone(0xffffff), -17, -8, 17, -8, 9, 2, -9, 2)
    p.poly(tone(mix(0xffffff, a, .35)), 0, -8, 17, -8, 9, 2)
    p.poly(tone(0xffffff), -8, -8, 0, -24, 8, -8)
    p.poly(tone(mix(0xffffff, b, .4)), 0, -24, 8, -8, 0, -8)
  })
  lantern(p, -34, -252, 40)
  house(p, 126, -120, .8, b)
  mist(p, 0, 26, 220, .55)
}

export const terraces: Landmark = p => {
  const { tone, mood: { a, b, lit, stone, dark } } = p
  rock(p, 118, -268, 120, 480)
  rock(p, -140, -92, 100, 300)
  const step = (x: number, y: number, w: number) => {
    const h = 64
    p.blob(p.lin(x - w, 0, x + w, 0, tone(mix(lit, 0xffffff, .35)), tone(mix(lit, stone, .35)), tone(mix(stone, dark, .4))),
      x - w, y - 2, x - w * .9, y + h * .5, x - w * .56, y + h, x + w * .5, y + h, x + w * .9, y + h * .5, x + w, y - 2, x, y + 8)
    for (let i = -5; i <= 5; i++) {
      const u = x + i * w * .17
      p.curve(tone(i % 2 ? dark : 0xffffff, i % 2 ? .22 : .5), 3.4, u, y + 7, u * .97 + x * .03, y + h * .4, u * .9 + x * .1, y + h)
      p.oval(tone(mix(lit, 0xffffff, .4)), u, y + 7 - Math.abs(i) * .8, w * .098, 5.4)
    }
    pool(p, x, y, w * .92)
  }
  // Five bowls, each filled by the overflow of the last.
  cascade(p, 92, -300, 26, 62)
  step(84, -238, 56)
  cascade(p, 44, -228, 22, 52)
  step(26, -178, 72)
  cascade(p, -32, -170, 26, 58)
  step(-38, -114, 84)
  cascade(p, 28, -106, 24, 54)
  step(34, -54, 104)
  cascade(p, -46, -44, 30, 52)
  step(-10, 6, 150)
  lantern(p, 60, -322, 28, .8)
  const petal = tone(mix(b, 0xffffff, .3)), heart = tone(mix(b, 0xff5a7a, .4)), leaf = tone(mix(a, 0x2a8a70, .6))
  for (const [x, y, s] of [[56, -58, 1], [-62, -117, .8], [-92, 2, 1.1], [60, 4, .8]] as const) {
    p.at(x, y, s, s, () => {
      p.oval(leaf, -2, 3, 17, 4)
      for (const u of [-9, 9, -5, 5, 0]) p.blob(u ? petal : heart, 0, 1, u - 3, -6, u * 1.2, -13 + Math.abs(u) * .5, u + 3, -6)
    })
  }
  p.at(-104, -94, 1, 1, () => house(p, -30, 2, .86, a))
  mist(p, 0, 40, 230, .6)
}

// How a boat this size got down here is still argued about over supper.
export const stranded: Landmark = p => {
  const { tone, span, mood: { a, b, lit, dark, lamp } } = p
  rock(p, -64, -92, 140, 320)
  rock(p, 82, -70, 150, 310)
  const wood = mix(0x7c4638, dark, .22), pale = mix(wood, lit, .45)
  p.at(0, -92, 1, 1, () => {
    p.glow(0, -60, 190, 130, lamp, .22)
    for (const [x, h] of [[-46, 172], [36, 206]] as const) {
      p.line(tone(mix(wood, dark, .5)), 7, x, -40, x, -h)
      p.line(tone(pale, .7), 1.8, x - 2, -40, x - 2, -h)
      p.line(tone(mix(wood, dark, .4)), 4, x - 44, -h + 26, x + 44, -h + 22)
    }
    // Patched sails. Somebody hangs their washing on the forestay.
    const sail = mix(lit, 0xffffff, .3)
    p.blob(p.lin(0, -190, 80, -60, tone(mix(sail, 0xffffff, .5)), tone(sail), tone(mix(sail, p.mood.stone, .5))), 0, -184, 78, -188, 84, -124, 74, -76, 36, -90, 0, -74, 10, -124)
    p.poly(tone(b, .8), 46, -152, 64, -156, 66, -136, 50, -132)
    p.blob(p.lin(-84, -150, -10, -60, tone(mix(sail, 0xffffff, .3)), tone(mix(sail, p.mood.stone, .3))), -86, -146, -12, -150, -6, -106, -14, -72, -48, -82, -80, -70, -74, -108)
    p.poly(tone(a, .7), -62, -112, -46, -116, -44, -98, -58, -95)
    p.curve(tone(dark), 1.4, 36, -204, 90, -120, 142, -66)
    p.curve(tone(dark), 1.4, -46, -170, -88, -100, -120, -50)
    for (let i = 0; i < 4; i++) p.poly(tone([a, 0xffffff, b, lit][i]!), 70 + i * 15, -150 + i * 19, 80 + i * 15, -139 + i * 19, 75 + i * 15, -124 + i * 19, 66 + i * 15, -134 + i * 19)
    const hull = [-128, -56, -112, -46, -60, -36, 60, -36, 112, -50, 150, -74, 138, -34, 104, 8, 40, 26, -60, 24, -104, 0]
    p.blob(p.lin(0, -60, 0, 26, tone(pale), tone(wood), tone(mix(wood, dark, .62))), ...hull)
    p.within(hull, true, () => {
      for (let i = 0; i < 6; i++) p.curve(tone(dark, .4), 1.7, -140, -44 + i * 13, -40, -24 + i * 12, 60, -24 + i * 12, 150, -58 + i * 14)
      for (let i = 0; i < 12; i++) p.line(tone(dark, .3), 1.3, span(-110, 120), -20, span(-110, 120) * .2 + i * 9 - 60, -8)
      p.glow(-70, -20, 60, 40, 0xffffff, .2)
    })
    p.curve(tone(mix(pale, lit, .4)), 4, -124, -54, -60, -36, 60, -36, 116, -51, 148, -74)
    p.poly(tone(mix(wood, dark, .15)), -112, -48, -112, -82, -62, -78, -62, -38)
    p.line(tone(pale), 3, -116, -83, -58, -79)
    for (const x of [-98, -76]) pane(p, x, -63, 11, 13, true)
    for (const x of [-36, -4, 28, 60]) {
      p.oval(tone(pale), x, -8, 8, 8)
      p.glow(x, -8, 18, 18, lamp, .5)
      p.oval(tone(lamp), x, -8, 5.4, 5.4)
    }
    lantern(p, -118, -82, 5, .8)
    lantern(p, 142, -72, 6, .8)
  })
  p.poly(tone(mix(a, dark, .3)), 30, -300, 66, -291, 30, -280)
  rock(p, 8, -40, 90, 260)
  rock(p, -150, -22, 80, 220)
  mist(p, 0, 16, 230, .55)
}

export const jellyArch: Landmark = p => {
  const { span, tone, mood: { a, b, lit, stone, dark, glow } } = p
  p.glow(0, -160, 180, 190, glow, .34)
  for (const [x, y, h] of [[-52, -226, 46], [-24, -240, 66], [10, -242, 40], [44, -230, 58]] as const) {
    p.poly(p.lin(x - 7, 0, x + 7, 0, tone(lit), tone(stone), tone(dark)), x - 8, y - 40, x + 8, y - 40, x + 2, y + h * .7, x, y + h, x - 3, y + h * .7)
  }
  const arch = [-190, 120, -176, -60, -160, -200, -104, -300, 0, -332, 96, -306, 158, -220, 176, -80, 196, 120, 104, 120, 98, -40, 92, -150, 58, -218, 0, -238, -56, -216, -92, -150, -104, -40, -98, 120]
  p.blob(p.lin(-190, -200, 190, -60, tone(mix(lit, 0xffffff, .2)), tone(mix(stone, lit, .4)), tone(stone), tone(mix(stone, dark, .7))), ...arch)
  p.within(arch, true, () => {
    for (let i = 0; i < 6; i++) {
      const r = i * 15
      p.curve(tone(i % 2 ? dark : lit, i % 2 ? .24 : .5), 5, -182 + r, 100, -168 + r, -80, -150 + r * .9, -200 + r * .5, -98 + r * .6, -294 + r, 0, -325 + r, 92 - r * .6, -298 + r, 152 - r * .8, -210 + r * .4, 170 - r, -80, 188 - r, 100)
    }
    for (let i = 0; i < 20; i++) p.oval(tone(dark, .2), span(-180, 180), span(-310, 60), span(4, 12), span(3, 7))
  })
  p.curve(tone(mix(a, 0xffffff, .3), .8), 3, -102, 60, -100, -60, -90, -150, -56, -214, 0, -236, 56, -216, 90, -150, 98, -60, 100, 60)
  pool(p, 0, 14, 118)
  // Moon jellies. They like the draught through the arch.
  for (const [x, y, s, color, phase] of [[-26, -118, 1.15, b, 0], [36, -164, .8, a, 2.1], [48, -76, .62, b, 4.2], [-58, -56, .5, a, 5.3]] as const) {
    const bell = [css(mix(color, 0xffffff, .72), .95), css(color, .68), css(color, .1)], thread = css(mix(color, 0xffffff, .4), .6), halo = css(color, .42), none = css(color, 0)
    p.at(x, y, s, s, () => p.live((ctx, t) => {
      const beat = Math.sin(t * 1.4 + phase), squash = 1 + .07 * beat
      ctx.translate(6 * Math.sin(t * .37 + phase), 9 * Math.sin(t * .5 + phase))
      const light = ctx.createRadialGradient(0, 0, 2, 0, 0, 52)
      light.addColorStop(0, halo)
      light.addColorStop(1, none)
      ctx.fillStyle = light
      ctx.fillRect(-52, -52, 104, 104)
      ctx.strokeStyle = thread
      ctx.lineWidth = 1.7
      ctx.beginPath()
      for (let i = -3; i <= 3; i++) {
        ctx.moveTo(i * 6, 5)
        ctx.bezierCurveTo(i * 7 + 5 * beat, 20, i * 4 - 6 * beat, 34, i * 6 + 5 * Math.sin(t + i), 48 - Math.abs(i) * 5)
      }
      ctx.stroke()
      ctx.scale(squash, 2 - squash)
      const dome = ctx.createLinearGradient(-14, -24, 10, 10)
      bell.forEach((ink, i) => dome.addColorStop(i / 2, ink))
      ctx.fillStyle = dome
      ctx.beginPath()
      ctx.moveTo(-26, 5)
      ctx.bezierCurveTo(-26, -32, 26, -32, 26, 5)
      ctx.quadraticCurveTo(13, 12, 0, 6)
      ctx.quadraticCurveTo(-13, 12, -26, 5)
      ctx.fill()
      ctx.fillStyle = '#ffffffb0'
      ctx.beginPath()
      ctx.ellipse(-10, -13, 6, 3, -.6, 0, 7)
      ctx.fill()
    }))
  }
  rock(p, 150, -30, 90, 240)
  rock(p, -156, -14, 84, 220)
  mist(p, 0, 34, 220, .5)
}

export const karst: readonly Landmark[] = [stranded, terraces, jellyArch, grandColumn]
