import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { validLevelView } from '../rooms'
import { TrainingWorker } from '../runtime'
import type { LevelView, Point } from '../types'
import { newSeed } from './course'
import type { Blueprint } from './roomBuilder'

export type Example = LevelView & { path: Point[] }

/** One preview worker per open editor, independent of the pilot and training seeds. */
export function useRoomPreview(route: Readonly<Ref<Blueprint>>) {
  const example = ref(newSeed())
  const level = shallowRef<Example>()
  const failed = ref(false)
  let id = 0
  let worker: Worker | undefined
  let timer: ReturnType<typeof setTimeout>

  function stop() {
    clearTimeout(timer)
    worker?.terminate()
    worker = undefined
  }
  function fail() {
    stop()
    failed.value = true
  }
  onScopeDispose(stop)
  watch([route, example], ([plan, seed]) => {
    level.value = undefined
    failed.value = false
    clearTimeout(timer)
    try {
      if (!worker) {
        worker = new TrainingWorker()
        worker.onerror = worker.onmessageerror = fail
        worker.onmessage = ({ data }) => {
          if (data.error) return fail()
          if (data.id !== id) return
          clearTimeout(timer)
          if (!validLevelView(data.level) || !Array.isArray(data.level.path)) return fail()
          level.value = data.level
        }
      }
      timer = setTimeout(fail, 15000)
      worker.postMessage({ preview: JSON.stringify(plan), seed, id: ++id })
    } catch { fail() }
  }, { immediate: true })
  return { example, level, failed, redraw: () => { example.value = newSeed(example.value) } }
}
