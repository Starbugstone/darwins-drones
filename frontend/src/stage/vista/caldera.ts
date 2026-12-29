import type { Brushes } from './brush'
import { camp, fall } from './ravine'

const fissures = [
  'M-16 -7L2 1L-1 20L9 33L-7 58L-5 75L-18 83L-12 104L-14 145M-1 20L-12 23L-24 19M3 42L19 51L26 48',
  'M12 -8L21 5L19 14L0 28L-4 40L-13 44L-2 62L-9 90L-6 132M-4 40L12 34L22 45L33 47M-13 44L-26 46',
  'M-33 25L-12 32L-4 31L7 39L3 52L24 74L19 88L23 101L10 132M3 52L-5 67L-12 69L-21 99M7 39L13 28',
]

function basalt(b: Brushes, x: number, y: number, size: number, lean: number, split?: number) {
  const { local, fill, ramp, stroke, glow, random } = b
  local(x, y, size, size, () => {
    fill('M-34 2L-10 -10L13 -12L33 -1L31 51L34 55L29 91L42 309H-39L-30 83L-35 77Z',
      ramp(0, 0, 24, 226, '#18142f', '#361a38', '#8a354548'))
    fill('M-34 2L-10 13L-7 40L-12 49L-11 110L-30 83L-35 77Z',
      ramp(-35, 29, -7, 30, '#c54e45', '#752944', '#4b1f3a'))
    fill('M13 8L33 -1L31 51L34 55L29 91L42 278L21 123L13 116L16 100Z', '#0b102b70')
    fill('M-34 2L-10 -10L13 -12L33 -1L11 10L-10 13Z', ramp(-24, 0, 33, 5, '#d66349', '#6a2842', '#3e203b'))
    stroke('M-31 13L-10 20L14 17M-32 58L-12 72L8 68L16 73L27 68M-34 2L-10 13L11 10',
      '#ffa56e56', 1.6)
    if (split !== undefined) {
      const crack = fissures[split]!
      stroke(crack, ramp(0, 7, 0, 116, '#fc362974', '#ff391600'), 5)
      stroke(crack, ramp(0, 1, 0, 142, '#ffb663', '#f65937', '#ff382100'), 1.65)
      glow(1, 34, 41, 85, '#ff411b6b')
    }
    const cut = 97 + 38 * random()
    fill(`M-30 ${cut}l18 13l25 -3l18 -11l-20 16l-24 5Z`, '#f9654338')
  }, lean)
}

export function magma(b: Brushes) {
  const { local, fill, ramp, glow, stroke } = b
  // The shelves of the distant caldera are backlit by a vent.
  glow(347, 227, 203, 121, '#ff773788')
  glow(627, 302, 307, 135, '#ff683bb2')
  fill(`M406 84L444 119L461 144L482 148L494 183L509 159L522 154L538 132
    L569 121L593 90L558 143L532 161L525 179L514 191L512 218L505 197
    L491 222L477 178L448 154L431 113Z`, ramp(0, 100, 0, 227, '#3a174a8b', '#8e3c4b35'))
  fill(`M-5 196L98 116L174 129L197 159L243 155L253 167L281 168Q324 199 361 195
    L401 189L425 212L439 214L447 236L503 270L579 255L607 225L671 208L707 180
    L735 186L838 124L865 146L1005 93V470H-5Z`,
  ramp(401, 170, 390, 358, '#341934', '#602542', '#bc42400c'))
  fill(`M242 154L285 167L323 189L358 193L400 187L429 214L397 194L358 199
    L333 197L318 201L294 179Z`, '#fc794aab')
  local(327, 196, .56, .92, () => fall(b, true))
  local(355, 197, .2, .78, () => fall(b, true))
  glow(346, 299, 174, 101, '#fa5e2e68')

  basalt(b, 23, 153, 1.53, -.18)
  basalt(b, 122, 114, 1.6, .18, 0)
  basalt(b, 165, 190, 1.2, .22)
  basalt(b, 187, 223, .87, .04, 1)
  local(393, 284, -.99, .99, () => camp(b, '#ff8b67'))

  basalt(b, 957, 84, 1.85, -.16)
  basalt(b, 894, 154, .97, .09)
  basalt(b, 832, 110, 1.68, -.11, 2)
  basalt(b, 761, 159, 1.25, .02)
  basalt(b, 670, 175, 1.59, -.09, 1)
  basalt(b, 607, 219, .92, .16)
  fill('M601 223L642 196L697 177L731 178L771 166L803 181L769 191L687 186L638 207Z',
    ramp(638, 186, 802, 200, '#e44a2b', '#fba955', '#e93c20'))
  stroke('M616 215L640 199L691 181L734 183L790 178', '#ffbd739e', 2)
  local(726, 181, 1.12, 1.39, () => fall(b, true))
  local(759, 180, .21, 1.33, () => fall(b, true))
  local(614, 218, .58, 1, () => fall(b, true))
  basalt(b, 795, 251, 1.35, -.28, 0)
  basalt(b, 858, 233, 1.1, -.21)
  glow(718, 317, 190, 62, '#ff743d73')
  // Low rolling banks of vapour break up the feet of the columns.
  fill(`M-5 304Q54 262 82 311Q114 297 122 329Q154 318 174 341
    Q244 322 252 369Q301 342 338 352Q392 303 464 336L498 332Q526 284 572 320C595 288 641 286 660 330
    Q670 314 701 332Q776 285 802 338C834 291 888 284 906 306Q943 260 1006 271V510H-5Z`,
  ramp(0, 283, 0, 431, '#bd484244', '#561c3fbf', '#1d1636'))
}
