import type { Brushes } from './brush'

// Small spans and a handful of windows give the stone formations their scale.
export function camp(b: Brushes, rim: string) {
  const { local, glow, fill, ramp, stroke, random } = b
  const wood = '#151735'
  function crag() {
    fill(`M-71 190L-50 71L-57 61L-49 57L-50 32L-34 25L-41 4L-21 -2L-15 0
      L22 -4L34 2L38 20L30 28L33 41L18 60L17 91L33 119L56 190Z`,
    ramp(20, 1, 0, 174, '#141739', '#1d2341dd', '#29274e00'))
    fill('M-41 4L-21 -2L-15 0L22 -4L34 2L7 6L20 9L-8 9L-16 5L-28 9Z', rim + '68')
    fill('M34 2L24 11L19 23L24 22L5 55L13 49L17 91L18 60L33 41L30 28L38 20Z',
      ramp(0, 0, 0, 90, rim + '68', rim + '00'))
    fill('M-34 9L-9 12L4 36L-14 21L-7 58L-27 31L-50 32L-34 25Z', '#0a0e295e')
    stroke('M-25 16L-13 13L7 19M31 31L15 41L23 39M-26 35L-17 55L-5 60', rim + '28', 1.4)
  }
  local(-6, 0, 1, 1, crag)
  local(205, -27, -1.13, 1.2, crag)

  // A slack handrope on each side and uneven planks seen from below.
  stroke('M22 -13Q93 46 174 -40M22 -10Q93 55 174 -36', wood, 1.4)
  stroke('M20 0Q91 55 179 -28', wood, 3.3)
  stroke('M20 -2Q91 53 179 -30', rim + '85', .9)
  for (let i = 0; i <= 30; i++) {
    const t = i / 30, x = 20 + 142 * t + 17 * t * t, y = 110 * t - 138 * t * t
    const post = !(i % 5)
    stroke(`M${x} ${y + 2 + 3 * random()}v-${post ? 18 : 4}`, wood, post ? 2 : 1.8)
  }
  stroke('M18 5L17 -21M23 6L26 -17M176 -21L175 -49M170 -25L171 -41', wood, 3)
  stroke('M-27 -3H31M-23 -3L-30 14M-23 1L-14 13L-4 0M21 0L11 12L5 -2', wood, 2.5)

  function hut() {
    fill('M-14 0V-16L-4 -28L15 -19V-1Z', wood)
    fill('M-4 -28L16 -24L23 -13L5 -14Z', ramp(10, -27, 8, -14, rim + 'cc', '#303458'))
    fill('M-18 -14L-5 -30L8 -14L4 -14L-5 -24L-14 -14Z', '#252646')
    fill('M9 -21V-31H13L14 -19Z', wood)
    stroke('M-18 -14L-5 -30L16 -25M8 -31H14M-16 -2H18', rim + '8a', 1.5)
    fill('M-11 -12H-7V-7H-11ZM-5 -12H-1V-7H-5ZM8 -10H12V-5H8Z', '#ffd688')
    glow(-7, -9, 17, 15, '#ff934682')
    stroke('M-13 -6L1 -6M3 -11V-3', '#ed895152', 1)
  }
  local(217, -30, .68, .68, hut)
  local(191, -27, -.89, .89, hut)
  local(-6, -2, 1, 1, hut)
  glow(175, -41, 12, 12, '#ffc85970')
  fill('M174 -43H177V-39H174Z', '#ffd689')
}

// The ledge is the origin. Break the falling sheet into ribbons that split
// and lose definition in the spray. The caller supplies the rim and the pool.
export function fall(b: Brushes, molten = false) {
  const { fill, stroke, ramp, glow, random } = b
  const body = molten ? '#ff451c' : '#40bde9'
  const crest = molten ? '#ffcc66' : '#a9fff5'
  glow(0, 74, 67, 151, body + '54')
  fill('M-23 3Q-16 -4 -4 -2Q17 -4 21 6C13 51 22 106 36 156H-41C-19 101 -20 49 -23 3Z',
    ramp(0, 0, 0, 156, crest + 'bb', body + '9c', body + '00'))
  for (let i = 0; i < 10; i++) {
    const x = i * 4.5 - 21, flare = x * (.4 + random() * .5)
    const y = 65 + random() * 84, width = 1 + 4 * random()
    const ink = ramp(0, 1, 0, y, crest + 'b5', body + '96', body + '00')
    fill(`M${x} 1q-3 28 ${flare} ${y}q${width} -2 ${width} 0Q${x} 19 ${x + width} 2Z`, ink)
    stroke(`M${x} ${3 + 30 * random()}q-1 35 ${flare * .6} ${y}`,
      ramp(0, 10, 0, y, crest + 'bc', crest + '00'), .55 + random())
  }
  fill('M-28 15Q-27 -2 -12 -3L5 -4Q24 -4 23 10Q18 -1 9 2L6 5L1 2L-14 3Q-23 2 -28 15Z', crest + 'cf')
  glow(-8, 3, 39, 12, crest + '81')
  glow(4, 139, 94, 40, body + '73')
  glow(-16, 134, 54, 25, crest + '4a')
  if (!molten) {
    fill(`M-94 141C-76 129 -65 138 -46 130Q-36 125 -32 128Q-22 128 -28 120
      Q-16 119 -17 127Q-3 116 9 124Q21 129 25 117Q40 118 36 130Q51 124 59 134
      Q72 131 93 141V164H-95Z`, ramp(0, 117, 0, 155, crest + '5b', crest + '00'))
    stroke('M-20 112C-24 110 -16 83 -24 72M16 65Q23 88 21 83M5 6Q1 23 3 35',
      crest + '5f', 1)
  }
}
