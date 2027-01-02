import type { Frame } from '../types'
import { frameIndex } from './replay'

type Track = number[][] | Frame[]

const time = (p: number[] | Frame) => Array.isArray(p) ? p[0]! : p.t
const power = (p: number[] | Frame, jet: number) => Array.isArray(p) ? p[5 + jet]! / 100 : p.jets![jet]!

function complete(p: number[] | Frame | null | undefined) {
  if (!p) return false
  if (Array.isArray(p)) return p.length === 9 && p.slice(5).every(n => Number.isInteger(n) && n >= 0 && n <= 100)
  return Array.isArray(p.jets) && p.jets.length === 4 && p.jets.every(n => Number.isFinite(n) && n >= 0 && n <= 1)
}

const recorded = new WeakMap<Track, boolean>()

/** Whether every sample holds the applied power of all four jets. A recording
 * from before the jets, or with one bad or missing sample, plays without puffs. */
export function hasJets(track: Track) {
  let known = recorded.get(track)
  if (known === undefined) {
    known = track.length > 0 && (track as (number[] | Frame)[]).every(complete)
    recorded.set(track, known)
  }
  return known
}

/** How far `ms` lies from one sample to the next, from 0 to 1. Samples that share
 * a moment, run backwards or lie too far apart don't blend. */
export function blend(from: number, next: number, ms: number) {
  const gap = next - from
  return gap > 0 && gap <= 200 ? Math.max(0, Math.min(1, (ms - from) / gap)) : 0
}

/** Writes the power of the four jets at `ms` into `out`, from 0 to 1, and tells
 * whether any is on. Before the first sample and from the last one, all are off.
 * `smooth` blends samples as close together as the ones that blend Pip's position. */
export function readJets(out: number[], track: Track, ms: number, smooth: boolean) {
  out[0] = out[1] = out[2] = out[3] = 0
  if (!hasJets(track)) return false
  const index = frameIndex(track, ms)
  const p = track[index], next = track[index + 1]
  if (!p || !next) return false
  const f = smooth ? blend(time(p), time(next), ms) : 0
  let firing = false
  // Interpolate each axis through zero so reversing never lights both jets.
  for (let jet = 0; jet < 4; jet += 2) {
    const held = power(p, jet) - power(p, jet + 1)
    const target = power(next, jet) - power(next, jet + 1)
    const value = held + (target - held) * f
    out[jet] = Math.max(0, value)
    out[jet + 1] = Math.max(0, -value)
    firing ||= value !== 0
  }
  return firing
}
