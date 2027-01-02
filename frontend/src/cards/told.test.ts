import { expect, it } from 'vitest'
import type { Changes, Measured } from '../types'
import { compare, progressOf, tell } from './changes'
import { cards, inLang, type Measure } from './list'
import { place } from './plan'
import { line, missing, tone } from './told'
import { measures, words } from './words'

const flight: Measured = {
  finished: false, progress: .5, gates: 1, gateCount: 2, missed: 0, back: 0, middle: 1, lost: 40, time: 10, near: 2, still: 1, detour: .2,
  up: .5, down: .5, left: .2, right: .8, jumpy: 3, high: .5, bobs: 0,
}
const caves = (n: number, change: Partial<Measured>, rest: Partial<Measured> = {}): Changes => ({
  from: 'previous', earned: {},
  before: Array.from({ length: 16 }, () => ({ ...flight })), after: Array.from({ length: 16 }, (_, i) => ({ ...flight, ...i < n ? change : rest })),
})
const read = (measure: Measure, changes: Changes, lang: 'en' | 'fr' = 'en') => {
  const { name, before, after, said } = line(compare(changes, measure)!, lang)
  return [name, before, after, said].map(text => text.replace(/\s/g, ' '))
}

it('says how much changed and in how many caves, in both languages', () => {
  expect(read('near', caves(14, { near: .5 }))).toEqual(['Time near a wall', '2.0 s', '0.7 s', '66% less, in 14 of 16 caves'])
  expect(read('near', caves(14, { near: .5 }), 'fr')).toEqual(['Temps près d’une paroi', '2,0 s', '0,7 s', '66 % de moins, dans 14 grottes sur 16'])
  expect(read('lost', caves(16, { lost: 60 }))[3]).toBe('50% more, in 16 of 16 caves')
  // A share has a percent of its own.
  expect(read('far', caves(12, { progress: .75 })).slice(1, 3)).toEqual(['50%', '69%'])
})

it('claims nothing that the numbers don’t show', () => {
  expect(read('lost', caves(11, { lost: 20 }))[3]).toBe('No clear change. Only 11 of 16 caves agree.')
  expect(read('lost', caves(1, { lost: 20 }), 'fr')[3]).toBe('Pas de changement net. Seulement 1 grotte sur 16 va dans ce sens.')
  expect(read('middle', caves(12, { middle: .5 }, { middle: 9 }))[3]).toBe('No clear change.')
  expect(read('lost', caves(0, {}))[3]).toBe('No change.')
  expect(read('finished', caves(0, {}))[3]).toBe('Gained 0 · Lost 0 · Unchanged 16')
  // A champion who never passed a gate has no middle to compare.
  expect(compare(caves(16, { middle: null }), 'middle')).toBeUndefined()
  const middle = place('aim')!.face
  expect([missing(middle, 'random', 'en'), missing(place('safe')!.face, 'random', 'fr')]).toEqual([words.en.gateless, words.fr.unmeasured])
  // On First flight she passes the gates, but they have no middle.
  expect([missing(middle, 'starter', 'en'), missing(place('safe')!.face, 'starter', 'fr')]).toEqual([words.en.open, words.fr.unmeasured])
  // Twice as much, or from nothing at all, isn’t a percentage that helps anybody.
  expect(read('finished', caves(16, { finished: true }))[3]).not.toContain('%')
  // Two numbers that look the same would hide a clear change.
  expect(read('far', caves(16, { progress: .6 })).slice(1, 3)).toEqual(['50%', '60%'])
  expect(read('middle', caves(16, { middle: 1.04 }))[3]).toBe(words.en.small)
  expect(read('far', caves(16, { progress: .51 })).slice(1, 3)).toEqual(['50%', '51%'])
  const short = caves(16, { near: .45 })
  short.before.forEach(f => { f.near = .5 })
  expect(read('near', short).slice(1, 3)).toEqual(['0.50 s', '0.45 s'])
})

it('keeps every bar inside its frame', () => {
  // Next to a whole second, both are short.
  expect(line(compare(caves(16, { near: 1 }), 'near')!, 'en').bars).toEqual([1, .5])
  for (const measure of Object.keys(measures) as Measure[]) for (const changes of [caves(16, {}), caves(16, { progress: 1, lost: 90, time: 0, middle: 0 })]) {
    const change = compare(changes, measure)
    if (!change) continue
    for (const bar of line(change, 'en').bars) expect(bar, measure).toBeGreaterThan(0)
    for (const bar of line(change, 'en').bars) expect(bar, measure).toBeLessThanOrEqual(1)
  }
})

it('never says that a card was the reason, and marks nothing as an example', () => {
  for (const lang of ['en', 'fr'] as const) {
    const texts = [...Object.values(words[lang]).filter(text => typeof text === 'string'), ...cards.flatMap(card => [card.after, card.face.learn, card.flippedGoal, ...card.face.trick ? [card.face.trick.what] : []].map(text => inLang(text, lang)))]
    for (const text of texts) expect(text).not.toMatch(/\bbecause\b|\bthanks to\b|parce que|\bexample\b|\bexemple\b/i)
  }
  expect(tell(caves(16, { middle: .5 }), ['aim']).cards[0]!.kept).toBe(true)
})

it('shows a clear change in green only if it goes the way the card asks', () => {
  // Quick asks for shorter flights. In a test they got longer.
  const colour = (time: number) => {
    const [quick] = tell(caves(16, { time }), ['quick', null, null]).cards
    return tone(!!quick.change?.clear, quick.kept)
  }
  expect([colour(8), colour(12), colour(10)]).toEqual(['sure good', 'sure', 'unsure'])
})

it('distinguishes gains and losses from a clear trend in both languages', () => {
  const finishes = caves(16, { finished: true, progress: 1 })
  finishes.before.slice(0, 12).forEach(f => { f.finished = true; f.progress = 1 })
  expect(read('finished', finishes)[3]).toBe('No clear change. Gained 4 · Lost 0 · Unchanged 12')
  expect(read('finished', finishes, 'fr')[3]).toBe('Pas de changement net. Gagné 4 · Perdu 0 · Identique 12')
  finishes.before[11].finished = false
  finishes.before[11].progress = .5
  expect(read('finished', finishes)[3]).toBe('Gained 5 · Lost 0 · Unchanged 11')
  expect(read('far', finishes)[3]).toBe('Already at 100% both times in 11 caves. Further in 5 of the other 5.')
  const backwards = { ...finishes, before: finishes.after, after: finishes.before }
  const [flag] = tell(backwards, ['flag']).cards
  expect(read('finished', backwards)[3]).toBe('Gained 0 · Lost 5 · Unchanged 11')
  expect(tone(flag.change!.clear, flag.kept)).toBe('sure')
})

it.each(['en', 'fr'] as const)('keeps progress labels and explanations consistent in %s', lang => {
  function pair(flights: Changes, card: string) {
    const [goal] = tell(flights, [card]).cards
    return [progressOf(goal), line(goal.change!, lang).said]
  }
  const clean = caves(16, { lost: 0 })
  clean.before.forEach(f => { f.lost = 0 })
  expect(pair(clean, 'safe')).toEqual(['steady', words[lang].equal])
  expect(pair(caves(16, { progress: .504 }), 'far')).toEqual(['steady', words[lang].small])
  expect(pair(caves(15, {}, { middle: null }), 'aim')).toEqual(['mixed', words[lang].vague])
})
