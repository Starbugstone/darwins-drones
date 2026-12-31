import type { Lesson } from './lesson'
import data from './sample.json'

const bytes = Uint8Array.from(atob(data.weights), byte => byte.charCodeAt(0))

/** Sample Pip, trained with the game's own engine by verification/learn/sample.mjs. */
export const sample = { ...data, weights: new Float32Array(bytes.buffer) } as unknown as Lesson
/** Finishes of each generation's champion in the eight test caves. */
export const sampleTests: readonly number[] = data.champions
