import { shallowRef, watch, type Ref } from 'vue'
import type { useSession } from '../session'
import type { Snapshot } from '../types'

// A boundary can carry either zero or the whole population just counted.
export function inProgress(update?: Snapshot) {
  if (!update || update.done || (update.generation > 0 && update.evaluated === update.population)) return 0
  return update.evaluated
}

function counts(update?: Snapshot) {
  const generations = update?.generation ?? 0
  return { generations, pilots: generations * (update?.population ?? 0) + inProgress(update) }
}

// Progress snapshots repeat the latest summary. History contains one entry
// per boundary and includes generations restored before this run started.
function gameTime(history: Snapshot[], baseline: number, completed: number) {
  let total = 0
  let last = baseline
  for (const { generation, summary } of history) {
    if (generation <= baseline || generation > completed) continue
    if (generation !== last + 1 || !summary || !('simulatedMs' in summary)) return
    const ms = summary.simulatedMs
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return
    total += ms
    last = generation
  }
  if (last === completed && last > baseline) return total
}

type Reading = { ms: number; pilots: number; generations: number; simulatedMs?: number }

export function useThroughput(session: ReturnType<typeof useSession>, inView: Ref<boolean>) {
  const reading = shallowRef<Reading>()
  let baseline = counts()
  let started = 0

  function sample() {
    const now = counts(session.snapshot)
    const generations = now.generations - baseline.generations
    const previous = reading.value
    reading.value = {
      ms: performance.now() - started,
      pilots: now.pilots - baseline.pilots,
      generations,
      simulatedMs: previous?.generations === generations
        ? previous.simulatedMs
        : gameTime(session.history, baseline.generations, now.generations),
    }
  }

  // The plan becomes available after recovery restores its snapshot, before
  // the worker starts. Changing visibility replaces the plan within a run.
  watch([() => session.plan && session.phase, inView], ([phase, visible], [previous], cleanup) => {
    if (!phase || phase === 'ready' || phase === 'failed') {
      reading.value = undefined
      return
    }
    if (phase !== 'running') {
      if (previous === 'running') sample()
      return
    }
    if (previous === 'paused' && reading.value) {
      started = performance.now() - reading.value.ms
    } else if (previous !== 'running') {
      baseline = counts(session.snapshot)
      started = performance.now()
      reading.value = { ms: 0, pilots: 0, generations: 0 }
    }

    // Background training still counts. Only refresh the display on screen.
    if (!visible) return
    let timer: ReturnType<typeof setInterval> | undefined
    function sync() {
      clearInterval(timer)
      if (document.hidden) return
      sample()
      timer = setInterval(sample, 500)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    cleanup(() => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', sync)
    })
  }, { immediate: true, flush: 'sync' })

  return reading
}
