import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createRenderer, h, KeepAlive, nextTick, ref } from 'vue'
import { defaultConfig, type Changes, type Comparison, type Measured, type Snapshot } from '../types'
import { listBots, loadBot, saveBot, type BotSave } from '../bot-store'
import { useSession } from '../session'
import { useBrainInspection } from './index'
import drawn from '../../../engine/experiment/src/game/rooms/drawn.json'
import { validFlown } from './comparison'
import { validLevelView } from '../rooms'
import { parseChampion } from './champion'
import { readChampion, type InspectionRequest } from './reader'
import { memoryCells } from './shape'
import { createBrainSource } from './source'

const config = { ...defaultConfig(), population: 16, generations: 3, route: { version: 4 as const, seed: 39, screens: 2 } }
function snapshot(generation: number, comparison?: Comparison): Snapshot {
  return {
    generation, population: 16, evaluated: 0, done: generation === 3, comparison,
    summary: { best: 7, median: 4, completion: 0, progress: .2, meanHp: 1, terms: {} },
  }
}
function save(marker = 7): BotSave {
  return {
    id: 'a', name: 'Pip', seed: 9, total: 1, generation: 1, done: false, config, history: [snapshot(1)],
    size: 2, bytes: Uint8Array.of(marker, 255), revision: 1, updated: 500,
  }
}

function champion() {
  let offset = 0
  function block(name: string, rows: number, cols: number, recurrent = false) {
    const w = offset
    offset += rows * cols
    const u = recurrent ? offset : null
    if (recurrent) offset += rows * rows
    const b = offset
    offset += rows
    return { name, rows, cols, w, u, b }
  }
  return {
    seed: 9, generation: 1, generations: 3, continued: false, population: 16, rank: 1,
    generator: 4, routeSeed: 39, screens: 2, layout: 4, inputOrder: 5, dimensions: [29, 24, 32, 12, 2],
    parameters: 6614, sigma: Math.fround(.02),
    blocks: [
      block('encoder', 24, 29), ...['update', 'reset', 'candidate'].map(name => block(name, 32, 24, true)),
      block('decoder', 12, 32), block('output', 2, 12),
    ],
    weights: Array.from({ length: offset }, (_, i) => Math.fround((i - 1) / 7)),
  }
}

function reference(kind: 'first' | 'previous') {
  const { weights, sigma } = champion()
  return { kind, weights, sigma }
}

it('preserves all widened Float32 values and immutable layout data for every supported generator', () => {
  const expected = champion()
  expected.weights[1] = -0
  const json = JSON.stringify(expected).replace(',0,', ',-0.0,')
  const result = parseChampion(json, save())!
  expect(result.weights).toStrictEqual(expected.weights)
  expect(Object.is(result.weights[1], -0)).toBe(true)
  expect([result, result.weights, result.dimensions, result.blocks, ...result.blocks].every(Object.isFrozen)).toBe(true)
  const legacy = {
    ...expected, seed: 0, generator: 3, screens: 1, routeSeed: null,
    continued: true, sigma: Math.fround(.3), reference: reference('previous'),
  }
  const bot = { ...save(), seed: 0, config: { ...config, route: undefined }, total: 8 }
  expect(parseChampion(JSON.stringify(legacy), bot)?.generator).toBe(3)

  const rooms = { ...save(), config: { ...config, route: { version: 5 as const, seed: 39, rooms: 3 } } }
  const flown = { ...champion(), generator: 5, screens: 3 }
  expect(parseChampion(JSON.stringify(flown), rooms)?.screens).toBe(3)
  for (const other of [{ generator: 4 }, { screens: 2 }, { routeSeed: 38 }]) {
    expect(parseChampion(JSON.stringify({ ...flown, ...other }), rooms)).toBeUndefined()
  }
})

it('requires the correct comparison winner and rejects partial or invalid parameters', () => {
  const first = reference('first')
  const second = { ...champion(), generation: 2, reference: first }
  const bot = { ...save(), generation: 2, total: 2 }
  const result = parseChampion(JSON.stringify(second), bot)!
  expect(result.reference).toEqual(first)
  expect(Object.isFrozen(result.reference?.weights)).toBe(true)
  for (const reference of [
    null, undefined, { ...first, kind: 'previous' }, { ...first, sigma: .1 }, { ...first, sigma: NaN },
    { ...first, weights: first.weights.slice(1) }, { ...first, weights: [Infinity, ...first.weights.slice(1)] },
  ]) expect(parseChampion(JSON.stringify({ ...second, reference }), bot)).toBeUndefined()
  for (const reference of [first, null]) {
    expect(parseChampion(JSON.stringify({ ...champion(), reference }), save())).toBeUndefined()
  }
  expect(parseChampion(JSON.stringify({ ...second, continued: true }), { ...bot, total: 3 })).toBeUndefined()
})

it('accepts the very first champion only in a later level, and only when she is complete', () => {
  const { weights, sigma } = champion()
  const first = { weights, sigma }
  const later = { ...champion(), continued: true, reference: reference('previous') }
  const bot = { ...save(), total: 5 }
  expect(parseChampion(JSON.stringify(later), bot)?.first).toBeUndefined()
  const result = parseChampion(JSON.stringify({ ...later, first }), bot)!
  expect(result.first).toEqual(first)
  expect([result.first, result.first!.weights].every(Object.isFrozen)).toBe(true)
  for (const bad of [null, {}, { ...first, sigma: .1 }, { ...first, weights: weights.slice(1) }, { ...first, weights: [.1, ...weights.slice(1)] }]) {
    expect(parseChampion(JSON.stringify({ ...later, first: bad }), bot)).toBeUndefined()
  }
  // A first level already compares with her.
  expect(parseChampion(JSON.stringify({ ...champion(), first }), save())).toBeUndefined()
})

it('rejects a wrong rank, bot, training plan, layout, offset, count, or inexact weight', () => {
  const { blocks, weights } = champion()
  function replace<T>(items: T[], index: number, value: T) {
    return items.map((item, i) => i === index ? value : item)
  }
  const invalid = [
    { rank: 2 }, { seed: 10 }, { generation: 0 }, { generation: 2 }, { generations: 4 }, { continued: true },
    { population: 17 }, { generator: 3 }, { routeSeed: 38 }, { screens: 6 }, { layout: 2 }, { inputOrder: 2 },
    { dimensions: [31, 24, 16, 12, 4] }, { parameters: 2992 }, { blocks: blocks.slice(1) },
    ...[{ name: 'reset' }, { cols: 16 }, { rows: 24 }, { w: 769 }, { u: null }, { b: 1408 }]
      .map(change => ({ blocks: replace(blocks, 1, { ...blocks[1], ...change }) })),
    { sigma: .02 }, { sigma: .5 }, { weights: weights.slice(1) }, { weights: replace(weights, 1, .1) },
    { weights: replace(weights, weights.length - 1, Math.fround(2e18)) }, { weights: replace(weights, 1, NaN) },
  ]
  for (const change of invalid) {
    expect(parseChampion(JSON.stringify({ ...champion(), ...change }), save())).toBeUndefined()
  }
  expect(parseChampion(JSON.stringify(champion()), { ...save(), done: true })).toBeUndefined()
})

vi.mock('../bot-store', () => ({ listBots: vi.fn(), loadBot: vi.fn(), saveBot: vi.fn() }))
interface Client extends Worker { messages: unknown[] }
const workers: Client[] = []
vi.mock('../training.worker.ts?worker&inline', () => ({
  default: class {
    messages: unknown[] = []
    constructor() { workers.push(this as unknown as Client) }
    postMessage(data: unknown, transfer: Transferable[] = []) {
      this.messages.push(structuredClone(data, { transfer }))
    }
    terminate = vi.fn()
  },
}))

function deliver(client: Client, data: unknown) {
  client.onmessage?.(new MessageEvent('message', { data }))
}

// Mount the actual composable under KeepAlive without a browser or a timer.
const renderer = createRenderer<object, object>({
  createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
  insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {},
  parentNode: () => null, nextSibling: () => null,
})
let unmount: (() => void) | undefined
function mount(keepAlive = true) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const session = useSession()
  const open = ref(false)
  const active = ref(true)
  let view!: ReturnType<typeof useBrainInspection>
  const panel = {
    setup() {
      view = useBrainInspection(() => open.value)
      return () => h('div')
    },
  }
  const app = renderer.createApp(() => keepAlive
    ? h(KeepAlive, null, { default: () => active.value ? h(panel) : h('aside') })
    : h(panel))
  app.use(pinia)
  app.mount({})
  unmount = () => app.unmount()
  return { session, active, open, ...view }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  workers.length = 0
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
  const { bytes: _, ...meta } = save()
  vi.mocked(listBots).mockResolvedValue([meta])
  vi.mocked(loadBot).mockImplementation(async () => save())
  vi.mocked(saveBot).mockImplementation(async bot => ({ ...bot, revision: bot.revision + 1 }))
})

afterEach(() => {
  unmount?.()
  unmount = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('reads a reloaded save only on demand, using a separate worker and an owned copy', async () => {
  const original = save()
  vi.mocked(loadBot).mockResolvedValue(original)
  const { session, open, state, refresh } = mount()
  await session.chooseBot()
  expect(workers).toHaveLength(0)
  open.value = true
  expect(state.value.status).toBe('loading')
  const [reader] = workers
  const message = reader.messages[0] as Extract<InspectionRequest, { inspect: Uint8Array }>
  expect(message.inspect).toEqual(original.bytes)
  expect(message.inspect.buffer).not.toBe(original.bytes.buffer)
  message.inspect.fill(0)
  deliver(reader, { champion: JSON.stringify(champion()) })
  expect(reader.terminate).toHaveBeenCalledOnce()
  expect(state.value).toMatchObject({ status: 'ready', bot: { total: 1 }, storage: 'browser', champion: champion(), comparison: undefined })
  if (state.value.status === 'ready') {
    expect(Object.isFrozen(state.value.bot.history[0])).toBe(true)
    expect('bytes' in state.value.bot).toBe(false)
  }
  expect(original.bytes).toEqual(save().bytes)
  expect(saveBot).not.toHaveBeenCalled()
  expect(JSON.stringify(session.$state)).not.toContain('sigma')
  refresh()
  deliver(workers[1], { failure: 'incompatible' })
  expect(state.value).toEqual({ status: 'incompatible' })
  expect(session.incompatibleSave).toBe(false)
  expect(session.canStart).toBe(true)
})

it('asks for the flights only when a page needs them, and never shows a champion without them', () => {
  for (const again of [false, true]) {
    for (const replay of [undefined, 'null', '{', JSON.stringify({ generation: 1, inputs: [], current: {} })]) {
      const receive = vi.fn()
      readChampion(save(), new AbortController().signal, receive, again)
      const reader = workers.at(-1)!
      expect(reader.messages).toEqual([again ? { inspect: save().bytes, replay: true } : { inspect: save().bytes }])
      deliver(reader, { champion: JSON.stringify(champion()), replay })
      expect(receive.mock.calls).toEqual([[again ? { status: 'error' } : { status: 'ready', champion: champion() }]])
      expect(reader.terminate).toHaveBeenCalledOnce()
    }
  }
})

it('finishes a read with flights although training saves meanwhile, but not after a change of bot', async () => {
  for (const [again, id, status] of [[true, 'a', 'error'], [false, 'a', 'changed'], [true, 'b', 'changed']] as const) {
    let bot = save()
    const receive = vi.fn()
    createBrainSource(() => bot).inspect(new AbortController().signal, receive, again)
    bot = { ...save(8), id, generation: 2, total: 2 }
    // Without its flights this report can only fail. "changed" would mean that the newer save cancelled it.
    deliver(workers.at(-1)!, { champion: JSON.stringify(champion()) })
    expect(receive.mock.calls).toEqual([[{ status }]])
  }
})

// IndexedDB can round-trip this extra cosmetic field. Freezing the copied
// non-empty typed array throws even though the checkpoint is valid.
const malformedLook = {
  name: 'Pip', palette: 'sunrise', expression: 'smile', accessory: 'none', extra: Uint8Array.of(1),
}

it('ends a failed metadata snapshot and allows an explicit retry after a cosmetic edit', async () => {
  const bot = { ...save(), look: malformedLook }
  vi.mocked(loadBot).mockResolvedValue(bot)
  const { session, open, state, refresh } = mount()
  await session.chooseBot()
  open.value = true
  const reply = { champion: JSON.stringify(champion()) }
  deliver(workers[0], reply)
  expect(workers[0].terminate).toHaveBeenCalledOnce()
  expect(state.value).toEqual({ status: 'error' })
  expect(session.canStart).toBe(true)
  expect(saveBot).not.toHaveBeenCalled()
  expect(bot.bytes).toEqual(save().bytes)
  expect(Object.isFrozen(bot.look)).toBe(false)

  session.renameBot('Kit')
  await nextTick()
  expect(workers).toHaveLength(1)
  refresh()
  deliver(workers[1], reply)
  expect(state.value).toMatchObject({ status: 'ready', bot: { name: 'Kit' }, storage: 'browser' })
  expect(saveBot).toHaveBeenCalledOnce()
})

it('clears a ready readout if a save acknowledgement supplies unfreezable metadata', async () => {
  const { session, open, state } = mount()
  await session.chooseBot()
  open.value = true
  deliver(workers[0], { champion: JSON.stringify(champion()) })
  expect(state.value.status).toBe('ready')
  vi.mocked(saveBot).mockImplementationOnce(async bot => ({ ...bot, revision: 2, look: malformedLook }))
  session.renameBot('Kit')
  await nextTick()
  expect(session.memory.status).toBe('saved')
  expect(state.value).toEqual({ status: 'error' })
  expect(workers).toHaveLength(1)
})

it('leaves the older champion marked as replaced when the newer metadata cannot be copied', async () => {
  const { session, open, state, refresh } = mount()
  await session.chooseBot('')
  session.start(config)
  open.value = true
  deliver(workers[0], { snapshot: snapshot(1), checkpoint: Uint8Array.of(7) })
  await nextTick()
  const first = { ...champion(), seed: session.seed }
  deliver(workers[1], { champion: JSON.stringify(first) })

  vi.mocked(saveBot).mockImplementationOnce(async bot => ({ ...bot, revision: 2, look: malformedLook }))
  vi.advanceTimersByTime(16)
  deliver(workers[0], { snapshot: snapshot(2), checkpoint: Uint8Array.of(8) })
  await nextTick()
  refresh()
  deliver(workers[2], { champion: JSON.stringify({ ...first, generation: 2, reference: reference('first') }) })
  expect(state.value).toMatchObject({
    status: 'ready', storage: 'replaced', champion: first, bot: { total: 1 }, newer: { total: 2, state: 'failed' },
  })
  session.cancel()
})

it.each([true, false])('keeps the open champion and offers the winner of the final exam (new champion: %s)', async changed => {
  const { session, open, state, refresh } = mount()
  await session.chooseBot('')
  session.start({ ...config, generations: 1 })
  open.value = true
  const exam = { pilots: 16, caves: 16, flown: 0 }
  const last = { ...snapshot(1), done: true, exam }
  deliver(workers[0], { snapshot: last, checkpoint: Uint8Array.of(7) })
  await nextTick()
  const first = { ...champion(), generations: 1, seed: session.seed }
  deliver(workers[1], { champion: JSON.stringify(first) })
  expect(state.value).toMatchObject({ status: 'ready', bot: { total: 1 } })

  const { summary: _, ...progress } = last
  for (let flown = 1; flown < 16; flown++) deliver(workers[0], { snapshot: { ...progress, exam: { ...exam, flown } } })
  const winner = changed ? comparison : undefined
  deliver(workers[0], { snapshot: { ...progress, comparison: winner, exam: { ...exam, flown: 16, finishes: 13 } }, checkpoint: Uint8Array.of(8) })
  await nextTick()
  expect(session.phase).toBe('done')
  expect(state.value).toMatchObject({ status: 'ready', champion: first })
  if (!changed) {
    // The same champion passed it. Her page stays as it is, with the result.
    expect(state.value).not.toHaveProperty('newer')
    expect(state.value).toMatchObject({ bot: { history: [{ exam: { finishes: 13 } }] } })
    return
  }
  expect(state.value).toMatchObject({ storage: 'replaced', newer: { generation: 1, total: 1, state: 'waiting' } })
  refresh()
  deliver(workers[2], { champion: JSON.stringify({ ...first, sigma: Math.fround(.03) }) })
  expect(state.value).toMatchObject({ status: 'ready', champion: { sigma: Math.fround(.03) }, bot: { total: 1 } })
  expect(state.value).not.toHaveProperty('newer')
})

function run(ms: number) {
  const frames = [0, ms].map(t => ({
    t, x: 2, y: 1, a: 0, hp: t ? 0 : 100, memory: Array(memoryCells).fill(0),
    choices: [0, 0] as [number, number], jets: [0, 0, 0, 0] as [number, number, number, number], rays: Array.from({ length: 22 }, () => [3, 5]),
  }))
  const tape = {
    length: 128, height: 44, gate: 64, finish: 123, checkpoints: [{ x: 64 }],
    roof: [[0, 40], [128, 40]], floor: [[0, 0], [128, 0]], frames,
  }
  return { finished: false, checkpoint: false, progress: .5, hp: 0, ms, tape }
}
const stats = { trials: 8, completion: 0, progress: .4, meanHp: 0, medianMs: null }
const comparison = { seed: 56, early: run(500), latest: run(750), earlyStats: stats, latestStats: stats }

it('allows a longer median finish in other room draws without extending the replay clock', () => {
  const level: unknown = drawn[0]
  if (!validLevelView(level)) throw Error('Invalid room fixture')
  const result = { ...stats, completion: 1, medianMs: level.timeLimitMs + 1 }
  const flight = (ms: number) => ({ ...run(ms), tape: { level, frames: run(ms).tape.frames } })
  expect(validFlown(flight(750), result)).toBe(true)
  expect(validFlown({ ...flight(750), deadlineMs: 749 }, result)).toBe(false)
  expect(validFlown(flight(level.timeLimitMs + 1), result)).toBe(false)
  expect(validFlown(flight(750), { ...result, medianMs: level.rooms.length * 36000 + 1 })).toBe(false)
})

function hide(hidden: boolean) {
  Object.assign(document, { hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

it.each([
  { roof: [] }, { floor: [[0, 0], [128, NaN]] }, { gate: Infinity },
  { checkpoints: [{ x: 64, window: [3] }] }, { extra: Uint8Array.of(1) },
])('keeps the champion without a damaged optional recording %o', async damage => {
  const { session, open, state } = mount()
  await session.chooseBot('')
  session.start(config)
  open.value = true
  const broken = structuredClone(comparison)
  Object.assign(broken.latest.tape, damage)
  deliver(workers[0], { snapshot: snapshot(1, broken), checkpoint: Uint8Array.of(7) })
  deliver(workers[1], { champion: JSON.stringify({ ...champion(), seed: session.seed }) })
  expect(state.value).toMatchObject({ status: 'ready', comparison: undefined })
  expect(session.snapshot?.comparison).toBe(broken)
  expect(workers[1].terminate).toHaveBeenCalledOnce()
  session.cancel()
})

it('keeps only the exact reply’s latest flight, without touching live training, pace or the save queue', async () => {
  vi.mocked(listBots).mockResolvedValue([])
  vi.mocked(loadBot).mockResolvedValue(undefined)
  vi.mocked(saveBot).mockRejectedValue(new DOMException('Full', 'QuotaExceededError'))
  const { session, open, state, refresh } = mount()
  await session.chooseBot()
  open.value = true
  expect(state.value.status).toBe('unavailable')
  expect(workers).toHaveLength(0)
  session.start(config)
  const [training] = workers
  const first = snapshot(1, comparison)
  deliver(training, { snapshot: first, checkpoint: Uint8Array.of(10) })
  expect(session.memory.status).toBe('saving')
  await nextTick()
  expect(session.memory.status).toBe('tab')
  const result = { ...champion(), seed: session.seed }
  deliver(workers[1], { champion: JSON.stringify(result) })
  expect(state.value).toMatchObject({ status: 'ready', bot: { total: 1 }, storage: 'tab', comparison })
  const frozen = state.value
  if (frozen.status !== 'ready') throw new Error('Expected the first completed pilot')
  expect(frozen.comparison?.latest).not.toBe(comparison.latest)
  expect(Object.isFrozen(frozen.comparison?.latest.tape.frames[0].memory)).toBe(true)
  expect(training.messages).toHaveLength(1)
  vi.advanceTimersByTime(16)
  expect(training.messages[1]).toBe('advance')
  hide(true)
  deliver(training, { snapshot: snapshot(2), checkpoint: Uint8Array.of(11) })
  hide(false)
  expect(session.snapshot?.comparison).toBe(comparison)
  expect(state.value).toMatchObject({ status: 'ready', storage: 'replaced', newer: { total: 2, generation: 2, state: 'waiting' } })
  expect(workers).toHaveLength(2)
  refresh()
  expect(workers[2].messages).toEqual([{ inspect: Uint8Array.of(11) }])
  expect(state.value).toMatchObject({ status: 'ready', newer: { state: 'loading' } })
  deliver(workers[2], { failure: 'error' })
  expect(state.value).toMatchObject({ status: 'ready', newer: { state: 'failed' } })
  if (state.value.status === 'ready') expect(state.value.champion).toBe(frozen.champion)
  refresh()
  deliver(workers[3], { champion: JSON.stringify({ ...result, generation: 2, reference: reference('first') }) })
  expect(state.value).toMatchObject({ status: 'ready', bot: { total: 2 }, comparison: undefined })
  vi.advanceTimersByTime(16)
  expect(training.messages.slice(1)).toEqual(['advance', 'advance'])
  expect(training.terminate).not.toHaveBeenCalled()
  deliver(training, { snapshot: snapshot(3, comparison) })
  expect(session.checkpointMissed).toBe(true)
  expect(state.value).toMatchObject({ status: 'ready', bot: { total: 2 }, comparison: undefined })
})

it('invalidates a pending request and a ready result even for a replacement with identical metadata', async () => {
  const { session, open, state } = mount()
  await session.chooseBot()
  open.value = true
  const [old] = workers
  const late = old.onmessage!.bind(old)
  vi.mocked(loadBot).mockResolvedValue(save(8))
  const selecting = session.chooseBot('a')
  expect(old.terminate).toHaveBeenCalledOnce()
  expect(state.value).toEqual({ status: 'unavailable' })
  await selecting
  expect(state.value).toEqual({ status: 'loading' })
  expect(workers[1].messages).toEqual([{ inspect: save(8).bytes }])
  late(new MessageEvent('message', { data: { champion: JSON.stringify(champion()) } }))
  expect(state.value).toEqual({ status: 'loading' })
  deliver(workers[1], { champion: JSON.stringify(champion()) })
  const before = state.value
  if (before.status !== 'ready') throw new Error('Expected a ready pilot')
  session.renameBot('Kit')
  expect(state.value).toMatchObject({ storage: 'saving', bot: { name: 'Kit' } })
  await nextTick()
  expect(state.value).toMatchObject({ storage: 'browser', bot: { name: 'Kit', revision: 2 } })
  if (state.value.status === 'ready') expect(state.value.champion).toBe(before.champion)
  await session.chooseBot('')
  expect(state.value).toEqual({ status: 'unavailable' })
  vi.mocked(loadBot).mockRejectedValue(new DOMException('bad save', 'DataError'))
  await session.chooseBot('a')
  expect(state.value).toEqual({ status: 'incompatible' })
  expect(workers).toHaveLength(2)
})

it('aborts on close, page deactivation, document hiding, and unmount', async () => {
  const { session, open, state, active, refresh } = mount()
  await session.chooseBot()
  open.value = true
  open.value = false
  expect(workers[0].terminate).toHaveBeenCalledOnce()
  open.value = true
  active.value = false
  await nextTick()
  expect(workers[1].terminate).toHaveBeenCalledOnce()
  expect(state.value).toEqual({ status: 'idle' })
  refresh()
  expect(workers).toHaveLength(2)
  active.value = true
  await nextTick()
  hide(true)
  expect(workers[2].terminate).toHaveBeenCalledOnce()
  expect(state.value).toEqual({ status: 'idle' })
  hide(false)
  unmount!()
  unmount = undefined
  expect(workers[3].terminate).toHaveBeenCalledOnce()
  expect(state.value).toEqual({ status: 'idle' })
})

it('ignores a queued refresh after a non-cached panel unmounts', async () => {
  const { session, open, state, refresh } = mount(false)
  await session.chooseBot()
  open.value = true
  const queued = Promise.resolve().then(refresh)
  unmount!()
  unmount = undefined
  await queued
  expect(workers).toHaveLength(1)
  expect(workers[0].terminate).toHaveBeenCalledOnce()
  expect(state.value).toEqual({ status: 'idle' })
})

it('clears the same bot immediately on a library switch even before selection metadata changes', async () => {
  const { session, open, state, refresh } = mount()
  // The account build publishes this key before clearing the old selection.
  const account = Object.assign(session, { libraryKey: 0 })
  await session.chooseBot()
  open.value = true
  const late = workers[0].onmessage!.bind(workers[0])
  account.libraryKey++
  expect(workers[0].terminate).toHaveBeenCalledOnce()
  refresh()
  expect(workers).toHaveLength(1)
  late(new MessageEvent('message', { data: { champion: JSON.stringify(champion()) } }))
  expect(state.value).toEqual({ status: 'unavailable' })
  await session.chooseBot('a')
  deliver(workers[1], { champion: JSON.stringify(champion()) })
  expect(state.value.status).toBe('ready')
  hide(true)
  account.libraryKey++
  hide(false)
  expect(workers).toHaveLength(2)
  expect(state.value).toEqual({ status: 'unavailable' })
})

it('aborts when a new checkpoint outruns the reader and never substitutes another generation or a broken replay', async () => {
  const { session, open, state, refresh } = mount()
  await session.chooseBot('')
  session.start(config)
  open.value = true
  const [training] = workers
  deliver(training, { snapshot: snapshot(1, comparison), checkpoint: Uint8Array.of(7) })
  const late = workers[1].onmessage!.bind(workers[1])
  const broken = structuredClone(comparison)
  broken.latest.tape.frames[0].memory.pop()
  vi.advanceTimersByTime(16)
  deliver(training, { snapshot: snapshot(2, broken), checkpoint: Uint8Array.of(8) })
  expect(workers[1].terminate).toHaveBeenCalledOnce()
  expect(state.value).toEqual({ status: 'changed' })
  expect(workers).toHaveLength(2)
  refresh()
  late(new MessageEvent('message', { data: { champion: JSON.stringify(champion()) } }))
  expect(state.value).toEqual({ status: 'loading' })
  const result = { ...champion(), seed: session.seed, generation: 2, reference: reference('first') }
  deliver(workers[2], { champion: JSON.stringify(result) })
  expect(state.value).toMatchObject({ status: 'ready', bot: { total: 2 }, comparison: undefined })
  session.cancel()
})

it('terminates on malformed data, worker failure or timeout and never publishes a late result', async () => {
  const { session, open, state, refresh } = mount()
  await session.chooseBot()
  open.value = true
  deliver(workers[0], { champion: '{bad data' })
  expect(state.value).toEqual({ status: 'error' })
  refresh()
  const late = workers[1].onmessage!.bind(workers[1])
  refresh()
  late(new MessageEvent('message', { data: { champion: JSON.stringify(champion()) } }))
  expect(state.value).toEqual({ status: 'loading' })
  workers[2].onmessageerror?.(new MessageEvent('messageerror'))
  expect(state.value).toEqual({ status: 'error' })
  refresh()
  vi.advanceTimersByTime(15_000)
  expect(state.value).toEqual({ status: 'error' })
  for (const worker of workers) expect(worker.terminate).toHaveBeenCalledOnce()
  expect(saveBot).not.toHaveBeenCalled()
})

const flight: Measured = {
  finished: true, progress: 1, gates: 1, gateCount: 1, missed: 0, back: 0, middle: .8, lost: 12, time: 11.4,
  near: 3.1, still: .2, detour: .12, up: 1.2, down: .9, left: .3, right: 1.1, jumpy: 2.7, high: .6, bobs: 1,
}
const changes = (): Changes => ({
  from: 'previous', before: Array.from({ length: 16 }, () => ({ ...flight })),
  after: Array.from({ length: 16 }, () => ({ ...flight, finished: false, middle: null, detour: null, high: null })),
  earned: { finish: 0, near: -62 },
})

it('compares before and after from a copy of the save, and drops an answer for an older save', () => {
  let bot = save()
  const source = createBrainSource(() => bot)
  const receive = vi.fn()
  source.measureChanges(new AbortController().signal, receive)
  const worker = workers.at(-1)!
  expect(worker.messages).toEqual([{ measure: bot.bytes }])
  deliver(worker, { changes: JSON.stringify(changes()) })
  expect(receive).toHaveBeenLastCalledWith({ status: 'ready', changes: changes() })
  expect(worker.terminate).toHaveBeenCalledOnce()

  // A new bot after one generation: the answer says that there is nothing to compare yet.
  const alone: Changes = { ...changes(), from: 'none', before: changes().after }
  source.measureChanges(new AbortController().signal, receive)
  deliver(workers.at(-1)!, { changes: JSON.stringify(alone) })
  expect(receive).toHaveBeenLastCalledWith({ status: 'ready', changes: alone })

  source.measureChanges(new AbortController().signal, receive)
  bot = save(8)
  deliver(workers.at(-1)!, { changes: JSON.stringify(changes()) })
  expect(receive).toHaveBeenLastCalledWith({ status: 'changed' })

  source.measureChanges(new AbortController().signal, receive)
  deliver(workers.at(-1)!, { failure: 'incompatible' })
  expect(receive).toHaveBeenLastCalledWith({ status: 'incompatible' })

  const aborted = new AbortController(), count = receive.mock.calls.length
  source.measureChanges(aborted.signal, receive)
  aborted.abort()
  expect(workers.at(-1)!.terminate).toHaveBeenCalledOnce()
  createBrainSource(() => undefined).measureChanges(new AbortController().signal, receive)
  expect(receive.mock.calls.slice(count)).toEqual([[{ status: 'unavailable' }]])
})

it('shows no comparison that is incomplete or out of range', () => {
  const bot = save()
  const broken = (edit: (value: any) => void) => {
    const value = changes()
    edit(value)
    return JSON.stringify(value)
  }
  for (const reply of [
    { champion: '{}' }, { changes: '{' }, { changes: 'null' }, { changes: 7 },
    { changes: broken(v => { v.from = 'someone' }) },
    { changes: broken(v => { v.before.pop() }) },
    { changes: broken(v => { delete v.after[3].near }) },
    { changes: broken(v => { v.after[3].time = null }) },
    { changes: broken(v => { v.after[3].bobs = -1 }) },
    { changes: broken(v => { v.after[3].progress = 1.5 }) },
    { changes: broken(v => { v.after[3].finished = 1 }) },
    { changes: broken(v => { v.earned.near = 'many' }) },
    { changes: broken(v => { delete v.earned }) },
  ]) {
    const receive = vi.fn()
    createBrainSource(() => bot).measureChanges(new AbortController().signal, receive)
    deliver(workers.at(-1)!, reply)
    expect(receive.mock.calls, JSON.stringify(reply).slice(0, 80)).toEqual([[{ status: 'error' }]])
  }
})
