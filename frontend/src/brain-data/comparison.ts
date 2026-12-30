import type { Comparison, Run, Stats } from '../types'

function between(n: number, min: number, max: number) {
  return Number.isFinite(n) && n >= min && n <= max
}

function stats(value: Stats) {
  return value?.trials === 8 && between(value.completion, 0, 1) && between(value.progress, 0, 1) &&
    between(value.meanHp, 0, 100) &&
    (value.completion ? value.medianMs !== null && between(value.medianMs, 1, 36_000) : value.medianMs === null)
}

function tuple(values: number[], length: number, min: number, max: number) {
  return Array.isArray(values) && values.length === length && values.every(v => between(v, min, max))
}

function recorded(run: Run) {
  const frames = run?.tape?.frames
  if (!Array.isArray(frames) || !frames.length || frames.length > 541 ||
      typeof run.finished !== 'boolean' || typeof run.checkpoint !== 'boolean' ||
      !between(run.progress, 0, 1) || !between(run.hp, 0, 100) || !between(run.ms, 1, 36_000) ||
      frames[0]?.t !== 0 || frames.at(-1)?.t !== run.ms || frames.at(-1)?.hp !== run.hp) return false
  return frames.every((frame, i) => frame && Number.isInteger(frame.t) && (!i || frame.t > frames[i - 1].t) &&
    [frame.x, frame.y, frame.a].every(Number.isFinite) && between(frame.hp, 0, 100) &&
    tuple(frame.memory, 16, -1, 1) && tuple(frame.choices ?? [], 2, 0, 1) &&
    Array.isArray(frame.rays) && frame.rays.length === 22 &&
    frame.rays.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)))
}

// Only accept complete recorded runs. A damaged or absent replay does not
// prevent reading the winning pilot's weights.
export function validComparison(pair: Comparison) {
  return Number.isInteger(pair.seed) && between(pair.seed, 0, 0xffff_ffff) &&
    stats(pair.earlyStats) && stats(pair.latestStats) && recorded(pair.early) && recorded(pair.latest)
}
