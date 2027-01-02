import { validLevelView } from '../rooms'
import type { Comparison, Geometry, Run, Stats } from '../types'
import { memoryCells } from './shape'

/** The start, then 15 frames a second. */
const framesIn = (ms: number) => ms / 1000 * 15 + 1

/** The time limit of the longest course made of screens, which has six. */
export const longestMs = 54_000
export const longestFrames = framesIn(longestMs)

function between(n: number, min: number, max: number) {
  return Number.isFinite(n) && n >= min && n <= max
}

/** The longest flight in a cave. Only a cave made of rooms brings its own time limit. */
function limit(cave: Geometry) {
  return 'level' in cave ? cave.level.timeLimitMs : longestMs
}

function stats(value: Stats, maxMs: number) {
  return value?.trials === 8 && between(value.completion, 0, 1) && between(value.progress, 0, 1) &&
    between(value.meanHp, 0, 100) &&
    (value.completion ? value.medianMs !== null && between(value.medianMs, 1, maxMs) : value.medianMs === null)
}

function tuple(values: number[], length: number, min: number, max: number) {
  return Array.isArray(values) && values.length === length && values.every(v => between(v, min, max))
}

function point(pair: number[]) {
  return Array.isArray(pair) && pair.length === 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1])
}

// Check the recorded data shape only. The game owns course geometry and scoring.
export function validGeometry(cave: Geometry) {
  if ('level' in cave) return validLevelView(cave.level)
  const opening = (pair?: number[]) => pair === undefined || point(pair)
  return [cave.length, cave.height, cave.gate, cave.finish].every(Number.isFinite) &&
    [cave.roof, cave.floor].every(edge => Array.isArray(edge) && edge.length >= 2 && edge.every(point)) &&
    opening(cave.gateWindow) && opening(cave.finishWindow) &&
    (cave.checkpoints === undefined || (Array.isArray(cave.checkpoints) &&
      cave.checkpoints.every(gate => Number.isFinite(gate?.x) && opening(gate.window))))
}

function recorded(run: Run) {
  const frames = run?.tape?.frames
  if (!Array.isArray(frames) || !frames.length || !validGeometry(run.tape)) return false
  const maxMs = limit(run.tape)
  if (frames.length > framesIn(maxMs) ||
      typeof run.finished !== 'boolean' || typeof run.checkpoint !== 'boolean' ||
      !between(run.progress, 0, 1) || !between(run.hp, 0, 100) || !between(run.ms, 1, maxMs) ||
      frames[0]?.t !== 0 || frames.at(-1)?.t !== run.ms || frames.at(-1)?.hp !== run.hp) return false
  return frames.every((frame, i) => frame && Number.isInteger(frame.t) && (!i || frame.t > frames[i - 1]?.t) &&
    [frame.x, frame.y, frame.a].every(Number.isFinite) && between(frame.hp, 0, 100) &&
    tuple(frame.memory, memoryCells, -1, 1) && tuple(frame.choices ?? [], 2, -1, 1) && tuple(frame.jets ?? [], 4, 0, 1) &&
    (frame.clearance === undefined || tuple(frame.clearance, 22, 0, 1)) &&
    Array.isArray(frame.rays) && frame.rays.length === 22 && frame.rays.every(point))
}

/** One pilot's recorded flight, and her results in the eight test caves. */
export function validFlown(run: Run, results: Stats) {
  if (!recorded(run)) return false
  // Other caves can draw longer rooms than the one in the replay.
  return stats(results, 'level' in run.tape ? run.tape.level.rooms.length * 18000 : longestMs)
}

// A damaged or absent replay does not prevent reading the winning pilot's weights.
export function validComparison(pair: Comparison) {
  return Number.isInteger(pair.seed) && between(pair.seed, 0, 0xffff_ffff) &&
    validFlown(pair.early, pair.earlyStats) && validFlown(pair.latest, pair.latestStats)
}
