import type { BotSave } from '../bot-store'
import { TrainingWorker } from '../runtime'
import { parseChampion, type Champion } from './champion'

export type InspectionRequest = { inspect: Uint8Array }
export type InspectionReply = { champion: string } | { failure: 'incompatible' | 'error' }
type Result = { status: 'ready', champion: Champion } | { status: 'incompatible' | 'error' }

// Bound a failed load as well as terminating on cancellation and completion.
const timeoutMs = 15_000

export function readChampion(bot: BotSave, signal: AbortSignal, receive: (result: Result) => void) {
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

  function finish(result: Result) {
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
      let champion: Champion | undefined
      try {
        if (typeof data.champion === 'string') champion = parseChampion(data.champion, bot)
      } catch {
        // Never log a malformed response or expose raw checkpoint errors.
      }
      finish(champion ? { status: 'ready', champion } : { status: 'error' })
    }
    // Structured clone owns the copy. Never transfer the library's buffer.
    const inspect = bytes.buffer instanceof ArrayBuffer && bytes.buffer.byteLength === bytes.byteLength
      ? bytes : new Uint8Array(bytes)
    worker.postMessage({ inspect } satisfies InspectionRequest)
  } catch {
    finish({ status: 'error' })
  }
}
