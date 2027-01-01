import { initSync, previewRooms, inspectChampion, measureChanges, measureMemory, Practice, replayChampion } from '../generated/dd_web.js'
import wasmUrl from '../generated/dd_web_bg.wasm?url&inline'
import { defaultVisible, examAhead } from './types'
import type { Config, Snapshot, TrainingReply, TrainingRequest, TrainingStart } from './types'
import type { InspectionRequest, InspectionReply } from './brain-data/reader'

const batchSize = 8
let practice: Practice | undefined
let config: Config
let generation = 0
let evaluated = 0
let flown = 0
let checkpoints = false

let initialized = false
function initEngine() {
  if (initialized) return
  const prefix = /^data:[^,]*;base64,/.exec(wasmUrl)
  if (!prefix) throw new Error('Missing embedded training engine')
  const binary = atob(wasmUrl.slice(prefix[0].length))
  const module = Uint8Array.from(binary, byte => byte.charCodeAt(0))
  initSync({ module })
  initialized = true
}

function answer(request: InspectionRequest): InspectionReply {
  if ('measure' in request) {
    const changes = measureChanges(request.measure)
    return request.memories ? { changes, memories: request.memories.map(plan => measureMemory(request.measure, plan)) } : { changes }
  }
  const champion = inspectChampion(request.inspect)
  return request.replay ? { champion, replay: replayChampion(request.inspect) } : { champion }
}

function inspect(request: InspectionRequest) {
  // Only a fresh instance can inspect. Never involve a live Practice.
  if (practice) return
  try {
    initEngine()
    self.postMessage(answer(request))
  } catch (error) {
    // wasm-bindgen throws a string for the reader's Result<_, String>.
    const failure = typeof error === 'string' ? 'incompatible' : 'error'
    self.postMessage({ failure } satisfies InspectionReply)
  } finally {
    self.close()
  }
}

function start({ configJson, seed, memory, memories }: TrainingStart) {
  if (practice) throw new Error('Training already started')
  config = JSON.parse(configJson)
  const { population, generations } = config
  if (!Number.isInteger(population) || population < 16 || population > 1024 ||
      !Number.isInteger(generations) || generations < 1 || generations > 100) {
    throw new Error('Invalid training budget')
  }
  if (memory?.mode !== 'resume' && !config.route) {
    throw new Error('A new level requires a route')
  }

  initEngine()
  checkpoints = !!memory
  if (memory?.mode === 'resume') {
    generation = memory.generation
    if (!Number.isInteger(generation) || generation < 1 || generation >= generations) {
      throw new Error('Invalid generation for resuming training')
    }
    practice = Practice.resume(memory.bytes)
    practice.setVisible(config.visible ?? defaultVisible)
  } else if (memory?.mode === 'continue') {
    practice = Practice.continueOn(memory.bytes, configJson, seed)
  } else {
    practice = new Practice(configJson, seed)
  }
  if (memories?.length) practice.setMemories(memories)
  if (config.route) practice.enableLeadEvents()
}

function advance(current: Practice): Snapshot {
  const { population, generations } = config
  // Never ask the engine to cross a generation boundary in a single call.
  const remaining = evaluated === population ? population : population - evaluated
  const result: Snapshot = JSON.parse(current.advance(Math.min(batchSize, remaining)))
  const completed = result.generation === generation + 1
  // After the last generation only the final exam is left, one pilot per reply.
  const examined = generation === generations && result.exam?.flown === flown + 1
  if (
    result.population !== population ||
    !Number.isInteger(result.evaluated) || result.evaluated < 0 || result.evaluated > population ||
    (!completed && (result.generation !== generation || (!examined && result.evaluated <= evaluated))) ||
    result.generation > generations || result.done !== (result.generation === generations)
  ) {
    throw new Error('Invalid training progress')
  }
  generation = result.generation
  // A boundary may report the completed population or the next generation's zero.
  evaluated = completed && result.evaluated === population ? 0 : result.evaluated
  flown = result.exam?.flown ?? 0
  return result
}

function publish(current: Practice, snapshot: Snapshot) {
  // The exam can change the champion, so its end is saved too.
  if (checkpoints && (snapshot.summary || snapshot.exam?.finishes !== undefined)) {
    try {
      const checkpoint = current.checkpoint()
      if (!checkpoint.byteLength) throw new Error('Empty checkpoint')
      self.postMessage({ snapshot, checkpoint } satisfies TrainingReply, { transfer: [checkpoint.buffer] })
      return
    } catch {
      // Keep the last complete save and retry at the next generation boundary or after the exam.
      console.warn('Could not create this generation’s local checkpoint.')
    }
  }
  self.postMessage({ snapshot } satisfies TrainingReply)
}

function release() {
  const current = practice
  practice = undefined
  current?.free()
}

function fail(error: unknown) {
  try {
    release()
  } finally {
    const message = error instanceof Error ? error.message : String(error)
    self.postMessage({ error: message } satisfies TrainingReply)
    self.close()
  }
}

self.onmessageerror = () => fail('Cannot read training request')
self.onmessage = ({ data }: MessageEvent<TrainingRequest | InspectionRequest | { preview: string; seed: number; id: number }>) => {
  try {
    if (data !== 'advance' && 'preview' in data) {
      if (practice) return
      initEngine()
      self.postMessage({ id: data.id, level: JSON.parse(previewRooms(data.preview, data.seed)) })
      return
    }
    if (data !== 'advance' && ('inspect' in data || 'measure' in data)) return inspect(data)
    if (data !== 'advance' && 'configJson' in data) start(data)
    if (!practice) throw new Error('Training has not started')
    if (data !== 'advance' && 'visible' in data) {
      practice.setVisible(data.visible)
      return
    }
    const result = advance(practice)
    publish(practice, result)
    if (result.done && !examAhead(result)) {
      release()
      self.close()
    }
  } catch (error) {
    fail(error)
  }
}
