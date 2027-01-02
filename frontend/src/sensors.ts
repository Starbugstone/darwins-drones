/** Inputs 0 to 21 are look lines. */
export const lookCount = 22

/** How far a look line reaches, in cave units. */
export function lookRange(index: number): number | undefined {
  if (index < 16) return 20
  if (index < lookCount) return 60
}

/** Degrees counterclockwise from the right of the screen. Undefined for the seven readings that are not look lines. */
export function lookAngle(index: number): number | undefined {
  if (index < 16) return index * 22.5
  if (index < lookCount) return -37.5 + (index - 16) * 15
}
