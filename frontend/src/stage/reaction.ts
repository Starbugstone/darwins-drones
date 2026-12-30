import type { FlightEvent } from '../types'

export type PipMood = 'focus' | 'happy' | 'sad' | 'surprised' | 'proud' | 'tired'

/** One frame shared by the flying character and the close-up. Both clocks
 * follow the recording. Only a naturally reached ending gets a short
 * expression after the pilot's last pose. Seeks always show the still. */
export interface PipPerformance {
  mood: PipMood
  /** Playback time in ms, held at the lead pilot's last pose. */
  timeMs: number
  /** Elapsed expression time. The ending uses its own presentation time. */
  ageMs: number
  /** False for reduced motion or disabled effects. Keep the expression still. */
  animated: boolean
  ended: boolean
  endingBeat?: boolean
  /** Corrected position between the impact tick and the next sampled pose. */
  contact?: FlightEvent['pose']
  /** Strength of the expression from 0 to 1. */
  intensity: number
}

// An impact gets a short gasp before Pip registers the signed damage term.
export const surpriseMs = 220
export const outcomeMs = 600
