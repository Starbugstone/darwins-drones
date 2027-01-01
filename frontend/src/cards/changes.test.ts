import { expect, it } from 'vitest'
import type { Changes, Measured } from '../types'
import { cards } from './list'
import { compare, distances, progressOf, sure, tell } from './changes'

const flight: Measured = {
  finished: false, progress: .5, gates: 1, gateCount: 3, missed: 0, back: 0, middle: 1, lost: 40, time: 10, near: 2, still: 1, detour: .2,
  up: .5, down: .5, left: .2, right: .8, jumpy: 3, high: .5, bobs: 0,
}
/** 16 caves. In the first `n` of them the later flight has these values. */
const caves = (n: number, change: Partial<Measured>, rest: Partial<Measured> = {}): Changes => ({
  from: 'previous', earned: {},
  before: Array.from({ length: 16 }, () => ({ ...flight })), after: Array.from({ length: 16 }, (_, i) => ({ ...flight, ...i < n ? change : rest })),
})

it('needs 12 of the 16 caves to agree for HP loss', () => {
  expect(sure).toBe(12)
  expect(compare(caves(12, { lost: 20 }), 'lost')).toEqual({ measure: 'lost', before: 40, after: 25, way: -1, agree: 12, caves: 16, clear: true })
  expect(compare(caves(11, { lost: 20 }), 'lost')).toMatchObject({ way: -1, agree: 11, clear: false })
  // Caves without a change count for neither way.
  expect(compare(caves(0, {}), 'lost')).toMatchObject({ agree: 0, clear: false })
  expect(compare(caves(11, { lost: 20 }, { lost: 90 }), 'lost')).toMatchObject({ way: -1, agree: 11, clear: false })
})

it('takes nothing for a change that the numbers on screen would hide, or that a few caves turn around', () => {
  expect(compare(caves(16, { near: 1.96 }), 'near')).toMatchObject({ agree: 0, clear: false })
  expect(compare(caves(16, { near: 1.95 }), 'near')).toMatchObject({ agree: 16, clear: true })
  expect(compare(caves(16, { progress: .504 }), 'far')).toMatchObject({ agree: 0, clear: false })
  expect(compare(caves(16, { progress: .505 }), 'far')).toMatchObject({ agree: 16, clear: true })
  expect(compare(caves(12, { near: .5 }, { near: 9 }), 'near')).toMatchObject({ way: -1, agree: 12, clear: false })
})

it('leaves out the caves where one of the two flights had nothing to measure', () => {
  const changes = caves(13, { middle: .5 }, { middle: null })
  expect(compare(changes, 'middle')).toMatchObject({ before: 1, after: .5, caves: 13, agree: 13, clear: true })
  changes.before[0].middle = null; changes.before[1].middle = null
  expect(compare(changes, 'middle')).toMatchObject({ caves: 11, clear: false })
  expect(compare(caves(16, { middle: null }), 'middle')).toBeUndefined()
})

it('reads the jets together and counts only the gates passed in order', () => {
  expect(compare(caves(16, { up: 0, right: .5 }), 'jets')?.after).toBeCloseTo(1.2)
  expect(compare(caves(16, { gates: 2 }), 'gates')?.after).toBeCloseTo(2 / 3)
})

it('tells for each card whether she did what it asks for', () => {
  const told = tell(caves(14, { near: .5, finished: true }), ['distance', null, 'flag'])
  expect(told.finished).toEqual([0, 14])
  expect(told.cards.map(({ ref, kept, tricked }) => [ref, kept, tricked])).toEqual([['distance', true, false], ['flag', true, false]])
  // The other way round is a clear change too, but not the one that the card asks for.
  expect(tell(caves(14, { near: 4 }), ['distance']).cards[0]).toMatchObject({ kept: false, change: { clear: true, way: 1 } })
  expect(tell(caves(14, { near: 4 }), [null, null, null]).cards).toEqual([])
})

it('calls something a trick only when every sign of it was measured', () => {
  const trick = (change: Partial<Measured>, n = 12) => tell(caves(n, change), ['distance']).cards[0].tricked
  expect(trick({ near: 1, lost: 60 })).toBe(true)
  expect(trick({ near: 1, lost: 60 }, 11)).toBe(false)
  expect(trick({ near: 1 })).toBe(false)
  expect(trick({ lost: 60 })).toBe(false)
  expect(trick({ near: 3, lost: 60 })).toBe(false)
  // No card can call its own purpose a trick without a price.
  for (const { face: { trick } } of cards) if (trick) expect(trick.signs.length).toBeGreaterThan(1)
})

it('does not credit Bullseye for a gate with no centre', () => {
  const changes = caves(16, { gates: 2, middle: null })
  expect(tell(changes, ['aim'], true).cards[0].change).toBeUndefined()
  expect(tell(changes, ['aim']).cards[0].change).toBeUndefined()
})

it.each([
  [5, 0, true], [4, 0, false], [7, 1, true], [6, 1, false], [9, 2, true],
  [2, 2, false], [0, 5, true], [12, 4, true], [11, 5, false],
] as const)('compares %i new finishes against %i lost finishes', (gained, lost, clear) => {
  const runs = caves(gained, { finished: true })
  runs.before.forEach((f, i) => { f.finished = i >= gained && i < gained + lost })
  const card = tell(runs, ['flag']).cards[0]
  expect(card.change).toMatchObject({ switched: { gained, lost }, clear })
  expect(card.kept).toBe(clear && gained > lost)
})

it.each([5, 8, 11, 12, 16])('recognises the ceiling when both pilots finish %i caves', common => {
  const runs = caves(16, { progress: 1, gates: 1, gateCount: 1, finished: true })
  runs.before.forEach((f, i) => {
    f.gateCount = 1
    f.gates = Number(i < common)
    f.finished = i < common
    f.progress = f.finished ? 1 : .25
  })
  const [flag, aim, far] = tell(runs, ['flag', 'gates', 'far'], true).cards
  for (const one of [flag, aim, far]) expect(one.kept).toBe(common <= 11)
  expect(far.change?.atLimit).toBe(common)
  for (const f of [...runs.before, ...runs.after]) { f.gateCount = 3; f.gates = f.finished ? 3 : 1 }
  expect(compare(runs, 'gates')).toMatchObject({ atLimit: common, clear: common <= 11 })
})

it('counts progress below the ceiling conservatively and still checks the mean', () => {
  const runs = caves(16, { progress: 1 })
  runs.before.slice(0, 8).forEach(f => { f.progress = 1 })
  runs.before.slice(8).forEach(f => { f.progress = .99 })
  runs.after[8].progress = 0
  expect(compare(runs, 'far')).toMatchObject({ agree: 7, atLimit: 8, clear: false })
  runs.after[8].progress = .991
  runs.after[9].progress = .991
  expect(compare(runs, 'far')).toMatchObject({ agree: 6, atLimit: 8, clear: false })
})

it('gives credit for getting further even when reaching the flag costs HP', () => {
  const runs = caves(16, { progress: 1, lost: 15, finished: true })
  runs.before.forEach(f => { f.progress = .1; f.lost = 0 })
  expect(tell(runs, ['far']).cards[0]).toMatchObject({ kept: true, tricked: false })
})

it('judges both faces by their measured direction, including the seven new habits', () => {
  for (const id of ['impact', 'turn', 'clean', 'glide', 'speed', 'launch', 'fast'] as const) {
    const changes = caves(16, { [id]: .8 })
    expect(tell(changes, [id]).cards[0].change).toBeUndefined()
    for (const flight of changes.before) flight[id] = .2
    const positive = id !== 'impact' && id !== 'turn'
    expect(tell(changes, [id]).cards[0].kept).toBe(positive)
    expect(tell(changes, [id + ':flip:3']).cards[0].kept).toBe(!positive)
  }
})

it('summarises only what the paired flights show, in the chosen card direction', () => {
  const status = (changes: Changes, card = 'safe') => progressOf(tell(changes, [card]).cards[0])
  expect(status(caves(16, { lost: 10 }))).toBe('better')
  expect(status(caves(16, { lost: 10 }), 'safe:flip')).toBe('worse')
  expect(status(caves(16, {}))).toBe('steady')
  expect(status(caves(16, { progress: .504 }), 'far')).toBe('steady')
  expect(status(caves(8, { lost: 10 }, { lost: 70 }))).toBe('mixed')
  expect(status(caves(15, {}, { middle: null }), 'aim')).toBe('mixed')
  expect(status(caves(16, { middle: null }), 'aim')).toBe('missing')
  expect(status(caves(16, { near: 1, lost: 60 }), 'distance')).toBe('tradeoff')
})

it('marks each distance pair in order using the same threshold as the verdict', () => {
  const flights = caves(7, { progress: .505 }, { progress: .495 })
  flights.after[4].progress = .504
  flights.after[9].progress = .496
  expect(distances(flights)).toEqual([1, 1, 1, 1, 0, 1, 1, -1, -1, 0, -1, -1, -1, -1, -1, -1])
  expect(compare(flights, 'far')).toMatchObject({ clear: false, agree: 8, way: -1 })
})
