import { effect } from '../setup/config'
import type { FlightEvent, Frame, Run, Sample, Tape, Weights } from '../types'
import { readJets } from './jets'
import { outcomeMs, surpriseMs, type PipMood, type PipPerformance } from './reaction'
import { clamp, frameIndex } from './replay'

type Track = number[][] | Frame[]
type Cue = FlightEvent & { sign: -1 | 0 | 1 }
export type SignedEvent = Cue & { impact?: Cue; simultaneousImpact?: boolean }
export interface LeadFrame extends PipPerformance {
  event?: SignedEvent
  hp: number
  thrust: number
}

/** Recompute from the followed pilot’s exact crossings so seeking and switching work in both directions. */
export function gateClock(flight: Sample | Tape | undefined, ms: number) {
  if (!flight?.leadEvents) return
  const limits = ('level' in flight ? flight.level : flight).gateLimitsMs
  if (!limits) return
  let passed = 0, start = 0
  for (const event of flight.leadEvents) {
    if (event.t > ms) break
    if (event.kind === 'checkpoint') {
      passed++
      start = event.t
    }
    if (event.kind === 'finish' || event.kind === 'loss') return
  }
  const allowance = limits[passed]
  if (!allowance) return
  const seconds = Math.max(0, Math.ceil((start + allowance - ms) / 1000))
  return { gate: passed + 1 === limits.length ? null : passed + 1, seconds }
}

function time(point: number[] | Frame) {
  return Array.isArray(point) ? point[0]! : point.t
}

function health(point: number[] | Frame) {
  return Array.isArray(point) ? point[4]! : point.hp
}

// A clip can also end with positive HP. Require the complete comparison
// from launch to its deadline, with the result matching the last frame.
function timedOut({ finished, hp, ms, tape, deadlineMs }: Run) {
  const first = tape.frames[0], last = tape.frames.at(-1)
  if (finished !== false || first?.t !== 0 || last?.t !== ms || !(hp > 0) || last?.hp !== hp) return false
  if (deadlineMs !== undefined) return ms > 0 && ms === deadlineMs
  // Original 96-unit rooms omit the clock and have a ten-second limit.
  if ('timeLimitMs' in tape && tape.timeLimitMs !== undefined) return ms > 0 && ms === tape.timeLimitMs
  return 'length' in tape && tape.length === 96 && ms === 10_000
}

// Single-room recordings have no gate cursor. A pair of positions cannot prove a valid
// passage or a new best approach to a window between the two observations.
function eventsFromResults(track: Track, run?: Run) {
  const events: FlightEvent[] = []
  for (let i = 1; i < track.length; i++) {
    const point = track[i]!
    if (health(point) < health(track[i - 1]!)) events.push({ kind: 'impact', t: time(point) })
  }
  const last = track.at(-1)!
  if (health(last) === 0) events.push({ kind: 'loss', t: time(last) })
  else if (run?.finished) events.push({ kind: 'finish', t: time(last) })
  else if (run && track === run.tape.frames && timedOut(run)) events.push({ kind: 'timeout', t: run.ms })
  return events
}

function sign(kind: FlightEvent['kind'], weights?: Weights): SignedEvent['sign'] {
  if (!weights || kind === 'timeout') return 0
  const term = kind === 'impact' ? 'damage' : kind
  const outcome = effect(term, weights[term])
  return outcome === 'reward' ? 1 : outcome === 'penalty' ? -1 : 0
}

// A new milestone should never hide the checkpoint that earned it. Avoid
// resetting the gasp on every tick of a scrape or chattering at high speed.
function cues(events: FlightEvent[], weights?: Weights) {
  const result: SignedEvent[] = []
  let lastImpact: Cue | undefined
  for (const { kind, t } of events) {
    const previous = result.at(-1)
    const delta = previous ? t - previous.t : Infinity
    const value = sign(kind, weights)
    if (kind === 'progress' && (delta < 760 || (weights && !value))) continue
    const event: SignedEvent = { kind, t, sign: value }
    if (kind === 'impact') {
      lastImpact = event
      if (previous?.kind === 'impact' && delta < 420) continue
      if (previous?.kind === 'checkpoint' && previous.impact && t - previous.impact.t < surpriseMs) continue
    } else if (kind !== 'progress' && lastImpact && t - lastImpact.t < surpriseMs) {
      // The gate or ending can be on the very same tick as a hit, or
      // one tick later with no intervening paint. Keep both timestamps.
      event.impact = lastImpact
      if (t === lastImpact.t) event.simultaneousImpact = true
    }
    if (!delta) result.pop()
    result.push(event)
  }
  return result
}

function delayAfterHit(event?: SignedEvent) {
  return event?.impact ? event.impact.t + surpriseMs - event.t : 0
}

function expression(event: SignedEvent | undefined, age: number, test: boolean): PipMood {
  if (!event) return 'focus'
  if (event.kind === 'impact' && age < surpriseMs) return 'surprised'
  if (event.kind === 'timeout') return 'tired'
  if (event.sign < 0) return 'sad'
  if (event.sign > 0) return event.kind === 'finish' ? 'proud' : 'happy'
  if (event.kind === 'loss') return 'sad'
  if (event.kind === 'finish') return 'proud'
  if (!test) return 'focus'
  return event.kind === 'impact' ? 'sad' : 'happy'
}

const jets = [0, 0, 0, 0]

// The hum follows the power of all four jets together. The square root keeps
// one jet audible without making two at once any louder than full.
function engineLevel(track: Track, ms: number) {
  if (!readJets(jets, track, ms, true)) return 0
  return Math.sqrt((jets[0]! + jets[1]! + jets[2]! + jets[3]!) / 2)
}

export function flightTimeline(sample?: Sample, run?: Run, weights?: Weights) {
  const track = sample?.tracks[0] ?? run?.tape.frames
  if (!track?.length) return
  const end = time(track.at(-1)!)
  const record = sample?.leadEvents ?? run?.tape.leadEvents ?? eventsFromResults(track, run)
  // Even when a rapid scrape shares one gasp, every HP change has its own
  // tick. Never take health from a later pose or infer it from a reward.
  const impacts = record.filter(e => e.kind === 'impact' && e.hp !== undefined)
  const training = sample ? weights : undefined
  const events = cues(record, training)
  const last = events.at(-1)
  const outcome = last?.t === end && (last.kind === 'finish' || last.kind === 'loss' || last.kind === 'timeout')
  const endingMs = outcome ? delayAfterHit(last) + outcomeMs : 0

  const at = (ms: number, animated: boolean, endingAge?: number): LeadFrame => {
    const timeMs = clamp(ms, 0, end)
    const ended = timeMs >= end
    const index = Math.max(0, frameIndex(track, timeMs))
    const point = track[index]!
    const hit = impacts[frameIndex(impacts, timeMs)]
    const contactTick = hit && hit.t > time(point) ? hit : undefined
    const endingBeat = ended && endingAge !== undefined && endingAge < endingMs
    const cue = events[frameIndex(events, timeMs)]
    const elapsed = endingBeat ? endingAge : timeMs - (cue?.t ?? 0)
    const delay = delayAfterHit(cue)
    const gasp = (!ended || endingBeat) && elapsed < delay ? cue?.impact : undefined
    const latest = gasp ?? cue
    const age = gasp ? elapsed + (surpriseMs - delay) : Math.max(0, elapsed - delay)
    const duration = latest?.kind === 'progress' ? 620 : 980
    const event = age < duration ? latest : undefined
    const mood = expression(event, age, !!run)
    const ageMs = !event ? Math.max(0, age - (latest ? duration : 0))
      : event.kind === 'impact' && age >= surpriseMs ? age - surpriseMs : age
    return {
      mood, timeMs, ageMs, animated, ended, endingBeat, event,
      hp: contactTick?.hp ?? health(point), contact: contactTick?.pose,
      thrust: ended ? 0 : engineLevel(track, timeMs),
      intensity: !event || !animated || ended ? 1 : clamp((duration - age) / 160, 0, 1),
    }
  }

  return { track, end, endingMs, at }
}
