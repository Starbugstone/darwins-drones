import type { BotMeta } from './index'
import type { SaveReply } from './save.worker'
import SaveWorker from './save.worker.ts?worker&inline'

// Copying this much takes a slow phone about a frame.
const partSize = 4 * 1024 * 1024
// A worker can die without a word. It answers after every part, so this long a silence means it's gone.
const silenceMs = 15_000

/**
 * Stores a save without blocking the page. Resolves to true only once the worker has committed it.
 * After false, the save may still be stored. Returns nothing when no worker can start.
 */
export function saveInWorker(meta: BotMeta, bytes: Uint8Array): Promise<boolean> | undefined {
  let worker: Worker
  try {
    worker = new SaveWorker({ name: 'save' })
  } catch {
    return
  }
  return new Promise(resolve => {
    let timer: ReturnType<typeof setTimeout> | undefined
    function finish(stored: boolean) {
      clearTimeout(timer)
      worker.onmessage = worker.onerror = worker.onmessageerror = null
      worker.terminate()
      resolve(stored)
    }
    function send(message: BotMeta | Uint8Array, transfer: Transferable[] = []) {
      clearTimeout(timer)
      timer = setTimeout(() => finish(false), silenceMs)
      try {
        worker.postMessage(message, transfer)
      } catch {
        finish(false)
      }
    }
    worker.onmessage = ({ data }: MessageEvent<SaveReply>) => {
      if (typeof data === 'boolean') return finish(data)
      const part = new Uint8Array(bytes.subarray(data, data + partSize))
      send(part, [part.buffer])
    }
    worker.onerror = event => {
      event.preventDefault()
      finish(false)
    }
    worker.onmessageerror = () => finish(false)
    send(meta)
  })
}
