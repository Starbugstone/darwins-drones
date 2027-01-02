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

const heatStops: ReadonlyArray<readonly [number, readonly [number, number, number]]> = [
  [0, [75, 195, 247]],
  [.3, [109, 232, 235]],
  [.55, [255, 218, 92]],
  [.78, [255, 138, 52]],
  [1, [255, 48, 76]],
]

/** Matches `sensorColor` from clear (0) to wall contact (1) for CSS keys. */
export const sensorGradient = 'linear-gradient(90deg, #4bc3f7 0%, #6de8eb 30%, #ffda5c 55%, #ff8a34 78%, #ff304c 100%)'

/** Visual activity from 0 (clear at full range) to 1 (wall touching the body). */
export function sensorActivity(reading: number, range: number, bodyRadius = 0): number {
  const clamped = Math.max(0, Math.min(1, reading))
  const span = Math.max(1e-6, range - bodyRadius)
  const open = Math.max(0, Math.min(1, (clamped * range - bodyRadius) / span))
  return (1 - open) ** 2
}

/** Smooth cool-to-hot colour for a sensor's visual activity (0..1). */
export function sensorColor(activity: number, alpha = 1): string {
  const h = Math.max(0, Math.min(1, activity))
  let lo = heatStops[0]!, hi = heatStops[heatStops.length - 1]!
  for (let i = 1; i < heatStops.length; i++) {
    if (h <= heatStops[i]![0]) {
      lo = heatStops[i - 1]!
      hi = heatStops[i]!
      break
    }
  }
  const t = hi[0] === lo[0] ? 0 : (h - lo[0]) / (hi[0] - lo[0])
  const r = Math.round(lo[1][0] + (hi[1][0] - lo[1][0]) * t)
  const g = Math.round(lo[1][1] + (hi[1][1] - lo[1][1]) * t)
  const b = Math.round(lo[1][2] + (hi[1][2] - lo[1][2]) * t)
  return alpha < 1 ? `rgba(${r}, ${g}, ${b}, ${Math.max(0, alpha).toFixed(2)})` : `rgb(${r}, ${g}, ${b})`
}
