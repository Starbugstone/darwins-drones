import type { Config, Snapshot, Stats } from '../types'

type Look = { name: string; palette: string; expression: string; accessory: string }

export interface BotMeta {
  id: string
  name: string
  look?: Look
  revision: number
  updated: number
  total: number
  config: Config
  seed: number
  generation: number
  done: boolean
  size: number
  history: Snapshot[]
}

export interface BotSave extends BotMeta {
  bytes: Uint8Array
}

// Version 1 entries remain in place, but have no integrity check.
type StoredMeta = BotMeta & { integrity?: string }

type HistoryEntry = Snapshot & {
  validation?: { seeds: number[]; initial: Stats; champions: { generation: number; stats: Stats }[] }
}

function compactStats({ trials, completion, progress, meanHp, medianMs }: Stats): Stats {
  return { trials, completion, progress, meanHp, medianMs }
}

function compactHistory({ generation, evaluated, population, done, summary, validation }: HistoryEntry): HistoryEntry {
  const entry: HistoryEntry = { generation, evaluated, population, done, summary }
  if (validation) {
    entry.validation = {
      seeds: validation.seeds,
      initial: compactStats(validation.initial),
      champions: validation.champions.map(({ generation, stats }) => ({ generation, stats: compactStats(stats) })),
    }
  }
  return entry
}

function publicMeta({ integrity: _, ...meta }: StoredMeta): BotMeta {
  return meta
}

function incompatible() {
  return new DOMException('Incompatible or damaged local bot checkpoint.', 'DataError')
}

// Detect accidental mismatches between stores. Name, look and visibility are editable.
async function checksum(meta: BotMeta, bytes: Uint8Array): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Local bot checkpoint verification unavailable.')
  const { id, revision, updated, total, seed, generation, done, size, history } = meta
  const { visible: _, ...plan } = meta.config
  const header = new TextEncoder().encode(JSON.stringify({
    id, revision, updated, total, seed, generation, done, size, history, plan,
  }))
  const input = new Uint8Array(header.length + bytes.length)
  input.set(header)
  input.set(bytes, header.length)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', input))
  return 'v2:' + Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('')
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open('darwins-drones-bots', 2)
    let blocked = false
    request.onblocked = () => {
      blocked = true
      reject(new Error('Bot storage is blocked by another tab.'))
    }
    request.onupgradeneeded = event => {
      // Older clients must not write v1 records after the upgrade.
      if (event.oldVersion !== 0) return
      const db = request.result
      db.createObjectStore('bots', { keyPath: 'id' })
      db.createObjectStore('checkpoints')
      db.createObjectStore('levels', { keyPath: ['id', 'revision'] })
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      if (blocked) request.result.close()
      else resolve(request.result)
    }
  })
}

function read<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction) => Promise<T>,
): Promise<T> {
  let db: IDBDatabase | undefined
  try {
    db = await openDatabase()
    const tx = db.transaction(stores, mode)
    const committed = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error('Bot storage transaction aborted.'))
    })
    // Individual requests can succeed even when the final commit fails.
    const [result] = await Promise.all([run(tx), committed])
    return result
  } catch (error) {
    if (error instanceof DOMException) {
      if (error.name === 'QuotaExceededError') {
        throw new DOMException('Local bot storage quota exceeded.', error.name)
      }
      if (error.name === 'ConflictError' || error.name === 'DataError') throw error
    }
    throw new Error('Local bot storage unavailable.', { cause: error })
  } finally {
    db?.close()
  }
}

export async function listBots(): Promise<BotMeta[]> {
  const bots: StoredMeta[] = await transaction(['bots'], 'readonly', tx => read(tx.objectStore('bots').getAll()))
  return bots.map(publicMeta).sort((a, b) => b.updated - a.updated)
}

export async function loadBot(id: string): Promise<BotSave | undefined> {
  const [meta, bytes] = await transaction(['bots', 'checkpoints'], 'readonly', tx => Promise.all([
    read<StoredMeta | undefined>(tx.objectStore('bots').get(id)),
    read<Uint8Array | undefined>(tx.objectStore('checkpoints').get(id)),
  ]))
  if (meta === undefined && bytes === undefined) return undefined
  if (!meta || meta.id !== id || !meta.integrity || !meta.config) throw incompatible()
  if (!(bytes instanceof Uint8Array) || bytes.byteLength !== meta.size || bytes.buffer.byteLength !== meta.size) {
    throw incompatible()
  }
  if (meta.integrity !== await checksum(meta, bytes)) throw incompatible()
  return { ...publicMeta(meta), bytes }
}

export async function saveBot(bot: BotSave): Promise<BotSave> {
  const name = bot.name.trim().normalize('NFC')
  if (!name || [...name].length > 24 || /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(bot.name)) {
    throw new DOMException('Invalid bot name.', 'DataError')
  }
  // Snapshot before opening storage. Copy only the supplied view, even for a subarray.
  const bytes = new Uint8Array(bot.bytes)
  const { id, look, revision, total, config, seed, generation, done } = bot
  const history = bot.history.map(compactHistory)
  const meta: BotMeta = structuredClone({
    id, name, look, revision: revision + 1, updated: Date.now(), total, config, seed, generation, done,
    size: bytes.byteLength, history,
  })
  // Web Crypto can yield beyond the active lifetime of an IndexedDB transaction.
  const integrity = await checksum(meta, bytes)

  return transaction(['bots', 'checkpoints', 'levels'], 'readwrite', async tx => {
    // IndexedDB serializes overlapping writers across tabs. Read and write in the same transaction.
    const bots = tx.objectStore('bots')
    const previous: StoredMeta | undefined = await read(bots.get(id))
    // Revision zero may only create a new bot, even after an unavailable list.
    if (previous ? !revision || previous.revision !== revision : revision !== 0) {
      throw new DOMException('Bot save conflict. Reload the latest checkpoint.', 'ConflictError')
    }
    if (previous && (previous.id !== id || !/^v2:[0-9a-f]{64}$/.test(previous.integrity ?? ''))) {
      throw incompatible()
    }
    try {
      // Total minus generation is constant throughout a level, even on resume.
      if (previous && (previous.seed !== seed || previous.total - previous.generation !== total - generation)) {
        tx.objectStore('levels').add(previous)
      }
      bots.put({ ...meta, integrity })
      const checkpoints = tx.objectStore('checkpoints')
      if (previous) checkpoints.put(bytes, id)
      else checkpoints.add(bytes, id)
    } catch (error) {
      // Synchronous exceptions do not automatically roll back earlier queued writes.
      tx.abort()
      throw error
    }
    return { ...meta, bytes }
  })
}
