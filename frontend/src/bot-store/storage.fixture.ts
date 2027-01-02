import { vi } from 'vitest'
import type { BotSave, BotMeta } from './index'
import { storedMeta } from './metadata'
import { checksum } from './write'

function request<T>(value: T) {
  const event = { result: structuredClone(value), onsuccess: () => {} }
  queueMicrotask(() => event.onsuccess())
  return event
}

// Keep raw records accessible for corruption tests. Publish writes only at commit.
export function storage(oldVersion = 0) {
  const bots = new Map<string, BotMeta & { integrity?: string }>()
  const checkpoints = new Map<string, Uint8Array>()
  const levels: BotMeta[] = []
  const guest = new Map<string, unknown>()
  const db = {
    bots, checkpoints, levels, guest, error: undefined as DOMException | undefined, failDelete: false,
    // No room left: every read still works, and every commit that writes something fails.
    full: false,
    // The longest checkpoint that still fits.
    room: Infinity,
    // Checkpoints the browser finds and can't read.
    unreadable: new Set<string>(),
    // Browsers refuse to open a database either by throwing or through the request's error event.
    refusal: undefined as { by: 'throw' | 'event', error: Error } | undefined,
  }
  const queue: (() => void)[] = []
  let active = false
  function next() {
    if (active || !queue.length) return
    active = true
    queueMicrotask(queue.shift()!)
  }
  vi.stubGlobal('IDBKeyRange', { bound: (lower: [string, number], upper: [string, number]) => ({ lower, upper }) })
  const transaction = vi.fn((_stores: string[], _mode: IDBTransactionMode) => {
    const writes: (() => void)[] = []
    let longest = 0
    const write = (value: Uint8Array, key: string) => {
      longest = Math.max(longest, value.length)
      writes.push(() => checkpoints.set(key, structuredClone(value)))
    }
    const stores = {
      bots: {
        delete: (key: string) => {
          if (db.failDelete) throw new Error('Failure during release')
          writes.push(() => bots.delete(key))
        },
        get: (id: string) => request(bots.get(id)),
        getAll: () => request(Array.from(bots.values())),
        put: (meta: BotMeta) => writes.push(() => bots.set(meta.id, structuredClone(meta))),
      },
      checkpoints: {
        get: (id: string | string[]) => Array.isArray(id) ? request(guest.get(JSON.stringify(id)))
          : db.unreadable.has(id) ? failure() : request(checkpoints.get(id)),
        put: (value: Uint8Array, key: string | string[]) => Array.isArray(key)
          ? writes.push(() => guest.set(JSON.stringify(key), structuredClone(value))) : write(value, key),
        add: write,
        getAllKeys: () => request([...checkpoints.keys(), ...Array.from(guest.keys(), key => JSON.parse(key))]),
        delete: (id: string) => writes.push(() => checkpoints.delete(id)),
      },
      levels: {
        count: () => request(levels.length),
        add: (meta: BotMeta) => writes.push(() => levels.push(structuredClone(meta))),
        delete: ({ lower, upper }: { lower: [string, number]; upper: [string, number] }) => writes.push(() => {
          for (const item of [...levels]) {
            if (item.id === lower[0] && item.id === upper[0] && item.revision >= lower[1] && item.revision <= upper[1]) {
              levels.splice(levels.indexOf(item), 1)
            }
          }
        }),
      },
    }
    // As in a browser, an error that nobody handles ends the transaction.
    const failure = () => {
      const error = new DOMException('Unreadable record', 'UnknownError')
      const event = { error, onsuccess: () => {}, onerror: (_event: { preventDefault: () => void }) => {} }
      queueMicrotask(() => {
        let handled = false
        event.onerror({ preventDefault: () => { handled = true } })
        if (!handled) tx.error ??= error
      })
      return event
    }
    const tx = {
      objectStore: (name: keyof typeof stores) => {
        if (!_stores.includes(name)) throw new Error('Store outside transaction')
        return stores[name]
      },
      abort: () => { tx.error = new DOMException('Aborted', 'AbortError') },
      oncomplete: () => {}, onabort: () => {}, error: db.error,
    }
    setTimeout(() => {
      if ((db.full && writes.length) || longest > db.room) tx.error ??= new DOMException('No room left', 'QuotaExceededError')
      if (tx.error) tx.onabort()
      else {
        writes.forEach(commit => commit())
        tx.oncomplete()
      }
      active = false
      next()
    }, 0)
    return tx
  })
  const createObjectStore = vi.fn()
  const open = vi.fn((_name: string, version: number) => {
    const { refusal } = db
    if (refusal?.by === 'throw') throw refusal.error
    const result = { transaction, close: vi.fn(), createObjectStore }
    const event = {
      result, error: refusal?.error, onsuccess: () => {}, onerror: () => {},
      onupgradeneeded: (_event: { oldVersion: number }) => {},
    }
    queue.push(() => {
      if (refusal) {
        active = false
        event.onerror()
        return next()
      }
      if (oldVersion < version) event.onupgradeneeded({ oldVersion })
      oldVersion = version
      event.onsuccess()
    })
    next()
    return event
  })
  vi.stubGlobal('indexedDB', { open })
  return { db, transaction, open, createObjectStore }
}

// Seed the records an older tab left behind, including formats this writer rejects.
export async function seedLegacy(db: ReturnType<typeof storage>['db'], input: BotSave) {
  const { bytes, ...fields } = input
  const meta = { ...fields, size: bytes.byteLength, revision: input.revision + 1, updated: Date.now() }
  const record = storedMeta(meta)
  db.bots.set(input.id, structuredClone({ ...record, integrity: await checksum(record, bytes) }))
  db.checkpoints.set(input.id, new Uint8Array(bytes))
  return { ...meta, bytes }
}
