import type { BotMeta, BotSave } from '../bot-store'
import type { Config, Snapshot } from '../types'

type Storage = Pick<typeof import('../bot-store'), 'listBots' | 'loadBot' | 'saveBot'>
type Status = 'local' | 'saved' | 'saving' | 'tab' | 'loading' | 'failed'
export interface MemoryView {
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

export function canRetrySave({ status, issue }: Pick<MemoryView, 'status' | 'issue'>) {
  return status === 'tab' && issue !== 'conflict' && issue !== 'incompatible'
}

// Only the selected bot, outstanding writes and unsaved session copies need
// bytes. Components and the Pinia state receive metadata alone.
export function createMemory(storage: Storage, show: (view: MemoryView) => void) {
  const entries = new Map<string, Entry>()
  let selected: Entry | undefined
  let reading: Pick<MemoryView, 'status' | 'id' | 'issue'> | undefined
  let request = 0
  let list: MemoryView['list']

  function publish() {
    const all = Array.from(entries.values())
    show({
      bots: all.map(entry => entry.meta), selected: selected?.meta, list,
      id: selected?.meta.id ?? '',
      status: selected?.writing ? 'saving' : selected?.status ?? (list ? 'tab' : 'local'),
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
    if (list !== 'failed') return false
    list = 'retrying'
    publish()
    try {
      discover(await storage.listBots())
    } catch {
      list = 'failed'
    }
    publish()
    return !list
  }

  // Undefined opens the most recent bot on first visit. Only an explicit
  // empty selection creates a new identity when saved bots exist.
  async function select(id?: string) {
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
    if (!entry || !canRetrySave(entry)) return
    const token = request
    if (list && (!await retryList() || token !== request)) return
    if (!entry.writing && canRetrySave(entry)) await flush(entry)
  }

  function write(save: BotSave) {
    const { bytes, ...meta } = save
    const entry = selected ?? register(meta, list ? 'tab' : 'saved')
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

  return { select, current, write, retrySave, retryList }
}
