import type { FlightEvent } from './types'

export interface FlightMark {
  kind: 'checkpoint' | 'finish' | 'impact' | 'loss'
  t: number
  /** Which checkpoint this is, counted from 1 like the badges in the cave. */
  number?: number
}

/** Hits this close together are one stretch against the rock. */
const stretchMs = 500

/** What the timeline marks in the followed flight, in order. Progress and time over need no mark. */
export function flightMarks(events: readonly FlightEvent[] = []) {
  const marks: FlightMark[] = []
  const lost = events.find(event => event.kind === 'loss')?.t
  let checkpoints = 0, lastHit = -Infinity
  for (const { kind, t } of events) {
    if (kind === 'checkpoint') marks.push({ kind, t, number: ++checkpoints })
    else if (kind === 'finish' || kind === 'loss') marks.push({ kind, t })
    else if (kind === 'impact') {
      // The cross already stands for a hit that takes the last HP.
      if (t - lastHit >= stretchMs && t !== lost) marks.push({ kind, t })
      lastHit = t
    }
  }
  return marks
}

/** Mark sizes, as a share of the slider's height. The course goes above the slider, HP below it. */
export const markSize = { course: .37, health: .29 }

/**
 * The marks that fit side by side on a slider `room` times as long as it is high.
 * The ending always stays. Before it, a checkpoint number is left out like a number on a
 * crowded ruler, and hits that would touch become one mark.
 */
export function fitMarks(marks: readonly FlightMark[], end: number, room: number) {
  const place = (mark: FlightMark) => room * mark.t / end
  const shown = new Set<FlightMark>()
  let next = Infinity
  for (let i = marks.length - 1; i >= 0; i--) {
    const mark = marks[i]!
    if ((mark.kind !== 'finish' && mark.kind !== 'checkpoint') || next - place(mark) < markSize.course) continue
    shown.add(mark)
    next = place(mark)
  }
  const loss = marks.find(mark => mark.kind === 'loss')
  const limit = loss ? place(loss) - markSize.health : Infinity
  let last = -Infinity
  for (const mark of marks) {
    if (mark.kind !== 'impact' || place(mark) - last < markSize.health || place(mark) > limit) continue
    shown.add(mark)
    last = place(mark)
  }
  if (loss) shown.add(loss)
  return marks.filter(mark => shown.has(mark)).map(mark => ({ ...mark, at: 100 * mark.t / end }))
}
