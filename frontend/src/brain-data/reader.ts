import { memoryPlans } from '../setup/memories'
import type { BotSave } from '../bot-store'
import { TrainingWorker } from '../runtime'
import type { Changes } from '../types'
import { parseChampion, type Champion } from './champion'
import { parseChanges } from './changes'
import { parseReplay, type Replay } from './replay'

/** With `replay`, the worker also flies the champion again. `measure` flies 32 times. Both take longer. */
export type InspectionRequest = { inspect: Uint8Array, replay?: boolean } | { measure: Uint8Array, memories?: string[] }
export type InspectionReply =
  | { champion: string, replay?: string }
  | { changes: string, memories?: string[] }
  | { failure: 'incompatible' | 'error' }
type Result<T> = { status: 'ready' } & T | { status: 'incompatible' | 'error' }

// Bound a failed load as well as terminating on cancellation and completion.
const timeoutMs = 15_000

/** Ask a fresh worker about a saved bot. `read` returns nothing if the reply is malformed. */
function ask<T extends object>(
  bot: BotSave, signal: AbortSignal, request: (bytes: Uint8Array) => InspectionRequest,
  read: (reply: InspectionReply) => T | undefined, receive: (result: Result<T>) => void,
) {
  if (signal.aborted) return
  let worker: Worker | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false

  function stop() {
    stopped = true
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null
      worker.terminate()
      worker = undefined
    }
  }

  function finish(result: Result<T>) {
    if (stopped) return
    stop()
    receive(result)
  }

  const { bytes } = bot
  if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength !== bot.size) {
    return finish({ status: 'incompatible' })
  }
  try {
    worker = new TrainingWorker()
    signal.addEventListener('abort', stop)
    timer = setTimeout(() => finish({ status: 'error' }), timeoutMs)
    worker.onerror = event => {
      event.preventDefault()
      finish({ status: 'error' })
    }
    worker.onmessageerror = () => finish({ status: 'error' })
    worker.onmessage = ({ data }: MessageEvent<InspectionReply>) => {
      if (stopped) return
      if (!data || typeof data !== 'object') return finish({ status: 'error' })
      if ('failure' in data) {
        return finish({ status: data.failure === 'incompatible' ? 'incompatible' : 'error' })
      }
      let found: T | undefined
      try {
        found = read(data)
      } catch {
        // Never log a malformed response or expose raw checkpoint errors.
      }
      finish(found ? { status: 'ready', ...found } : { status: 'error' })
    }
    // Structured clone owns the copy. Never transfer the library's buffer.
    const copy = bytes.buffer instanceof ArrayBuffer && bytes.buffer.byteLength === bytes.byteLength
      ? bytes : new Uint8Array(bytes)
    worker.postMessage(request(copy))
  } catch {
    finish({ status: 'error' })
  }
}

export function readChampion(
  bot: BotSave, signal: AbortSignal,
  receive: (result: Result<{ champion: Champion, replay?: Replay }>) => void, again = false,
) {
  ask(bot, signal, inspect => again ? { inspect, replay: true } : { inspect }, reply => {
    if (!('champion' in reply) || typeof reply.champion !== 'string') return
    const champion = parseChampion(reply.champion, bot)
    if (!champion || !again) return champion && { champion }
    const replay = typeof reply.replay === 'string' ? parseReplay(reply.replay, champion) : undefined
    return replay && { champion, replay }
  }, receive)
}

/** Fly the bot from before this training and the saved one through the same fresh caves. */
export function readChanges(
  bot: BotSave, signal: AbortSignal, receive: (result: Result<{ changes: Changes, memories?: Changes[] }>) => void,
) {
  const memories = memoryPlans(bot.practice)
  ask(bot, signal, measure => memories.length ? { measure, memories } : { measure }, reply => {
    const changes = 'changes' in reply && typeof reply.changes === 'string' ? parseChanges(reply.changes) : undefined
    if (!changes || !('changes' in reply)) return
    if (!memories.length) return { changes }
    const results = reply.memories?.map(parseChanges)
    if (results?.length === memories.length && results.every((c): c is Changes => !!c)) return { changes, memories: results }
  }, receive)
}
