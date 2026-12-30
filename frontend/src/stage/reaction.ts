export type PipMood = 'focus' | 'happy' | 'sad' | 'surprised' | 'proud' | 'tired'

/** One frame shared by the flying character and the close-up. Both clocks
 * follow the recording, including when paused or seeking in reverse. */
export interface PipPerformance {
  mood: PipMood
  /** Playback time in ms, held at the lead pilot's last pose. */
  timeMs: number
  /** Elapsed recording time since this expression began. */
  ageMs: number
  /** False for reduced motion or disabled effects. Keep the expression still. */
  animated: boolean
  ended: boolean
  /** Strength of the expression from 0 to 1. */
  intensity: number
}

// An impact gets a short gasp before Pip registers the signed damage term.
export const surpriseMs = 220
