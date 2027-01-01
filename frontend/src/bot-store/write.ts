import { incompatible, read, transaction } from './database'
import { assertGuestWrite, markOccupied } from './guest'
import type { BotMeta } from './index'
import { recordedBody, storedMeta, type StoredMeta } from './metadata'

// Detect accidental mismatches between stores. Name, look and visibility are editable.
export async function checksum(meta: BotMeta, bytes: Uint8Array): Promise<string> {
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

/** Stores one complete save on top of the revision before it. Resolves once the save is committed.
 * Runs in the save worker, and on the page when that can't. */
export async function writeBot(meta: BotMeta, bytes: Uint8Array): Promise<void> {
  const { id, seed, total, generation } = meta
  const revision = meta.revision - 1
  // Web Crypto can yield beyond the active lifetime of an IndexedDB transaction.
  const record = storedMeta(meta)
  if (record.flightBody !== recordedBody(bytes)) throw incompatible()
  const stored: StoredMeta = { ...record, integrity: await checksum(record, bytes) }

  await transaction(['bots', 'checkpoints', 'levels'], 'readwrite', async tx => {
    // IndexedDB serializes overlapping writers across tabs. Read and write in the same transaction.
    const bots = tx.objectStore('bots')
    const previous: StoredMeta | undefined = await read(bots.get(id))
    // A worker can store this very save and fall silent before it says so. Then there is nothing left to do.
    if (previous?.revision === meta.revision && JSON.stringify(previous) === JSON.stringify(stored)) return
    // Revision zero may only create a new bot, even after an unavailable list.
    if (previous ? !revision || previous.revision !== revision : revision !== 0) {
      throw new DOMException('Bot save conflict. Reload the latest checkpoint.', 'ConflictError')
    }
    if (previous && (previous.id !== id || !/^v2:[0-9a-f]{64}$/.test(previous.integrity ?? ''))) {
      throw incompatible()
    }
    // Total minus generation is constant throughout a level, even on resume.
    const newLevel = previous && (previous.seed !== seed || previous.total - previous.generation !== total - generation)
    let body = previous?.flightBody
    if (previous && !body && (record.flightBody || newLevel)) {
      // Older clients could drop a label. At a level boundary check that even
      // an unlabelled Pip plan agrees, without rereading the pilots every generation.
      const saved = await read<Uint8Array | undefined>(tx.objectStore('checkpoints').get(id))
      if (!saved) throw incompatible()
      body = recordedBody(saved)
    }
    if (previous && body !== record.flightBody) throw incompatible()
    const activate = await assertGuestWrite(tx, id, !!previous)
    try {
      if (activate) markOccupied(tx, id)
      if (newLevel) tx.objectStore('levels').add(previous)
      bots.put(stored)
      const checkpoints = tx.objectStore('checkpoints')
      if (previous) checkpoints.put(bytes, id)
      else checkpoints.add(bytes, id)
    } catch (error) {
      // Synchronous exceptions do not automatically roll back earlier queued writes.
      tx.abort()
      throw error
    }
  })
}
