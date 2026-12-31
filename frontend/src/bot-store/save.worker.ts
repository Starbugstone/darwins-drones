import type { BotMeta } from './index'
import { writeBot } from './write'

/** Where the next part of the save starts, or whether the whole save is stored. */
export type SaveReply = number | boolean

let meta: BotMeta
let bytes: Uint8Array
let received = 0

// One worker stores one save. It asks for the population in parts, so the page never copies all of it at once.
async function receive(data: BotMeta | Uint8Array): Promise<SaveReply> {
  if (data instanceof Uint8Array) {
    bytes.set(data, received)
    received += data.length
  } else {
    meta = data
    bytes = new Uint8Array(meta.size)
  }
  if (received < bytes.length) return received
  await writeBot(meta, bytes)
  return true
}

// After any failure the page saves again itself, and reports its own error.
self.onmessage = async ({ data }: MessageEvent<BotMeta | Uint8Array>) => {
  self.postMessage(await receive(data).catch(() => false))
}
