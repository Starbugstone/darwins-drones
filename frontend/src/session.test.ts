import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope, h, isProxy, nextTick, reactive, ref, toRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { renderWithLinks } from './shell/testLinks'
import Activity from './components/Activity.vue'
import BotMemory from './components/BotMemory.vue'
import Results from './components/Results.vue'
import RunControls from './components/RunControls.vue'
import TrainingMemories from './setup/TrainingMemories.vue'
import VisibleBots from './components/VisibleBots.vue'
import { defaultConfig, type LevelView, type Sample, type Snapshot } from './types'
import { startTraining } from './runtime'
import { useSession } from './session'
import { usePlayback, visibleSample } from './playback'
import { groupOrigins } from './bot-ui/group'

vi.mock('./runtime', () => ({ startTraining: vi.fn() }))
const worker = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn(), setVisible: vi.fn(), setPace: vi.fn() }
const start = vi.mocked(startTraining)
const course = { length: 10, height: 6, gate: 5, finish: 9, roof: [], floor: [] }
const run = { finished: false, checkpoint: false, progress: .4, hp: 0, ms: 500, tape: { ...course, frames: [] } }
const stats = { trials: 1, completion: 0, progress: .4, meanHp: 0, medianMs: null }
const comparison = { seed: 1, early: run, latest: { ...run, ms: 700 }, earlyStats: stats, latestStats: stats }
const summary = { best: 7, median: 3, completion: 0, progress: .4, meanHp: 0, terms: {} }
const partial = { generation: 0, evaluated: 8, population: 256, done: false }
function sample(generation: number) {
  return { ...course, generation, tracks: [[[0, 0, 0, 0, 100], [1000, 4, 3, 0, 0]]] }
}
function spread(generation: number, inherited = false): Sample {
  const slots = [0, 23, 46, 69, 92, 115, 139, 162, 185, 208, 231, 255]
  const allFresh = generation === 1 && !inherited
  return {
    ...course, generation,
    tracks: slots.map(slot => [[0, 0, 0, 0, 100], [1000 + slot, 4, 3, 0, 0]]),
    pilots: slots.map(slot => ({
      slot, origin: allFresh || slot === 255 ? 'fresh' : slot === 0 ? 'unchanged' : 'mutated',
    } as const)),
  }
}
function send(update: Partial<Snapshot>) {
  start.mock.calls.at(-1)![2]({ ...partial, ...update })
}

function playbackFrames() {
  let callback: FrameRequestCallback | undefined
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    expect(callback).toBeUndefined()
    callback = next
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => { callback = undefined })
  return {
    get queued() { return !!callback },
    tick(now: number) {
      const advance = callback
      callback = undefined
      expect(advance).toBeDefined()
      advance!(now)
    },
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  start.mockReturnValue(worker)
})
afterEach(() => vi.unstubAllGlobals())

it('starts with Pip, keeps cosmetics and a chosen name, and locks the body during training', async () => {
  const session = useSession()
  expect(session.bodyLocked).toBe(false)
  await session.start({ ...defaultConfig(), chassis: 'racer' })
  expect(start.mock.lastCall![0]).not.toHaveProperty('chassis')
  expect(session.bodyLocked).toBe(true)
  session.chooseChassis('scout')
  expect(session.name).toBe('Pip')
  session.cancel()
  // Stopping before the first checkpoint leaves no pilots to carry over.
  expect(session.bodyLocked).toBe(false)
  session.chooseChassis('scout')
  expect(session.name).toBe('Miso')
  session.draftName = 'Skipper'
  session.applyLook({ ...session.look, name: 'Profile', chassis: 'pip', scarf: 'violet', badge: 'gem', expression: 'grin' })
  expect(session.look.chassis).toBe('scout')
  session.chooseChassis('acrobat')
  expect(session.look).toMatchObject({ name: 'Skipper', chassis: 'acrobat', scarf: 'violet', badge: 'gem', expression: 'grin' })
  await session.start(defaultConfig())
  expect(start.mock.lastCall![0].chassis).toBe('acrobat')
  session.chooseChassis('racer')
  session.pause()
  session.chooseChassis('pip')
  expect(session.look.chassis).toBe('acrobat')
})

it('keeps a recording under its original name and body when the first checkpoint was missed', async () => {
  const session = useSession()
  session.chooseChassis('acrobat')
  await session.start(defaultConfig())
  send({ generation: 1, summary, comparison })
  session.cancel()
  expect(session.checkpointMissed).toBe(true)
  expect(session.bodyLocked).toBe(false)
  session.chooseChassis('scout')
  expect(session.look).toMatchObject({ name: 'Miso', chassis: 'scout' })
  expect(session.flightLook).toMatchObject({ name: 'Luma', chassis: 'acrobat' })
  expect(session.snapshot?.comparison).toEqual(comparison)
  await session.start(defaultConfig())
  expect(start.mock.lastCall![0].chassis).toBe('scout')
  expect(session.flightLook).toMatchObject({ name: 'Miso', chassis: 'scout' })
  expect(session.snapshot).toBeUndefined()
  session.cancel()
})

it('keeps a tab-only brain with its own body through stop, resume, changes of outfit and the next level', async () => {
  const session = useSession()
  session.chooseChassis('racer')
  await session.start(defaultConfig())
  const update = { ...partial, generation: 1, evaluated: 0, summary }
  const bytes = Uint8Array.of(42)
  start.mock.lastCall![4]!.onCheckpoint(bytes, update)
  send(update)
  session.cancel()
  const id = session.memory.selected!.id
  expect(session.bodyLocked).toBe(true)
  const saved = session.memory.selected
  session.chooseChassis('scout')
  expect(session.memory.selected).toBe(saved)
  session.applyLook({ ...session.look, chassis: 'acrobat', palette: 'onyx', accessory: 'bow', badge: 'gem', scarf: 'sky' })
  expect(session.memory.selected).toMatchObject({
    id, name: 'Zip', generation: 1, total: 1, config: { chassis: 'racer' },
    look: { chassis: 'racer', palette: 'onyx', accessory: 'bow', badge: 'gem', scarf: 'sky' },
  })
  expect(session.plan?.chassis).toBe('racer')
  session.renameBot('Sparrow')
  expect(session.flightLook).toMatchObject({ name: 'Sparrow', chassis: 'racer', palette: 'onyx', accessory: 'bow' })
  await session.start(session.config, 'resume')
  expect(start.mock.lastCall![0].chassis).toBe('racer')
  expect(start.mock.lastCall![4]!.from).toMatchObject({ mode: 'resume', generation: 1, bytes })
  session.cancel()
  await session.start({ ...session.config, chassis: 'scout' })
  expect(start.mock.lastCall![0].chassis).toBe('racer')
  expect(start.mock.lastCall![4]!.from).toMatchObject({ mode: 'continue', bytes })
})

it('only starts explicitly, with a detached plan, and rejects late events after cancel or restart', () => {
  const session = useSession()
  const config = reactive(defaultConfig())
  expect(start).not.toHaveBeenCalled()
  session.start(config)
  session.start(config)
  expect(start).toHaveBeenCalledOnce()
  const [submitted, seed, late, fail] = start.mock.calls[0]!
  expect(isProxy(submitted.weights)).toBe(false)
  expect(isProxy(submitted.route)).toBe(false)
  expect(submitted.route).toEqual(config.route)
  expect(seed).toBe(session.seed)
  config.weights.finish = 1
  config.route!.screens = 6
  expect(submitted.weights.finish).toBe(0)
  config.weights.finish = 0
  expect(submitted.route!.screens).toBe(2)
  session.pause()
  session.setVisible(0)
  expect(worker.pause).toHaveBeenCalledOnce()
  expect(worker.setVisible).toHaveBeenCalledWith(0)
  session.resume()
  send({ sample: sample(1) })
  expect(session.sample).toBeUndefined()
  expect(worker.resume).toHaveBeenCalledOnce()
  session.cancel()
  expect(worker.stop).toHaveBeenCalledOnce()
  session.start(config)
  late({ ...partial, done: true })
  fail('late')
  expect(session.phase).toBe('running')
  expect(session.snapshot).toBeUndefined()
})

it('preserves the latest comparison across progress events without retaining tapes in history', () => {
  const session = useSession()
  session.start(defaultConfig())
  send({ generation: 1, summary, comparison, sample: sample(1) })
  session.setVisible(0)
  send({ generation: 1, evaluated: 16 })
  send({ generation: 2, summary })
  expect(session.snapshot?.comparison).toBe(comparison)
  expect(session.replayGeneration).toBe(1)
  expect(session.history.map(s => s.generation)).toEqual([1, 2])
  expect(session.history.every(s => !s.sample && !s.comparison && s.summary === summary)).toBe(true)
  send({ generation: 3, done: true, summary, comparison: { ...comparison } })
  expect(session.phase).toBe('done')
  expect(session.replayGeneration).toBe(3)
  expect(worker.stop).toHaveBeenCalledOnce()
  session.start(defaultConfig())
  expect(session.history).toEqual([])
  expect(session.sample).toBeUndefined()
})

const exam = { pilots: 16, caves: 16, flown: 0 }
const validation = { seeds: [1, 2, 3] as [number, number, number], initial: stats, champions: [{ generation: 10, stats }] }
/** Plays one level up to its final exam, with the save that the worker sends. */
async function trained() {
  const session = useSession()
  await session.start(defaultConfig())
  const save = (byte: number, update: Partial<Snapshot>) => {
    start.mock.lastCall![4]!.onCheckpoint(Uint8Array.of(byte), { ...partial, ...update })
    send(update)
  }
  save(1, { generation: 10, evaluated: 0, done: true, summary, comparison, validation, exam })
  return { session, save }
}

it('keeps the level going through its exam, then saves the winner and her results', async () => {
  const { session, save } = await trained()
  expect(session.phase).toBe('running')
  expect(session.memory.selected?.done).toBe(true)
  expect(session.history).toEqual([{ ...partial, generation: 10, evaluated: 0, done: true, summary, validation }])
  send({ generation: 10, evaluated: 0, done: true, exam: { ...exam, flown: 15 } })
  expect(session.phase).toBe('running')
  expect(session.snapshot).toMatchObject({ summary, comparison, exam: { flown: 15 } })

  const passed = { ...exam, flown: 16, finishes: 13 }
  const better = { ...validation, champions: [{ generation: 10, stats: { ...stats, completion: 1 } }] }
  const newer = { ...comparison, seed: 2 }
  const read = session.brainCheckpoint
  save(2, { generation: 10, evaluated: 0, done: true, comparison: newer, validation: better, exam: passed })
  expect(session.phase).toBe('done')
  expect(session.brainCheckpoint).not.toBe(read)
  expect(session.snapshot?.comparison).toBe(newer)
  expect(session.replayGeneration).toBe(10)
  expect(session.checkpointMissed).toBe(false)
  // One entry for the generation, with both of its results.
  expect(session.history).toEqual([
    { ...partial, generation: 10, evaluated: 0, done: true, summary, validation: better, exam: passed },
  ])
  expect(session.memory.selected).toMatchObject({ generation: 10, total: 10, done: true, history: session.history })
  await session.start(defaultConfig())
  expect(start.mock.lastCall![4]!.from).toMatchObject({ mode: 'continue', bytes: Uint8Array.of(2) })
})

it('keeps the earlier flight and validation when the champion of the last generation wins the exam', async () => {
  const { session, save } = await trained()
  const read = session.brainCheckpoint
  save(2, { generation: 10, evaluated: 0, done: true, exam: { ...exam, flown: 16, finishes: 9 } })
  // Brain and How Pip learns keep the copy they may be showing.
  expect(session.brainCheckpoint).toBe(read)
  expect(session.phase).toBe('done')
  expect(session.snapshot).toMatchObject({ summary, comparison })
  expect(session.history).toMatchObject([{ generation: 10, validation, exam: { finishes: 9 } }])
})

it('says so if the save after the exam is missing, although the generation is saved', async () => {
  const { session, save } = await trained()
  const passed = { ...exam, flown: 16, finishes: 13 }
  send({ generation: 10, evaluated: 0, done: true, comparison: { ...comparison, seed: 2 }, exam: passed })
  expect(session).toMatchObject({ phase: 'done', checkpointMissed: true })
  expect(session.memory.selected?.history[0]).not.toHaveProperty('exam')

  // If the old champion wins, that save already has the right one.
  await trained()
  send({ generation: 10, evaluated: 0, done: true, exam: passed })
  expect(session).toMatchObject({ phase: 'done', checkpointMissed: false })

  // The save after the exam also holds a generation that was missing.
  await session.start(defaultConfig())
  send({ generation: 10, evaluated: 0, done: true, summary, comparison, exam })
  expect(session.checkpointMissed).toBe(true)
  save(3, { generation: 10, evaluated: 0, done: true, exam: passed })
  expect(session.checkpointMissed).toBe(false)
})

it.each(['stop', 'error', 'pause and stop'])('completes the level without the rest of the exam after a %s', async how => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { session } = await trained()
  send({ generation: 10, evaluated: 0, done: true, exam: { ...exam, flown: 3 } })
  if (how === 'error') start.mock.lastCall![3]('Worker lost')
  else {
    if (how !== 'stop') session.pause()
    session.cancel()
  }
  expect(session).toMatchObject({ phase: 'done', error: '', checkpointMissed: false })
  expect(warn).toHaveBeenCalledTimes(how === 'error' ? 1 : 0)
  expect(session.history[0]).not.toHaveProperty('exam')
  expect(session.memory.selected?.done).toBe(true)
  await session.start(defaultConfig())
  expect(start.mock.lastCall![4]!.from).toMatchObject({ mode: 'continue', bytes: Uint8Array.of(1) })
  warn.mockRestore()
})

it('propagates pace at startup and during practice, independently of visible count except in Maximum', () => {
  const session = useSession()
  expect(session.pace).toBe('balanced')
  session.setPace('maximum')
  expect(session.visible).toBe(0)
  expect(start).not.toHaveBeenCalled()
  session.start(defaultConfig())
  expect(start.mock.calls[0]![0]).toMatchObject({ visible: 0, population: 256 })
  expect(worker.setPace).toHaveBeenLastCalledWith('maximum')
  session.setVisible(4)
  expect(session.pace).toBe('balanced')
  expect(worker.setPace).toHaveBeenLastCalledWith('balanced')
  expect(worker.setVisible).toHaveBeenLastCalledWith(4)
  send({ sample: sample(1) })
  session.setPace('performance')
  expect(session.sample?.generation).toBe(1)
  session.pause()
  session.setPace('maximum')
  expect(session.sample).toBeUndefined()
  expect(session.plan?.visible).toBe(0)
  expect(worker.setVisible).toHaveBeenLastCalledWith(0)
  session.setPace('eco')
  session.setVisible(0)
  expect(worker.setPace).toHaveBeenLastCalledWith('eco')
  expect(session.pace).toBe('eco')
  expect(session.visible).toBe(0)
  expect(session.phase).toBe('paused')
})

it('retains a single validation summary for a completed generation and omits the recorded frames', () => {
  const session = useSession()
  session.start(defaultConfig())
  const validation = {
    seeds: [8, 27, 109] as [number, number, number], initial: stats, champions: [{ generation: 10, stats }],
  }
  const step = { generation: 10, summary, validation, comparison, sample: sample(10) }
  send(step)
  send(step)
  expect(session.history).toEqual([{ ...partial, generation: 10, summary, validation }])
})

it('exposes an immediate startup failure and lets the player retry', () => {
  const session = useSession()
  start.mockImplementationOnce((_, __, ___, fail) => {
    fail('Worker unavailable')
    return worker
  })
  session.start(defaultConfig())
  expect(session.phase).toBe('failed')
  expect(session.error).toBe('Worker unavailable')
  session.start(defaultConfig())
  expect(session.phase).toBe('running')
  expect(session.error).toBe('')
})

it('finishes the displayed flight, skips superseded batches and switches to the independent test clock', async () => {
  const session = useSession()
  const visible = ref(1)
  const reduced = ref(false)
  const screen = ref(true)
  const frames = playbackFrames()
  const scope = effectScope()
  const view = scope.run(() => usePlayback(session, visible, reduced, screen))!
  session.start(defaultConfig())
  send({ sample: sample(1) })
  await nextTick()
  frames.tick(0)
  frames.tick(200)
  send({ sample: sample(2) })
  await nextTick()
  send({ sample: sample(3), generation: 2, comparison })
  await nextTick()
  expect(view.pending.value).toBe(true)
  expect(view.sample.value?.generation).toBe(1)
  expect(view.timeMs.value).toBe(200)
  session.pause()
  await nextTick()
  expect(view.playing.value).toBe(false)
  session.resume()
  await nextTick()
  frames.tick(4000)
  frames.tick(4800)
  await nextTick()
  // This legacy track loses its last HP at 1000 ms. Keep that frame
  // through the gasp and loss before jumping to the newest group.
  const lead = () => view.timeline.value!.at(view.timeMs.value, true, view.endingAge.value)
  expect(lead()).toMatchObject({ timeMs: 1000, hp: 0, mood: 'surprised' })
  expect(view.playing.value).toBe(false)
  frames.tick(5020)
  expect(lead().mood).toBe('sad')
  frames.tick(5220)
  frames.tick(5420)
  frames.tick(5619)
  await nextTick()
  expect(view.sample.value?.generation).toBe(1)
  expect(view.timeMs.value).toBe(1000)
  frames.tick(5620)
  await nextTick()
  expect(view.sample.value?.generation).toBe(3)
  expect(view.timeMs.value).toBe(0)
  visible.value = 0
  await nextTick()
  expect(view.sample.value).toBeUndefined()
  reduced.value = true
  view.comparing.value = true
  await nextTick()
  expect(view.playing.value).toBe(false)
  expect(view.duration.value).toBe(700)
  view.toggle()
  expect(view.playing.value).toBe(true)
  view.seek(500)
  expect(view.playing.value).toBe(false)
  send({ generation: 3, comparison: { ...comparison } })
  await nextTick()
  expect(view.timeMs.value).toBe(500)
  expect(worker.pause).toHaveBeenCalledOnce()
  scope.stop()
})

it('keeps pilot origins paired with the displayed tracks and labels legacy samples by evaluation order', () => {
  const recording = spread(2)
  expect(groupOrigins(recording, 'en')).toBe('Gen 2 · 1 unchanged · 10 mutated · 1 fresh')
  expect(groupOrigins(recording, 'fr')).toBe('Gén. 2 · 1 inchangé · 10 mutés · 1 nouveau')
  expect(visibleSample(recording, 0)).toBeUndefined()
  expect(visibleSample(recording, 20)).toBe(recording)
  for (const indices of [[0], [0, 11], [0, 5, 11], [0, 3, 7, 11]]) {
    const subset = visibleSample(recording, indices.length)!
    expect(subset.pilots).toEqual(indices.map(i => recording.pilots![i]))
    expect(subset.tracks).toEqual(indices.map(i => recording.tracks[i]))
  }
  const { pilots: _, ...legacy } = recording
  const prefix = visibleSample(legacy, 2)!
  expect(prefix.tracks).toEqual(legacy.tracks.slice(0, 2))
  expect(prefix).not.toHaveProperty('pilots')
  expect(groupOrigins(prefix, 'en')).toBe('Gen 2 · First 2 pilots evaluated')
  expect(groupOrigins(prefix, 'fr')).toBe('Gén. 2 · 2 premiers pilotes évalués')
  expect(groupOrigins(sample(1), 'en')).toBe('Gen 1 · First pilot evaluated')
  expect(groupOrigins(sample(1), 'fr')).toBe('Gén. 1 · Premier pilote évalué')
  expect(groupOrigins({ ...legacy, tracks: [] }, 'en')).toBeUndefined()
  expect(groupOrigins({ ...legacy, screenWidth: 64 }, 'en')).toBeUndefined()
  expect(groupOrigins({ ...recording, pilots: [] }, 'en')).toBeUndefined()
  for (const lang of ['en', 'fr'] as const) {
    const fresh = lang === 'fr' ? '12 nouveaux · Inclut le tout premier pilote' : '12 fresh · Includes this bot’s first-ever pilot'
    const carried = lang === 'fr' ? 'hérité du niveau précédent' : 'inherited from the previous level'
    expect(groupOrigins(spread(1), lang)).toContain(fresh)
    expect(groupOrigins(spread(1, true), lang)).toContain(carried)
  }
})

it('distinguishes a single training flight from the earlier champion comparison during a long generation', async () => {
  const session = useSession()
  session.start({ ...defaultConfig(), visible: 1 })
  send({ sample: visibleSample(spread(1), 1) })
  expect(session.sample?.pilots).toEqual([{ slot: 0, origin: 'fresh' }])
  send({ generation: 1, evaluated: 0, summary, comparison })
  session.setVisible(0)
  send({ generation: 2, evaluated: 0, summary })
  send({ generation: 2, evaluated: 8 })
  expect(session.sample).toBeUndefined()
  session.setVisible(1)
  send({ generation: 2, evaluated: 192 })
  expect(session.sample).toBeUndefined()
  send({ generation: 3, evaluated: 0, summary })
  send({ generation: 3, evaluated: 8, sample: visibleSample(spread(4), 1) })
  send({ generation: 3, evaluated: 200 })
  expect(session.sample?.pilots).toEqual([{ slot: 0, origin: 'unchanged' }])
  expect(groupOrigins(session.sample!, 'en')).toBe('Gen 4 · 1 unchanged')
  expect(groupOrigins(session.sample!, 'fr')).toBe('Gén. 4 · 1 inchangé')
  expect(session.replayGeneration).toBe(1)
  for (const lang of ['en', 'fr'] as const) {
    const report = await renderToString(h(Activity, {
      lang, reduced: true, timeMs: 0, snapshot: session.snapshot, history: session.history,
      replayGeneration: session.replayGeneration,
    }))
    expect(report).toContain(lang === 'fr' ? 'Enregistrement antérieur' : 'Earlier recording')
    expect(report.replace(/<!--.*?-->/g, '')).toContain(lang === 'fr' ? 'Mémoire en rediffusion · Gén. 1' : 'Replay memory · Gen 1')
    expect(report).toContain(lang === 'fr' ? 'meilleur score d’entraînement · Génération 3' : 'best training score · Generation 3')
  }
})

it('keeps the replay clock and labels on the displayed group when visibility changes and a newer group arrives', async () => {
  const session = useSession()
  const scope = effectScope()
  const view = scope.run(() => usePlayback(session, toRef(session, 'visible'), ref(true), ref(true)))!
  session.start({ ...defaultConfig(), generations: 2 })
  const first = spread(1)
  session.setVisible(2)
  send({ sample: first, generation: 1, evaluated: 0, summary, comparison })
  await nextTick()
  expect(session.sample).toBe(first)
  // The replay lasts as long as the first pilot's flight, whoever else is shown.
  expect(view.duration.value).toBe(1000)
  expect(view.sample.value?.pilots?.map(p => p.slot)).toEqual([0, 255])
  expect(view.pending.value).toBe(false)
  view.seek(500)
  session.setVisible(1)
  await nextTick()
  expect(view.duration.value).toBe(1000)
  expect(view.timeMs.value).toBe(500)
  expect(view.pending.value).toBe(false)
  session.setVisible(2)
  const second = visibleSample(spread(2), 2)!
  send({ sample: second, generation: 2, evaluated: 0, done: true, summary, comparison })
  await nextTick()
  expect(session.sample).toBe(second)
  expect(session.history.every(entry => !entry.sample)).toBe(true)
  expect(view.pending.value).toBe(true)
  expect(groupOrigins(view.sample.value!, 'en')).toContain('Gen 1 · 2 fresh')
  view.latest()
  await nextTick()
  expect(groupOrigins(view.sample.value!, 'en')).toBe('Gen 2 · 1 unchanged · 1 fresh')
  expect(view.pending.value).toBe(false)
  view.comparing.value = true
  await nextTick()
  expect(view.sample.value).toBeUndefined()
  expect(view.comparison.value).toBe(comparison)
  expect(view.duration.value).toBe(700)
  scope.stop()
})

it('uses whole-route flight times for both group playback and comparisons with graphics off', async () => {
  const session = useSession()
  const scope = effectScope()
  const visible = ref(1)
  const view = scope.run(() => usePlayback(session, visible, ref(true), ref(true)))!
  const route = {
    length: 128, screenWidth: 64, timeLimitMs: 12000, height: 44,
    gate: 64, gateWindow: [1, 5] as [number, number], finish: 123, finishWindow: [2, 6] as [number, number],
    checkpoints: [{ x: 64, window: [1, 5] as [number, number] }],
    roof: Array.from({ length: 33 }, (_, i) => [4 * i, 44]),
    floor: Array.from({ length: 33 }, (_, i) => [4 * i, 0]),
  }
  session.start({ ...defaultConfig(), visible: 1 })
  send({ sample: { ...route, generation: 1, tracks: [[[0, 2, 1, 0, 100], [9350, 110, 3, 0, 0]]] } })
  await nextTick()
  expect(view.duration.value).toBe(9350)
  expect(view.sample.value).toMatchObject({ checkpoints: route.checkpoints })
  visible.value = 0
  session.setVisible(0)
  const early = { ...run, tape: { ...route, frames: [] } }
  const latest = { ...early, checkpoint: true, progress: .92, ms: 11700 }
  send({ generation: 1, summary, comparison: { ...comparison, early, latest }, done: true })
  view.comparing.value = true
  await nextTick()
  expect(view.sample.value).toBeUndefined()
  expect(view.comparison.value?.latest).toEqual(latest)
  expect(view.duration.value).toBe(11700)
  view.seek(12100)
  expect(view.timeMs.value).toBe(11700)
  scope.stop()
})

it('counts real callback intervals in slow motion and excludes hidden or paused time', async () => {
  const frames = playbackFrames()
  const session = useSession()
  const screen = ref(true)
  const scope = effectScope()
  const view = scope.run(() => usePlayback(session, ref(1), ref(false), screen))!
  expect(frames.queued).toBe(false)
  session.start(defaultConfig())
  send({ sample: sample(1) })
  await nextTick()
  view.speed.value = 0.25
  frames.tick(0)
  frames.tick(200)
  frames.tick(499)
  expect(view.fps.value).toBeUndefined()
  frames.tick(500)
  expect(view.fps.value).toBe(6)
  expect(view.timeMs.value).toBe(125)
  frames.tick(600)
  expect(view.fps.value).toBe(6)
  screen.value = false
  await nextTick()
  expect(view.fps.value).toBeUndefined()
  expect(frames.queued).toBe(false)
  screen.value = true
  await nextTick()
  frames.tick(6000)
  expect(view.timeMs.value).toBe(150)
  frames.tick(6500)
  expect(view.fps.value).toBe(2)
  session.pause()
  await nextTick()
  expect(view.fps.value).toBeUndefined()
  expect(frames.queued).toBe(false)
  session.resume()
  await nextTick()
  frames.tick(12000)
  frames.tick(12500)
  expect(view.fps.value).toBe(2)
  expect(view.timeMs.value).toBe(400)
  scope.stop()
  expect(frames.queued).toBe(false)
  expect(view.fps.value).toBeUndefined()
})

it('includes a long stall in FPS without skipping the replay, then clears on seek and finish', async () => {
  const frames = playbackFrames()
  const session = useSession()
  const scope = effectScope()
  const view = scope.run(() => usePlayback(session, ref(0), ref(true), ref(true)))!
  session.start({ ...defaultConfig(), visible: 0 })
  send({ generation: 1, summary, comparison, done: true })
  await nextTick()
  view.comparing.value = true
  await nextTick()
  expect(frames.queued).toBe(false)
  view.speed.value = 2
  view.toggle()
  await nextTick()
  frames.tick(10000)
  frames.tick(15566)
  expect(view.fps.value).toBeCloseTo(1000 / 5566, 6)
  expect(view.timeMs.value).toBe(140)
  frames.tick(15666)
  expect(view.timeMs.value).toBe(340)
  view.seek(40)
  await nextTick()
  expect(view.fps.value).toBeUndefined()
  expect(frames.queued).toBe(false)
  view.speed.value = 1
  view.toggle()
  await nextTick()
  frames.tick(20000)
  frames.tick(20500)
  expect(view.fps.value).toBe(2)
  expect(view.timeMs.value).toBe(540)
  frames.tick(20660)
  await nextTick()
  expect(view.timeMs.value).toBe(700)
  expect(view.fps.value).toBeUndefined()
  expect(frames.queued).toBe(false)
  scope.stop()
})

it('explains chamber goals and the separate full-height warm-up without starting training', async () => {
  for (const lang of ['en', 'fr'] as const) {
    const render = (style: 'chamber' | 'starter') => renderToString(h(RunControls, {
      lang, config: { ...defaultConfig(), style }, comparing: false,
    }))
    const chamber = await render('chamber')
    const warmUp = await render('starter')
    expect(chamber).toContain(lang === 'en' ? 'Gate heights vary' : 'La hauteur des portes varie')
    expect(warmUp).toContain(lang === 'en' ? 'full-height gates' : 'toute la hauteur')
    expect(chamber).not.toContain(lang === 'en' ? 'warm-up' : 'échauffement')
  }
  expect(start).not.toHaveBeenCalled()
})

it('blocks fresh starts and next levels for invalid rewards but keeps pause and resume available', async () => {
  const session = useSession()
  const config = defaultConfig()
  const disabled = /<button[^>]*data-testid="training-action"[^>]* disabled/
  for (const [lang, fix] of [
    ['en', 'Choose a training card'],
    ['fr', 'Choisir une carte d’entraînement'],
  ] as const) {
    const render = (invalidRewards: boolean) => renderToString(h(RunControls, {
      config, lang, comparing: false, invalidRewards,
    }))
    for (const selected of [undefined, { done: false, config: defaultConfig() }, { done: true }]) {
      session.memory = { ...session.memory, selected: selected as never }
      const blocked = await render(true)
      expect(blocked).toMatch(disabled)
      expect(blocked).toContain(fix)
      expect(await render(false)).not.toMatch(disabled)
    }
    session.memory = { ...session.memory, selected: undefined }
    session.start(config)
    expect(await render(true)).not.toMatch(disabled)
    session.pause()
    expect(await render(true)).not.toMatch(disabled)
    session.cancel()
  }
})

it('labels the training and replay cave seeds separately from the plan seed', async () => {
  const session = useSession()
  const config = defaultConfig()
  config.route!.seed = 872191819
  session.start(config)
  send({ generation: 1, summary, comparison, done: false })
  const seed = session.seed
  const labels = { en: `Seed ${seed} (training)`, fr: `Graine ${seed} (entraînement)` }
  for (const lang of ['en', 'fr'] as const) {
    const panel = await renderWithLinks(BotMemory, { lang })
    expect(panel).toContain(labels[lang])
    expect(panel).not.toContain('872191819')
  }
  for (const phase of ['done', 'cancelled', 'failed'] as const) for (const lang of ['en', 'fr'] as const) {
    session.phase = phase
    const report = await renderToString(h(RunControls, { config, lang, comparing: false }))
    expect(report.match(/<div class="report".*?<div class="actions"/s)![0]).toContain(labels[lang])
    expect(report).not.toContain('872191819')
    const cards = await renderToString(h(Results, { comparison, generation: 1, lang }))
    expect(cards).toContain(lang === 'en' ? '#1 (cave seed)' : '#1 (graine de la grotte)')
  }
})

it('stops a run, then offers the next level without calling it a resume', async () => {
  const session = useSession()
  const render = (lang: 'en' | 'fr') => renderToString(h(RunControls, { config: defaultConfig(), lang, comparing: false }))
  session.start(defaultConfig())
  expect(await render('en')).toMatch(/<button class="quiet"[^>]*>Stop</)
  expect(await render('fr')).toMatch(/<button class="quiet"[^>]*>Arrêter</)
  session.cancel()
  session.memory = { ...session.memory, status: 'saved', id: 'pip', selected: { done: false, config: defaultConfig() } as never }
  for (const [lang, ...labels] of [
    ['en', 'Training stopped', 'Next level', 'replaces this save', 'also resume this level', 'data-testid="dock-resume"'],
    ['fr', 'Entraînement arrêté', 'Niveau suivant', 'remplacera la sauvegarde', 'aussi reprendre ce niveau', 'data-testid="dock-resume"'],
  ] as const) {
    const html = await render(lang)
    for (const label of labels) expect(html).toContain(label)
  }
})

it('counts visible pilots, not saved bots, in both languages', async () => {
  for (const [lang, label] of [['en', 'Visible pilots'], ['fr', 'Pilotes visibles']] as const) {
    const render = (modelValue: number) => renderToString(h(VisibleBots, { modelValue, population: 256, lang }))
    const html = await render(12)
    expect(html).toMatch(new RegExp(`<label for="visible-count"[^>]*>${label}</label>`))
    expect(html).toContain(`aria-label="${label}"`)
    const single = await render(1)
    expect(single).toContain(lang === 'fr' ? 'premier pilote évalué' : 'first pilot evaluated')
    expect(single).toContain(lang === 'fr' ? 'Dès la génération 2' : 'From generation 2')
    expect(single).toContain(lang === 'fr' ? 'champion de la génération précédente' : 'previous generation’s champion')
    expect(html).not.toContain('single-pilot')
    expect(await render(0)).not.toContain('single-pilot')
  }
})

it('identifies the training winners, same-pilot replay and inherited champion in both languages', async () => {
  for (const lang of ['en', 'fr'] as const) {
    const render = (generation: number, inherited = false) => renderToString(h(Results, {
      comparison, generation, inherited, lang,
    }))
    const fresh = await render(3)
    expect(fresh).toContain(lang === 'en' ? 'First champion · Gen 1' : 'Premier champion · Gén. 1')
    expect(fresh).toContain(lang === 'en' ? 'Latest champion · Gen 3' : 'Dernier champion · Gén. 3')
    expect(fresh).toContain(lang === 'en' ? 'top training score' : 'meilleur score d’entraînement')
    expect(fresh).toContain(lang === 'en' ? 'used only for the replay' : 'réservée à la rediffusion')
    const same = lang === 'en' ? 'Both paths show the same' : 'Les deux tracés montrent le même'
    expect(await render(1)).toContain(same)
    const continued = await render(1, true)
    expect(continued).toContain(lang === 'en' ? 'Previous champion' : 'Champion précédent')
    expect(continued).not.toContain(same)
    expect(continued).not.toContain(lang === 'en' ? 'First champion' : 'Premier champion')
  }
})

it.each(['en', 'fr'] as const)('says who chose the champion of a level with a single generation in %s', async lang => {
  const only = { generation: 1, evaluated: 0, population: 256, done: true, summary }
  const render = (snapshot: Snapshot) => renderToString(h(Activity, { snapshot, history: [snapshot], lang, timeMs: 0, reduced: true }))
  const training = lang === 'en' ? 'the first champion was the pilot with the highest training score' : 'désigné d’après le meilleur score d’entraînement'
  const final = lang === 'en' ? 'The first champion won the final exam' : 'Le premier champion a remporté l’examen final'
  for (const early of [only, { ...only, exam }]) {
    expect(await render(early)).toContain(training)
    expect(await render(early)).not.toContain(final)
  }
  const passed = { ...exam, flown: 16, finishes: 4 }
  expect(await render({ ...only, exam: passed })).toContain(final)
  expect(await render({ ...only, exam: passed })).not.toContain(training)
  expect(await render({ ...only, generation: 2, exam: passed })).not.toContain(final)
})

it('shows recorded checkpoint counts and never guesses a partial one', async () => {
  const at = (n: number) => Array.from({ length: n }, (_, i) => ({ x: 64 * (i + 1) }))
  const flight = (passed: number, count: number, checkpoints?: { x: number }[]) => ({
    ...run, checkpoint: passed === count, passedCheckpoints: passed, checkpointCount: count, tape: { ...run.tape, checkpoints },
  })
  const missed = { ...run, tape: { ...run.tape, checkpoints: at(3) } }
  const climb = (passed: number) => ({ ...flight(passed, 3), tape: { frames: run.tape.frames, level: { gates: Array(4) } as LevelView } })
  for (const [early, latest, shown] of [
    [flight(2, 3, at(3)), flight(3, 3, at(3)), ['2 / 3', '3 / 3']],
    [flight(0, 1, at(1)), flight(4, 5), ['0 / 1', '4 / 5']],
    // Single rooms record only the flag. It can't tell how many of three were passed.
    [run, { ...run, checkpoint: true }, ['0 / 1', '1 / 1']],
    [missed, { ...missed, checkpoint: true }, ['—', '3 / 3']],
    // In rooms, turns count as well and the finish doesn't. Two rooms with a U-turn have four gates.
    [climb(1), climb(3), ['1 / 3', '3 / 3']],
  ] as const) {
    for (const lang of ['en', 'fr'] as const) {
      const html = await renderToString(h(Results, { comparison: { ...comparison, early, latest }, generation: 3, lang }))
      const name = lang === 'en' ? 'Checkpoints passed' : 'Points de contrôle franchis'
      expect([...html.matchAll(new RegExp(`${name}</dt><dd[^>]*>([^<]*)`, 'g'))].map(([, value]) => value)).toEqual(shown)
    }
  }
})

it('distinguishes a failed attempt from a finish on the shared cave in both languages', async () => {
  const pair = { ...comparison, latest: { ...run, finished: true, checkpoint: true, progress: 1, hp: 51, ms: 1870 } }
  for (const lang of ['en', 'fr'] as const) {
    const markup = await renderToString(h(Results, { comparison: pair, generation: 3, lang }))
    expect(markup).toContain(lang === 'en' ? 'Out of HP' : 'À court de PV')
    expect(markup).toContain('—')
    expect(markup).toContain(lang === 'en' ? '1.87 s' : '1,87 s')
    expect(markup).not.toContain(lang === 'en' ? '0.5 s' : '0,5 s')
    const prior = await renderToString(h(Results, { comparison: pair, generation: 3, lang, earlierReplay: true }))
    expect(prior).toContain(lang === 'en' ? 'Last recorded' : 'Dernier vol enregistré')
    expect(prior).toContain(lang === 'en' ? 'Gen 3' : 'Gén. 3')
  }
})

it('resumes with the saved memories and uses edited slots only for the next level', async () => {
  const session = useSession()
  const finish = (done: boolean) => {
    const update = { ...partial, generation: 1, evaluated: 0, summary, done }
    start.mock.lastCall![4]!.onCheckpoint(Uint8Array.of(42), update)
    send(update)
    session.cancel()
  }
  const plan = defaultConfig()
  await session.start(plan)
  expect(start.mock.lastCall![4]!.memories).toEqual([])
  finish(true)
  session.memorySlots = [1, null]
  await session.start({ ...plan, style: 'gentle' })
  finish(false)
  const original = start.mock.lastCall![4]!.memories!
  expect(original.map(raw => JSON.parse(raw).style)).toEqual(['chamber'])
  session.memorySlots = [null, 2]
  await session.start(plan, 'resume')
  expect(start.mock.lastCall![4]!.memories).toEqual(original)
  expect(session.memorySlots).toEqual([1, null])
  session.cancel()
  session.memorySlots = [2, 1]
  await session.start(plan)
  expect(start.mock.lastCall![4]!.memories!.map(raw => JSON.parse(raw).style)).toEqual(['gentle', 'chamber'])
  const thirdFlight = async () => {
    const html = await renderToString(h(TrainingMemories, { config: plan, lang: 'en' }))
    return html.match(/class="revisit"[^>]*>.*?<b[^>]*>([^<]+)/)?.[1]
  }
  expect(await thirdFlight()).toBe('Gentle turns')
  send({ generation: 1 })
  expect(await thirdFlight()).toBe('Open chamber')
  finish(true)
  session.memorySlots = [null, null]
  await session.start(plan)
  expect(start.mock.lastCall![4]!.memories).toEqual([])
  session.cancel()
})
