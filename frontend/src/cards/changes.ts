import type { Changes, Measured } from '../types'
import type { Measure } from './list'
import { placed, type Placed, type Slots } from './plan'
import { measures } from './words'

/** With 16 comparisons, 12 in one direction gives a two-sided probability of about 8% under a fair split. */
export const sure = 12

/** What nobody could see in the numbers on screen is no change: half a percent of a share, or .05 of anything else. */
const least = (measure: Measure) => measures[measure].share ? .005 : .05

// Use the report's measurement threshold for both the tiles and the verdict.
function direction(before: number, after: number, measure: Measure) {
  return Math.abs(after - before) < least(measure) - 1e-6 ? 0 : after > before ? 1 : -1
}

export function distances({ before, after }: Changes) {
  return before.map((flight, i) => direction(flight.progress, after[i].progress, 'far'))
}

const jets = (flight: Measured) => flight.up + flight.down + flight.left + flight.right
const read: Record<Measure, (flight: Measured) => number | null> = {
  impact: flight => flight.impact ?? null,
  speed: flight => flight.speed ?? null,
  launch: flight => flight.launch ?? null,
  glide: flight => flight.glide ?? null,
  turn: flight => flight.turn ?? null,
  clean: flight => flight.clean ?? null,
  fast: flight => flight.fast ?? null,
  destroyed: flight => Number(flight.lost === 100),
  still: flight => flight.still,
  detour: flight => flight.detour,
  bobs: flight => flight.bobs,
  finished: flight => Number(flight.finished),
  gates: flight => flight.gateCount ? flight.gates / flight.gateCount : null,
  far: flight => flight.progress,
  middle: flight => flight.middle,
  lost: flight => flight.lost,
  near: flight => flight.near,
  time: flight => flight.time,
  jets,
  jumpy: flight => flight.jumpy,
}

export interface Change {
  measure: Measure
  /** Means over the caves in which both flights had something to measure. */
  before: number
  after: number
  /** The way that most caves point, and how many of them do. */
  way: 1 | -1
  agree: number
  caves: number
  /** Pass/fail outcomes only count caves that switched. Other shares can be at their limit in both flights. */
  switched?: { gained: number; lost: number }
  atLimit?: number
  clear: boolean
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

/** Exact two-sided sign test. Count both tails of the binomial distribution for at most 16 pairs. */
function convincing(agree: number, total: number) {
  if (agree * 2 <= total) return false
  let combinations = 1, tail = 1
  for (let k = 1; k <= total - agree; k++) {
    combinations = combinations * (total - k + 1) / k
    tail += combinations
  }
  return 2 * tail <= .08 * 2 ** total
}

/** One measure before and after. Nothing if no cave has both. */
export function compare({ before, after }: Pick<Changes, 'before' | 'after'>, measure: Measure): Change | undefined {
  const pairs = before.flatMap((flight, i) => {
    const pair = [read[measure](flight), after[i] && read[measure](after[i])] as const
    return pair[0] == null || pair[1] == null ? [] : [[pair[0], pair[1]] as const]
  })
  if (!pairs.length) return
  const [more, less] = [1, -1].map(way => pairs.filter(([was, is]) => direction(was, is, measure) === way).length)
  const way = more >= less ? 1 : -1, agree = Math.max(more, less)
  const [was, is] = [0, 1].map(i => mean(pairs.map(pair => pair[i])))
  // A few caves can outweigh the many. Then the mean would tell the opposite, and nothing is clear.
  const sameWay = (is - was) * way > 0
  const result = { measure, before: was, after: is, way, agree, caves: pairs.length } as const
  if (measure === 'destroyed' || measure === 'finished' || measure === 'gates' && [...before, ...after].every(flight => flight.gateCount === 1)) {
    return { ...result, switched: { gained: more, lost: less }, clear: convincing(agree, more + less) }
  }
  if (measure === 'far' || measure === 'gates') {
    // A perfect flight cannot go further. Keep every other tie in the denominator, even a tiny change.
    const atLimit = pairs.filter(([a, b]) => a === 1 && b === 1).length
    if (atLimit) return { ...result, atLimit, clear: sameWay && convincing(agree, pairs.length - atLimit) }
  }
  return { ...result, clear: sameWay && agree >= sure }
}

const shows = (changes: Changes, [measure, way]: readonly [Measure, 1 | -1]) => {
  const change = compare(changes, measure)
  return !!change?.clear && change.way === way
}

export interface Told extends Placed {
  change?: Change
  /** It did what the card asks for, in enough caves. */
  kept: boolean
  /** Every sign of the card's trick was measured. */
  tricked: boolean
}

/** What a training with these cards changed, card by card. */
export function tell(changes: Changes, slots: Slots, fullHeight = false) {
  const told: Told[] = placed(slots).map(one => {
    const { trick } = one.face
    const { measure, want } = one.face
    const change = one.face.gate && fullHeight ? undefined : compare(changes, measure)
    return { ...one, change, kept: !!change?.clear && change.way === want, tricked: !!trick?.signs.every(sign => shows(changes, sign)) }
  })
  const finished = (flights: Measured[]) => flights.filter(flight => flight.finished).length
  return { cards: told, far: compare(changes, 'far'), finished: [finished(changes.before), finished(changes.after)] as const }
}

export const steady = (change: Change) => change.caves === 16 && !change.agree

export function progressOf({ change, kept, tricked }: Told) {
  if (!change) return 'missing'
  if (tricked) return 'tradeoff'
  if (change.clear) return kept ? 'better' : 'worse'
  return steady(change) ? 'steady' : 'mixed'
}
