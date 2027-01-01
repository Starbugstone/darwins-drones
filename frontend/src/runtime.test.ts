import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { startTraining, type TrainingMemory } from './runtime'
import { defaultConfig } from './types'
import type { Config, Sample, Snapshot, Tape, TrainingReply, TrainingRequest, Validation } from './types'

// Drive both sides of the real protocol. Tests decide when the worker receives
// each request so pause, cancellation and late delivery need no wall-clock waits.
let client: Worker
const requests: TrainingRequest[] = []
const terminate = vi.fn()
const init = vi.fn()
const inspectChampion = vi.fn<(bytes: Uint8Array) => string>()
const measureChanges = vi.fn<(bytes: Uint8Array) => string>()
const create = vi.fn()
const resume = vi.fn<(bytes: Uint8Array) => void>()
const continueOn = vi.fn()
const advance = vi.fn<(count: number) => string>()
const setVisible = vi.fn()
const enableLeadEvents = vi.fn()
const checkpoint = vi.fn<() => Uint8Array>()
const free = vi.fn()
const practice = { advance, setVisible, enableLeadEvents, checkpoint, free }
const onCheckpoint = vi.fn<TrainingMemory['onCheckpoint']>()
const onSnapshot = vi.fn<(snapshot: Snapshot) => void>()
const onError = vi.fn()

function cloneMessage<T>(data: T, options?: StructuredSerializeOptions | Transferable[]) {
  return structuredClone(data, Array.isArray(options) ? { transfer: options } : options)
}

vi.mock('./training.worker.ts?worker&inline', () => ({
  default: class {
    constructor() { client = this as unknown as Worker }
    postMessage(request: TrainingRequest, options?: StructuredSerializeOptions | Transferable[]) {
      requests.push(cloneMessage(request, options))
    }
    terminate = terminate
  },
}))

vi.mock('../generated/dd_web_bg.wasm?url&inline', () => ({
  default: 'data:application/wasm;base64,AGFzbQ==',
}))

vi.mock('../generated/dd_web.js', () => ({
  initSync: (options: unknown) => init(options),
  inspectChampion: (bytes: Uint8Array) => inspectChampion(bytes),
  measureChanges: (bytes: Uint8Array) => measureChanges(bytes),
  Practice: class {
    constructor(configJson: string, seed: number) {
      create(configJson, seed)
      return practice
    }
    static resume(bytes: Uint8Array) {
      resume(bytes)
      return practice
    }
    static continueOn(bytes: Uint8Array, configJson: string, seed: number) {
      continueOn(bytes, configJson, seed)
      return practice
    }
  },
}))

beforeEach(async () => {
  vi.resetAllMocks()
  vi.resetModules()
  requests.length = 0
  vi.stubGlobal('self', {
    postMessage(reply: TrainingReply, options?: StructuredSerializeOptions | Transferable[]) {
      const data = cloneMessage(reply, options)
      client.onmessage?.(new MessageEvent('message', { data }))
    },
    close: vi.fn(),
  })
  await import('./training.worker')
  vi.useFakeTimers()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const config: Config = {
  ...defaultConfig(), style: 'random', population: 17, generations: 2,
  route: { version: 4, seed: 39, screens: 2 },
}
const partial: Snapshot = { generation: 0, evaluated: 8, population: 17, done: false }
const boundary: Snapshot = {
  ...partial, generation: 1, evaluated: 0,
  summary: { best: 7, median: -3, completion: 0, progress: 0.3, meanHp: 24, terms: { time: -4 } },
}
const course = { length: 10, height: 8, gate: 5, finish: 9, roof: [[0, 8], [10, 8]], floor: [[0, 0], [10, 0]] }
const tape: Tape = {
  ...course,
  gateWindow: [1, 3.5],
  finishWindow: [4, 7],
  floor: [[0, 0], [6, 0], [7, 2], [8, 0], [10, 0]],
  hazards: [{ kind: 'magma', side: 'floor', start: 6, tip: 7, end: 8 }],
  frames: [],
}
const run = { finished: false, checkpoint: false, progress: 0.1, hp: 0, ms: 100, tape }
const testStats = { trials: 8, completion: 0, progress: 0.1, meanHp: 0, medianMs: null }
const comparison = { seed: 33, early: run, latest: run, earlyStats: testStats, latestStats: testStats }
const final: Snapshot = { ...boundary, generation: 2, done: true, comparison }

function deliver(result?: Snapshot) {
  const request = requests.shift()
  expect(request).toBeDefined()
  if (result) advance.mockReturnValueOnce(JSON.stringify(result))
  self.onmessage?.(new MessageEvent('message', { data: request }))
}

function advanceToLastBatch(generation = 0) {
  deliver({ ...partial, generation })
  vi.advanceTimersByTime(16)
  deliver({ ...partial, generation, evaluated: 16 })
  vi.advanceTimersByTime(16)
}

it('defaults to an independent two-screen chamber with a fresh nonzero plan seed', () => {
  const seeds = [0, 0xffff_ffff]
  vi.stubGlobal('crypto', { getRandomValues: (array: Uint32Array) => array.fill(seeds.shift()!) })
  const first = defaultConfig()
  expect(first.route).toEqual({ version: 4, seed: 1, screens: 2 })
  first.route!.screens = 6
  first.weights.finish = 1
  expect(defaultConfig()).toEqual({
    population: 256, generations: 10, visible: 12, style: 'chamber', preset: 'balanced',
    route: { version: 4, seed: 0xffff_ffff, screens: 2 },
    cards: ['far', null],
    weights: { finish: 0, progress: .3, checkpoint: 0, health: 0, time: 0, damage: 0, spin: 0, loss: 0 },
  })
})

it.each(['starter', 'breeze', 'chamber', 'gentle', 'random'] as const)(
  'passes the selected %s course to the worker without custom sections',
  style => {
    const plan = { ...defaultConfig(), style }
    const session = startTraining(plan, 47, onSnapshot, onError)
    deliver({ ...partial, population: plan.population })
    expect(create).toHaveBeenCalledExactlyOnceWith(JSON.stringify({ ...plan, cards: undefined }), 47)
    session.stop()
  },
)

it('gives the engine the extra rewards but not the cards that they came from', () => {
  const plan: Config = { ...defaultConfig(), extras: { near: 1, up: -.4 } }
  const session = startTraining({ ...plan, cards: ['distance', null, 'rest'] }, 47, onSnapshot, onError)
  deliver({ ...partial, population: plan.population })
  expect(create).toHaveBeenCalledOnce()
  expect(JSON.parse(create.mock.calls[0]![0])).toEqual({ ...plan, cards: undefined })
  session.stop()
})

it('preserves ordered vertical sections and independent hazard choices in the worker plan', () => {
  const plan: Config = {
    ...config,
    style: 'custom',
    route: { version: 4, seed: 11, screens: 5, picks: [3, 0, 4, 1, 2] },
    sections: [
      { shape: 'chimney', difficulty: 'hard', hazard: 'ice' },
      { shape: 'drop', difficulty: 'medium', hazard: 'magma' },
      { shape: 'arch', difficulty: 'easy', hazard: 'thorns' },
      { shape: 'slalom', difficulty: 'random', hazard: 'random' },
      { shape: 'straight', difficulty: 'easy' },
    ],
  }
  const session = startTraining(plan, 47, onSnapshot, onError)
  deliver(partial)
  expect(create).toHaveBeenCalledExactlyOnceWith(JSON.stringify({ ...plan, cards: undefined }), 47)
  session.stop()
})

it('updates the same practice while paused without evaluating more candidates', () => {
  const session = startTraining(config, 47, onSnapshot, onError)
  deliver(partial)
  session.pause()
  session.setVisible(0)
  session.setVisible(0)
  session.setVisible(100)
  expect(requests).toEqual([{ visible: 0 }, { visible: config.population }])
  deliver()
  deliver()
  vi.advanceTimersByTime(200)
  expect(requests).toHaveLength(0)
  expect(create).toHaveBeenCalledOnce()
  expect(advance).toHaveBeenCalledOnce()
  expect(setVisible.mock.calls).toEqual([[0], [config.population]])
  session.resume()
  expect(requests).toEqual(['advance'])
  session.stop()
  session.setVisible(1)
  expect(requests).toEqual(['advance'])
})

it('delivers the original group with its summary, checkpoint and full-height comparison after a visibility change', () => {
  const starter = {
    length: 192, height: 44, screenWidth: 64, timeLimitMs: 18000,
    gate: 64, checkpoints: [{ x: 64 }, { x: 128 }], finish: 187,
    floor: Array.from({ length: 49 }, (_, i) => [4 * i, 0]),
    roof: Array.from({ length: 49 }, (_, i) => [4 * i, 44]),
  }
  const slots = [0, 8, 16]
  const sample: Sample = {
    ...starter, generation: 1,
    tracks: slots.map(slot => [[0, 2, 1, 0, 100], [100, 2 + slot, 1, 0, 0]]),
    leadEvents: [{ t: 100, kind: 'impact' }, { t: 100, kind: 'loss' }],
    pilots: slots.map(slot => ({ slot, origin: 'fresh' as const })),
  }
  const starterRun = { ...run, tape: { ...starter, frames: [] } }
  const latest = { ...starterRun, tape: { ...starterRun.tape, leadEvents: sample.leadEvents } }
  const replay = { ...boundary, sample, done: true, comparison: { ...comparison, early: starterRun, latest } }
  const session = startTraining({
    ...config, style: 'starter', generations: 1, visible: 3, route: { version: 4, seed: 39, screens: 3 },
  }, 47, onSnapshot, onError, { onCheckpoint })
  deliver(partial)
  session.setVisible(2)
  deliver()
  expect(setVisible).toHaveBeenCalledWith(2)
  vi.advanceTimersByTime(16)
  deliver({ ...partial, evaluated: 16 })
  vi.advanceTimersByTime(16)
  checkpoint.mockReturnValueOnce(Uint8Array.of(17))
  deliver(replay)
  expect(enableLeadEvents).toHaveBeenCalledOnce()
  expect(enableLeadEvents).toHaveBeenCalledBefore(advance)
  expect(onCheckpoint).toHaveBeenCalledExactlyOnceWith(Uint8Array.of(17), replay)
  expect(onSnapshot.mock.calls).toStrictEqual([[partial], [replay]])
  expect(onError).not.toHaveBeenCalled()
  session.stop()
})

it('keeps each course’s gate windows and hazard outlines with its training tracks or replay', () => {
  const sample: Sample = {
    ...course,
    gateWindow: [4, 6.5],
    finishWindow: [1.5, 4],
    roof: [[0, 8], [2, 8], [3, 6], [4, 8], [10, 8]],
    hazards: [{ kind: 'ice', side: 'roof', start: 2, tip: 3, end: 4 }],
    generation: 1,
    tracks: [[[0, 2, 1, 0, 100]], [[0, 3, 1, 0, 90]]],
  }
  const session = startTraining({ ...config, visible: 2 }, 47, onSnapshot, onError)
  const preview = { ...partial, evaluated: 16, sample }
  const replay = { ...partial, evaluated: config.population, generation: 1, comparison }
  const next = { ...partial, generation: 1 }
  deliver(partial)
  vi.advanceTimersByTime(16)
  deliver(preview)
  vi.advanceTimersByTime(16)
  deliver(replay)
  vi.advanceTimersByTime(100)
  deliver(next)
  expect(onSnapshot.mock.calls).toEqual([[partial], [preview], [replay], [next]])
  session.stop()
})

it.each([0, 1, 12])('preserves bounded work and summaries with %i visible pilots', visible => {
  const plan = { ...config, visible }
  startTraining(new Proxy(plan, {}), 47, onSnapshot, onError)
  expect(requests).toEqual([{ configJson: JSON.stringify({ ...plan, cards: undefined }), seed: 47 }])
  for (const result of [
    partial, { ...partial, evaluated: 16 }, boundary,
    { ...partial, generation: 1 }, { ...partial, generation: 1, evaluated: 16 }, final,
  ]) {
    deliver(result)
    if (visible) {
      vi.advanceTimersByTime(15)
      expect(requests).toHaveLength(0)
      vi.advanceTimersByTime(1)
    }
    expect(requests).toEqual(result.done ? [] : ['advance'])
  }
  expect(init).toHaveBeenCalledWith({ module: new Uint8Array([0, 97, 115, 109]) })
  expect(create).toHaveBeenCalledExactlyOnceWith(JSON.stringify({ ...plan, cards: undefined }), 47)
  expect(advance.mock.calls).toEqual([[8], [8], [1], [8], [8], [1]])
  expect(onSnapshot.mock.calls).toEqual([[partial], [boundary], [final]])
  expect(checkpoint).not.toHaveBeenCalled()
  expect(onError).not.toHaveBeenCalled()
  expect(requests).toHaveLength(0)
  expect(free).toHaveBeenCalledOnce()
  expect(terminate).toHaveBeenCalledOnce()
})

it.each(['performance', 'maximum'] as const)('switches to %s without leaving a stale timer', pace => {
  const plan = { ...config, visible: pace === 'maximum' ? 0 : 12 }
  const session = startTraining(plan, 47, onSnapshot, onError)
  session.setPace?.('eco')
  deliver(partial)
  vi.advanceTimersByTime(20)
  expect(requests).toHaveLength(0)
  session.setPace?.(pace)
  expect(requests).toEqual(['advance'])
  deliver({ ...partial, evaluated: 16 })
  expect(requests).toEqual(['advance'])
  vi.advanceTimersByTime(100)
  expect(requests).toEqual(['advance'])
  expect(create).toHaveBeenCalledExactlyOnceWith(JSON.stringify({ ...plan, cards: undefined }), 47)
  expect(setVisible).not.toHaveBeenCalled()
  session.stop()
})

it('accounts for elapsed wait and never duplicates work when visibility and pace change', () => {
  const session = startTraining(config, 47, onSnapshot, onError)
  deliver(partial)
  vi.advanceTimersByTime(5)
  session.setPace?.('eco')
  session.setVisible(0)
  expect(requests).toEqual([{ visible: 0 }])
  deliver()
  vi.advanceTimersByTime(42)
  expect(requests).toHaveLength(0)
  vi.advanceTimersByTime(1)
  expect(requests).toEqual(['advance'])
  session.setPace?.('balanced')
  session.setVisible(1)
  expect(requests).toEqual(['advance', { visible: 1 }])
  deliver({ ...partial, evaluated: 16 })
  deliver()
  vi.advanceTimersByTime(8)
  expect(requests).toHaveLength(0)
  session.setVisible(0)
  expect(requests).toEqual([{ visible: 0 }, 'advance'])
  deliver()
  session.stop()
  session.setVisible(12)
  session.setPace?.('performance')
  vi.runAllTimers()
  expect(requests).toEqual(['advance'])
  expect(advance.mock.calls).toEqual([[8], [8]])
  expect(terminate).toHaveBeenCalledOnce()
})

it('holds the complete validation reply when a resumed bot pauses inside its checkpoint callback', () => {
  const stats = { trials: 3, completion: 0, progress: 0.5, meanHp: 43, medianMs: null }
  const validation: Validation = {
    seeds: [141, 142, 143],
    initial: { ...stats, trials: 51 },
    champions: [{ generation: 1, stats }, { generation: 10, stats }],
  }
  const report: Snapshot = { ...boundary, generation: 10, comparison, validation }
  const bytes = new Uint8Array([9, 0, 255])
  const session = startTraining({ ...config, generations: 11, visible: 0 }, 47, onSnapshot, onError, {
    from: { mode: 'resume', generation: 9, bytes }, onCheckpoint,
  })
  onCheckpoint.mockImplementationOnce(() => session.pause())
  checkpoint.mockReturnValueOnce(new Uint8Array([10, 0, 255]))
  advanceToLastBatch(9)
  expect(enableLeadEvents).toHaveBeenCalledBefore(advance)
  deliver(report)
  expect(onCheckpoint).toHaveBeenCalledExactlyOnceWith(new Uint8Array([10, 0, 255]), report)
  expect(onSnapshot).toHaveBeenCalledExactlyOnceWith({ ...partial, generation: 9 })
  session.setVisible(12)
  session.setPace?.('performance')
  expect(requests).toEqual([{ visible: 12 }])
  deliver()
  vi.advanceTimersByTime(100)
  expect(requests).toHaveLength(0)
  session.resume()
  session.resume()
  expect(onSnapshot).toHaveBeenLastCalledWith(report)
  expect(onCheckpoint).toHaveBeenCalledOnce()
  expect(requests).toEqual(['advance'])
  expect(bytes).toEqual(new Uint8Array([9, 0, 255]))
  expect(onError).not.toHaveBeenCalled()
  session.stop()
})

it('stops inside a save without publishing a stale summary or advancing a hidden session', () => {
  const session = startTraining({ ...config, visible: 0 }, 47, onSnapshot, onError, { onCheckpoint })
  onCheckpoint.mockImplementationOnce(() => session.stop())
  checkpoint.mockReturnValueOnce(new Uint8Array([8]))
  advanceToLastBatch()
  deliver(boundary)
  session.resume()
  vi.runAllTimers()
  expect(onCheckpoint).toHaveBeenCalledOnce()
  expect(onSnapshot).toHaveBeenCalledExactlyOnceWith(partial)
  expect(requests).toHaveLength(0)
  expect(terminate).toHaveBeenCalledOnce()
})

it('transfers each private checkpoint before its matching summary, including a paused final reply', () => {
  const first = new Uint8Array([5, 6])
  const last = new Uint8Array([7, 8])
  checkpoint.mockReturnValueOnce(first).mockReturnValueOnce(last)
  const session = startTraining(config, 47, onSnapshot, onError, { onCheckpoint })
  advanceToLastBatch()
  expect(checkpoint).not.toHaveBeenCalled()
  deliver(boundary)
  expect(first.byteLength).toBe(0)
  vi.advanceTimersByTime(16)
  advanceToLastBatch(1)
  session.pause()
  deliver(final)
  expect(last.byteLength).toBe(0)
  expect(onCheckpoint).toHaveBeenCalledOnce()
  expect(onSnapshot).toHaveBeenLastCalledWith(boundary)
  session.resume()
  session.resume()
  expect(onCheckpoint.mock.calls).toEqual([
    [new Uint8Array([5, 6]), boundary],
    [new Uint8Array([7, 8]), final],
  ])
  expect(onSnapshot.mock.calls).toEqual([[partial], [boundary], [final]])
  for (const [index, [, snapshot]] of onCheckpoint.mock.calls.entries()) {
    const shown = onSnapshot.mock.invocationCallOrder[index + 1]!
    expect(snapshot).toBe(onSnapshot.mock.calls[index + 1]?.[0])
    expect(onCheckpoint.mock.invocationCallOrder[index]).toBeLessThan(shown)
  }
  expect(onError).not.toHaveBeenCalled()
  expect(free).toHaveBeenCalledOnce()
  expect(terminate).toHaveBeenCalledOnce()
})

it('flies the final exam one pilot at a time after the last generation, and saves its end', () => {
  checkpoint.mockImplementation(() => new Uint8Array([checkpoint.mock.calls.length]))
  const exam = { pilots: 3, caves: 16, flown: 0 }
  const closing: Snapshot = { ...final, exam }
  const step = (flown: number): Snapshot => ({ ...partial, generation: 2, evaluated: 0, done: true, exam: { ...exam, flown } })
  const result: Snapshot = { ...step(3), comparison: { ...comparison, seed: 34 }, exam: { ...exam, flown: 3, finishes: 13 } }
  const session = startTraining(config, 47, onSnapshot, onError, { onCheckpoint })
  advanceToLastBatch()
  deliver(boundary)
  vi.advanceTimersByTime(16)
  advanceToLastBatch(1)
  deliver(closing)
  for (const flown of [1, 2]) {
    expect(free).not.toHaveBeenCalled()
    vi.advanceTimersByTime(16)
    deliver(step(flown))
  }
  // A pause holds the last reply back, with its save.
  vi.advanceTimersByTime(16)
  session.pause()
  deliver(result)
  expect(onCheckpoint).toHaveBeenCalledTimes(2)
  expect(onSnapshot).toHaveBeenLastCalledWith(step(2))
  session.resume()
  expect(onCheckpoint.mock.calls).toEqual([
    [new Uint8Array([1]), boundary], [new Uint8Array([2]), closing], [new Uint8Array([3]), result],
  ])
  expect(onSnapshot.mock.calls.slice(-4)).toEqual([[closing], [step(1)], [step(2)], [result]])
  vi.runAllTimers()
  expect(requests).toHaveLength(0)
  expect(onError).not.toHaveBeenCalled()
  expect(free).toHaveBeenCalledOnce()
  expect(terminate).toHaveBeenCalledOnce()
})

it.each([
  ['stalls', { flown: 0 }], ['skips a pilot', { flown: 2 }], ['stops reporting', undefined],
])('reports an exam that %s', (_, next) => {
  const exam = { pilots: 3, caves: 16, flown: 0 }
  startTraining({ ...config, generations: 1 }, 47, onSnapshot, onError)
  advanceToLastBatch()
  deliver({ ...final, generation: 1, exam })
  vi.advanceTimersByTime(16)
  deliver({ ...partial, generation: 1, evaluated: 0, done: true, exam: next && { ...exam, ...next } })
  vi.runAllTimers()
  expect(onError).toHaveBeenCalledExactlyOnceWith('Invalid training progress')
  expect(requests).toHaveLength(0)
  expect(free).toHaveBeenCalledOnce()
})

it('only accepts a single-room config for an exact resume', () => {
  const { route: _, ...legacy } = config
  for (const from of [undefined, { mode: 'continue' as const, generation: 0, bytes: Uint8Array.of(9) }]) {
    startTraining(legacy, 47, onSnapshot, onError, { from, onCheckpoint })
    deliver()
    expect(onError).toHaveBeenLastCalledWith('A new level requires a route')
  }
  expect(onError).toHaveBeenCalledTimes(2)
  expect(init).not.toHaveBeenCalled()
})

it('resumes a single-room save from a copy at the saved generation with live visibility applied before advancing', () => {
  const bytes = new Uint8Array([39, 2])
  const { route: _, ...legacy } = config
  const session = startTraining({ ...legacy, generations: 5, visible: 0 }, 47, onSnapshot, onError, {
    from: { mode: 'resume', bytes, generation: 3 }, onCheckpoint,
  })
  const update = { ...partial, generation: 3 }
  deliver(update)
  expect(resume).toHaveBeenCalledExactlyOnceWith(bytes)
  expect(enableLeadEvents).toHaveBeenCalledBefore(advance)
  expect(resume.mock.calls[0]?.[0].buffer).not.toBe(bytes.buffer)
  expect(setVisible).toHaveBeenCalledExactlyOnceWith(0)
  expect(setVisible).toHaveBeenCalledBefore(advance)
  expect(create).not.toHaveBeenCalled()
  expect(continueOn).not.toHaveBeenCalled()
  expect(onSnapshot).toHaveBeenCalledExactlyOnceWith(update)
  session.stop()
  expect(bytes).toEqual(new Uint8Array([39, 2]))
})

it('continues a bot on the new plan at generation zero without consuming its previous save', () => {
  const bytes = new Uint8Array([11, 12])
  const plan = { ...config, style: 'gentle' as const, visible: 4 }
  const session = startTraining(plan, 81, onSnapshot, onError, {
    from: { mode: 'continue', bytes, generation: 9 }, onCheckpoint,
  })
  deliver(partial)
  expect(continueOn).toHaveBeenCalledExactlyOnceWith(bytes, JSON.stringify({ ...plan, cards: undefined }), 81)
  expect(enableLeadEvents).toHaveBeenCalledBefore(advance)
  expect(create).not.toHaveBeenCalled()
  expect(resume).not.toHaveBeenCalled()
  expect(onSnapshot).toHaveBeenCalledExactlyOnceWith(partial)
  session.stop()
  expect(bytes).toEqual(new Uint8Array([11, 12]))
})

it('leaves a rejected save intact and never silently replaces its population', () => {
  const bytes = new Uint8Array([10])
  resume.mockImplementationOnce(() => { throw new Error('Invalid save') })
  startTraining(config, 47, onSnapshot, onError, {
    from: { mode: 'resume', bytes, generation: 1 }, onCheckpoint,
  })
  deliver()
  expect(onError).toHaveBeenCalledExactlyOnceWith('Invalid save')
  expect(terminate).toHaveBeenCalledOnce()
  expect(create).not.toHaveBeenCalled()
  expect(advance).not.toHaveBeenCalled()
  expect(onCheckpoint).not.toHaveBeenCalled()
  expect(bytes).toEqual(new Uint8Array([10]))
})

it.each(['engine', 'storage'])('keeps summaries and retries after a checkpoint failure in %s', (side) => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const reject = () => { throw new Error('Private error details') }
  if (side === 'engine') checkpoint.mockImplementationOnce(reject)
  else onCheckpoint.mockImplementationOnce(reject)
  checkpoint.mockImplementation(() => new Uint8Array([42]))
  startTraining(config, 47, onSnapshot, onError, { onCheckpoint })
  advanceToLastBatch()
  deliver(boundary)
  expect(warn).toHaveBeenCalledOnce()
  expect(warn.mock.calls.flat().join(' ')).not.toContain('Private error details')
  expect(onSnapshot).toHaveBeenLastCalledWith(boundary)
  vi.advanceTimersByTime(16)
  advanceToLastBatch(1)
  deliver(final)
  expect(onCheckpoint).toHaveBeenLastCalledWith(new Uint8Array([42]), final)
  expect(onSnapshot).toHaveBeenLastCalledWith(final)
  expect(onError).not.toHaveBeenCalled()
  expect(terminate).toHaveBeenCalledOnce()
})

it('discards a paused checkpoint when the player switches bots', () => {
  checkpoint.mockReturnValueOnce(new Uint8Array([8]))
  const session = startTraining(config, 47, onSnapshot, onError, { onCheckpoint })
  advanceToLastBatch()
  session.pause()
  deliver(boundary)
  session.stop()
  session.resume()
  vi.runAllTimers()
  expect(onCheckpoint).not.toHaveBeenCalled()
  expect(onSnapshot).toHaveBeenCalledExactlyOnceWith(partial)
  expect(requests).toHaveLength(0)
})

it('holds a reply while paused and never queues a second batch on resume', () => {
  const session = startTraining(config, 47, onSnapshot, onError)
  session.pause()
  session.resume()
  session.pause()
  deliver(partial)
  vi.advanceTimersByTime(200)
  expect(onSnapshot).not.toHaveBeenCalled()
  expect(requests).toHaveLength(0)
  session.resume()
  session.resume()
  expect(onSnapshot).toHaveBeenCalledExactlyOnceWith(partial)
  session.pause()
  vi.advanceTimersByTime(200)
  expect(requests).toHaveLength(0)
  session.resume()
  session.resume()
  vi.advanceTimersByTime(16)
  expect(requests).toEqual(['advance'])
  deliver({ ...partial, evaluated: 16 })
  expect(onSnapshot).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(16)
  session.pause()
  deliver(boundary)
  expect(onSnapshot).toHaveBeenCalledTimes(2)
  session.resume()
  expect(onSnapshot).toHaveBeenLastCalledWith(boundary)
  session.stop()
  vi.runAllTimers()
  expect(requests).toHaveLength(0)
})

it('discards deferred and late messages on cancellation, even after resume', () => {
  const session = startTraining(config, 47, onSnapshot, onError)
  const late = client.onmessage?.bind(client)
  session.pause()
  deliver(partial)
  session.stop()
  session.stop()
  session.resume()
  late?.(new MessageEvent('message', { data: { snapshot: boundary } }))
  vi.runAllTimers()
  expect(terminate).toHaveBeenCalledOnce()
  expect(client.onmessage).toBeNull()
  expect(onSnapshot).not.toHaveBeenCalled()
  expect(onError).not.toHaveBeenCalled()
  expect(requests).toHaveLength(0)
})

it.each([[15, 1], [1025, 1], [16, 0], [16, 101], [16, 1.5]])(
  'rejects a budget of %i pilots and %s generations before allocating the engine',
  (population, generations) => {
    startTraining({ ...config, population, generations }, 47, onSnapshot, onError)
    deliver()
    expect(init).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledExactlyOnceWith('Invalid training budget')
    expect(terminate).toHaveBeenCalledOnce()
  },
)

it('stops if the engine ceases to make progress', () => {
  startTraining(config, 47, onSnapshot, onError)
  deliver(partial)
  vi.advanceTimersByTime(200)
  deliver(partial)
  vi.runAllTimers()
  expect(onSnapshot).toHaveBeenCalledOnce()
  expect(onError).toHaveBeenCalledExactlyOnceWith('Invalid training progress')
  expect(requests).toHaveLength(0)
  expect(free).toHaveBeenCalledOnce()
  expect(terminate).toHaveBeenCalledOnce()
})

it('releases the practice and reports an engine error once, even while paused', () => {
  advance.mockImplementationOnce(() => { throw new Error('Practice failed') })
  const session = startTraining(config, 47, onSnapshot, onError)
  session.pause()
  deliver()
  session.resume()
  expect(onSnapshot).not.toHaveBeenCalled()
  expect(onError).toHaveBeenCalledExactlyOnceWith('Practice failed')
  expect(free).toHaveBeenCalledOnce()
  expect(terminate).toHaveBeenCalledOnce()
})

it('reports startup failures without creating a practice or sending a result', () => {
  init.mockImplementationOnce(() => { throw new Error('Cannot compile Wasm') })
  startTraining(config, 47, onSnapshot, onError)
  deliver()
  expect(create).not.toHaveBeenCalled()
  expect(onSnapshot).not.toHaveBeenCalled()
  expect(onError).toHaveBeenCalledExactlyOnceWith('Cannot compile Wasm')
  expect(terminate).toHaveBeenCalledOnce()
})

it('terminates on a browser messaging failure and cancels pending work', () => {
  startTraining(config, 47, onSnapshot, onError)
  deliver(partial)
  client.onmessageerror?.(new MessageEvent('messageerror'))
  vi.runAllTimers()
  expect(onError).toHaveBeenCalledExactlyOnceWith('Cannot read training result')
  expect(requests).toHaveLength(0)
  expect(terminate).toHaveBeenCalledOnce()
})

it.each([true, false])('closes after a read-only inspection (valid checkpoint: %s)', valid => {
  const post = vi.fn()
  self.postMessage = post
  const inspect = Uint8Array.of(10, 0, 255)
  if (valid) inspectChampion.mockReturnValueOnce('{"rank":1}')
  else inspectChampion.mockImplementationOnce(() => { throw 'unsupported Pip checkpoint version 1' })
  self.onmessage?.(new MessageEvent('message', { data: { inspect } }))
  expect(init).toHaveBeenCalledOnce()
  expect(inspectChampion).toHaveBeenCalledExactlyOnceWith(inspect)
  expect(post).toHaveBeenCalledExactlyOnceWith(valid ? { champion: '{"rank":1}' } : { failure: 'incompatible' })
  expect(self.close).toHaveBeenCalledOnce()
  for (const call of [create, resume, continueOn, advance, setVisible, checkpoint, free]) expect(call).not.toHaveBeenCalled()
})

it('measures a save in a worker of its own', () => {
  startTraining(config, 47, onSnapshot, onError).stop()
  const post = vi.fn()
  vi.stubGlobal('self', { ...self, onmessage: self.onmessage, postMessage: post, close: vi.fn() })
  measureChanges.mockReturnValueOnce('{"from":"first"}').mockImplementationOnce(() => { throw 'incompatible Pip checkpoint rules' })
  for (const reply of [{ changes: '{"from":"first"}' }, { failure: 'incompatible' }]) {
    self.onmessage?.(new MessageEvent('message', { data: { measure: Uint8Array.of(7) } }))
    expect(measureChanges).toHaveBeenLastCalledWith(Uint8Array.of(7))
    expect(post).toHaveBeenLastCalledWith(reply)
  }
  expect(self.close).toHaveBeenCalledTimes(2)
  for (const call of [create, resume, continueOn, advance, inspectChampion]) expect(call).not.toHaveBeenCalled()
})

it('cannot inspect or advance through a read request sent to an active practice', () => {
  const training = startTraining(config, 47, onSnapshot, onError)
  deliver(partial)
  self.onmessage?.(new MessageEvent('message', { data: { inspect: Uint8Array.of(7) } }))
  expect(inspectChampion).not.toHaveBeenCalled()
  expect(advance).toHaveBeenCalledOnce()
  expect(self.close).not.toHaveBeenCalled()
  vi.advanceTimersByTime(16)
  expect(requests).toEqual(['advance'])
  training.stop()
})
