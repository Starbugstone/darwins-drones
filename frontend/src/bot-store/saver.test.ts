import { AsyncLocalStorage } from 'node:async_hooks'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defaultConfig } from '../types'
import { storage } from './storage.fixture'
import type { BotSave } from './index'

type Message = { data: unknown }
type Scope = { onmessage?: (event: Message) => void; postMessage: (data: unknown) => void }

// The real worker code behind a stand-in for the browser's Worker. A test can break it at any step.
const lab = vi.hoisted(() => ({
  refuse: false,
  /** Sees each answer before the page does. Returns what arrives, or nothing at all. */
  answer: (data: unknown): { data: unknown } | undefined => ({ data }),
  /** Loses the worker once it has been sent the whole save. Its code runs on, and gets the save when this settles. */
  lost: undefined as Promise<void> | undefined,
  workers: [] as { name?: string, parts: number[], stopped: boolean, crash: () => void, say: (data: unknown) => void, idle: Promise<unknown> }[],
}))

vi.mock('./save.worker.ts?worker&inline', () => ({
  default: class {
    onmessage: ((event: Message) => void) | null = null
    onerror: ((event: { preventDefault: () => void }) => void) | null = null
    onmessageerror = null
    #scope: Promise<Scope>
    #log: (typeof lab.workers)[number]
    constructor(options?: { name?: string }) {
      if (lab.refuse) throw new DOMException('Refused', 'SecurityError')
      const scope: Scope = {
        postMessage: data => {
          const reply = lab.answer(data)
          if (reply && !this.#log.stopped) this.#log.say(reply.data)
        },
      }
      this.#log = {
        name: options?.name, parts: [], stopped: false, idle: Promise.resolve(),
        crash: () => this.onerror?.({ preventDefault() {} }),
        say: data => this.onmessage?.({ data: structuredClone(data) }),
      }
      lab.workers.push(this.#log)
      this.#scope = load(scope)
    }
    postMessage(data: unknown, transfer: Transferable[] = []) {
      const lost = data instanceof Uint8Array ? lab.lost : undefined
      if (data instanceof Uint8Array) {
        this.#log.parts.push(data.length)
        if (lost) queueMicrotask(this.#log.crash)
      }
      const event = { data: structuredClone(data, { transfer }) }
      this.#log.idle = this.#scope.then(async scope => {
        await lost
        if (!this.#log.stopped || lost) return inside.run(scope, () => scope.onmessage!(event))
      })
    }
    terminate() { this.#log.stopped = true }
  },
}))

// Every worker runs its own copy of the module, and `self` means the worker whose code is running.
const inside = new AsyncLocalStorage<Scope>()
let loading: Promise<unknown> = Promise.resolve()
function load(scope: Scope): Promise<Scope> {
  const ready = loading.then(() => inside.run(scope, async () => {
    vi.resetModules()
    await import('./save.worker')
    return scope
  }))
  loading = ready
  return ready
}

let store: typeof import('./index')
let db: ReturnType<typeof storage>['db']

beforeEach(async () => {
  Object.assign(lab, { refuse: false, answer: (data: unknown) => ({ data }), lost: undefined, workers: [] })
  vi.resetModules()
  store = await import('./index')
  db = storage().db
  vi.stubGlobal('self', {
    set onmessage(receive: Scope['onmessage']) { inside.getStore()!.onmessage = receive },
    postMessage: (data: unknown) => inside.getStore()!.postMessage(data),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function bot(extra: Partial<BotSave> = {}): BotSave {
  return {
    id: 'a', name: 'Pip', revision: 0, updated: 0, total: 1, config: defaultConfig(), seed: 42, generation: 1,
    done: false, size: 0, bytes: Uint8Array.of(1, 2, 3), history: [], ...extra,
  }
}

const mb = 1024 * 1024
const next = (saved: BotSave, value: number) =>
  ({ ...saved, total: saved.total + 1, generation: saved.generation + 1, bytes: Uint8Array.of(value) })

it('stores the same record from the worker as from the page, taking a large save in parts', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(100)
  // A view into a larger buffer. Only the view may be stored.
  const bytes = Uint8Array.from({ length: 9 * mb + 3 }, (_, i) => i * 7 + (i >> 16)).subarray(3)
  const input = bot({ bytes })
  const saved = await store.saveBot(input)
  expect(lab.workers).toMatchObject([{ name: 'save', parts: [4 * mb, 4 * mb, mb], stopped: true }])
  const byWorker = { meta: db.bots.get('a'), bytes: db.checkpoints.get('a')!, slot: [...db.guest] }
  expect(byWorker.bytes.buffer.byteLength).toBe(9 * mb)
  const { bytes: _, ...meta } = saved
  expect((await store.listBots())[0]).toEqual(meta)
  expect(Buffer.compare((await store.loadBot('a'))!.bytes, bytes)).toBe(0)

  lab.refuse = true
  db = storage().db
  await store.saveBot(input)
  expect(lab.workers).toHaveLength(1)
  expect({ meta: db.bots.get('a'), slot: [...db.guest] }).toEqual({ meta: byWorker.meta, slot: byWorker.slot })
  expect(Buffer.compare(db.checkpoints.get('a')!, byWorker.bytes)).toBe(0)
})

it('keeps the first committed save and refuses a stale one from another tab', async () => {
  const first = await store.saveBot(bot())
  const second = await store.saveBot(next(first, 2))
  expect(second.revision).toBe(2)
  await expect(store.saveBot(next(first, 9))).rejects.toMatchObject({
    name: 'ConflictError', message: 'Bot save conflict. Reload the latest checkpoint.',
  })
  expect(await store.loadBot('a')).toEqual(second)
  expect(db.checkpoints.get('a')).toEqual(Uint8Array.of(2))
})

it('commits exactly one body and its matching bytes when two workers race from the same revision', async () => {
  const first = await store.saveBot(bot())
  // Each worker computes its digest before opening a transaction. Either can get there first.
  const inputs = (['racer', 'scout'] as const).map((chassis, i) => ({
    ...next(first, i ? 9 : 2),
    look: { name: 'Pip', chassis, palette: 'mint', accessory: 'none', expression: 'grin' },
  }))
  const results = await Promise.allSettled(inputs.map(store.saveBot))
  expect(results.filter(result => result.status === 'rejected')).toMatchObject([{
    reason: { name: 'ConflictError', message: 'Bot save conflict. Reload the latest checkpoint.' },
  }])
  const winner = results.findIndex(result => result.status === 'fulfilled')
  expect(results[winner]).toMatchObject({ status: 'fulfilled', value: { revision: 2 } })
  expect(await store.loadBot('a')).toEqual({ ...inputs[winner], revision: 2, updated: expect.any(Number), size: 1 })
})

it('reports a full disk exactly as before, and goes on in a worker once there is room', async () => {
  const saved = await store.saveBot(bot())
  db.full = true
  await expect(store.saveBot(next(saved, 2))).rejects.toMatchObject({ name: 'QuotaExceededError', message: 'Local bot storage quota exceeded.' })
  db.full = false
  expect(await store.loadBot('a')).toEqual(saved)
  await store.saveBot(next(saved, 2))
  expect(lab.workers).toHaveLength(3)
  expect(await store.loadBot('a')).toMatchObject({ revision: 2, bytes: Uint8Array.of(2) })
})

it.each([
  ['before its first answer', (data: unknown) => data === 0 ? undefined : { data }, false],
  ['after storing the save', (data: unknown) => data === true ? undefined : { data }, true],
] as const)('saves on the page when the worker falls silent %s', async (_, answer, stored) => {
  const before = await store.saveBot(bot())
  const wait = setTimeout
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  // Let the database commit on its own turn, but control the worker's silence.
  const schedule = setTimeout
  vi.stubGlobal('setTimeout', (run: () => void, ms: number) => ms ? schedule(run, ms) : wait(run, 0))
  const dropped = new Promise<void>(resolve => {
    lab.answer = data => {
      const reply = answer(data)
      if (!reply) resolve()
      return reply
    }
  })
  const saving = store.saveBot(next(before, 2))
  await dropped
  const worker = lab.workers.at(-1)!
  vi.advanceTimersByTime(14_999)
  expect(worker.stopped).toBe(false)
  expect(db.bots.get('a')!.revision).toBe(stored ? 2 : 1)
  vi.advanceTimersByTime(1)
  expect(worker.stopped).toBe(true)
  const second = await saving
  expect(second).toMatchObject({ revision: 2, bytes: Uint8Array.of(2) })
  expect(await store.loadBot('a')).toEqual(second)
  // This page has seen its worker fail, so it never waits for one again.
  expect(await store.saveBot(next(second, 3))).toMatchObject({ revision: 3 })
  expect(lab.workers).toHaveLength(2)
})

it('saves on the page when the worker crashes, or never starts', async () => {
  const saved = await store.saveBot(bot())
  lab.answer = () => { lab.workers.at(-1)!.crash(); return undefined }
  expect(await store.saveBot(next(saved, 2))).toMatchObject({ revision: 2 })
  expect(await store.loadBot('a')).toMatchObject({ revision: 2, bytes: Uint8Array.of(2) })
  expect(lab.workers.at(-1)!.stopped).toBe(true)

  vi.resetModules()
  store = await import('./index')
  lab.refuse = true
  expect(await store.saveBot({ ...next(saved, 3), revision: 2 })).toMatchObject({ revision: 3 })
  expect(await store.loadBot('a')).toMatchObject({ revision: 3, bytes: Uint8Array.of(3) })
})

it('never takes the word of a worker whose saves the page cannot find', async () => {
  // As if the browser gave the worker a storage of its own.
  lab.answer = data => ({ data: typeof data === 'number' ? true : data })
  expect(await store.saveBot(bot())).toMatchObject({ revision: 1 })
  expect(await store.loadBot('a')).toMatchObject({ revision: 1, bytes: Uint8Array.of(1, 2, 3) })
  expect(lab.workers).toHaveLength(1)
})

it.each(['at the same time', 'after the page'] as const)('stores a save once when a lost worker still writes it %s', async order => {
  const first = await store.saveBot(bot())
  let wake!: () => void
  const asleep = new Promise<void>(resolve => { wake = resolve })
  lab.lost = order === 'after the page' ? asleep : Promise.resolve()
  // A new level, so writing it twice would also archive the level before it twice.
  const second = await store.saveBot({ ...next(first, 2), seed: 43, generation: 1 })
  const stored = structuredClone({ bots: [...db.bots], checkpoints: [...db.checkpoints], levels: db.levels, guest: [...db.guest] })
  wake()
  await lab.workers.at(-1)!.idle
  expect(lab.workers.at(-1)!.parts).toEqual([1])
  expect({ bots: [...db.bots], checkpoints: [...db.checkpoints], levels: db.levels, guest: [...db.guest] }).toEqual(stored)
  expect(db.levels).toHaveLength(1)
  expect(await store.loadBot('a')).toEqual(second)
  expect(second.revision).toBe(2)
})

it.each(['first', 'later'] as const)('never brings a released bot back when a lost worker still holds its %s save', async which => {
  let saved = which === 'later' ? await store.saveBot(bot()) : undefined
  let wake!: () => void
  lab.lost = new Promise<void>(resolve => { wake = resolve })
  saved = await store.saveBot(saved ? next(saved, 2) : bot())
  expect((await store.guest.release('a', saved.revision, 'fresh')).active).toBeUndefined()
  const released = structuredClone({ guest: [...db.guest], levels: db.levels })
  const late = lab.workers.at(-1)!, answers = vi.fn()
  lab.answer = data => { answers(data); return { data } }
  wake()
  await late.idle
  expect(answers.mock.calls).toEqual([[false]])
  expect([...db.bots, ...db.checkpoints]).toEqual([])
  expect({ guest: [...db.guest], levels: db.levels }).toEqual(released)
  // Its answer reaches nobody either, even if the browser still delivers it.
  late.say(true)
  late.say(0)
  expect(late.parts).toHaveLength(1)
})
