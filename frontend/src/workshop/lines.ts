// What Pip says. The synthesiser and her mouth read the same table, so a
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

export const lines = {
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

export function lineMs(line: Line) {
  return Math.max(...lines[line].map(({ at, ms }) => at + ms))
}

/** Loudness through one syllable, from 0 to 1. */
export function swell(t: number) {
  return t <= 0 || t >= 1 ? 0 : Math.min(1, t * 8, (1 - t) * 2.6)
}

const opening: Record<Vowel, number> = { a: 1, o: .8, u: .5, i: .62, m: .08 }

/** How far her mouth is open, `t` ms into a line. */
export function mouthAt(line: Line, t: number) {
  let open = 0
  for (const { at, ms, vowel: [from, to] } of lines[line] as readonly Syllable[]) {
    const s = (t - at) / ms
    if (s > 0 && s < 1) open = Math.max(open, swell(s) * (opening[from] + (opening[to] - opening[from]) * s))
  }
  return open
}
