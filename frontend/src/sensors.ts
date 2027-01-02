export const ringRange = 64
export const longRange = 96
export const travelRay = 17
export const gateRay = 20

/** Inputs 0 to 21 are look lines. */
export const lookCount = 22

/** How far a look line reaches, in cave units. */
export function lookRange(index: number): number | undefined {
  if (index < 16) return ringRange
  if (index < lookCount) return longRange
}

/** Degrees counterclockwise from the right of the screen. Only the fixed rays have a constant angle. */
export function lookAngle(index: number): number | undefined {
  if (index < 16) return index * 22.5
  if (index === travelRay || index === gateRay) return undefined
  if (index < lookCount) return -37.5 + (index - 16) * 15
}
