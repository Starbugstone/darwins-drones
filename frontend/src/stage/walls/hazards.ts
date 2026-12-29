import { wallAt, type View } from '../replay'
import { facet, glint, light, oval, shape, wash, type Brush, type Random, type Theme } from './paint'
import type { Bank } from './stone'

export interface Hazard {
  kind: Exclude<Theme, 'crystal'>
  side: 'roof' | 'floor'
  start: number
  tip: number
  end: number
}

// The shoulder line is y=100 and the measured peak is (0,0) in each
// vignette. Paint past the cut at the tip so it meets the exact silhouette.
function fang(ctx: Brush, lean: number) {
  ctx.save()
  ctx.transform(1, 0, lean, 1, 0, 0)
  facet(ctx, wash(ctx, 0, 0, 15, 127, '#fffffa', '#81ffff', '#2894eb', '#292e8b', '#151b47'),
    0, -6, -22, 38, -27, 86, -21, 119, -4, 140, 21, 117, 24, 64, 15, 39)
  facet(ctx, wash(ctx, -8, 24, -23, 109, '#ffffff', '#b4ffff', '#207cdd'),
    0, -6, -22, 38, -27, 86, -16, 104, -9, 48)
  facet(ctx, wash(ctx, 6, 8, 11, 124, '#d4ffff', '#297fe0', '#372a90'),
    0, -6, 15, 39, 24, 64, 21, 117, 11, 93)
  facet(ctx, '#ebffff', 0, -2, -10, 52, -10, 25, -19, 47)
  facet(ctx, '#acffffb8', -23, 72, -3, 56, 20, 42, -7, 68, 0, 66, -22, 86)
  facet(ctx, '#eaffffcf', 5, 85, 23, 64, 10, 78, 4, 76, -6, 98)
  facet(ctx, '#80e9ffad', -16, 111, 12, 86, -5, 108, 6, 101, -11, 122)
  facet(ctx, '#edffff', -22, 38, -25, 82, -19, 45)
  ctx.restore()
}

function glacier(ctx: Brush, random: Random) {
  light(ctx, 0, 82, 94, 109, '#41deffdb')
  facet(ctx, wash(ctx, 0, 30, 0, 134, '#8ceeff', '#21469a', '#160d46'),
    0, -9, -53, 89, -35, 122, 7, 144, 48, 113, 56, 86)
  ctx.save()
  ctx.scale(.77, 1)
  fang(ctx, (random() - .5) * .19)
  ctx.restore()
  for (const dir of [-1, 1]) {
    ctx.save()
    const dx = 13 + random() * 7
    ctx.translate(dir * dx, dx * 2 + 5)
    ctx.scale(.56, .76)
    fang(ctx, dir * (.21 + random() * .11))
    ctx.restore()
    ctx.save()
    ctx.translate(dir * 34, 73)
    ctx.scale(.51, .42)
    fang(ctx, dir * .27)
    ctx.restore()
  }
  light(ctx, -3, 39, 36, 61, '#aaffff97')
  light(ctx, 0, 117, 61, 58, '#146afeaa')
  for (let i = 0; i < 13; i++) {
    const x = (random() - .5) * 112, y = 94 + random() * 37
    const r = 5 + random() * 16
    facet(ctx, wash(ctx, x, y - r, x + 5, y + 9, '#c5ffff', '#4bb7ff', '#213479'),
      x, y, x + r * .05, y - r, x + r * .45, y - r * .29, x + r * .3, y + r * .52)
  }
  glint(ctx, -12, 43, 9)
  glint(ctx, 29, 82, 5)
}

function basalt(ctx: Brush, random: Random) {
  light(ctx, 0, 78, 86, 108, '#ff4513de')
  facet(ctx, wash(ctx, 0, 0, 0, 134, '#fffe90', '#ff9123', '#ff390a', '#b91d26', '#1b0c23'),
    0, -12, -54, 80, -55, 107, -23, 127, 23, 145, 52, 113, 54, 76)
  // Scorched plates floating over the melt, split by a hot, branching core.
  const crust = wash(ctx, -11, 4, 9, 106, '#ff952d', '#a72226', '#46112b', '#170f2b')
  facet(ctx, crust, -3, 3, -27, 59, -17, 74, 3, 56, -10, 44, -3, 29)
  facet(ctx, crust, 2, 8, 25, 53, 18, 68, 9, 51, -5, 41, 3, 25)
  facet(ctx, crust, -28, 53, -46, 97, -39, 104, -21, 80)
  facet(ctx, crust, 32, 63, 22, 81, 33, 99, 48, 99)
  facet(ctx, '#32112b', 8, 61, 20, 80, 31, 112, 14, 129, -2, 92, -11, 82)
  facet(ctx, '#220f24', -16, 88, -36, 106, -17, 119, 5, 114, -7, 98)
  facet(ctx, '#fe5121', -3, 5, -24, 56, -18, 51, -14, 53)
  facet(ctx, '#b72c31', 9, 63, -10, 82, -4, 85, 3, 82)
  facet(ctx, '#ff7430', 34, 65, 24, 76, 33, 92, 29, 77)
  const gold = wash(ctx, 0, 11, 0, 129, '#ffffd3', '#fff777', '#ffac1d', '#ff3922')
  facet(ctx, gold, 0, 1, -3, 22, -9, 44, 5, 56, -17, 81, -6, 94, 5, 111,
    -13, 81, 10, 55, -6, 43, 1, 26)
  facet(ctx, gold, 9, 54, 19, 71, 33, 51, 35, 57, 19, 78)
  facet(ctx, gold, -13, 82, -28, 59, -16, 83, -38, 104)
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.scale(side, 1)
    ctx.translate(24, side < 0 ? 93 : 80)
    light(ctx, 22, 22, 52, 48, '#ff3603bb')
    shape(ctx, '#3a0d26', 'M-6 28L5 2L22 15L46 8L34 16L52 37L21 23L6 27L-1 48')
    shape(ctx, wash(ctx, 0, 0, 7, 37, '#ffb522', '#ff6516', '#fe3210', '#b72828'),
      'M-1 0L16 14L27 12L37 22L60 23L39 26L37 35L32 23L24 16L15 19L5 13L7 29L-8 43L3 25')
    facet(ctx, '#ffce3c', 4, 6, 16, 15, 26, 13, 14, 17)
    ctx.restore()
  }
  light(ctx, 5, 54, 33, 41, '#ff6d069d')
  light(ctx, -16, 82, 22, 24, '#ff6b0c90')
  light(ctx, -4, 38, 13, 17, '#ffdd509f')
  facet(ctx, '#fffabe', -1, 26, -6, 42, 4, 51, -10, 43)
  for (let i = 0; i < 21; i++) {
    const x = (random() - .5) * 112, y = 61 + random() * 80
    const r = .5 + random() ** 3 * 2.4
    oval(ctx, i % 2 ? '#ff571b' : '#ffe365', x, y, r, r * 1.4, -.4)
  }
}

function briar(ctx: Brush, random: Random) {
  light(ctx, 0, 82, 88, 98, '#ec267fae')
  facet(ctx, wash(ctx, 0, 0, 0, 110, '#fbff85', '#6f183e', '#220a2c', '#132134'),
    0, -2, -54, 89, -32, 123, 23, 132, 51, 90)
  const skin = wash(ctx, 0, 0, 0, 120, '#fffba1', '#ff9449', '#ec2e63', '#881756', '#361338')
  const barb = wash(ctx, 0, 0, 0, 46, '#ffffab', '#ff9c5e', '#e93068', '#6e1445')
  for (const dir of [-1, 1]) {
    ctx.save()
    ctx.scale(dir, 1)
    ctx.translate(0, random() * 12)
    shape(ctx, wash(ctx, 0, 87, 0, 138, '#fb6079', '#7c144f', '#3c2053'),
      'M0 126Q22 87 49 105Q63 115 69 92Q72 108 62 114Q50 120 51 142Q45 125 48 116Q22 112 22 145Q13 139 16 127')
    shape(ctx, '#ff9a7a', 'M19 107Q33 95 50 106Q61 113 68 96Q64 115 50 109Q34 101 19 107')
    ctx.restore()
    ctx.save()
    ctx.translate(dir * 23, 47 + random() * 13)
    ctx.scale(dir, 1)
    shape(ctx, barb, 'M0 -7 Q-5 12 13 27 Q20 31 22 17 Q26 33 16 43 Q24 64 -21 71 Q8 51 3 39 Q-1 35 -13 38 Q-7 32 -4 31 Q-15 18 0 -7')
    shape(ctx, '#ffdf86', 'M0 -7 Q-5 12 13 27 Q-3 19 0 -7')
    ctx.restore()
  }
  shape(ctx, skin, 'M0 -6 C-2 17 26 30 11 52 Q20 58 20 41 Q30 61 10 66 C-13 85 40 77 23 115 L-16 132 Q9 109 -18 98 Q-36 94 -31 74 Q-26 83 -18 80 C-24 64 1 54 -11 43 Q-21 42 -14 24 Q-14 34 -10 32 Q-10 12 0 -6')
  shape(ctx, '#650c49', 'M7 25 Q22 40 10 56 C-19 86 31 83 16 109 Q19 94 0 90 Q-21 81 0 61 Q15 48 7 25')
  shape(ctx, '#ffb255', 'M0 -4 Q-14 40 6 39 Q-8 39 -8 28 Z M7 51 Q-15 71 -12 81 Q-18 68 7 51')
  shape(ctx, '#fff7b2', 'M0 -4 Q-4 18 7 26 Q-4 22 -6 15 Z M-31 74 Q-18 89 -4 84 Q-27 93 -31 74')
  shape(ctx, '#ffb84c', 'M10 56 Q20 55 20 41 Q25 60 10 58 M-17 73 Q-22 87 -8 91 Q-29 86 -17 73')
  for (const dir of [-1, 1]) {
    ctx.save()
    ctx.scale(dir, 1)
    shape(ctx, wash(ctx, 15, 98, 36, 57, '#0f303d', '#379345', '#fcff88'),
      'M18 98 Q14 88 26 72 Q32 64 28 54 Q42 67 34 85 Q35 75 29 73 Q29 92 18 98')
    shape(ctx, wash(ctx, 6, 107, 46, 82, '#133332', '#0b914d', '#d2ff53'),
      'M4 123 Q28 87 49 84 L40 99 L46 98 Q32 117 4 123')
    shape(ctx, '#9de758', 'M7 119 Q24 99 46 86 Q24 105 7 119')
    ctx.restore()
  }
  for (const [x, y, r] of [[-36, 91, 4], [-29, 96, 3], [26, 73, 4], [19, 80, 2]] as const) {
    light(ctx, x, y, 4 * r, 4 * r, '#ff468fa0')
    oval(ctx, '#ff4182', x, y, r, r)
    oval(ctx, '#fff6b8', x - r * .26, y - r * .4, r * .4, r * .33)
  }
}

export function paintHazard(ctx: Brush, bank: Bank, view: View, hazard: Hazard) {
  const { edge, random, unit } = bank
  const a = view.x(hazard.start), b = view.x(hazard.end), x = view.x(hazard.tip)
  const y = wallAt(edge, x), start = wallAt(edge, a), rise = wallAt(edge, b) - start
  const height = start + rise * (x - a) / (b - a) - y
  ctx.save()
  ctx.transform((b - a) / 100, rise / 100, 0, Math.max(height, unit * .18) / 100, x, y)
  if (hazard.kind === 'ice') glacier(ctx, random)
  else if (hazard.kind === 'magma') basalt(ctx, random)
  else briar(ctx, random)
  ctx.restore()

  ctx.beginPath()
  ctx.moveTo(a, start)
  for (const p of edge) if (p[0] > a && p[0] < b) ctx.lineTo(...p)
  ctx.lineTo(b, start + rise)
  ctx.strokeStyle = { ice: '#f4ffff', magma: '#ffed7d', thorns: '#ffdd6e' }[hazard.kind]
  ctx.lineWidth = Math.max(2.6, unit * .04)
  ctx.stroke()
}
