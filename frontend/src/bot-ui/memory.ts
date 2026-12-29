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
  status: 'saved' | 'saving' | 'tab'
  issue?: MemoryView['issue']
  revision: number
  writing?: BotMeta
}

// Only the selected bot, outstanding writes and unsaved session copies need
// bytes. Components and the Pinia state receive metadata alone.
export function createMemory(storage: Storage, show: (view: MemoryView) => void) {
  const entries = new Map<string, Entry>()
  let selected: Entry | undefined
  let request = 0
  let unavailable = false

  function publish(status: Status, id = selected?.meta.id ?? '', issue = selected?.issue) {
    show({
      bots: Array.from(entries.values(), entry => entry.meta),
      selected: selected?.meta, status, id, issue,
      pending: !!selected?.writing && selected.writing !== selected.meta,
    })
  }

  function register(meta: BotMeta, status: Entry['status']) {
    const entry: Entry = { meta, revision: meta.revision, status }
    entries.set(meta.id, entry)
    return entry
  }

  // Undefined opens the most recent bot on first visit. Only an explicit
  // empty selection creates a new identity when saved bots exist.
  async function select(id?: string) {
    const token = ++request
    if (selected?.status === 'saved') selected.bytes = undefined
    selected = undefined
    publish('loading', id)
    if (id === undefined) {
      try {
        const bots = await storage.listBots()
        if (token !== request) return false
        for (const meta of bots) register(meta, 'saved')
        id = bots[0]?.id ?? ''
      } catch {
        if (token !== request) return false
        unavailable = true
        id = ''
      }
    }
    if (!id) {
      publish(unavailable ? 'tab' : 'local')
      return true
    }
    const entry = entries.get(id)
    if (entry && !entry.bytes) {
      publish('loading', id)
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
          publish('failed', id, error instanceof DOMException && error.name === 'DataError' ? 'incompatible' : undefined)
        }
        return false
      }
    }
    if (!entry?.bytes) {
      publish('failed', id)
      return false
    }
    selected = entry
    publish(entry.status)
    return true
  }

  // The entry holds only the latest complete state. While IndexedDB commits
  // one checkpoint, newer checkpoints and edits replace the waiting state.
  async function flush(entry: Entry) {
    while (entry.bytes) {
      entry.writing = entry.meta
      if (selected === entry) publish('saving')
      try {
        const { bytes: _, ...committed } = await storage.saveBot({
          ...entry.writing, bytes: entry.bytes, revision: entry.revision,
        })
        entry.revision = committed.revision
        if (entry.meta !== entry.writing) continue
        entry.meta = committed
        entry.status = 'saved'
        if (selected !== entry) entry.bytes = undefined
      } catch (error) {
        // Keep the newest checkpoint in this tab, including any queued updates.
        entry.status = 'tab'
        if (error instanceof DOMException) {
          if (error.name === 'QuotaExceededError') entry.issue = 'quota'
          if (error.name === 'ConflictError') entry.issue = 'conflict'
        }
      }
      break
    }
    entry.writing = undefined
    if (selected === entry) publish(entry.status)
  }

  function write(save: BotSave) {
    const { bytes, ...meta } = save
    const entry = selected ?? register(meta, unavailable ? 'tab' : 'saving')
    selected = entry
    entry.meta = meta
    entry.bytes = bytes
    if (entry.status !== 'tab') entry.status = 'saving'
    if (entry.writing || entry.status === 'tab') publish(entry.status)
    else void flush(entry)
  }

  function current(): BotSave | undefined {
    if (selected?.bytes) return { ...selected.meta, bytes: selected.bytes }
  }

  return { select, current, write }
}
