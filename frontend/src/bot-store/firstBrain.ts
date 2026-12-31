import { parameterCount } from '../brain-data/shape'

// A later level's save can end with a copy of the bot's first brain. The engine writes it after a save that is
// complete without it: this mark, one mutation strength with its weights, and a checksum. The mark isn't a number,
// so no brain can hold it, and the end of another save never looks like it.
export const firstBrainMark = [80, 49, 255, 255] as const
const size = firstBrainMark.length + 4 * (1 + parameterCount) + 4

/** The same save without the copy of the first brain. Undefined when it has none. */
export function withoutFirstBrain(bytes: Uint8Array): Uint8Array | undefined {
  const end = bytes.length - size
  if (end > 0 && firstBrainMark.every((byte, i) => bytes[end + i] === byte)) return bytes.slice(0, end)
}
