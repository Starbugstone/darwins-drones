import { mix } from '../mesh'
import type { Biome } from './biomes'
import { css, type Ink, type Pen } from './brush'

// One receding wall of the hollow, as a flat silhouette. The shapes come from
// the same geology as the rock in front, so distance changes tone, not place.
function skyline(p: Pen, biome: Biome, ink: Ink, w: number, y: number, amp: number, drop: number, roof = false) {
  const { span, chance } = p
  p.poly(ink, -20, y + amp * .3, w + 20, y + amp * .3, w + 20, y + drop, -20, y + drop)
  for (let x = span(-60, 0); x < w + 60;) {
    const h = amp * span(.25, 1.15)
    let step = amp * span(.5, 1)
    if (biome === 'geode') {
      for (let i = -1; i <= 1; i++) {
        const k = h * (1 - .38 * Math.abs(i)), lean = i * amp * .22 + span(-6, 6), r = amp * .12, u = x + i * amp * .2
        p.poly(ink, u - r, y + amp * .4, u - r + lean * .8, y - k * .8, u + lean, y - k, u + r + lean * .8, y - k * .76, u + r, y + amp * .4)
      }
    } else if (biome === 'glowcap') {
      const r = amp * span(.24, .46)
      if (!roof && chance(.7)) {
        p.poly(ink, x - r * .16, y + amp * .4, x - r * .1, y - h, x + r * .1, y - h, x + r * .18, y + amp * .4)
        p.blob(ink, x - r, y - h + r * .24, x - r * .8, y - h - r * .4, x, y - h - r * .8, x + r * .8, y - h - r * .4, x + r, y - h + r * .24, x, y - h + r * .05)
      } else p.oval(ink, x, y + amp * .3, amp * .7, amp * .7)
    } else if (biome === 'mine' || biome === 'fossil') {
      step = amp * span(.7, 1.3)
      let half = step * .36
      for (let v = y - h; v < y + amp * .4; v += amp * .16) {
        p.poly(ink, x - half, v, x + half, v + span(-2, 2), x + half - 3, v + amp * .18, x - half + 3, v + amp * .18)
        half += amp * span(-.02, .09)
      }
      if (biome === 'mine' && !roof && chance(.4)) {
        p.line(ink, 2.5, x - 9, y - h, x, y - h - amp * .34, x + 9, y - h)
        p.oval(ink, x, y - h - amp * .34, 5, 5)
      }
    } else if (biome === 'karst') {
      // Worn round at the end, above and below. Points are for obstacles.
      const r = amp * span(.17, .3), k = roof ? h * .8 : h
      p.blob(ink, x - r * 2.2, y + amp * .5, x - r * 1.1, y - k * .1, x - r * .72, y - k * .66, x - r * .42, y - k, x + r * .42, y - k, x + r * .74, y - k * .62, x + r * 1.2, y - k * .08, x + r * 2.3, y + amp * .5)
    } else if (biome === 'ice') {
      step = amp * span(.6, 1.1)
      p.poly(ink, x - step * .6, y + amp * .4, x - step * .5, y - h * .7, x - step * .12, y - h, x + step * .22, y - h * .84, x + step * .5, y - h * .3, x + step * .7, y + amp * .4)
    } else if (biome === 'magma') {
      step = amp * span(.13, .2)
      const k = amp * (.45 + .5 * Math.sin(x * .013 + amp) + span(-.1, .1))
      p.poly(ink, x - step * .6, y + amp * .4, x - step * .6, y - k, x - step * .3, y - k - 4, x + step * .3, y - k - 4, x + step * .6, y - k, x + step * .6, y + amp * .4)
    } else {
      const r = amp * span(.42, .8)
      p.curve(ink, amp * span(.08, .17), x - r, y + amp * .5, x - r * .9, y - h * .8, x, y - h * 1.25, x + r * .95, y - h * .7, x + r * 1.1, y + amp * .5)
      p.oval(ink, x, y + amp * .34, r * .9, amp * .42)
      for (let i = 0; i < 5; i++) {
        const t = i / 4 * Math.PI
        p.oval(ink, x - Math.cos(t) * r * .86, y - Math.sin(t) * h * .86, amp * .1, amp * .06, t)
      }
    }
    x += step
  }
}

// The far side. Air is brightest around the key light and every layer that
// comes nearer covers a little more of it.
export function paintFar(p: Pen, biome: Biome, w: number, h: number) {
  const { ctx, span, mood, random } = p
  const { sky, glow, haze, dark, a, b } = mood
  const mid = h / 2, key = w * span(.3, .7), high = mid + (biome === 'magma' ? 60 : span(-70, -20))
  ctx.fillStyle = p.lin(0, 0, 0, h, css(sky[0]), css(sky[1]), css(sky[2]), css(mix(sky[2], sky[1], .5)), css(sky[3]))
  ctx.fillRect(0, 0, w, h)
  p.glow(key, high, 460, 300, glow, .62)
  p.glow(key, high, 190, 150, mix(glow, 0xffffff, .5), .6)
  p.glow(w * (key > w / 2 ? .14 : .86), mid - 40, 330, 270, b, .24)
  p.glow(w * (key > w / 2 ? .32 : .68), mid + 90, 300, 170, a, .2)

  if (biome === 'karst' || biome === 'magma') {
    // A level sheet of water, or something hotter, under the far opening.
    const melt = biome === 'magma', y = mid + 76
    ctx.fillStyle = p.lin(0, y, 0, y + 110, css(melt ? 0xffd27a : mix(glow, 0xffffff, .3), melt ? .9 : .7), css(melt ? a : a, .5), css(sky[1], 0))
    ctx.fillRect(0, y, w, 110)
    for (let i = 0; i < 46; i++) {
      const v = random() ** 1.6 * 96, half = span(8, 34) * (1 + v * .03), x = key + span(-1, 1) * (60 + v * 4.4)
      p.oval(css(melt ? 0xffe9a8 : 0xffffff, span(.2, .7)), x, y + 3 + v, half, .8 + v * .018)
    }
  } else if (biome === 'ice') {
    for (let k = 0; k < 3; k++) {
      const top = mid - 210 + k * 34, x0 = key - 380 + k * 90
      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      for (let i = 0; i < 34; i++) {
        const x = x0 + i * 21, y = top + 28 * Math.sin(i * .34 + k * 2) + 12 * Math.sin(i * .9), tall = 90 + 40 * Math.sin(i * .5 + k)
        ctx.fillStyle = p.lin(0, y, 0, y + tall, css(k % 2 ? b : glow, 0), css(k % 2 ? b : glow, .2 + .12 * Math.sin(i * .7)), css(a, 0))
        ctx.fillRect(x, y, 21.6, tall)
      }
      ctx.restore()
    }
  } else if (biome === 'fossil' || biome === 'mine') {
    p.oval(css(mix(glow, 0xffffff, .6), .8), key, high, 44, 44)
    for (let i = 0; i < 7; i++) p.curve(css(i % 2 ? glow : b, .11), span(5, 15), 0, mid - 190 + i * 30, w * .3, mid - 205 + i * 34, w * .6, mid - 170 + i * 27, w, mid - 200 + i * 33)
  }

  // Shafts from openings nobody has climbed up to yet.
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  for (let i = 0; i < 5; i++) {
    const x = key + (i - 2) * 92 + span(-24, 24), r = span(16, 44)
    ctx.fillStyle = p.lin(0, 0, 0, h * .78, css(glow, .3), css(glow, .12), css(glow, 0))
    ctx.beginPath()
    ctx.moveTo(x - r * .4, -10)
    ctx.lineTo(x + r * .4, -10)
    ctx.lineTo(x + r * 2.6 - 74, h * .8)
    ctx.lineTo(x - r * 2.6 - 74, h * .8)
    ctx.fill()
  }
  ctx.restore()

  const air = mix(haze, glow, .3)
  const tones = [mix(air, sky[2], .2), mix(haze, sky[1], .3), mix(mix(haze, sky[1], .55), dark, .2)]
  for (const [i, color] of tones.entries()) {
    const near = i / 2, foot = mid + 128 + i * 30, amp = 62 + i * 34
    const floor = p.lin(0, foot - amp, 0, foot + 90, css(color, .92), css(mix(color, air, .5), .8), css(mix(color, sky[3], .4)))
    skyline(p, biome, floor, w, foot, amp, h)
    p.at(0, 0, 1, -1, () => {
      // Dark where it meets the course's own roof, so the pale lip stands out,
      // and lost in the bright air by the time it hangs free.
      const root = mix(color, sky[0], .7), free = mix(color, air, .5 - near * .12)
      const roof = p.lin(0, -(mid - 120 - i * 6), 0, -(mid - 300), css(free, .94), css(mix(free, root, .5), .96), css(root))
      skyline(p, biome, roof, w, -(mid - 208 + i * 14), amp * 1.05, h, true)
    })
    p.glow(key + span(-140, 140), foot + 8, 380, 54, mix(air, glow, .4), .36 - near * .14)
  }
  const night = mix(sky[0], 0x04061a, .3)
  ctx.fillStyle = p.lin(0, mid - 300, 0, mid + 300, css(night, .8), css(night, .3), css(night, 0), css(night, 0), css(night, .22), css(night, .66))
  ctx.fillRect(0, 0, w, h)
  // Settled lights. Whole streets, too small to reach.
  for (let i = 0; i < 26; i++) {
    const x = span(0, w), y = mid + span(110, 190), r = span(.8, 1.8)
    p.glow(x, y, r * 6, r * 6, i % 4 ? mood.lamp : a, .5)
    p.oval(css(i % 4 ? 0xfff0c0 : 0xffffff, .85), x, y, r, r)
  }
}
