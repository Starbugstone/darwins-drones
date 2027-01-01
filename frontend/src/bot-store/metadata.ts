import type { BotMeta } from './index'
import { bodyOf, type Chassis } from '../bot-ui/chassis'
import { incompatible } from './database'

// The last level keeps its own body, even if the player has picked a new
// one. Older builds pass config straight to a strict plan reader before
// checking the save. Keep the label beside the plan so they reach the
// normal incompatible-checkpoint warning and offer to keep the bot.
export type StoredMeta = BotMeta & { integrity?: string; flightBody?: Chassis }

export function storedMeta(meta: BotMeta): StoredMeta {
  if (!meta.config.chassis || meta.config.chassis === 'pip') return meta
  const { chassis, ...config } = meta.config
  return { ...meta, config, flightBody: chassis }
}

// A rename made in an older build drops fields it doesn't know. Recover
// the label from the checksummed PIPS v5 header. This reads only a display
// hint. Rust still checks the entire save and decides how the level flies.
function recordedBody(bytes: Uint8Array) {
  if (bytes.length < 7 || bytes[4] !== 5 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'PIPS') return
  const size = bytes[5]! + 256 * bytes[6]!
  if (size > 2048 || size + 7 > bytes.length) return
  try {
    const header = JSON.parse(new TextDecoder().decode(bytes.subarray(7, 7 + size)))
    const body = bodyOf(header?.chassis)
    if (body !== 'pip') return body
  } catch {
    // Don't decide compatibility here. The engine can explain the error.
  }
}

export function publicMeta({ integrity: _, flightBody, ...meta }: StoredMeta): BotMeta {
  if (flightBody) meta.config = { ...meta.config, chassis: bodyOf(flightBody) }
  return meta
}

export function loadedMeta(record: StoredMeta, bytes: Uint8Array): BotMeta {
  const flightBody = recordedBody(bytes)
  if (record.flightBody !== undefined && flightBody !== record.flightBody) throw incompatible()
  return publicMeta({ ...record, flightBody })
}
