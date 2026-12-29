import type { Brushes } from './brush'

function vine(b: Brushes, x: number, y: number, length: number, twist: number) {
  const { local, fill, ramp, stroke, random, glow } = b
  local(x, y, twist, length / 130, () => {
    stroke('M0 0C-34 60 22 91 0 130', '#0a3241', 2)
    for (let i = 1; i < 10; i++) {
      const t = i / 10
      const u = 3 * t * (1 - t) * (56 * t - 34)
      const v = t * (180 - t * (87 - 37 * t))
      const size = .56 + random() * .76 - .35 * t
      local(u, v, i % 2 ? size : -size, size, () => {
        fill('M0 0Q15 -4 13 16Q4 14 0 0', ramp(0, 0, 13, 16, '#11334e', '#258379'))
        fill('M0 0Q8 4 13 16Q4 14 0 0', '#0b344c88')
      })
    }
    glow(0, 131, 18, 19, '#78fcaa5f')
    fill('M0 125Q8 134 0 140Q-7 134 0 125Z', '#89fdc3c0')
  })
}

function cap(b: Brushes, x: number, y: number, size: number, tilt: number, lilac = false) {
  const { local, fill, ramp, stroke, glow, oval, random } = b
  const rim = lilac ? '#ffc3ec' : '#95ffdc'
  const color = lilac ? '#d661db' : '#28cbba'
  local(x, y, size * (size < .7 ? .8 : 1), size, () => {
    glow(-3, -9, 108, 78, color + '64')
    // A fluted stem bends towards the light.
    fill('M-16 7C-24 50 31 64 -30 154L51 146C20 105 3 55 18 2Z',
      ramp(-11, 51, 24, 44, '#151941', '#393060', '#183450', '#322653'))
    fill('M-13 12Q-12 30 9 74L1 44L14 56L9 24L19 4Z',
      ramp(0, 18, 0, 72, rim + 'bc', color + '00'))
    fill('M1 73Q20 61 19 46Q27 64 1 73', color + '62')
    // The underside folds up towards a glowing, uneven rim.
    fill('M-69 1Q-43 27 -3 23Q36 32 68 1Q4 -36 -69 1Z',
      ramp(1, -6, -3, 26, '#221447', '#823e81', color))
    for (let i = -7; i <= 7; i++) {
      const tip = i * 9, foot = i * 2, bend = tip * .56
      fill(`M${foot} 19Q${bend} 15 ${tip - 2} -1Q${bend + 6} 14 ${foot} 19`, rim + '58')
    }
    fill(`M-71 2C-56 -10 -55 -27 -29 -35Q-18 -38 -14 -44C3 -52 28 -40 37 -31
      C56 -23 53 -8 71 1Q61 9 38 3C4 0 -12 12 -46 5Q-59 8 -71 2Z`,
    ramp(8, -44, -3, 6, color, lilac ? '#86479c' : '#175b79', '#322256', color))
    fill('M-57 -12Q-50 -29 -25 -36L-14 -44Q0 -49 18 -41Q-8 -42 -17 -28L-21 -31Q-43 -28 -57 -12Z',
      rim + '73')
    stroke('M-69 2Q-57 8 -46 5C-12 12 4 0 38 3Q61 9 69 1', rim + 'de', 2.4)
    glow(6, 8, 77, 12, color + '9b')
    for (const [u, v, r] of [[-45, -12, 4], [-33, -19, 2], [-9, -31, 5], [-2, -14, 2],
      [9, -29, 2], [20, -17, 7], [38, -13, 2], [44, -18, 3]]) {
      const radius = r * (.48 + random())
      oval(u, v, radius, radius * .54, rim + 'bb')
      glow(u, v, radius * 2.8, radius * 2.2, color + '4a')
    }
  }, tilt)
}

function foliage(b: Brushes, x: number, y: number, size: number) {
  const { local, fill, ramp, random } = b
  for (let i = -3; i <= 3; i++) {
    const height = size * (.36 + .78 * random())
    local(x, y, i > 0 ? -size : size, height, () => {
      fill('M0 0Q-16 -23 -6 -37L-9 -34Q-8 -48 -2 -51Q-4 -46 1 -40L3 -42Q10 -23 0 0Z',
        ramp(0, -50, 0, -3, '#4bc7a2', '#125768', '#122847'))
      fill('M0 0Q-7 -26 -2 -51Q-4 -46 1 -40L3 -42Q10 -23 0 0Z', '#12264674')
    }, i * .38)
  }
}

// Curled roots with woody ridges and backward-facing barbs.
function root(b: Brushes) {
  const { fill, stroke, ramp } = b
  fill(`M-54 99C-20 240 71 169 105 268Q124 244 112 226Q149 244 127 284
    C168 328 236 300 298 340Q265 314 287 289Q290 319 331 330
    Q402 333 437 275Q434 299 418 313Q464 305 477 257
    Q480 320 404 348C273 414 211 335 101 405L-54 487Z`,
  ramp(179, 263, 151, 383, '#0f3f48', '#17223e', '#19244745'))
  fill(`M-44 168Q3 236 58 234Q74 232 113 292Q178 340 226 331
    Q144 356 103 313Q63 243 -44 214Z`, '#090e3487')
  stroke('M127 284Q143 309 236 319Q270 323 290 338M327 335Q398 339 431 287M50 269Q64 275 120 334',
    '#35bf935e', 3)
}

export function thorns(b: Brushes) {
  const { local, fill, ramp, glow, stroke } = b
  // A far canopy visible through the loops of the nearer roots.
  fill(`M-5 0H1005V192Q938 108 855 159C768 220 729 94 644 152
    C569 191 640 258 661 197Q653 254 601 219C534 158 661 110 618 93
    Q588 63 555 112C518 78 500 141 457 120Q437 176 401 162
    Q342 106 285 148C227 192 155 127 116 176L-5 233Z`,
  ramp(416, 54, 394, 215, '#19204d', '#14324d', '#16495d9f'))
  glow(484, 210, 216, 162, '#8ee27853')
  stroke('M285 147Q335 258 411 154M620 153Q708 242 780 143M656 149Q697 208 798 136',
    '#103e4e98', 3)
  for (const [x, y, length, twist] of [[123, 123, 98, 1], [355, 197, 50, -.8],
    [393, 118, 102, 1], [419, 119, 62, -.7], [747, 160, 43, .6], [805, 111, 97, 1.2],
    [868, 90, 163, -1.2], [890, 124, 92, .8]]) vine(b, x, y, length, twist)
  cap(b, 640, 262, .56, -.15)
  cap(b, 689, 295, .37, .1, true)
  cap(b, 765, 235, .97, .18, true)
  cap(b, 857, 279, .64, -.17)
  foliage(b, 795, 326, .92)
  foliage(b, 628, 336, .6)
  foliage(b, 917, 295, 1.27)
  local(1004, 43, -.85, .91, () => root(b))
  cap(b, 293, 251, .67, .13, true)
  cap(b, 208, 215, 1.12, -.16)
  cap(b, 147, 272, .55, -.22, true)
  cap(b, 336, 300, .42, .29)
  foliage(b, 165, 310, .77)
  foliage(b, 268, 333, 1.13)
  foliage(b, 375, 326, .6)
  root(b)
  glow(380, 349, 265, 90, '#7b6fd964')
  glow(686, 334, 167, 53, '#48e2a353')
}
