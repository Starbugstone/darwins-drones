import { markRaw, shallowRef, type Ref } from 'vue'
import { defineStore } from 'pinia'
import type { Snapshot } from '../types'

type Source = {
  snapshot: Readonly<Ref<Snapshot | undefined>>
  timeMs: Readonly<Ref<number>>
  earlierReplay: Readonly<Ref<boolean>>
  generation: Readonly<Ref<number>>
}

// Training owns playback and stays alive behind the other pages. The record reads
// the same comparison at the same moment, so a paused flight survives the visit.
export const useReplay = defineStore('replay', () => {
  const source = shallowRef<Source>()
  return { source, link(refs: Source) { source.value = markRaw(refs) } }
})
