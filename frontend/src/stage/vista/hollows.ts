import type { Brushes } from './brush'
import { camp, fall } from './ravine'

// A natural arch eroded along tilted beds. The underside is lit by the
// chasm, catching a second, much cooler band of reflected light.
function arch(b: Brushes, light: string, rock: string) {
  const { fill, stroke, ramp } = b
  fill(`M-38 322C1 254 26 205 15 159L3 155L21 130L19 104L55 64L58 43L97 34
    L129 9L189 0L212 10L225 9L236 22L264 24Q295 59 291 111L311 142L303 151
    C300 213 310 249 365 318L229 318Q269 249 249 199L254 184L242 165
    C236 136 238 111 210 88L186 68L170 72L141 68Q97 84 91 113L85 145
    L73 155C70 209 80 239 122 322Z`,
  ramp(133, 12, 177, 288, rock, '#141d4a', '#24305700'))
  fill(`M3 155L21 130L19 104L55 64L58 43L97 34L129 9L189 0L212 10L225 9
    L236 22L264 24L208 23L161 36L180 20L140 34L133 42L88 55L65 86L37 100
    L43 112L36 132L63 115L26 154L19 181L15 159Z`,
  ramp(79, 10, 136, 152, light + 'a4', light + '23', light + '03'))
  fill(`M19 157Q54 149 94 87L78 111L96 93Q107 77 161 55L126 73L170 66
    L180 53L189 63L220 66L207 53L245 72L232 73Q273 138 259 165L275 178
    L265 196L277 246L249 199L254 184L242 165Q238 115 210 88L186 68L170 72
    L141 68Q97 84 91 113L85 145L73 155L75 197L66 162L62 192L47 203L60 148Z`,
  ramp(144, 60, 137, 232, '#0f1743c9', light + '7a', light + '00'))
  fill('M291 111L267 89L272 62L249 38L264 72L259 84L231 48L195 43L230 35L275 43Z', '#090e303d')
  stroke('M22 124L54 94L43 110L71 88M78 64L111 54L121 42L173 19M213 20L197 25L187 35',
    light + '46', 2)
  stroke('M152 63L183 61L221 83L237 110M288 115L284 151L292 164M67 158Q62 211 81 249',
    light + '29', 2.5)
}

function fringe(b: Brushes, span: number) {
  const { fill, ramp, random } = b
  for (let x = 0; x < span; ) {
    const wide = 4 + random() * 12, y = 9 + random() ** 2 * 48
    fill(`M${x} -1l${wide * .3} ${y}l${wide * .7} -${y}Z`,
      ramp(x, 0, x + wide, .6, '#337aba93', '#80e7f2b8', '#2455938a'))
    x += wide * .79
  }
}

export function ice(b: Brushes) {
  const { local, fill, ramp, stroke, glow } = b
  const frost = '#95f6fb'
  // A distant notch between two glaciers.
  fill(`M-3 -5H469L419 83L404 111L350 131Q316 170 309 179L234 186L201 233L166 219
    L139 253Q87 262 66 302L36 310L-3 343Z`,
    ramp(185, 71, 255, 254, '#121946', '#395894', '#3c7b9b'))
  fill('M235 186L309 179L350 131L318 183L255 190L234 224L198 247L212 211Z',
    ramp(265, 150, 265, 242, '#98f8ff89', '#4297ce00'))
  fill(`M-3 258L59 226L90 158L132 169L184 143L169 179L136 201L108 206L77 244
    L88 232L63 278L30 291L-3 326Z`, ramp(99, 164, 125, 256, '#578bb2', '#1d3768'))
  fill('M90 158L132 169L184 143L145 174L142 190L135 175L115 185L93 174L64 217Z', '#78f6ff54')
  stroke('M22 257L75 225L95 185M135 218L147 201L175 192L196 163L244 148', frost + '44', 2)
  local(95, 173, 1, .9, () => fringe(b, 47))
  local(258, 186, .54, .82, () => fall(b))
  local(281, 184, .21, .91, () => fall(b))
  fill('M599 213L683 209L731 178L706 311L674 291L636 304L588 252Z',
    ramp(654, 207, 649, 297, '#23618e9f', '#21578000'))
  stroke('M603 215L633 211L670 212L702 198', frost + '9d', 2.4)
  local(656, 212, 1.06, .94, () => fall(b))
  local(625, 214, .26, 1.05, () => fall(b))
  glow(632, 280, 101, 129, '#65f4eb55')
  local(477, 113, 1.07, 1.13, () => {
    arch(b, frost, '#386396')
    local(132, 66, 1, .77, () => fringe(b, 61))
    fill('M19 104L55 64L58 43L97 34L129 9L189 0L170 10L144 14L121 27L100 41L67 51L66 66Z',
      '#8fdbef80')
    local(55, 53, 1, .85, () => fringe(b, 49))
  })
  // Spills over the nearer shoulder, in front of the distant curtain.
  local(565, 170, .84, 1.51, () => fall(b))
  local(533, 181, .28, 1.24, () => fall(b))
  fill(`M1007 76L935 140Q895 146 881 182L859 185L837 221L766 227L739 242
    L764 259L751 293L787 330L775 373L708 448H1007Z`,
  ramp(810, 211, 843, 411, '#295084', '#15254b', '#16446700'))
  fill(`M1007 76L935 140Q895 146 881 182L859 185L837 221L766 227L739 242
    L771 239L804 233L819 245L877 223L862 219L918 174L897 177L928 158L970 144Z`,
  ramp(843, 156, 894, 245, '#77dbec', '#4186a5', '#213864'))
  stroke('M744 242Q776 233 786 244L809 243L831 247L884 227M855 276L930 246L983 180',
    '#8fefef4a', 3)
  fill('M879 228L941 180L919 204L971 178L942 222L900 254L906 231L865 261Z',
    ramp(909, 200, 930, 244, '#61bed463', '#23437f31'))
  stroke('M860 275L894 262L910 249M951 202L973 186L998 153', frost + '41', 1.4)
  local(756, 238, 1, .83, () => fringe(b, 101))
  local(809, 233, .84, 1.2, () => fall(b))
  local(838, 227, .25, 1.1, () => fall(b))
  local(145, 274, 1.07, 1.07, () => camp(b, frost))
  glow(385, 314, 234, 84, '#42bdcc61')
  glow(584, 364, 288, 70, '#adfae955')
}

// Translucent growth bands refract across the break between two long facets.
function prism(b: Brushes, x: number, y: number, scale: number, angle: number, violet = false) {
  const { local, glow, fill, ramp, stroke, random } = b
  const light = violet ? '#db90ff' : '#76e5ff'
  const color = violet ? '#815be7' : '#267fe2'
  local(x, y, scale * (.68 + random() * .52), scale, () => {
    glow(3, 37, 89, 107, color + '59')
    fill('M0 0L38 44L33 239L-38 257L-36 58Z', ramp(0, 0, 0, 235, color, '#202868', '#17235233'))
    fill('M0 0L-36 58L-12 77L38 44Z', ramp(-31, 25, 21, 65, light, color, '#2b3185'))
    fill('M-36 58L-12 77L-14 228L-38 257Z', ramp(-36, 68, 0, 231, color, '#17469083', '#221e6600'))
    fill('M0 0L8 48L-12 77L-36 58L-17 63Z', light + '66')
    fill('M-12 77L38 44L-2 86L-14 208Z', ramp(4, 66, -4, 201, light + '64', color + '00'))
    local(0, random() * 43 - 12, 1, 1, () => {
      fill('M-36 114L-12 134L36 88L-12 153ZM-36 99L-12 120L26 91L-12 126Z', light + '26')
      stroke('M-36 94L-12 111L-1 105M-7 175L19 148L27 151L35 138', light + '47', 1)
    })
    fill('M0 0L38 44L25 61L31 43ZM-36 58L0 0L-29 56L-21 66L-32 64L-37 149Z', light + '96')
    stroke('M-35 60L-12 77L29 50M-12 77V127M-5 12L-16 34', light + 'b0', 1.5)
    fill('M13 68L29 54L28 83L23 73L9 112Z', light + '2a')
    glow(-13, 75, 35, 29, light + '69')
  }, angle)
}

export function crystal(b: Brushes) {
  const { local, glow } = b
  local(128, 120, .97, .94, () => arch(b, '#aa9fff', '#342c78'))
  prism(b, 249, 216, .66, -.12, true)
  prism(b, 313, 151, .91, .21)
  prism(b, 328, 256, .6, .49)
  glow(297, 311, 113, 59, '#6d6bedad')
  prism(b, 444, 246, .77, .31)
  prism(b, 423, 166, 1.21, -.19, true)
  prism(b, 510, 279, .64, .52, true)
  prism(b, 84, 164, 1.02, -.35)
  prism(b, 145, 243, .76, .23, true)
  glow(262, 363, 310, 97, '#4894f173')
  // An inverted geode at the lip of the high gallery.
  prism(b, 806, 151, 1.32, 3.32, true)
  prism(b, 701, 195, 1.34, 3.55)
  prism(b, 768, 216, .91, 3.03, true)
  prism(b, 659, 160, .69, 3.07)
  prism(b, 940, 188, 1.18, .24, true)
  prism(b, 891, 220, .91, -.32)
  local(823, 281, -1.11, 1.11, () => camp(b, '#82beff'))
  glow(638, 318, 221, 78, '#537def5c')
}
