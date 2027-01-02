// What the page shows, from the player's own save or from Sample Pip. The sample's script
// runs this file in Node, so import only types here.
import type { Champion } from '../brain-data/champion'
import type { Replay } from '../brain-data/replay'
import type { Run, Sample, Snapshot, Tape } from '../types'

export type Point = [x: number, y: number]

export interface Cave {
  length: number
  height: number
  roof: Point[]
  floor: Point[]
  /** Checkpoints in order, then the finish. No window means the full height. */
  gates: { x: number, window?: Point }[]
}

export interface Flight {
  cave: Cave
  /** One pose every 1/15 of a second, and the last one. */
  path: [ms: number, x: number, y: number][]
  finished: boolean
  progress: number
  hp: number
  ms: number
  /** The gate that she flew past without going through it. The game counts no distance after it. */
  missed?: number
}

export interface Crowd {
  generation: number
  cave: Cave
  tracks: { path: Point[], finished: boolean }[]
}

export interface Lesson {
  generation: number
  generations: number
  /** Whether the bot trained in another level before this one. */
  later: boolean
  population: number
  /** All 6,614 numbers of today's champion. */
  weights: ArrayLike<number>
  flight: Flight
  /** Finishes in the eight test caves. */
  tests: number
  /** What today's champion sensed at each of its decisions, 30 per second. */
  inputs: number[][]
  /** The bot's very first champion, or the one of the last level if the save has no other. Generation 1 of a new bot has none. */
  earlier?: { kind: 'first' | 'previous', weights: ArrayLike<number>, flight: Flight, tests: number }
  first?: Crowd
  current: Crowd
  /** Training flights that reached the finish, by generation of this level. */
  rounds: { generation: number, finished: number }[]
  /** Finishes of the champion in the final exam. An older save, or a level that stopped before the end, has none. */
  exam?: { finishes: number, caves: number }
}

export const testCaves = 8
/** Every pilot flies three training caves in a generation. */
export const trainingCaves = 3

function cave(course: Tape | Sample): Cave {
  if ('level' in course) throw new Error('This page draws one screen after another, not rooms')
  const gates = course.checkpoints ?? [{ x: course.gate, window: course.gateWindow }]
  return {
    length: course.length, height: course.height,
    roof: course.roof as Point[], floor: course.floor as Point[],
    gates: [...gates, { x: course.finish, window: course.finishWindow }],
  }
}

function flight({ tape, finished, progress, hp, ms, checkpoint, passedCheckpoints }: Run): Flight {
  const course = cave(tape)
  // A single room has one checkpoint and no count.
  const next = passedCheckpoints ?? (checkpoint ? course.gates.length - 1 : 0)
  const missed = !finished && tape.frames.some(({ x }) => x > course.gates[next]!.x)
  return {
    cave: course, path: tape.frames.map(({ t, x, y }) => [t, x, y]), finished, progress, hp, ms, ...(missed ? { missed: next } : {}),
  }
}

function crowd(sample: Sample): Crowd {
  // A flight ends at the finish, at zero HP or when the time is up. A single room gives ten seconds.
  const limit = ('level' in sample ? sample.level.timeLimitMs : sample.timeLimitMs) ?? 10_000
  return {
    generation: sample.generation, cave: cave(sample),
    tracks: sample.tracks.map((track, i) => {
      const [ms, , , , hp] = track.at(-1)!
      return { path: track.map(([, x, y]) => [x!, y!]), finished: hp! > 0 && ms! < (sample.trackDeadlinesMs?.[i] ?? limit) }
    }),
  }
}

export function makeLesson(champion: Champion, replay: Replay, history: Snapshot[]): Lesson {
  const { comparison, inputs, first, firstChampion, current } = replay
  const { generation, generations, continued, population, weights, reference } = champion
  const tests = (completion: number) => Math.round(completion * testCaves)
  const earlier = champion.first && firstChampion
    ? { kind: 'first' as const, weights: champion.first.weights, ...firstChampion }
    : reference && { ...reference, run: comparison.early, stats: comparison.earlyStats }
  const exam = history.at(-1)?.exam
  return {
    generation, generations, later: continued, population, weights, inputs,
    flight: flight(comparison.latest), tests: tests(comparison.latestStats.completion),
    earlier: earlier && {
      kind: earlier.kind, weights: earlier.weights, flight: flight(earlier.run), tests: tests(earlier.stats.completion),
    },
    first: first && crowd(first), current: crowd(current),
    rounds: history.filter(({ summary }) => summary).map(({ generation, summary }) => ({
      generation, finished: Math.round(summary!.completion * population * trainingCaves),
    })),
    ...(exam?.finishes !== undefined && { exam: { finishes: exam.finishes, caves: exam.caves } }),
  }
}
