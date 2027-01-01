import TrainingWorker from './training.worker.ts?worker&inline'
import { defaultVisible, examAhead } from './types'
import type { CheckpointSource, Config, Pace, Snapshot, TrainingReply, TrainingRequest, TrainingStart } from './types'

// Keep one Vite entry for both training and one-shot checkpoint reads.
export { TrainingWorker }

const progressIntervalMs = 100

export type TrainingMemory = {
  from?: CheckpointSource
  memories?: string[]
  onCheckpoint: (bytes: Uint8Array, snapshot: Snapshot) => void
}

export interface TrainingSession {
  setVisible(count: number): void
  /**
   * Change only the delay between batches. Eco waits 48 ms. Balanced (default)
   * waits 16 ms with live pilots and skips the wait at zero. Performance and
   * Maximum skip the wait. The UI also turns off rendering for Maximum.
   */
  setPace?(pace: Pace): void
  pause(): void
  resume(): void
  stop(): void
}

function visibleCount(count: number, population: number) {
  return Number.isFinite(count) ? Math.min(population, Math.max(0, Math.trunc(count))) : 0
}

export function startTraining(
  config: Config,
  seed: number,
  onSnapshot: (snapshot: Snapshot) => void,
  onError: (message: string) => void,
  memory?: TrainingMemory,
): TrainingSession {
  const population = config.population
  const onCheckpoint = memory?.onCheckpoint
  let visible = visibleCount(config.visible ?? defaultVisible, population)
  let pace: Pace = 'balanced'
  let worker: Worker | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let readySince: number | undefined
  let paused = false
  let stopped = false
  let deferred: (() => void) | undefined
  let lastProgress = -Infinity

  function stop() {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    readySince = undefined
    deferred = undefined
    if (worker) {
      worker.onmessage = null
      worker.onerror = null
      worker.onmessageerror = null
      worker.terminate()
      worker = undefined
    }
  }

  function fail(error: unknown) {
    if (stopped) return
    stop()
    onError(error instanceof Error ? error.message : String(error))
  }

  // Hold the single outstanding reply, including its checkpoint, through a pause.
  function whenRunning(action: () => void) {
    if (stopped) return
    if (paused) deferred = action
    else action()
  }

  function send(request: TrainingRequest) {
    try {
      worker?.postMessage(request)
    } catch (error) {
      fail(error)
    }
  }

  function requestBatch() {
    timer = undefined
    if (stopped || paused || readySince === undefined) return
    readySince = undefined
    send('advance')
  }

  function scheduleBatch() {
    // Only a completed reply grants another request. A pace or visibility
    // change can adjust the remaining wait without starting a second batch.
    if (readySince === undefined) return
    clearTimeout(timer)
    timer = undefined
    if (stopped || paused) return
    const delay = pace === 'eco' ? 48 : pace === 'balanced' && visible > 0 ? 16 : 0
    const remaining = Math.ceil(readySince + delay - performance.now())
    // Each worker reply already arrives in a separate browser task.
    if (remaining <= 0) requestBatch()
    else timer = setTimeout(requestBatch, remaining)
  }

  async function saveCheckpoint(bytes: Uint8Array, snapshot: Snapshot) {
    try {
      await onCheckpoint?.(bytes, snapshot)
    } catch {
      // Saving can fail independently of the live practice. Never log the payload.
      console.warn('Could not save this generation’s local checkpoint.')
    }
  }

  function receive(snapshot: Snapshot) {
    const now = performance.now()
    const milestone = snapshot.done || snapshot.summary || snapshot.comparison || snapshot.sample || snapshot.validation
    if (milestone || now - lastProgress >= progressIntervalMs) {
      lastProgress = now
      try {
        onSnapshot(snapshot)
      } catch (error) {
        fail(error)
        return
      }
    }
    if (snapshot.done && !examAhead(snapshot)) stop()
    else if (!stopped) {
      readySince = performance.now()
      scheduleBatch()
    }
  }

  try {
    // Vue reactive objects cannot be sent through structured clone.
    // The cards belong to the screens. The engine refuses fields that it doesn't know.
    const configJson = JSON.stringify({ ...config, cards: undefined, visible })
    const request: TrainingStart = { configJson, seed }
    if (memory?.from) {
      // postMessage copies this bot's previous buffer. The caller still owns it.
      const { mode, bytes, generation } = memory.from
      request.memory = { mode, bytes, generation }
      if (memory.memories?.length) request.memories = memory.memories
    } else if (memory) {
      request.memory = { mode: 'new' }
    }
    worker = new TrainingWorker()
    worker.onmessage = ({ data }: MessageEvent<TrainingReply>) => {
      if ('error' in data) fail(data.error)
      else whenRunning(() => {
        // Saving may itself pause or stop this session. Never repeat the save.
        const { snapshot, checkpoint } = data
        if (checkpoint) void saveCheckpoint(checkpoint, snapshot)
        whenRunning(() => receive(snapshot))
      })
    }
    worker.onerror = (event) => {
      event.preventDefault()
      fail(event.message || 'Training worker failed')
    }
    worker.onmessageerror = () => fail('Cannot read training result')
    send(request)
  } catch (error) {
    fail(error)
  }

  return {
    setVisible(count: number) {
      const next = visibleCount(count, population)
      if (stopped || next === visible) return
      visible = next
      send({ visible })
      scheduleBatch()
    },
    setPace(next: Pace) {
      if (stopped || pace === next) return
      pace = next
      scheduleBatch()
    },
    pause() {
      if (stopped || paused) return
      paused = true
      clearTimeout(timer)
      timer = undefined
    },
    resume() {
      if (stopped || !paused) return
      paused = false
      const action = deferred
      deferred = undefined
      if (action) action()
      else scheduleBatch()
    },
    stop,
  }
}
