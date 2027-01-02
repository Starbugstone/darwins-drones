import { validPractice, type PracticeHistory } from '../setup/memories'
import { validCourse } from '../setup/course'
import { incompatible, read, transaction } from './database'
import { withoutFirstBrain } from './firstBrain'
import { createGuestAccess } from './guest'
import { saveInWorker } from './saver'
import { checksum, writeBot } from './write'
import { loadedMeta, publicMeta, retired, type StoredMeta } from './metadata'
import type { Config, Snapshot, Stats } from '../types'
import type { Look } from '../guest'

export interface BotMeta {
  id: string
  name: string
  look?: Look
  revision: number
  updated: number
  total: number
  config: Config
  practice?: PracticeHistory
  /** A local label for the whole population. Never proof for an official race. */
  training?: 'normal' | 'advanced'
  seed: number
  generation: number
  done: boolean
  size: number
  history: Snapshot[]
}

export interface BotSave extends BotMeta {
  bytes: Uint8Array
}

type HistoryEntry = Snapshot & {
  validation?: { seeds: number[]; initial: Stats; champions: { generation: number; stats: Stats }[] }
}

function compactStats({ trials, completion, progress, meanHp, medianMs }: Stats): Stats {
  return { trials, completion, progress, meanHp, medianMs }
}

function compactHistory({ generation, evaluated, population, done, summary, validation, exam }: HistoryEntry): HistoryEntry {
  const entry: HistoryEntry = { generation, evaluated, population, done, summary }
  if (exam) entry.exam = exam
  if (validation) {
    entry.validation = {
      seeds: validation.seeds,
      initial: compactStats(validation.initial),
      champions: validation.champions.map(({ generation, stats }) => ({ generation, stats: compactStats(stats) })),
    }
  }
  return entry
}

export async function listBots(): Promise<BotMeta[]> {
  const bots: StoredMeta[] = await transaction(['bots'], 'readonly', tx => read(tx.objectStore('bots').getAll()))
  return bots.map(publicMeta).sort((a, b) => b.updated - a.updated)
}

async function checkedRecord(id: string) {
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
  return { meta, bytes }
}

// A reset can reuse the verified plan, but never loads a retired population as a bot.
async function retiredPlan({ id, revision }: Pick<BotMeta, 'id' | 'revision'>) {
  const saved = await checkedRecord(id)
  if (!saved || saved.meta.revision !== revision || !retired(saved.bytes)) return
  const meta = publicMeta(saved.meta)
  if (validCourse(meta.config) && validPractice(meta)) return meta.config
}

export async function loadBot(id: string): Promise<BotSave | undefined> {
  const saved = await checkedRecord(id)
  if (!saved) return
  if (retired(saved.bytes)) throw incompatible()
  const { meta, bytes } = saved
  return { ...loadedMeta(meta, bytes), bytes }
}

// Set when the page stored a save that its worker didn't. From then on, this page saves without one.
let withoutWorker = false
// Some browsers may give an inline worker a storage of its own. Trust its word once the page has found a save it made.
let shared = false

async function found({ id, revision, updated }: BotMeta) {
  const saved: StoredMeta | undefined = await transaction(['bots'], 'readonly', tx => read(tx.objectStore('bots').get(id)))
    .catch(() => undefined)
  return saved?.revision === revision && saved.updated === updated
}

/** The caller must leave the bytes unchanged until this settles. */
export async function saveBot(bot: BotSave): Promise<BotSave> {
  const name = bot.name.trim().normalize('NFC')
  if (!name || [...name].length > 24 || /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(bot.name)) {
    throw new DOMException('Invalid bot name.', 'DataError')
  }
  const { id, look, revision, total, config, seed, generation, done } = bot
  const history = bot.history.map(compactHistory)
  const meta: BotMeta = structuredClone({
    id, name, look, revision: revision + 1, updated: Date.now(), total, config, seed, generation, done,
    size: bot.bytes.byteLength, history, ...(bot.practice && { practice: bot.practice }), ...(bot.training ? { training: bot.training } : {}),
  })
  const worker = withoutWorker ? undefined : saveInWorker(meta, bot.bytes)
  if (worker && await worker && (shared ||= await found(meta))) return { ...meta, bytes: bot.bytes }

  // The worker is stopped, but may have stored this save already. writeBot then leaves it as it is.
  // Copy only the supplied view, even for a subarray.
  const bytes = new Uint8Array(bot.bytes)
  try {
    await writeBot(meta, bytes)
  } catch (error) {
    // Her training matters more than the copy of her first brain, so a full browser leaves the copy out.
    const lighter = error instanceof DOMException && error.name === 'QuotaExceededError' && withoutFirstBrain(bytes)
    if (!lighter) throw error
    const saved = { ...meta, size: lighter.length }
    await writeBot(saved, lighter)
    return { ...saved, bytes: lighter }
  }
  if (worker) withoutWorker = true
  return { ...meta, bytes }
}

// A separate library can implement list, load and save without a guest slot.
export const guest = createGuestAccess(loadBot, retiredPlan)
