import { incompatible, read, transaction, tryRead } from './database'
import type { BotMeta, BotSave } from './index'
import { bodyOf, type Chassis } from '../bot-ui/chassis'
import { publicMeta, recordedBody, type StoredMeta } from './metadata'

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

// Older drafts saved only a name and ID. This is a reminder of the last
// choice, never a constraint on which tab can save its first checkpoint.
type Draft = { id: string; name: string; chassis?: Chassis }

// An absent marker is a pre-limit database. An explicit vacancy after a
// release must survive reload, even with exactly one archived bot remaining.
type Marker =
  | { state: 'empty'; version: string; before?: string }
  | ({ state: 'draft'; before?: string } & Draft)
  | { state: 'occupied'; id: string }

// Every save starts with "PIPS" and its format. Format 3 came with Pip's four jets, format 4 with her
// memory of 32 cells, format 5 with her first brain in later levels, format 6 with signed axes and 7 with longer sensors.
// The engine reads only the newest format, so an older bot can't fly in this game. Read the bytes themselves:
// earlier games drop any field they don't know from a bot's details.
export const oldestThatFlies = 7
export function retired(bytes: unknown) {
  return bytes instanceof Uint8Array && bytes.length > 4 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === 'PIPS' && bytes[4]! < oldestThatFlies
}

export type Before = Omit<BotMeta, 'config'> & Partial<Pick<BotMeta, 'config'>>

export interface GuestLibrary {
  version: string
  active?: BotMeta
  draft?: Draft
  choices: BotMeta[]
  needsChoice: boolean
  /** Bots that can't fly any more. They stay stored, and are never offered. */
  retired: BotMeta[]
  /** The retired bot whose name, look and plan a fresh one takes over, until that one is saved.
   * Without its plan when the record fails its check. */
  before?: Before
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
    marker(tx), read<StoredMeta[]>(tx.objectStore('bots').getAll()),
    read(tx.objectStore('checkpoints').getAllKeys()),
  ])
  const bots = records.map(publicMeta).sort((a, b) => b.updated - a.updated)
  const ids = new Set(bots.map(bot => bot.id))
  if ((!slot && keys.some(isSlotKey)) ||
      bots.some(bot => !validKey(bot.id) || !validKey(bot.name)) || ids.size !== bots.length ||
      keys.some(key => !isSlotKey(key) && (!validKey(key) || !ids.has(key))) ||
      (!bots.length && await read(tx.objectStore('levels').count()))) throw incompatible()

  if (slot?.state === 'occupied' && !ids.has(slot.id)) throw incompatible()
  if (slot?.state === 'draft' && ids.has(slot.id)) throw incompatible()

  const old = new Set<BotMeta>()
  // One at a time, because each save can take several megabytes.
  for (const bot of bots) {
    const request = tx.objectStore('checkpoints').get(bot.id)
    // Only the bot in the slot has to be readable. Another one stays on offer, and choosing it says what is wrong.
    const bytes = await (slot?.state === 'occupied' && slot.id === bot.id ? read(request) : tryRead(request))
    if (retired(bytes)) old.add(bot)
    // A legacy chooser draws its portraits before the chosen save is opened.
    const body = bytes instanceof Uint8Array && recordedBody(bytes)
    if (body && !bot.config?.chassis) bot.config = { ...bot.config, chassis: body }
  }
  const able = bots.filter(bot => !old.has(bot))
  const active = slot?.state === 'occupied' ? able.find(bot => bot.id === slot.id)
    : !slot && able.length === 1 ? able[0] : undefined
  // A retired bot leaves its place free. Nothing is written until the fresh one starts training, so a
  // reload finds the same state and an earlier game still opens the old bot. Without a choice made
  // before the limit, the fresh bot follows the one used last.
  const last = slot?.state === 'occupied' ? slot.id : slot ? slot.before
    : !able.length ? bots[0]?.id : undefined
  return {
    active, version: slot ? (slot.state === 'empty' ? slot.version : slot.id) : '',
    draft: slot?.state === 'draft' ? {
      id: slot.id, name: slot.name, ...slot.chassis !== undefined && { chassis: bodyOf(slot.chassis) },
    } : undefined,
    choices: able.filter(bot => bot !== active),
    needsChoice: !slot && able.length > 1,
    retired: [...old], before: [...old].find(bot => bot.id === last),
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

  // The checksum covers the plan. A record that fails it can hold anything there, so the fresh bot
  // gets the default plan and keeps the name and look.
  async function checked(state: GuestLibrary): Promise<GuestLibrary> {
    const { before } = state
    if (!before || await loadBot(before.id).catch(() => undefined)) return state
    return { ...state, before: { ...before, config: undefined } }
  }

  return {
    inspect: async () => checked(await transaction(stores, 'readonly', inspect)),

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
        return {
          active, choices: state.choices.filter(item => item !== active), needsChoice: false, version: saved.id,
          retired: state.retired,
        }
      })
      return { state, saved }
    },

    // Reserve the identity before the first worker starts. If it never
    // checkpoints, another visit can reuse that same draft or recover an
    // archive. A reservation is never mistaken for a saved population.
    reserve(id: string, name: string, version: string, chassis: Chassis = 'pip') {
      return transaction(stores, 'readwrite', async tx => {
        const state = await inspect(tx)
        checkVersion(state, version)
        if (state.needsChoice || (state.draft && state.draft.id !== id) ||
            state.choices.some(item => item.id === id)) conflict()
        if (!validKey(id) || !validKey(name)) throw incompatible()
        const draft = { id, name, chassis }
        setMarker(tx, { state: 'draft', ...draft, ...state.before && { before: state.before.id } })
        return { ...state, version: id, draft }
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
    async keepInactive(id: string, revision: number, expected: string, version: string): Promise<GuestLibrary> {
      return checked(await transaction(stores, 'readwrite', async tx => {
        const { active, choices, retired, before, version: current } = await inspect(tx)
        const candidate = active ?? choices.find(item => item.id === id)
        if (!candidate || candidate.id !== id || candidate.revision !== revision || current !== expected ||
            !validKey(version)) conflict()
        // The player hasn't started the fresh bot yet, so it still takes over from the retired one.
        setMarker(tx, { state: 'empty', version, ...before && { before: before.id } })
        return { choices: active ? [active, ...choices] : choices, retired, before, needsChoice: false, version }
      }))
    },

    async release(id: string, revision: number, version: string): Promise<GuestLibrary> {
      await verified({ id, revision })
      return transaction(stores, 'readwrite', async tx => {
        const { active, choices, retired } = await inspect(tx)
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
        return { choices, retired, needsChoice: false, version }
      })
    },
  }
}
