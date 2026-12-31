import type { FlightEvent, Frame } from '../types'
import { measuredContact, radius, readFlightPose, type Outline } from './hitbox'
import { clamp, frameIndex, type Pose } from './replay'
import { closestRoomSurface } from './roomGeometry'

type Track = number[][] | Frame[]

export interface Hit {
  t: number
  /** HP left after this hit, and what the hit itself cost. */
  hp: number
  loss: number
  /** The touched surface, or the pilot's centre when no contact was recorded. */
  x: number
  y: number
  /** Points from the surface into the cave. Both zero without a contact. */
  nx: number
  ny: number
  /** Signed share of the approach along the surface, from -1 to 1. */
  slide: number
  /** Recorded speed along the surface, in signed course units per ms. */
  drift: number
  /** Starbursts and still cues are spaced out so rattling never flickers. */
  burst: boolean
  cue: boolean
  seed: number
  /** Where the chassis was struck, turning with the pilot. */
  scuff?: number
  /** Grooves along the wall, in course units. */
  grooves?: number[][]
}

export interface Damage {
  track: Track
  course: Outline
  /** The same events the stage reads to place this pilot's body. */
  events?: FlightEvent[]
  hits: Hit[]
  end: number
  /** Only a flight whose last recorded pose has no HP. */
  crash: boolean
  x: number
  y: number
}

const reach = .12
const burstGap = 340
/** How long a contact stays marked when motion is off. */
export const cueMs = 420
export const puffMs = 600
const maxScuffs = 7

// In a busy group, other pilots' puffs clear to keep the cave readable.
export function restingPuffOpacity(index: number, count: number) {
  return !index || count <= 2 ? 1 : count <= 24 ? .4 : 0
}

const time = (p: number[] | Frame) => Array.isArray(p) ? p[0]! : p.t
const health = (p: number[] | Frame) => Array.isArray(p) ? p[4]! : p.hp
const across = (p: number[] | Frame) => Array.isArray(p) ? p[1]! : p.x
const up = (p: number[] | Frame) => Array.isArray(p) ? p[2]! : p.y

function touched(course: Outline, x: number, y: number) {
  if ('level' in course) return closestRoomSurface(course.level, x, y)
  let best = { x: 0, y, distance: x, edge: undefined as number[][] | undefined, index: 0 }
  if (course.length - x < best.distance) best = { ...best, x: course.length, distance: course.length - x }
  for (const edge of [course.floor, course.roof]) {
    for (let index = 1; index < edge.length; index++) {
      const a = edge[index - 1]!, b = edge[index]!
      const dx = b[0]! - a[0]!, dy = b[1]! - a[1]!
      const length2 = dx * dx + dy * dy
      if (!length2) continue
      const f = clamp(((x - a[0]!) * dx + (y - a[1]!) * dy) / length2, 0, 1)
      const u = a[0]! + f * dx, v = a[1]! + f * dy
      const distance = Math.hypot(x - u, y - v)
      if (distance < best.distance) best = { x: u, y: v, distance, edge, index }
    }
  }
  return best
}

// Follow the measured outline around a crest instead of cutting across it.
// The ring of a cave made of rooms has no ends, but its square corners stop a groove: the
// round chassis never reached the next face. Only a hit on the corner itself
// marks both sides.
function groove(edge: number[][], index: number, x: number, y: number, before: number, after: number) {
  const points = [x, y]
  const n = edge.length - 1, ring = edge[0] === edge[n]
  for (const step of [-1, 1]) {
    let u = x, v = y, left = step > 0 ? after : before
    let alongX = 0, alongY = 0
    for (let i = step > 0 ? index : index - 1; left > 0; i += step) {
      const corner = edge[ring ? (i + n) % n : i]
      if (!corner) break
      const dx = corner[0]! - u, dy = corner[1]! - v
      const d = Math.hypot(dx, dy)
      if (!d) continue
      if (ring && (alongX || alongY) && dx * alongX + dy * alongY < .7 * d) break
      alongX = dx / d
      alongY = dy / d
      const f = Math.min(1, left / d)
      u += dx * f
      v += dy * f
      left -= d
      if (step > 0) points.push(u, v)
      else points.unshift(u, v)
    }
  }
  return points
}

function contact(hit: Hit, pose: [number, number, number], from: [t: number, x: number, y: number], course: Outline, hits: Hit[]) {
  const [x, y, angle] = pose
  const wall = touched(course, x, y)
  const dx = x - wall.x, dy = y - wall.y
  const distance = Math.hypot(dx, dy)
  // A corrected pose rests against its wall. Anything further is no contact.
  if (!distance || Math.abs(distance - radius) > reach) return
  hit.x = wall.x
  hit.y = wall.y
  hit.nx = dx / distance
  hit.ny = dy / distance
  const vx = x - from[1], vy = y - from[2]
  const travel = Math.hypot(vx, vy)
  if (travel > .02) {
    const along = vx * hit.ny - vy * hit.nx
    hit.slide = clamp(along / travel, -1, 1)
    if (hit.t > from[0]) hit.drift = clamp(along / (hit.t - from[0]), -.06, .06)
  }
  hit.scuff = Math.atan2(hit.ny, -hit.nx) + angle
  if (!wall.edge || hits.some(h => h.grooves && Math.hypot(h.x - hit.x, h.y - hit.y) < .9)) return
  const half = .4 + .8 * Math.abs(hit.slide) + Math.min(.7, hit.loss / 60)
  // Deeper strokes are shorter and swept the way the pilot was sliding.
  // A ring always runs with the open cave on its left, as a floor does.
  const way = 'level' in course ? 1 : hit.ny
  const sweep = Math.sign(hit.slide * way) * Math.min(1, Math.abs(hit.slide) * 1.5)
  hit.grooves = [1, .72, .46].map(f => {
    const shift = half * (1 - f) * .8 * sweep
    return groove(wall.edge!, wall.index, wall.x, wall.y, half * f - shift, half * f + shift)
  })
}

function collect(track: Track, course: Outline, events?: FlightEvent[]) {
  const hits: Hit[] = []
  let hp = track.length ? health(track[0]!) : 0
  let burstAt = -Infinity, cueAt = -Infinity, scuffs = 0
  let last: [t: number, x: number, y: number] | undefined

  function add(t: number, left: number, x: number, y: number, pose?: FlightEvent['pose']) {
    const loss = hp - left
    hp = left
    if (loss <= 0) return
    const hit: Hit = { t, hp, loss, x, y, nx: 0, ny: 0, slide: 0, drift: 0, burst: false, cue: false, seed: Math.round(t) * 101 + left }
    if (pose) {
      let i = frameIndex(track, t)
      if (i > 0 && time(track[i]!) === t) i--
      const p = track[Math.max(0, i)]!
      const from: [number, number, number] = last && last[0] >= time(p) ? last : [time(p), across(p), up(p)]
      contact(hit, pose, from, course, hits)
      last = [t, x, y]
    }
    if (loss >= 12 && t - burstAt >= burstGap) {
      hit.burst = true
      burstAt = t
    }
    if (t - cueAt >= cueMs) {
      hit.cue = true
      cueAt = t
    }
    const angle = hit.scuff
    if (angle !== undefined) {
      if (scuffs >= maxScuffs || hits.some(h => h.scuff !== undefined && Math.cos(h.scuff - angle) > .92)) hit.scuff = undefined
      else scuffs++
    }
    hits.push(hit)
  }

  const impacts = events?.filter(e => e.kind === 'impact')
  if (impacts?.length && impacts.every(e => measuredContact(course, e))) {
    for (const { t, hp: left, pose } of impacts) add(t, left, pose[0], pose[1], pose)
  } else {
    // Other pilots and older recordings only show that HP fell between two
    // poses. Report it with the second pose and claim no surface or direction.
    for (const p of track as (number[] | Frame)[]) add(time(p), health(p), across(p), up(p))
  }
  return hits
}

/** Where the body is drawn at `t`. Between samples it passes through each
 * exact contact, so what it leaves behind must follow the same path. */
export function bodyAt(out: Pose, { track, course, events }: Damage, t: number) {
  readFlightPose(out, track, t, true, course, events)
}

const records = new WeakMap<Track, Damage>()

/** Read each recording once. Every later frame, seek or rewind only looks
 * up its own time, so the same moment always has the same damage. */
export function readDamage(track: Track, course: Outline, events?: FlightEvent[]): Damage {
  let damage = records.get(track)
  if (!damage) {
    const last = track.at(-1)
    damage = {
      track, course, events, hits: collect(track, course, events),
      end: last ? time(last) : 0,
      crash: !!last && health(last) === 0,
      x: last ? across(last) : 0, y: last ? up(last) : 0,
    }
    records.set(track, damage)
  }
  return damage
}
