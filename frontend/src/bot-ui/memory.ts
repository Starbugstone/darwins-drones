import type { BotMeta, BotSave } from '../bot-store'
import type { GuestLibrary } from '../bot-store/guest'
import type { Config, Snapshot } from '../types'

type Store = typeof import('../bot-store')
type Storage = Pick<Store, 'listBots' | 'loadBot' | 'saveBot'> & Partial<Pick<Store, 'guest'>>
interface GuestView {
  status: 'checking' | 'empty' | 'choose' | 'occupied' | 'blocked'
  choices: BotMeta[]
  archived: number
  memoryOnly: boolean
  resetError?: 'conflict' | 'failed'
  incompatible?: BotMeta
}

function noDatabase() {
  try {
    return !globalThis.indexedDB
  } catch (error) {
    return error instanceof DOMException && error.name === 'SecurityError'
  }
}

type Status = 'local' | 'saved' | 'saving' | 'tab' | 'loading' | 'failed'
export interface MemoryView {
  guest?: GuestView
  bots: BotMeta[]
  selected?: BotMeta
  id: string
  status: Status
  pending?: boolean
  issue?: 'quota' | 'conflict' | 'incompatible'
  list?: 'failed' | 'retrying'
  unsaved?: string[]
  saving?: boolean
}

export function botName(input: string) {
  const name = input.trim().normalize('NFC')
  return [...name].length <= 24 && !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(input) ? name : ''
}

export function screensFor(total: number) {
  if (!Number.isSafeInteger(total) || total < 0) return 2
  return Math.min(6, 2 + Math.floor(total / 5))
}

export function newBotId() {
  return crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)),
    b => b.toString(16).padStart(2, '0')).join('')
}

export function compact({ comparison: _pair, sample: _tracks, ...summary }: Snapshot): Snapshot {
  return summary
}

export function plainConfig(config: Config): Config {
  return JSON.parse(JSON.stringify(config))
}

interface Entry {
  meta: BotMeta
  bytes?: Uint8Array
  status: 'saved' | 'tab'
  issue?: MemoryView['issue']
  revision: number
  writing?: BotMeta
}

// After another tab takes over this bot, only a reload can open the stored copy.
export function needsReload({ guest, selected, issue }: Pick<MemoryView, 'guest' | 'selected' | 'issue'>) {
  return guest?.status === 'blocked' && !guest.incompatible && !!selected && (issue === 'conflict' || issue === 'incompatible')
}

export function canRetrySave({ status, issue, guest }: Pick<MemoryView, 'status' | 'issue' | 'guest'>) {
  return !guest?.memoryOnly && status === 'tab' && issue !== 'conflict' && issue !== 'incompatible'
}

// Only the selected bot, outstanding writes and unsaved session copies need
// bytes. Components and the Pinia state receive metadata alone.
export function createMemory(storage: Storage, show: (view: MemoryView) => void) {
  const entries = new Map<string, Entry>()
  let selected: Entry | undefined
  let reading: Pick<MemoryView, 'status' | 'id' | 'issue'> | undefined
  let request = 0
  let list: MemoryView['list']
  const guest = 'guest' in storage ? storage.guest : undefined
  const memoryOnly = !!guest && noDatabase()
  let catalogue: GuestLibrary = { choices: [], version: '', needsChoice: false }
  let initialized = !guest || memoryOnly
  let busy = false
  let blocked = false
  let resetError: GuestView['resetError']
  let incompatible: BotMeta | undefined

  function guestView(): GuestView | undefined {
    if (!guest) return
    const status = busy ? 'checking'
      : blocked || selected?.issue === 'conflict' || selected?.issue === 'incompatible' ? 'blocked'
      : !initialized ? 'checking' : selected ? 'occupied' : catalogue.needsChoice ? 'choose' : 'empty'
    return {
      status, memoryOnly, resetError, incompatible, archived: catalogue.choices.length,
      choices: status === 'empty' || status === 'choose' ? catalogue.choices : [],
    }
  }

  function publish() {
    const all = Array.from(entries.values())
    show({
      guest: guestView(),
      bots: all.map(entry => entry.meta), selected: selected?.meta, list,
      id: selected?.meta.id ?? '',
      status: selected?.writing ? 'saving' : selected?.status ?? (list || memoryOnly ? 'tab' : 'local'),
      issue: selected?.issue, ...reading,
      // Retain the warning and protect the pending level until a retry commits.
      unsaved: all.filter(entry => entry.status === 'tab').map(entry => entry.meta.id),
      saving: all.some(entry => entry.writing),
      pending: !!selected?.writing && (selected.status === 'tab' || selected.writing !== selected.meta),
    })
  }

  function register(meta: BotMeta, status: Entry['status']) {
    const entry: Entry = { meta, revision: meta.revision, status }
    entries.set(meta.id, entry)
    return entry
  }

  // Listing discovers other bots. It must never give an outstanding local
  // checkpoint another tab's revision, or replace a selection or draft.
  function discover(bots: BotMeta[]) {
    for (const meta of bots) {
      if (!entries.has(meta.id)) register(meta, 'saved')
    }
    list = undefined
  }

  async function retryList() {
    if (list !== 'failed' || (guest && (!selected || !blocked))) return false
    list = 'retrying'
    publish()
    try {
      if (guest && selected) {
        // A failed admission check must never replace unsaved work with the
        // older stored copy. Recheck ownership without reloading the library.
        await guest.check(selected.meta.id, selected.revision)
        list = undefined
        blocked = false
      } else discover(await storage.listBots())
    } catch {
      list = 'failed'
    }
    publish()
    return !list
  }

  function canSelect(id?: string) {
    if (!guest) return true
    if (busy || selected?.writing || selected?.status === 'tab') return false
    if (blocked || !initialized) return id === undefined
    if (selected) return false
    return id ? catalogue.choices.some(item => item.id === id) : !catalogue.needsChoice
  }

  async function selectGuest(id?: string) {
    if (!guest || !canSelect(id)) return false
    if (memoryOnly) return true
    const choice = catalogue.choices.find(item => item.id === id)
    let candidate = choice
    incompatible = undefined
    busy = true
    resetError = undefined
    reading = { status: 'loading', id: id ?? '' }
    list = blocked ? 'retrying' : undefined
    publish()
    try {
      let saved: BotSave | undefined
      if (choice) {
        const chosen = await guest.choose(choice, catalogue.version)
        catalogue = chosen.state
        saved = chosen.saved
      } else {
        catalogue = await guest.inspect()
        if (catalogue.active) {
          candidate = catalogue.active
          saved = await storage.loadBot(catalogue.active.id)
          if (!saved) throw new DOMException('Missing guest checkpoint.', 'DataError')
        }
      }
      entries.clear()
      selected = undefined
      if (saved) {
        const { bytes, ...meta } = saved
        selected = register(meta, 'saved')
        selected.bytes = bytes
      }
      reading = undefined
      blocked = false
      initialized = true
      list = undefined
      return true
    } catch (error) {
      blocked = true
      if (error instanceof DOMException && error.name === 'DataError') incompatible = candidate
      reading = {
        status: 'failed', id: id ?? catalogue.active?.id ?? '',
        issue: error instanceof DOMException && error.name === 'DataError' ? 'incompatible' : undefined,
      }
      list = 'failed'
      return false
    } finally {
      busy = false
      publish()
    }
  }

  // Always recheck the slot before a worker can run, including old tabs
  // where another player has released the active bot in the meantime.
  async function admit(id: string, name: string) {
    if (!guest || memoryOnly || busy || blocked || !initialized || catalogue.needsChoice) return false
    busy = true
    resetError = undefined
    publish()
    try {
      if (selected) await guest.check(selected.meta.id, selected.revision)
      else catalogue = await guest.reserve(id, name, catalogue.version)
      return true
    } catch {
      blocked = true
      list = 'failed'
      return false
    } finally {
      busy = false
      publish()
    }
  }

  async function release(id: string, revision: number, preserve: boolean) {
    const target = incompatible ?? selected?.meta
    if (!guest || busy || !target || selected?.writing || (blocked && !incompatible) ||
        (selected?.status === 'tab' && !memoryOnly)) return false
    if (target.id !== id || target.revision !== revision) {
      resetError = 'conflict'
      publish()
      return false
    }
    busy = true
    resetError = undefined
    publish()
    try {
      if (!memoryOnly) {
        catalogue = preserve || incompatible
          ? await guest.keepInactive(id, revision, catalogue.version, newBotId())
          : await guest.release(id, revision, newBotId())
      }
      initialized = true
      blocked = false
      incompatible = undefined
      reading = undefined
      list = undefined
      entries.clear()
      selected = undefined
      return true
    } catch (error) {
      if (error instanceof DOMException && error.name === 'ConflictError') {
        resetError = 'conflict'
        incompatible = undefined
        blocked = true
        list = 'failed'
      } else resetError = 'failed'
      return false
    } finally {
      busy = false
      publish()
    }
  }

  // Undefined opens the most recent bot on first visit. Only an explicit
  // empty selection creates a new identity when saved bots exist.
  async function select(id?: string) {
    if (guest) return selectGuest(id)
    const token = ++request
    if (selected?.status === 'saved' && !selected.writing) selected.bytes = undefined
    selected = undefined
    reading = { status: 'loading', id: id ?? '' }
    publish()
    if (id === undefined) {
      try {
        const bots = await storage.listBots()
        if (token !== request) return false
        discover(bots)
        id = bots[0]?.id ?? ''
      } catch {
        if (token !== request) return false
        list = 'failed'
        id = ''
      }
    }
    if (!id) {
      reading = undefined
      publish()
      return true
    }
    const entry = entries.get(id)
    if (entry && !entry.bytes) {
      reading = { status: 'loading', id }
      publish()
      try {
        const loaded = await storage.loadBot(id)
        if (token !== request) return false
        if (loaded?.id === id) {
          const { bytes, ...meta } = loaded
          entry.meta = meta
          entry.bytes = bytes
          entry.revision = meta.revision
        }
      } catch (error) {
        if (token === request) {
          const issue = error instanceof DOMException && error.name === 'DataError' ? 'incompatible' : undefined
          reading = { status: 'failed', id, issue }
          publish()
        }
        return false
      }
    }
    if (!entry?.bytes) {
      reading = { status: 'failed', id }
      publish()
      return false
    }
    reading = undefined
    selected = entry
    publish()
    return true
  }

  // The entry holds only the latest complete state. While IndexedDB commits
  // one checkpoint, newer checkpoints and edits replace the waiting state.
  async function flush(entry: Entry) {
    entry.issue = undefined
    entry.writing = entry.meta
    publish()
    try {
      if (entry.status === 'tab') {
        // Verify the stored checkpoint again after a failure. Never adopt its
        // revision. saveBot also checks ownership inside the write transaction.
        const saved = await storage.loadBot(entry.meta.id)
        const unchanged = entry.revision === 0
          ? saved === undefined
          : saved?.id === entry.meta.id && saved.revision === entry.revision
        if (!unchanged) {
          throw new DOMException('Bot changed since the last save.', 'ConflictError')
        }
      }
      while (entry.bytes) {
        if (entry.writing !== entry.meta) {
          entry.writing = entry.meta
          publish()
        }
        const { bytes: _, ...committed } = await storage.saveBot({
          ...entry.writing, bytes: entry.bytes, revision: entry.revision,
        })
        if (guest) catalogue.version = committed.id
        entry.revision = committed.revision
        if (entry.meta !== entry.writing) continue
        entry.meta = committed
        entry.status = 'saved'
        if (selected !== entry) entry.bytes = undefined
        break
      }
    } catch (error) {
      // Keep the newest checkpoint in this tab, including any queued updates.
      entry.status = 'tab'
      if (error instanceof DOMException) {
        if (error.name === 'QuotaExceededError') entry.issue = 'quota'
        if (error.name === 'ConflictError') entry.issue = 'conflict'
        if (error.name === 'DataError') entry.issue = 'incompatible'
      }
    }
    entry.writing = undefined
    publish()
  }

  async function retrySave() {
    const entry = selected
    if (memoryOnly || busy || blocked || !entry || !canRetrySave(entry)) return
    const token = request
    if (list && (!await retryList() || token !== request)) return
    if (!entry.writing && canRetrySave(entry)) await flush(entry)
  }

  function write(save: BotSave) {
    const { bytes, ...meta } = save
    // A confirmation opened on an earlier tab-only generation must expire
    // after a checkpoint or an edit, just like a durable revision.
    if (memoryOnly) meta.revision++
    const entry = selected ?? register(meta, list || memoryOnly ? 'tab' : 'saved')
    const nextGeneration = meta.total > entry.meta.total
    selected = entry
    entry.meta = meta
    entry.bytes = bytes
    if (entry.writing) publish()
    else if (entry.status === 'tab') {
      publish()
      if (nextGeneration) void retrySave()
    } else void flush(entry)
  }

  function current(): BotSave | undefined {
    if (selected?.bytes) return { ...selected.meta, bytes: selected.bytes }
  }

  if (guest) publish()
  return {
    select, current, write, retrySave, retryList, canSelect, admit, release,
    draft: () => catalogue.draft,
  }
}
