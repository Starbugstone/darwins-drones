import { computed } from 'vue'
import type { BotSave } from '../bot-store'
import type { Changes, Comparison } from '../types'
import type { Champion } from './champion'
import type { Replay } from './replay'
import { readChampion, readChanges } from './reader'
import { validComparison } from './comparison'

export type InspectionResult =
  | { status: 'unavailable' | 'incompatible' | 'error' | 'changed' }
  | { status: 'ready', champion: Champion, comparison?: Comparison, replay?: Replay }

export type ChangesResult =
  | { status: 'unavailable' | 'incompatible' | 'error' | 'changed' }
  | { status: 'ready', changes: Changes, memories?: Changes[] }

// Copy on demand. Freezing the session's own history or tapes would affect
// training, playback or a pending save.
export function snapshot<T extends object>(value: T): T | undefined {
  function freeze(item: object) {
    Object.freeze(item)
    for (const child of Object.values(item)) {
      if (child && typeof child === 'object' && !Object.isFrozen(child)) freeze(child)
    }
  }
  try {
    const copy = structuredClone(value)
    freeze(copy)
    return copy
  } catch {
    // IndexedDB can hold values such as typed arrays that cannot be frozen.
    // Never expose a partial copy or let the failure escape into a save.
    return undefined
  }
}

// Keep checkpoint bytes private to the library. A committed write or cosmetic
// edit replaces the metadata, but the selected bytes retain their identity.
export function createBrainSource(current: () => BotSave | undefined) {
  const keys = new WeakMap<Uint8Array, symbol>()
  const checkpoint = computed(() => {
    const bot = current()
    if (!bot) return
    if (!keys.has(bot.bytes)) keys.set(bot.bytes, Symbol())
    return keys.get(bot.bytes)
  })

  // Bind the optional flight at the exact reply boundary. snapshot.comparison
  // can be older and the playback controls can pin an unrelated replay.
  let flight: WeakMap<Uint8Array, Comparison> | undefined
  function record(bytes: Uint8Array, comparison?: Comparison) {
    flight = comparison && new WeakMap([[bytes, comparison]])
  }

  function clear() {
    flight = undefined
  }

  /**
   * `again` also flies the champion once more, for a page that needs more than this tab recorded.
   * That page shows one saved moment, so a newer save of the same bot doesn't cancel the read.
   */
  function inspect(signal: AbortSignal, receive: (result: InspectionResult) => void, again = false) {
    const bot = current()
    if (!bot) return receive({ status: 'unavailable' })
    readChampion(bot, signal, result => {
      const selected = current()
      if (!selected || selected.id !== bot.id || !again && (selected.bytes !== bot.bytes ||
          selected.total !== bot.total || selected.seed !== bot.seed || selected.generation !== bot.generation)) {
        return receive({ status: 'changed' })
      }
      if (result.status !== 'ready') return receive(result)
      const comparison = flight?.get(bot.bytes)
      receive({
        ...result, comparison: comparison && validComparison(comparison) ? snapshot(comparison) : undefined,
      })
    }, again)
  }

  /** Compare the saved bot with the one from before its training. The save alone decides the answer,
   * so it can be asked again at any time, also after a reload or a stopped training. */
  function measureChanges(signal: AbortSignal, receive: (result: ChangesResult) => void) {
    const bot = current()
    if (!bot) return receive({ status: 'unavailable' })
    readChanges(bot, signal, result => receive(current()?.bytes === bot.bytes ? result : { status: 'changed' }))
  }

  return { checkpoint, inspect, measureChanges, record, clear }
}
