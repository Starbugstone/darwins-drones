import { afterEach, expect, it, vi } from 'vitest'
import { defaultConfig } from '../types'
import { listBots, loadBot, saveBot, type BotMeta, type BotSave } from './index'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function bot(): BotSave {
  return {
    id: 'a', name: 'Pip', revision: 0, updated: 0, total: 1, config: defaultConfig(),
    seed: 42, generation: 1, done: false, size: 0, bytes: Uint8Array.of(9, 2, 3).subarray(1),
    history: [{
      generation: 1, evaluated: 256, population: 256, done: false,
      summary: { best: 1, median: 0, completion: 0, progress: 0, meanHp: 1, terms: {} },
      sample: { generation: 1, length: 1, height: 1, gate: 1, finish: 1, roof: [], floor: [], tracks: [] },
    }],
  }
}

function request<T>(value: T) {
  const event = { result: structuredClone(value), onsuccess: () => {} }
  queueMicrotask(() => event.onsuccess())
  return event
}

// Keep raw records accessible for corruption tests. Publish writes only at commit.
function storage(oldVersion = 0) {
  const bots = new Map<string, BotMeta & { integrity?: string }>()
  const checkpoints = new Map<string, Uint8Array>()
  const levels: BotMeta[] = []
  const db = { bots, checkpoints, levels, error: undefined as DOMException | undefined }
  const transaction = vi.fn((_stores: string[], _mode: IDBTransactionMode) => {
    const writes: (() => void)[] = []
    const write = (value: Uint8Array, key: string) => writes.push(() => checkpoints.set(key, structuredClone(value)))
    const stores = {
      bots: {
        get: (id: string) => request(bots.get(id)),
        getAll: () => request(Array.from(bots.values())),
        put: (meta: BotMeta) => writes.push(() => bots.set(meta.id, structuredClone(meta))),
      },
      checkpoints: { get: (id: string) => request(checkpoints.get(id)), put: write, add: write },
      levels: { add: (meta: BotMeta) => writes.push(() => levels.push(structuredClone(meta))) },
    }
    const tx = {
      objectStore: (name: keyof typeof stores) => stores[name],
      oncomplete: () => {}, onabort: () => {}, error: db.error,
    }
    setTimeout(() => {
      if (tx.error) return tx.onabort()
      writes.forEach(commit => commit())
      tx.oncomplete()
    }, 0)
    return tx
  })
  const createObjectStore = vi.fn()
  const open = vi.fn((_name: string, version: number) => {
    const result = { transaction, close: vi.fn(), createObjectStore }
    const event = { result, onsuccess: () => {}, onupgradeneeded: (_event: { oldVersion: number }) => {} }
    queueMicrotask(() => {
      if (oldVersion < version) event.onupgradeneeded({ oldVersion })
      oldVersion = version
      event.onsuccess()
    })
    return event
  })
  vi.stubGlobal('indexedDB', { open })
  return { db, transaction, open, createObjectStore }
}

it('lists recent metadata without loading checkpoints or exposing internal digests', async () => {
  const { transaction, createObjectStore } = storage()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(100)
  const saved = await saveBot(bot())
  clock.mockReturnValue(101)
  await saveBot({ ...bot(), id: 'b' })
  const list = await listBots()
  expect(createObjectStore.mock.calls.map(([name]) => name)).toEqual(['bots', 'checkpoints', 'levels'])
  expect(list.map(item => item.id)).toEqual(['b', 'a'])
  expect(transaction).toHaveBeenLastCalledWith(['bots'], 'readonly')
  expect(list[0]).not.toHaveProperty('bytes')
  expect(list[0]).not.toHaveProperty('integrity')
  expect(await loadBot('a')).toEqual(saved)
})

it('copies just the view at call time and keeps samples out of metadata', async () => {
  const { db } = storage()
  const input = bot()
  input.name = '  E\u0301' + '🪐'.repeat(23) + ' '
  const pending = saveBot(input)
  input.bytes[0] = 4
  const { bytes, ...meta } = await pending
  expect(input.bytes).toEqual(Uint8Array.of(4, 3))
  expect(bytes).toEqual(Uint8Array.of(2, 3))
  expect(bytes.buffer.byteLength).toBe(2)
  expect(meta).toMatchObject({ name: 'É' + '🪐'.repeat(23), revision: 1, size: 2 })
  expect(meta.updated).toBeGreaterThan(0)
  expect(db.bots.get('a')!.history[0]).not.toHaveProperty('sample')
  expect(db.checkpoints.get('a')).toEqual(bytes)
})

it('reloads compact validation stats without retaining tapes or extra fields', async () => {
  const { db } = storage()
  const input = bot()
  const seeds: [number, number, number] = [11, 22, 33]
  const initial = { trials: 768, completion: 0, progress: .2, meanHp: 1, medianMs: null }
  const stats = { trials: 3, completion: 1, progress: 1, meanHp: 70, medianMs: 1250 }
  const tape = { frames: [1, 2, 3] }
  const validation = {
    seeds, initial: { ...initial, tape }, tape,
    champions: [{ generation: 1, stats: initial }, { generation: 10, stats: { ...stats, tape }, tape }],
  }
  const update = { ...input.history[0], generation: 10, done: true, validation }
  await saveBot({ ...input, generation: 10, total: 10, done: true, history: [update] })
  const loaded = await loadBot(input.id)
  expect(loaded?.history).toStrictEqual([{
    generation: 10, evaluated: 256, population: 256, done: true, summary: update.summary,
    validation: { seeds, initial, champions: [{ generation: 1, stats: initial }, { generation: 10, stats }] },
  }])
  const stored = db.bots.get(input.id)!.history[0]
  Reflect.deleteProperty(stored, 'validation')
  await expect(loadBot(input.id)).rejects.toMatchObject({ name: 'DataError' })
})

it('rejects invalid names before accessing storage', async () => {
  for (const name of ['  ', 'a\u200Fb', '🪐'.repeat(25)]) {
    await expect(saveBot({ ...bot(), name })).rejects.toMatchObject({ name: 'DataError' })
  }
})

it('rejects stale writes and archives prior level summaries even on a repeated seed', async () => {
  const { db, transaction } = storage()
  const current = await saveBot(bot())
  const saved = await saveBot({ ...current, total: 2, bytes: Uint8Array.of(4, 5) })
  expect(transaction).toHaveBeenLastCalledWith(['bots', 'checkpoints', 'levels'], 'readwrite')
  await expect(saveBot(current)).rejects.toMatchObject({ name: 'ConflictError' })
  expect(await loadBot('a')).toEqual(saved)
  expect(saved.revision).toBe(2)
  expect(db.levels).toMatchObject([{ id: 'a', seed: 42, history: current.history }])
  db.checkpoints.set('a', current.bytes)
  await expect(loadBot('a')).rejects.toMatchObject({ name: 'DataError' })
})

it('never treats an existing record with a damaged revision as a fresh bot', async () => {
  const { db } = storage()
  const original = await saveBot(bot())
  const damaged = { ...db.bots.get('a')!, revision: 0 }
  db.bots.set('a', damaged)
  await expect(saveBot({ ...bot(), bytes: Uint8Array.of(42) })).rejects.toMatchObject({ name: 'ConflictError' })
  expect(db.bots.get('a')).toEqual(damaged)
  expect(db.checkpoints.get('a')).toEqual(original.bytes)
  expect(db.levels).toEqual([])
})

it('rejects equal-length bytes swapped between bots, shifted or shortened', async () => {
  const { db } = storage()
  const a = await saveBot(bot())
  const b = await saveBot({ ...bot(), id: 'b', bytes: Uint8Array.of(7, 8) })
  for (const wrong of [b.bytes, Uint8Array.of(a.bytes[1], 0), a.bytes.slice(1), bot().bytes]) {
    db.checkpoints.set('a', wrong)
    await expect(loadBot('a')).rejects.toMatchObject({ name: 'DataError' })
    expect(db.checkpoints.get('a')).toBe(wrong)
  }
  db.checkpoints.delete('a')
  await expect(loadBot('a')).rejects.toMatchObject({ name: 'DataError' })
  expect(await loadBot('b')).toEqual(b)
})

it('binds the key, level, revision and progression to the bytes', async () => {
  const { db } = storage()
  await saveBot(bot())
  const meta = db.bots.get('a')!
  const changes = [
    { id: 'b' }, { revision: 2 }, { seed: 43 }, { total: 2 }, { generation: 2 }, { done: true },
    { history: [] }, { config: { ...meta.config, weights: { ...meta.config.weights, spin: 0 } } },
  ]
  for (const change of changes) {
    db.bots.set('a', { ...meta, ...change })
    await expect(loadBot('a')).rejects.toMatchObject({ name: 'DataError' })
  }
  db.bots.set('b', { ...meta, id: 'b' })
  db.checkpoints.set('b', db.checkpoints.get('a')!)
  await expect(loadBot('b')).rejects.toMatchObject({ name: 'DataError' })
})

it('archives the original single-room rules and binds the new route and choices to its checkpoint', async () => {
  const { db } = storage()
  const input = bot()
  delete input.config.route
  const legacy = await saveBot(input)
  expect(await loadBot(input.id)).toStrictEqual(legacy)
  const next = await saveBot({
    ...legacy, total: 2, bytes: Uint8Array.of(6, 8),
    config: {
      ...legacy.config, style: 'custom',
      route: { version: 4, seed: 91, screens: 2, picks: [4, 0] },
      sections: [{ shape: 'rise', difficulty: 'easy' }, { shape: 'dip', difficulty: 'medium' }],
    },
  })
  expect(db.levels[0].config).toStrictEqual(legacy.config)
  expect(await loadBot(input.id)).toStrictEqual(next)
  const stored = db.bots.get(input.id)!
  for (const change of [{ seed: 90 }, { screens: 3 }, { picks: [0, 4] }]) {
    stored.config.route = { ...next.config.route!, ...change }
    await expect(loadBot(input.id)).rejects.toMatchObject({ name: 'DataError' })
  }
})

it('keeps name, appearance and visible count editable independently of progress', async () => {
  const { db } = storage()
  const original = await saveBot(bot())
  const meta = db.bots.get('a')!
  meta.config.visible = 0
  meta.name = 'Nova'
  meta.look = { name: 'Nova', palette: 'sky', expression: 'smile', accessory: 'none' }
  const changed = (await loadBot('a'))!
  expect(changed).toMatchObject({ name: 'Nova', look: meta.look, config: { visible: 0 }, bytes: original.bytes })
  const saved = await saveBot(changed)
  expect(await loadBot('a')).toEqual({ ...changed, revision: 2, updated: saved.updated })
})

it('leaves old records listed and intact, refusing to load or overwrite them', async () => {
  const { db, open, createObjectStore } = storage(1)
  const { bytes, ...legacy } = { ...bot(), revision: 1, size: 2 }
  db.bots.set('a', legacy)
  db.checkpoints.set('a', bytes.slice())
  expect(await listBots()).toEqual([legacy])
  expect(open).toHaveBeenCalledWith('darwins-drones-bots', 2)
  expect(createObjectStore).not.toHaveBeenCalled()
  await expect(loadBot('a')).rejects.toMatchObject({ name: 'DataError' })
  await expect(saveBot({ ...legacy, bytes })).rejects.toMatchObject({ name: 'DataError' })
  expect(db.bots.get('a')).toEqual(legacy)
  expect(db.checkpoints.get('a')).toEqual(bytes)
})

it('distinguishes missing data, failed commits and unavailable verification or storage', async () => {
  const { db } = storage()
  expect(await loadBot('a')).toBeUndefined()
  const saved = await saveBot(bot())
  db.error = new DOMException('Full', 'QuotaExceededError')
  await expect(saveBot({ ...saved, total: 2 })).rejects.toMatchObject({ name: 'QuotaExceededError' })
  db.error = undefined
  expect(await loadBot('a')).toEqual(saved)
  vi.stubGlobal('crypto', undefined)
  await expect(loadBot('a')).rejects.toThrow(/verification unavailable/i)
  await expect(saveBot(saved)).rejects.toThrow(/verification unavailable/i)
  vi.stubGlobal('indexedDB', undefined)
  await expect(listBots()).rejects.toThrow(/unavailable/i)
})
