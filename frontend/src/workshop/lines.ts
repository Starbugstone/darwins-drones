import type { Chassis } from '../bot-ui/chassis'

// The synthesiser and the mouth read the same table, so a
// syllable and the shape that makes it can't drift apart.
export type Vowel = 'a' | 'o' | 'u' | 'i' | 'm'
export interface Syllable {
  at: number
  ms: number
  /** Hz at the start, a third of the way in, and at the end. */
  pitch: readonly [number, number, number]
  vowel: readonly [from: Vowel, to: Vowel]
  /** Extra flutter for a wobble or a yawn. */
  shake?: number
}

function syllable(at: number, ms: number, from: Vowel, to: Vowel, pitch: Syllable['pitch'], shake = 0): Syllable {
  return { at, ms, vowel: [from, to], pitch, shake }
}

export const lines = {
  coo: [syllable(0, 170, 'm', 'o', [380, 510, 480]), syllable(195, 175, 'o', 'u', [550, 690, 480])],
  rev: [syllable(0, 260, 'm', 'a', [310, 460, 750], 4), syllable(303, 148, 'i', 'u', [800, 1110, 720])],
  trill: [syllable(0, 113, 'o', 'i', [540, 880, 710]), syllable(136, 208, 'i', 'a', [790, 1060, 615], 3)],
  wow: [
    { at: 0, ms: 125, pitch: [340, 430, 560], vowel: ['u', 'o'] },
    { at: 105, ms: 400, pitch: [600, 940, 450], vowel: ['a', 'u'] },
  ],
  happy: [
    { at: 0, ms: 92, pitch: [480, 760, 640], vowel: ['i', 'i'] },
    { at: 112, ms: 150, pitch: [620, 980, 900], vowel: ['i', 'a'] },
  ],
  giggle: [
    { at: 0, ms: 74, pitch: [700, 860, 720], vowel: ['i', 'i'] },
    { at: 98, ms: 74, pitch: [660, 840, 690], vowel: ['i', 'i'] },
    { at: 196, ms: 70, pitch: [620, 790, 650], vowel: ['i', 'i'] },
    { at: 290, ms: 118, pitch: [600, 830, 560], vowel: ['i', 'a'] },
  ],
  proud: [
    { at: 0, ms: 104, pitch: [430, 560, 540], vowel: ['a', 'a'] },
    { at: 150, ms: 330, pitch: [610, 990, 880], vowel: ['a', 'a'] },
  ],
  curious: [{ at: 0, ms: 270, pitch: [390, 430, 720], vowel: ['m', 'u'] }],
  content: [
    { at: 0, ms: 130, pitch: [410, 450, 420], vowel: ['m', 'm'] },
    { at: 172, ms: 210, pitch: [530, 610, 540], vowel: ['m', 'm'] },
  ],
  yawn: [{ at: 0, ms: 680, pitch: [420, 690, 290], vowel: ['a', 'u'], shake: 2 }],
  boop: [{ at: 0, ms: 98, pitch: [640, 1060, 800], vowel: ['u', 'i'] }],
  whoa: [{ at: 0, ms: 520, pitch: [400, 760, 350], vowel: ['o', 'u'], shake: 5 }],
  hiccup: [{ at: 0, ms: 72, pitch: [520, 1180, 960], vowel: ['i', 'i'] }],
} satisfies Record<string, Syllable[]>
export type Line = keyof typeof lines

// Miso hums with a closed mouth before opening into a soft round vowel.
// Zip's short clicks run into a bright squeak. Luma's long vowels flutter.
export const libraries: Record<Chassis, Record<Line, readonly Syllable[]>> = {
  pip: lines,
  scout: {
    wow: [syllable(0, 166, 'm', 'u', [260, 440, 377]), syllable(187, 348, 'o', 'a', [370, 655, 347])],
    happy: [syllable(0, 138, 'u', 'o', [325, 586, 460]), syllable(170, 197, 'm', 'a', [405, 638, 569])],
    giggle: [syllable(0, 122, 'o', 'u', [458, 610, 415]), syllable(143, 132, 'o', 'u', [425, 568, 375]), syllable(300, 180, 'a', 'm', [437, 566, 310])],
    proud: [syllable(0, 146, 'm', 'm', [247, 383, 344]), syllable(190, 335, 'u', 'a', [367, 729, 555])],
    curious: [syllable(0, 330, 'm', 'o', [245, 308, 615], 2)],
    content: [syllable(0, 364, 'm', 'm', [243, 354, 275], 4)],
    yawn: [syllable(0, 588, 'o', 'u', [250, 564, 213], 2), syllable(604, 132, 'u', 'm', [220, 280, 201])],
    boop: [syllable(0, 151, 'm', 'u', [291, 660, 396])],
    whoa: [syllable(0, 112, 'u', 'o', [298, 425, 399]), syllable(120, 450, 'o', 'm', [367, 618, 235], 6)],
    hiccup: [syllable(0, 117, 'm', 'i', [342, 739, 534])],
    coo: [syllable(0, 218, 'm', 'o', [258, 403, 314]), syllable(271, 309, 'u', 'o', [298, 479, 304], 3)],
    rev: [syllable(0, 455, 'm', 'a', [230, 268, 510], 5)],
    trill: [syllable(0, 139, 'm', 'i', [260, 522, 388]), syllable(160, 271, 'a', 'u', [490, 634, 352], 2)],
  },
  racer: {
    wow: [syllable(0, 70, 'i', 'o', [663, 899, 721]), syllable(82, 260, 'a', 'i', [510, 1150, 882], 3)],
    happy: [syllable(0, 62, 'i', 'a', [519, 847, 692]), syllable(73, 78, 'a', 'i', [711, 994, 837]), syllable(182, 91, 'i', 'i', [830, 1170, 1010])],
    giggle: [syllable(0, 106, 'a', 'i', [683, 1026, 780], 2), syllable(143, 80, 'a', 'i', [750, 968, 717]), syllable(240, 122, 'i', 'u', [629, 987, 430])],
    proud: [syllable(0, 86, 'o', 'a', [387, 716, 611]), syllable(105, 50, 'i', 'a', [660, 840, 789]), syllable(177, 229, 'a', 'i', [792, 1103, 989])],
    curious: [syllable(0, 77, 'u', 'i', [430, 682, 565]), syllable(104, 131, 'i', 'o', [578, 690, 905])],
    content: [syllable(0, 86, 'm', 'u', [400, 535, 402]), syllable(98, 171, 'm', 'm', [416, 591, 433], 4)],
    yawn: [syllable(0, 438, 'i', 'a', [528, 911, 352], 4), syllable(483, 82, 'o', 'm', [373, 435, 263])],
    boop: [syllable(0, 60, 'i', 'a', [622, 1084, 887]), syllable(65, 50, 'a', 'i', [772, 1118, 1024])],
    whoa: [syllable(0, 398, 'a', 'o', [580, 962, 313], 7)],
    hiccup: [syllable(0, 52, 'a', 'i', [665, 1247, 919])],
    coo: [syllable(0, 117, 'o', 'u', [396, 698, 477]), syllable(151, 145, 'm', 'i', [513, 881, 748])],
    rev: [syllable(0, 195, 'm', 'a', [336, 407, 790], 6), syllable(206, 98, 'a', 'i', [583, 873, 1100]), syllable(339, 146, 'i', 'a', [840, 1260, 857])],
    trill: [syllable(0, 69, 'i', 'o', [487, 914, 785]), syllable(83, 240, 'o', 'i', [578, 1173, 923], 5)],
  },
  acrobat: {
    wow: [syllable(0, 410, 'u', 'a', [392, 1106, 589], 3), syllable(426, 97, 'i', 'o', [779, 863, 615])],
    happy: [syllable(0, 158, 'a', 'i', [575, 967, 797], 2), syllable(189, 206, 'u', 'i', [524, 1047, 989], 3)],
    giggle: [syllable(0, 94, 'i', 'a', [627, 1061, 866]), syllable(119, 108, 'i', 'a', [770, 1138, 978]), syllable(246, 232, 'a', 'u', [970, 1139, 557], 4)],
    proud: [syllable(0, 162, 'o', 'i', [489, 930, 774]), syllable(179, 311, 'i', 'a', [802, 1146, 993], 4)],
    curious: [syllable(0, 312, 'o', 'i', [557, 427, 873], 3)],
    content: [syllable(0, 135, 'm', 'u', [441, 612, 481]), syllable(176, 236, 'u', 'm', [542, 711, 443], 2)],
    yawn: [syllable(0, 752, 'a', 'm', [491, 864, 357], 4)],
    boop: [syllable(0, 149, 'o', 'i', [533, 1218, 735], 2)],
    whoa: [syllable(0, 384, 'i', 'o', [583, 1083, 440], 4), syllable(423, 160, 'u', 'u', [455, 616, 318], 2)],
    hiccup: [syllable(0, 65, 'u', 'i', [649, 1237, 1027]), syllable(90, 50, 'i', 'i', [997, 1126, 894])],
    coo: [syllable(0, 329, 'm', 'a', [454, 673, 426], 2), syllable(346, 119, 'a', 'u', [456, 762, 531])],
    rev: [syllable(0, 325, 'u', 'i', [440, 570, 1073], 5), syllable(360, 107, 'i', 'a', [932, 1076, 648])],
    trill: [syllable(0, 123, 'u', 'i', [432, 842, 613]), syllable(141, 93, 'o', 'i', [642, 1018, 838]), syllable(248, 301, 'i', 'a', [813, 1122, 707], 5)],
  },
}

export function lineMs(line: Line, body: Chassis = 'pip') {
  return Math.max(...libraries[body][line].map(({ at, ms }) => at + ms))
}

// Two more readings of each word. Times are percentages of that robot's
// original word. The first is a softer reply, the second is more excited.
// This leaves the animation free to put its next beat at the same instant.
const readings: Record<Line, [Syllable[], Syllable[]]> = {
  wow: [
    [syllable(0, 100, 'o', 'a', [401, 548, 908], 2)],
    [syllable(0, 23, 'i', 'o', [781, 1055, 800]), syllable(29, 21, 'o', 'i', [574, 827, 723]), syllable(56, 44, 'a', 'u', [768, 1051, 494])],
  ],
  happy: [
    [syllable(0, 100, 'm', 'i', [380, 893, 646], 2)],
    [syllable(0, 28, 'i', 'a', [600, 830, 765]), syllable(32, 27, 'o', 'i', [725, 976, 892]), syllable(65, 35, 'i', 'i', [792, 1127, 987])],
  ],
  giggle: [
    [syllable(0, 42, 'o', 'i', [480, 740, 412], 2), syllable(51, 49, 'o', 'a', [480, 732, 317])],
    [syllable(0, 15, 'i', 'i', [640, 882, 786]), syllable(19, 16, 'i', 'a', [770, 1085, 804]), syllable(41, 59, 'i', 'o', [876, 972, 467], 5)],
  ],
  proud: [
    [syllable(0, 100, 'u', 'a', [364, 505, 963], 3)],
    [syllable(0, 34, 'm', 'i', [375, 804, 915]), syllable(37, 19, 'a', 'o', [947, 721, 580]), syllable(65, 35, 'o', 'i', [661, 1097, 938])],
  ],
  curious: [
    [syllable(0, 54, 'm', 'o', [337, 606, 456]), syllable(67, 33, 'm', 'u', [480, 693, 799])],
    [syllable(0, 100, 'u', 'i', [680, 424, 1018], 3)],
  ],
  content: [
    [syllable(0, 100, 'u', 'm', [350, 479, 288], 5)],
    [syllable(0, 24, 'm', 'o', [485, 690, 585]), syllable(31, 69, 'o', 'm', [607, 823, 489], 2)],
  ],
  yawn: [
    [syllable(0, 66, 'm', 'a', [237, 693, 391]), syllable(70, 30, 'o', 'm', [386, 332, 230], 3)],
    [syllable(0, 33, 'u', 'o', [498, 747, 653]), syllable(37, 63, 'a', 'u', [681, 924, 278], 6)],
  ],
  boop: [
    [syllable(0, 100, 'i', 'u', [1053, 644, 382])],
    [syllable(0, 44, 'i', 'o', [596, 1062, 710]), syllable(57, 43, 'o', 'i', [703, 867, 1146])],
  ],
  whoa: [
    [syllable(0, 54, 'o', 'a', [465, 893, 583]), syllable(57, 43, 'a', 'u', [488, 531, 224], 3)],
    [syllable(0, 100, 'a', 'i', [746, 388, 1082], 7)],
  ],
  hiccup: [
    [syllable(0, 100, 'm', 'o', [345, 920, 438])],
    [syllable(0, 100, 'a', 'i', [724, 561, 1141], 2)],
  ],
  coo: [
    [syllable(0, 100, 'm', 'o', [235, 574, 373], 3)],
    [syllable(0, 22, 'o', 'u', [396, 528, 487]), syllable(28, 32, 'u', 'o', [452, 697, 575]), syllable(68, 32, 'o', 'm', [417, 541, 324])],
  ],
  rev: [
    [syllable(0, 100, 'u', 'a', [275, 334, 914], 9)],
    [syllable(0, 31, 'm', 'i', [294, 479, 940], 4), syllable(42, 58, 'o', 'i', [399, 859, 1150], 5)],
  ],
  trill: [
    [syllable(0, 100, 'i', 'o', [763, 982, 458], 7)],
    [syllable(0, 23, 'u', 'i', [502, 944, 778]), syllable(28, 34, 'i', 'a', [857, 654, 739], 3), syllable(68, 32, 'a', 'i', [727, 1003, 1120])],
  ],
}

const accents = {
  pip: { pitch: 1, timing: 1, flutter: 1 },
  scout: { pitch: .665, timing: .86, flutter: .69 },
  racer: { pitch: 1.105, timing: 1.17, flutter: 1.29 },
  acrobat: { pitch: 1.068, timing: .918, flutter: 1.62 },
}

const spoken = new Map<string, readonly Syllable[]>()
export function utterance(line: Line, body: Chassis, take: number): readonly Syllable[] {
  if (!take) return libraries[body][line]
  const key = body + '/' + line + take
  const known = spoken.get(key)
  if (known) return known
  const { pitch, timing, flutter } = accents[body]
  const time = (beat: number) => Math.round(lineMs(line, body) * (beat / 100) ** timing)
  const score = readings[line][take - 1].map(({ at, ms, vowel, pitch: [a, b, c], shake }) =>
    syllable(time(at), time(at + ms) - time(at), vowel[0], vowel[1],
      [a * pitch, b * pitch, c * pitch], shake && Math.max(1, Math.round(shake * flutter))))
  spoken.set(key, score)
  return score
}

/** Loudness through one syllable, from 0 to 1. */
export function swell(t: number) {
  return t <= 0 || t >= 1 ? 0 : Math.min(1, t * 8, (1 - t) * 2.6)
}

const opening: Record<Vowel, number> = { a: 1, o: .8, u: .5, i: .62, m: .08 }

/** How far her mouth is open, `t` ms into a line. */
export function mouthAt(line: Line, t: number, body: Chassis = 'pip', take = 0) {
  let open = 0
  for (const { at, ms, vowel: [from, to] } of utterance(line, body, take)) {
    const s = (t - at) / ms
    if (s > 0 && s < 1) open = Math.max(open, swell(s) * (opening[from] + (opening[to] - opening[from]) * s))
  }
  return open
}
