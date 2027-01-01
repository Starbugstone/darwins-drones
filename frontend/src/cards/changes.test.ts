import { expect, it } from 'vitest'
import type { Changes, Measured } from '../types'
import { cards } from './list'
import { compare, sure, tell } from './changes'

const flight: Measured = {
  finished: false, progress: .5, gates: 1, gateCount: 3, missed: 0, back: 0, middle: 1, lost: 40, time: 10, near: 2, still: 1, detour: .2,
  up: .5, down: .5, left: .2, right: .8, jumpy: 3, high: .5, bobs: 0,
}
/** 16 caves. In the first `n` of them the later flight has these values. */
const caves = (n: number, change: Partial<Measured>, rest: Partial<Measured> = {}): Changes => ({
  from: 'previous', earned: {},
  before: Array.from({ length: 16 }, () => ({ ...flight })), after: Array.from({ length: 16 }, (_, i) => ({ ...flight, ...i < n ? change : rest })),
})

it('reports a change only if 12 of the 16 caves agree', () => {
  expect(sure).toBe(12)
  expect(compare(caves(12, { lost: 20 }), 'lost')).toEqual({ measure: 'lost', before: 40, after: 25, way: -1, agree: 12, caves: 16, clear: true })
  expect(compare(caves(11, { lost: 20 }), 'lost')).toMatchObject({ way: -1, agree: 11, clear: false })
  // Caves without a change count for neither way.
  expect(compare(caves(0, {}), 'lost')).toMatchObject({ agree: 0, clear: false })
  expect(compare(caves(11, { lost: 20 }, { lost: 90 }), 'lost')).toMatchObject({ way: -1, agree: 11, clear: false })
})

it('takes nothing for a change that the numbers on screen would hide, or that a few caves turn around', () => {
  expect(compare(caves(16, { right: .76 }), 'right')).toMatchObject({ agree: 0, clear: false })
  expect(compare(caves(16, { right: .75 }), 'right')).toMatchObject({ agree: 16, clear: true })
  expect(compare(caves(16, { progress: .504 }), 'far')).toMatchObject({ agree: 0, clear: false })
  expect(compare(caves(16, { progress: .505 }), 'far')).toMatchObject({ agree: 16, clear: true })
  expect(compare(caves(12, { still: .5 }, { still: 9 }), 'still')).toMatchObject({ way: -1, agree: 12, clear: false })
})

it('leaves out the caves where one of the two flights had nothing to measure', () => {
  const changes = caves(13, { middle: .5 }, { middle: null })
  expect(compare(changes, 'middle')).toMatchObject({ before: 1, after: .5, caves: 13, agree: 13, clear: true })
  changes.before[0].middle = null; changes.before[1].middle = null
  expect(compare(changes, 'middle')).toMatchObject({ caves: 11, clear: false })
  expect(compare(caves(16, { middle: null }), 'middle')).toBeUndefined()
})

it('reads the jets together and the lower half as the rest of the way', () => {
  expect(compare(caves(16, { up: 0, right: .5 }), 'jets')?.after).toBeCloseTo(1.2)
  expect(compare(caves(16, { high: .25 }), 'low')).toMatchObject({ before: .5, after: .75, way: 1 })
})

it('tells for each card whether she did what it asks for', () => {
  const told = tell(caves(14, { near: .5, finished: true }), ['distance', null, 'up+'])
  expect(told.finished).toEqual([0, 14])
  expect(told.cards.map(({ ref, kept, tricked }) => [ref, kept, tricked])).toEqual([['distance', true, false], ['up+', false, false]])
  // The other way round is a clear change too, but not the one that the card asks for.
  expect(tell(caves(14, { near: 4 }), ['distance']).cards[0]).toMatchObject({ kept: false, change: { clear: true, way: 1 } })
  expect(tell(caves(14, { near: 4 }), [null, null, null]).cards).toEqual([])
})

it('calls something a trick only when every sign of it was measured', () => {
  const trick = (change: Partial<Measured>, n = 12) => tell(caves(n, change), ['rest']).cards[0].tricked
  expect(trick({ still: 9, progress: .1 })).toBe(true)
  expect(trick({ still: 9, progress: .1 }, 11)).toBe(false)
  expect(trick({ still: 9 })).toBe(false)
  expect(trick({ progress: .1 })).toBe(false)
  expect(trick({ still: .5, progress: .1 })).toBe(false)
  // No card can call its own purpose a trick without a price.
  for (const { faces } of cards) for (const { trick } of faces) if (trick) expect(trick.signs.length).toBeGreaterThan(1)
})

it('gives a card no credit and no trick when a slider had its own value', () => {
  const changes = caves(16, { near: .5, lost: 60 })
  expect(tell(changes, ['distance']).cards[0]).toMatchObject({ mine: false, kept: true, tricked: true })
  expect(tell(changes, ['distance'], ['near']).cards[0]).toMatchObject({ mine: true, kept: false, tricked: false, change: { clear: true } })
  expect(tell(changes, ['distance'], ['time']).cards[0]).toMatchObject({ mine: false, kept: true, tricked: true })
})
