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
 * those of a course with two screens. A longer course spreads them: times 2, divided by its screens. */
export const extraPoints: Record<Extra, Points> = {
  miss: { points: -150, per: 'flight' },
  centre: { points: 150, per: 'flight' },
  near: { points: -20, per: 'second', limit: 150 },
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
