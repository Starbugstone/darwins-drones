import type { Comparison, Run, Stats, Tape } from '../types'
import { memoryCells } from './shape'

/** The time limit of the longest course, six screens. The engine records 15 frames a second. */
export const longestMs = 54_000
export const longestFrames = longestMs / 1000 * 15 + 1

function between(n: number, min: number, max: number) {
  return Number.isFinite(n) && n >= min && n <= max
}

function stats(value: Stats) {
  return value?.trials === 8 && between(value.completion, 0, 1) && between(value.progress, 0, 1) &&
    between(value.meanHp, 0, 100) &&
    (value.completion ? value.medianMs !== null && between(value.medianMs, 1, longestMs) : value.medianMs === null)
}

function tuple(values: number[], length: number, min: number, max: number) {
  return Array.isArray(values) && values.length === length && values.every(v => between(v, min, max))
}

function point(pair: number[]) {
  return Array.isArray(pair) && pair.length === 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1])
}

// Check the recorded data shape only. The game owns course geometry and scoring.
function course(tape: Tape) {
  const opening = (pair?: number[]) => pair === undefined || point(pair)
  return [tape.length, tape.height, tape.gate, tape.finish].every(Number.isFinite) &&
    [tape.roof, tape.floor].every(edge => Array.isArray(edge) && edge.length >= 2 && edge.every(point)) &&
    opening(tape.gateWindow) && opening(tape.finishWindow) &&
    (tape.checkpoints === undefined || (Array.isArray(tape.checkpoints) &&
      tape.checkpoints.every(gate => Number.isFinite(gate?.x) && opening(gate.window))))
}

function recorded(run: Run) {
  const frames = run?.tape?.frames
  if (!Array.isArray(frames) || !frames.length || frames.length > longestFrames || !course(run.tape) ||
      typeof run.finished !== 'boolean' || typeof run.checkpoint !== 'boolean' ||
      !between(run.progress, 0, 1) || !between(run.hp, 0, 100) || !between(run.ms, 1, longestMs) ||
      frames[0]?.t !== 0 || frames.at(-1)?.t !== run.ms || frames.at(-1)?.hp !== run.hp) return false
  return frames.every((frame, i) => frame && Number.isInteger(frame.t) && (!i || frame.t > frames[i - 1]?.t) &&
    [frame.x, frame.y, frame.a].every(Number.isFinite) && between(frame.hp, 0, 100) &&
    tuple(frame.memory, memoryCells, -1, 1) && tuple(frame.choices ?? [], 4, 0, 1) && tuple(frame.jets ?? [], 4, 0, 1) &&
    Array.isArray(frame.rays) && frame.rays.length === 22 && frame.rays.every(point))
}

/** One pilot's recorded flight, and her results in the eight test caves. */
export function validFlown(run: Run, results: Stats) {
  return stats(results) && recorded(run)
}

// A damaged or absent replay does not prevent reading the winning pilot's weights.
export function validComparison(pair: Comparison) {
  return Number.isInteger(pair.seed) && between(pair.seed, 0, 0xffff_ffff) &&
    validFlown(pair.early, pair.earlyStats) && validFlown(pair.latest, pair.latestStats)
}
