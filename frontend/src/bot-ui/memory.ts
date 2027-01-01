import { cardsOf, deal, manual } from '../cards/plan'
import type { BotMeta, BotSave } from '../bot-store'
import type { Before, GuestLibrary } from '../bot-store/guest'
import type { Config, Snapshot } from '../types'
import type { Chassis } from './chassis'

type Store = typeof import('../bot-store')
export type Storage = Pick<Store, 'listBots' | 'loadBot' | 'saveBot'> & Partial<Pick<Store, 'guest'>> & { waitForSync?(): Promise<void> }
interface GuestView {
  status: 'checking' | 'empty' | 'choose' | 'occupied' | 'blocked'
  choices: BotMeta[]
  archived: number
  memoryOnly: boolean
  /** Why this tab is memory only: the browser can't check saves on this page. Older ones may exist. */
  unverified?: boolean
  /** The saves couldn't be opened and may still exist, or there's no room for a new bot.
   * Only the player can choose to go on without saving. */
  tabOnly?: 'offered' | 'chosen'
  /** The saves were read, but storage has no room left to start a bot or to keep the player's choice. */
  full?: boolean
  resetError?: 'conflict' | 'failed'
  incompatible?: BotMeta
  /** How many of the archived bots can't fly any more. */
  retired?: number
  /** A bot whose brain has an older shape. The fresh one takes over its name, look and plan. */
  before?: Before
}

const named = (error: unknown, ...names: string[]) => error instanceof DOMException && names.includes(error.name)

function noDatabase() {
  try {
    return !globalThis.indexedDB
  } catch (error) {
    return named(error, 'SecurityError')
  }
}

// Every save carries a SHA-256 checksum. Browsers can withhold it on a page that isn't secure,
// such as one opened over plain http. Nothing can be saved or read back there.
const noChecksum = () => !globalThis.crypto?.subtle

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

export function compact({ comparison: _pair, sample: _tracks, exam, ...summary }: Snapshot): Snapshot {
  // Only a finished exam is a result.
  return exam?.finishes === undefined ? summary : { ...summary, exam }
}

export function plainConfig(config: Config): Config {
  return JSON.parse(JSON.stringify(config))
}

/** The plan for a new level, from the plan of an earlier one. Keep the old bytes for playback. Retired training plans get a visible Explorer card. */
export function nextPlan(config: Config): Config {
  return deal(plainConfig(config), manual(config) ? ['far'] : cardsOf(config))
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

const noSaves = (): GuestLibrary => ({ choices: [], retired: [], version: '', needsChoice: false })

// Only the selected bot, outstanding writes and unsaved session copies need
// bytes. Components and the Pinia state receive metadata alone.
export function createMemory(storage: Storage, show: (view: MemoryView) => void) {
  const entries = new Map<string, Entry>()
  let selected: Entry | undefined
  let reading: Pick<MemoryView, 'status' | 'id' | 'issue'> | undefined
  let request = 0
  let list: MemoryView['list']
  const guest = 'guest' in storage ? storage.guest : undefined
  const missing = !!guest && noDatabase()
  const unverified = !!guest && !missing && noChecksum()
  let memoryOnly = missing || unverified
  let tabOnly: GuestView['tabOnly']
  let full = false
  let opened = false
  let catalogue = noSaves()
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
      status, memoryOnly, unverified, tabOnly, full, resetError, incompatible,
      archived: catalogue.choices.length + catalogue.retired.length, retired: catalogue.retired.length,
      before: selected ? undefined : catalogue.before,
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

  function useMemoryOnly() {
    memoryOnly = true
    initialized = true
    blocked = false
    reading = undefined
    list = undefined
  }

  function playInTab() {
    if (tabOnly !== 'offered' || busy) return false
    tabOnly = 'chosen'
    // The stored bots stay where they are, out of reach of this tab. The new one still takes over
    // the name, look and plan of a bot that can't fly any more.
    catalogue = { ...noSaves(), before: catalogue.before }
    useMemoryOnly()
    publish()
    return true
  }

  // Chromium uses UnknownError for blocked site data and for a store it can't open. A full disk can
  // stop the first read too, or the small write before a new bot trains. Then trying again may never
  // help. A bot that is already open has something to lose, so it keeps Try again alone.
  function offerTab(error: unknown) {
    full = opened && !selected && named(error, 'QuotaExceededError')
    tabOnly = full || (!opened && named(error, 'UnknownError', 'QuotaExceededError')) ? 'offered' : undefined
  }

  // Once another tab owns the bot, no retry can store this tab's copy. Say so
  // and keep its bytes. A copy with nothing unsaved can reopen the stored one.
  function refused(error: unknown) {
    const taken = selected?.status === 'tab' && named(error, 'ConflictError')
    if (taken) selected!.issue = 'conflict'
    blocked = !taken
    list = taken ? undefined : 'failed'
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
      return true
    } catch (error) {
      if (guest) refused(error)
      else list = 'failed'
      return false
    } finally {
      publish()
    }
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
        opened = true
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
      tabOnly = undefined
      full = false
      return true
    } catch (error) {
      // A tab that has read the saves never drops them. On the first read, a
      // definite refusal plays like a browser without storage.
      if (!opened && named(error, 'SecurityError')) {
        tabOnly = undefined
        useMemoryOnly()
        return true
      }
      offerTab(error)
      blocked = true
      const damaged = named(error, 'DataError')
      if (damaged) incompatible = candidate
      reading = {
        status: 'failed', id: id ?? catalogue.active?.id ?? '',
        issue: damaged ? 'incompatible' : undefined,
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
  async function admit(id: string, name: string, chassis: Chassis) {
    if (!guest || memoryOnly || busy || blocked || !initialized || catalogue.needsChoice) return false
    busy = true
    resetError = undefined
    publish()
    try {
      if (selected) await guest.check(selected.meta.id, selected.revision)
      else catalogue = await guest.reserve(id, name, catalogue.version, chassis)
      return true
    } catch (error) {
      refused(error)
      offerTab(error)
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
      catalogue = memoryOnly ? noSaves()
        : preserve || incompatible
          ? await guest.keepInactive(id, revision, catalogue.version, newBotId())
          : await guest.release(id, revision, newBotId())
      initialized = true
      blocked = false
      incompatible = undefined
      reading = undefined
      list = undefined
      entries.clear()
      selected = undefined
      return true
    } catch (error) {
      if (named(error, 'ConflictError')) {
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
        // While a private upload waits, newer generations replace the queued one.
        if ('waitForSync' in storage && storage.waitForSync) await storage.waitForSync()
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
    // A generation and the final exam both change the history. A new name or look doesn't.
    const trained = meta.history !== entry.meta.history
    selected = entry
    entry.meta = meta
    entry.bytes = bytes
    if (entry.writing) publish()
    else if (entry.status === 'tab') {
      publish()
      if (trained) void retrySave()
    } else void flush(entry)
  }

  function current(): BotSave | undefined {
    if (selected?.bytes) return { ...selected.meta, bytes: selected.bytes }
  }

  if (guest) publish()
  return {
    select, current, write, retrySave, retryList, canSelect, admit, release, playInTab,
    draft: () => catalogue.draft,
  }
}
