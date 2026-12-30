import { incompatible, read, transaction } from './database'
import type { BotMeta, BotSave } from './index'

const stores = ['checkpoints', 'bots', 'levels']
// The v2 checkpoint store has out-of-line keys. Earlier clients use only
// string bot IDs and list metadata in a separate store. An array key keeps
// the marker invisible to those clients and preserves rollback compatibility.
const slotKey = ['guest-slot']

function isSlotKey(key: IDBValidKey) {
  return Array.isArray(key) && key.length === 1 && key[0] === slotKey[0]
}

function setMarker(tx: IDBTransaction, value: Marker) {
  tx.objectStore('checkpoints').put(value, slotKey)
}

export function markOccupied(tx: IDBTransaction, id: string) {
  setMarker(tx, { state: 'occupied', id })
}

// An absent marker is a pre-limit database. An explicit vacancy after a
// release must survive reload, even with exactly one archived bot remaining.
type Marker =
  | { state: 'empty'; version: string }
  | { state: 'draft'; id: string; name: string }
  | { state: 'occupied'; id: string }

export interface GuestLibrary {
  version: string
  active?: BotMeta
  draft?: { id: string; name: string }
  choices: BotMeta[]
  needsChoice: boolean
}

function conflict(): never {
  throw new DOMException('The guest slot changed in another tab.', 'ConflictError')
}

function validKey(key: unknown): key is string {
  return typeof key === 'string' && key.length > 0
}

async function marker(tx: IDBTransaction): Promise<Marker | undefined> {
  const value = await read<Marker | undefined>(tx.objectStore('checkpoints').get(slotKey))
  if (value === undefined) return
  if (value?.state === 'empty' && validKey(value.version)) return value
  if (value?.state === 'occupied' && validKey(value.id)) return value
  if (value?.state === 'draft' && validKey(value.id) && validKey(value.name)) return value
  throw incompatible()
}

async function inspect(tx: IDBTransaction): Promise<GuestLibrary> {
  const [slot, records, keys] = await Promise.all([
    marker(tx), read<(BotMeta & { integrity?: string })[]>(tx.objectStore('bots').getAll()),
    read(tx.objectStore('checkpoints').getAllKeys()),
  ])
  const bots = records.map(({ integrity: _, ...meta }) => meta).sort((a, b) => b.updated - a.updated)
  const ids = new Set(bots.map(bot => bot.id))
  if ((!slot && keys.some(isSlotKey)) ||
      bots.some(bot => !validKey(bot.id) || !validKey(bot.name)) || ids.size !== bots.length ||
      keys.some(key => !isSlotKey(key) && (!validKey(key) || !ids.has(key))) ||
      (!bots.length && await read(tx.objectStore('levels').count()))) throw incompatible()

  const active = slot?.state === 'occupied' ? bots.find(bot => bot.id === slot.id)
    : !slot && bots.length === 1 ? bots[0] : undefined
  if (slot?.state === 'occupied' && !active) throw incompatible()
  if (slot?.state === 'draft' && ids.has(slot.id)) throw incompatible()
  return {
    active, version: slot ? (slot.state === 'empty' ? slot.version : slot.id) : '',
    draft: slot?.state === 'draft' ? { id: slot.id, name: slot.name } : undefined,
    choices: bots.filter(bot => bot !== active),
    needsChoice: !slot && bots.length > 1,
  }
}

// This runs in the checkpoint transaction, including retries, cosmetic edits
// and late writes from a tab that still has a released bot in memory.
export async function assertGuestWrite(tx: IDBTransaction, id: string, existing: boolean) {
  if (!validKey(id)) throw incompatible()
  const slot = await marker(tx)
  if (slot?.state === 'occupied' && slot.id === id && existing) return false
  if (slot?.state === 'draft' && slot.id === id && !existing) return true
  if (!slot) {
    const { active, needsChoice } = await inspect(tx)
    if (!needsChoice && (existing ? active?.id === id : !active)) return true
  }
  conflict()
}

function checkVersion(state: GuestLibrary, version: string) {
  if (state.active || state.version !== version) conflict()
}

export function createGuestAccess(loadBot: (id: string) => Promise<BotSave | undefined>) {
  async function verified(bot: Pick<BotMeta, 'id' | 'revision'>) {
    const saved = await loadBot(bot.id)
    if (!saved || saved.revision !== bot.revision) conflict()
    return saved
  }

  return {
    inspect: () => transaction(stores, 'readonly', inspect),

    // Verify the population before committing a permanent choice. Check its
    // revision again after Web Crypto has yielded, inside the writer lock.
    async choose(bot: BotMeta, version: string) {
      const saved = await verified(bot)
      const state = await transaction(stores, 'readwrite', async tx => {
        const state = await inspect(tx)
        checkVersion(state, version)
        const active = state.choices.find(item => item.id === saved.id)
        if (!active || active.revision !== saved.revision) conflict()
        markOccupied(tx, saved.id)
        return { active, choices: state.choices.filter(item => item !== active), needsChoice: false, version: saved.id }
      })
      return { state, saved }
    },

    // Reserve the identity before the first worker starts. If it never
    // checkpoints, another visit can reuse that same draft or recover an
    // archive. A reservation is never mistaken for a saved population.
    reserve(id: string, name: string, version: string) {
      return transaction(stores, 'readwrite', async tx => {
        const state = await inspect(tx)
        checkVersion(state, version)
        if (state.needsChoice || (state.draft && state.draft.id !== id) ||
            state.choices.some(item => item.id === id)) conflict()
        if (!validKey(id) || !validKey(name)) throw incompatible()
        setMarker(tx, { state: 'draft', id, name })
        return { ...state, version: id, draft: { id, name } }
      })
    },

    async check(id: string, revision: number) {
      await transaction(stores, 'readonly', async tx => {
        const bot = await read<BotMeta | undefined>(tx.objectStore('bots').get(id))
        if (bot ? bot.revision !== revision : revision !== 0) conflict()
        await assertGuestWrite(tx, id, !!bot)
      })
    },

    // An incompatible original cannot be verified for deletion. Only an
    // explicit confirmation can move it to the inactive list unchanged.
    keepInactive(id: string, revision: number, expected: string, version: string): Promise<GuestLibrary> {
      return transaction(stores, 'readwrite', async tx => {
        const { active, choices, version: current } = await inspect(tx)
        const candidate = active ?? choices.find(item => item.id === id)
        if (!candidate || candidate.id !== id || candidate.revision !== revision || current !== expected ||
            !validKey(version)) conflict()
        setMarker(tx, { state: 'empty', version })
        return { choices: active ? [active, ...choices] : choices, needsChoice: false, version }
      })
    },

    async release(id: string, revision: number, version: string): Promise<GuestLibrary> {
      await verified({ id, revision })
      return transaction(stores, 'readwrite', async tx => {
        const { active, choices } = await inspect(tx)
        if (!active || active.id !== id || active.revision !== revision || !validKey(version)) conflict()
        const levels = IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])
        try {
          tx.objectStore('levels').delete(levels)
          tx.objectStore('checkpoints').delete(id)
          tx.objectStore('bots').delete(id)
          setMarker(tx, { state: 'empty', version })
        } catch (error) {
          tx.abort()
          throw error
        }
        return { choices, needsChoice: false, version }
      })
    },
  }
}
