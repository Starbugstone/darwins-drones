import type { Snapshot, Stats, Summary } from '../types'

type Flights = { population: number, trials: number, finished: number }
type Score = { generation: number, summary: Summary, flights?: Flights }

export function results(stats: Stats) {
  if (!stats.trials) return
  const finished = Math.round(stats.completion * stats.trials)
  return {
    ...stats,
    finished,
    failed: stats.trials - finished,
    medianMs: finished ? stats.medianMs : null,
  }
}

// Summary.completion averages each pilot's three equally weighted flights.
function trainingFlights({ summary, population }: Snapshot): Flights | undefined {
  if (!summary || !population) return
  const trials = population * 3
  return { population, trials, finished: Math.round(summary.completion * trials) }
}

export function startingFlights(history: Snapshot[], current?: Snapshot) {
  const first = history.find(s => s.generation === 1 && s.summary)
    ?? (current?.generation === 1 ? current : undefined)
  return first && trainingFlights(first)
}

export function latestValidation(history: Snapshot[], current?: Snapshot) {
  // Saved history retains validation even though it drops all replay tapes.
  let batch = current?.validation ? current : undefined
  for (const sample of history) {
    if (sample.validation && sample.generation > (batch?.generation ?? 0)) batch = sample
  }
  if (!batch?.validation) return
  const { generation, validation } = batch
  const first = validation.champions.find(c => c.generation === 1)
  const last = validation.champions.find(c => c.generation === generation)
  if (!first || !last) return
  const initial = results(validation.initial)
  const early = results(first.stats)
  const latest = results(last.stats)
  if (initial && early && latest) return { generation, initial, early, latest }
}

// Training can advance without recording another comparison. Only the replay
// counter identifies the champion in the cached pair.
export function replayInfo(completed?: number, recorded?: number, earlierReplay = false) {
  const generation = recorded || undefined
  const earlier = earlierReplay || (generation !== undefined && completed !== undefined && generation < completed)
  return { generation, earlier, current: !earlier && generation !== undefined && generation === completed }
}

// A worker can report the same completed generation during the next evaluation.
export function completedScores(history: Snapshot[], current?: Snapshot): Score[] {
  const scores = new Map<number, Score>()
  for (const sample of [...history, current]) {
    if (!sample?.summary || sample.generation <= 0) continue
    const { generation, summary } = sample
    scores.set(generation, { generation, summary, flights: trainingFlights(sample) })
  }
  return Array.from(scores.values()).sort((a, b) => a.generation - b.generation)
}

export function scoreChart(scores: Score[]) {
  const first = scores[0]
  const last = scores.at(-1)
  if (!first || !last) return

  let low = first.summary.median
  let high = first.summary.best
  for (const { summary } of scores) {
    low = Math.min(low, summary.median, summary.best)
    high = Math.max(high, summary.median, summary.best)
  }
  const middle = (low + high) / 2
  const span = Math.max(1, high - low)
  const generations = last.generation - first.generation
  const series = (key: 'best' | 'median') => scores.map(({ generation, summary }) => ({
    x: generations ? 100 * (generation - first.generation) / generations : 50,
    y: 50 - 100 * (summary[key] - middle) / span,
  }))
  return {
    first: first.generation,
    last: last.generation,
    ticks: [middle + span / 2, middle, middle - span / 2],
    best: series('best'),
    median: series('median'),
  }
}

// Hold each measured state until the next sample, including after a shorter flight ends.
export function frameAt<T extends { t: number }>(frames: readonly T[], timeMs: number): T | undefined {
  let lo = 0
  let hi = frames.length
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (frames[mid]!.t <= timeMs) lo = mid + 1
    else hi = mid
  }
  return frames[lo - 1]
}

// The power each jet was asked for, in the engine's order. Even at time zero, only
// show an idle jet if the frame actually recorded it. A pair of choices comes from
// before the four jets and names other pushes.
export function replayReadings(
  frame: { choices?: readonly number[], hp?: number } | undefined,
  fmt: ReturnType<typeof formats>,
) {
  function reading(value: number | undefined, max: number, format: (n: number) => string) {
    if (value === undefined || !Number.isFinite(value) || value < 0 || value > max) return
    return { display: format(value), ratio: value / max }
  }
  const [up, down, left, right] = frame?.choices?.length === 4 ? frame.choices : []
  return {
    up: reading(up, 1, fmt.percent),
    down: reading(down, 1, fmt.percent),
    left: reading(left, 1, fmt.percent),
    right: reading(right, 1, fmt.percent),
    health: reading(frame?.hp, 100, fmt.points),
  }
}

// Rounding must never turn one finish into none, or one failure into a full score.
export function share(lang: 'en' | 'fr', digits = 1) {
  const { format } = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: digits })
  const step = 10 ** -(digits + 2)
  const gap = lang === 'fr' ? '\u00a0' : ''
  return (value: number) => {
    const text = format(value)
    if (value > 0 && text === format(0)) return '<' + gap + format(step)
    if (value < 1 && text === format(1)) return '>' + gap + format(1 - step)
    return text
  }
}

export function formats(lang: 'en' | 'fr') {
  const number = (options: Intl.NumberFormatOptions) => new Intl.NumberFormat(lang, options).format
  const seconds = number({ minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return {
    percent: number({ style: 'percent', maximumFractionDigits: 1 }),
    share: share(lang),
    points: number({ maximumFractionDigits: 2 }),
    signed: number({ signDisplay: 'exceptZero', maximumFractionDigits: 2 }),
    time: (ms: number | null) => ms === null ? '—' : seconds(ms / 1000) + ' s',
  }
}
