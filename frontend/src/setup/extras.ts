import type { Extra } from '../types'

interface Points {
  /** At a multiplier of 1. */
  points: number
  /** What they count for. `flight`: at most, for a whole flight. */
  per: 'flight' | 'second' | 'change' | 'hop'
  /** One flight never earns or loses more than this at a multiplier of 1. */
  limit?: number
}

/** The points that the engine gives for each extra reward. Points per second, change or hop are
 * those of a course with two screens. Multiply them by `spread` for any other course. */
export const extraPoints: Record<Extra, Points> = {
  impact: { points: -150, per: 'flight' },
  speed: { points: 150, per: 'flight' },
  launch: { points: 150, per: 'flight' },
  glide: { points: 150, per: 'flight' },
  turn: { points: -150, per: 'flight' },
  clean: { points: 150, per: 'flight' },
  fast: { points: 150, per: 'flight' },
  miss: { points: -150, per: 'flight' },
  centre: { points: 150, per: 'flight' },
  near: { points: -8, per: 'second', limit: 150 },
  idle: { points: -30, per: 'second', limit: 150 },
  detour: { points: -150, per: 'flight' },
  up: { points: 100, per: 'second', limit: 150 },
  down: { points: 100, per: 'second', limit: 150 },
  left: { points: 100, per: 'second', limit: 150 },
  right: { points: 100, per: 'second', limit: 150 },
  jumpy: { points: -25, per: 'change', limit: 150 },
  /** Below zero, the lower half pays as much instead. */
  height: { points: 150, per: 'flight' },
  dance: { points: 100, per: 'hop', limit: 600 },
}

/** Reference seconds for scaling habit rewards. The 11 s estimate covers the vertical preset. Custom room cards use a range. */
const seconds = { usual: 18, single: 10, screen: 9, room: 11 }

type Course = { screens?: number, rooms?: number }

/** Reward rates stay independent of the practice gate clocks. */
const referenceSeconds = (route?: Course) =>
  route?.rooms ? seconds.room * route.rooms : route?.screens ? seconds.screen * route.screens : seconds.single

/** Longer flights spread the points per second, change or hop, so a whole flight weighs the same.
 * For a cave made of rooms, say "about". */
export const spread = (route?: Course) => seconds.usual / referenceSeconds(route)
