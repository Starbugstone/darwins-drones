import type { BotSave } from '../bot-store'
import { retired } from '../bot-store/guest'
import { loadedMeta, recordedBody } from '../bot-store/metadata'
import { bodyOf } from '../bot-ui/chassis'
import { botName, type Storage } from '../bot-ui/memory'
import { readChampion } from '../brain-data/reader'
import { AccountError, type Request } from './api'

export type Slot = { slot: number; revision: string; name: string; size: string; sha256: string; updatedAt: string }
export type Garage = { nickname: string | null; bots: Slot[] }
export const label = (name: string) => name.slice(1) // The API prefixes player text with @.
export const size = (bot: Slot) => parseInt(bot.size, 10)
const chunkSize = 393216
const invalid = () => new DOMException('Invalid garage save', 'DataError')

// A versioned UTF-8 header followed by the entire engine checkpoint, including any optional first brain.
export function archive({ bytes, ...meta }: BotSave) {
  const header = new TextEncoder().encode(JSON.stringify({ version: 1, meta }) + '\n')
  const data = new Uint8Array(header.length + bytes.length)
  data.set(header)
  data.set(bytes, header.length)
  return data
}

export function unpack(data: Uint8Array, name: string): BotSave {
  const end = data.indexOf(10)
  if (end < 1) throw invalid()
  const { version, meta } = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(0, end)))
  if (version !== 1 || meta.name !== name || !botName(name) || typeof meta.id !== 'string' || !meta.id ||
      !Number.isSafeInteger(meta.revision) || meta.revision < 1 || !Number.isSafeInteger(meta.updated) ||
      !Array.isArray(meta.history) || meta.history.length !== meta.generation ||
      !meta.history.every((item: { generation: number }, i: number) => item?.generation === i + 1) ||
      !meta.config?.weights || meta.size !== data.length - end - 1) throw invalid()
  const bytes = data.slice(end + 1)
  return { ...loadedMeta(meta, bytes), bytes }
}

async function digest(bytes: Uint8Array<ArrayBuffer>) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash, value => value.toString(16).padStart(2, '0')).join('')
}

function base64(bytes: Uint8Array) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}

export async function download(request: Request, bot: Slot) {
  const length = size(bot)
  if (!Number.isSafeInteger(length) || length < 1 || length > 100_000_000) throw invalid()
  const data = new Uint8Array(length)
  for (let offset = 0; offset < length; offset += chunkSize) {
    const { data: url } = await request<{ data: string }>('garage/chunk?revision=' + bot.revision + '&index=' + offset / chunkSize)
    const raw = atob(url.slice(url.indexOf(',') + 1))
    if (raw.length !== Math.min(chunkSize, length - offset)) throw invalid()
    for (let i = 0; i < raw.length; i++) data[offset + i] = raw.charCodeAt(i)
  }
  if (await digest(data) !== bot.sha256) throw invalid()
  return data
}

export async function upload(request: Request, slot: number, revision: string, bot: BotSave) {
  const data = archive(bot)
  const { upload } = await request<{ upload: string }>('garage/upload', 'POST', {
    slot, revision, name: bot.name, size: data.length, sha256: await digest(data),
  })
  for (let offset = 0; offset < data.length; offset += chunkSize) {
    await request('garage/upload', 'PUT', {
      upload, index: offset / chunkSize, data: base64(data.subarray(offset, offset + chunkSize)),
    })
  }
  const view = await request<Garage>('garage/commit', 'POST', { upload })
  if (!view.bots.some(item => item.slot === slot && item.revision === upload)) throw new AccountError('save_conflict')
  return view
}

export async function openSlot(request: Request, slot: number, current: Slot | undefined, update: (view: Garage) => void): Promise<Storage> {
  let revision = current?.revision ?? ''
  let saved: BotSave | undefined
  if (current) {
    saved = unpack(await download(request, current), label(current.name))
    if (retired(saved.bytes)) throw new AccountError('older_brain')
    // Let the same Wasm reader as Brain check the population and its agreement with the header.
    const bot = saved
    await new Promise<void>((resolve, reject) => readChampion(bot, new AbortController().signal,
      result => result.status === 'ready' ? resolve() : reject(invalid())))
  }
  return {
    async listBots() {
      if (!saved) return []
      const { bytes: _, ...meta } = saved
      return [meta]
    },
    async loadBot(id) { return saved?.id === id ? saved : undefined },
    async saveBot(bot) {
      if (bot.revision !== (saved?.revision ?? 0)) throw invalid()
      if (bodyOf(bot.config.chassis) !== bodyOf(recordedBody(bot.bytes))) throw invalid()
      if (saved && (saved.id !== bot.id || bodyOf(saved.config.chassis) !== bodyOf(bot.config.chassis))) throw invalid()
      const next = { ...bot, size: bot.bytes.length, updated: Date.now(), revision: bot.revision + 1 }
      try {
        const view = await upload(request, slot, revision, next)
        revision = view.bots.find(item => item.slot === slot)!.revision
        saved = next
        update(view)
        return next
      } catch (error) {
        if (error instanceof AccountError) {
          if (error.message === 'storage_full') throw new DOMException('', 'QuotaExceededError')
          if (error.message === 'save_conflict') throw new DOMException('', 'ConflictError')
        }
        throw error
      }
    },
  }
}

// Stream the base64 strings into a single JSON file without building one large JS string.
// Each piece is divisible by three, so only the last piece has padding.
export async function exportData(request: Request, password: string) {
  const { bots, ...profile } = await request<Garage>('account/export', 'POST', { password })
  const parts = [JSON.stringify(profile).slice(0, -1), ',"bots":[']
  for (const bot of bots) {
    const bytes = await download(request, bot)
    if (bot !== bots[0]) parts.push(',')
    parts.push(JSON.stringify(bot).slice(0, -1), ',"archiveBase64":"')
    for (let i = 0; i < bytes.length; i += chunkSize) parts.push(base64(bytes.subarray(i, i + chunkSize)))
    parts.push('"}')
  }
  return new Blob([...parts, ']}'], { type: 'application/json' })
}
