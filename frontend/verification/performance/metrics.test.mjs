import assert from 'node:assert/strict'
import { test } from 'vitest'
import { cadence, motion } from './metrics.mjs'

test('waiting for the final batch or a frozen playback clock gives no motion rate', () => {
  for (const samples of [[], [null, [900, 0]], [[900, 50], [916, 50], [932, 50]]]) {
    const { first, intervals } = motion(samples)
    assert.equal(first, undefined)
    assert.deepEqual(cadence(intervals), { count: 0, estimatedFps: null })
  }
})

test('exclude gaps and replay resets but keep stalls at their full wall duration', () => {
  const result = motion([[901, 0], [917, 16], null, [1017, 116], [1033, 0], [2233, 100]])
  assert.equal(result.first, 917)
  assert.deepEqual(result.intervals, [16, 1200])
})

test('percentiles use nearest ranks and FPS uses elapsed time', () => {
  assert.deepEqual(cadence([60, ...Array(18).fill(10), 50]), {
    count: 20, durationMs: 290, estimatedFps: 69, p50Ms: 10, p95Ms: 50, worstMs: 60, stallsOver50Ms: 1,
  })
})
