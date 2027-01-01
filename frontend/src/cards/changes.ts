import type { Changes, Measured } from '../types'
import type { Measure } from './list'
import { placed, type Placed, type Slots } from './plan'
import { measures } from './words'

/** A change counts only if it points the same way in at least this many of the 16 caves. Luck alone does that, one way or the other, about 8 times in 100. */
export const sure = 12

/** What nobody could see in the numbers on screen is no change: half a percent of a share, or .05 of anything else. */
const least = (measure: Measure) => measures[measure].share ? .005 : .05

const jets = (flight: Measured) => flight.up + flight.down + flight.left + flight.right
const read: Record<Measure, (flight: Measured) => number | null> = {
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
  clear: boolean
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

/** One measure before and after. Nothing if no cave has both. */
export function compare({ before, after }: Pick<Changes, 'before' | 'after'>, measure: Measure): Change | undefined {
  const pairs = before.flatMap((flight, i) => {
    const pair = [read[measure](flight), after[i] && read[measure](after[i])] as const
    return pair[0] == null || pair[1] == null ? [] : [[pair[0], pair[1]] as const]
  })
  if (!pairs.length) return
  const [more, less] = [1, -1].map(way => pairs.filter(([was, is]) => (is - was) * way >= least(measure) - 1e-6).length)
  const way = more >= less ? 1 : -1, agree = Math.max(more, less)
  const [was, is] = [0, 1].map(i => mean(pairs.map(pair => pair[i])))
  // A few caves can outweigh the many. Then the mean would tell the opposite, and nothing is clear.
  return { measure, before: was, after: is, way, agree, caves: pairs.length, clear: agree >= sure && (is - was) * way > 0 }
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
    const { measure, want } = one.face.gate && fullHeight ? { measure: 'gates' as const, want: 1 as const } : one.face
    const change = compare(changes, measure)
    return { ...one, change, kept: !!change?.clear && change.way === want, tricked: !!trick?.signs.every(sign => shows(changes, sign)) }
  })
  const finished = (flights: Measured[]) => flights.filter(flight => flight.finished).length
  return { cards: told, far: compare(changes, 'far'), finished: [finished(changes.before), finished(changes.after)] as const }
}
