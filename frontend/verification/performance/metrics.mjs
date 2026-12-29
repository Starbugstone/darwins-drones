export const round = value => Math.round(value * 10) / 10

// Each sample is a requestAnimationFrame timestamp and the displayed playback
// position after a fresh marker draw. A gap means the scene stopped playing.
export function motion(samples) {
  const intervals = []
  let previous, first
  for (const sample of samples) {
    if (sample && previous && sample[1] > previous[1] && sample[0] > previous[0]) {
      first ??= sample[0]
      intervals.push(sample[0] - previous[0])
    }
    previous = sample
  }
  return { first, intervals }
}

export function cadence(intervals) {
  const count = intervals.length
  if (!count) return { count, estimatedFps: null }
  const elapsed = intervals.reduce((sum, ms) => sum + ms, 0)
  intervals.sort((a, b) => a - b)
  const percentile = p => round(intervals[Math.ceil(count * p) - 1])
  return {
    count, durationMs: round(elapsed), estimatedFps: elapsed ? round(1000 * count / elapsed) : null,
    p50Ms: percentile(.5), p95Ms: percentile(.95), worstMs: percentile(1),
    stallsOver50Ms: intervals.filter(ms => ms > 50).length,
  }
}
