import { afterEach, expect, it, vi } from 'vitest'
import { startTraining } from '../../src/runtime'
import { checkFinishCount, checkPausedReplay, observePause, observeRoutes, rateEvidence } from './routes.mjs'

// Only the worker is a test double. Deliver each reply first to the journey's
// capture listener, then to the real runtime's onmessage handler.
vi.mock('../../src/training.worker.ts?worker&inline', () => ({
  default: class { constructor() { return new Worker() } },
}))
afterEach(() => { vi.unstubAllGlobals() })

function fixture() {
  let worker
  vi.stubGlobal('window', {})
  vi.stubGlobal('Worker', class extends EventTarget {
    constructor() { super(); worker = this }
    postMessage() {}
    terminate() {}
  })
  observeRoutes([])
  const delivered = []
  const session = startTraining({ population: 128, generations: 100, visible: 0 }, 47,
    snapshot => delivered.push(snapshot.generation), message => { throw new Error(message) })
  const route = window.journeyRoute
  const button = new EventTarget()
  button.addEventListener('click', () => session.pause())
  function reply(generation, finishes, { compare = false } = {}) {
    const snapshot = { generation, summary: { completion: finishes / 384 } }
    if (compare) {
      // One frame is enough for the worker observer to record this pair.
      const pilot = { ms: 0, tape: { frames: [{ t: 0, x: 0, y: 0, rays: [] }] } }
      const stats = { trials: 8, completion: 0 }
      snapshot.comparison = { early: pilot, latest: pilot, earlyStats: stats, latestStats: stats }
    }
    const event = new MessageEvent('message', { data: { snapshot } })
    worker.dispatchEvent(event)
    worker.onmessage(event)
  }
  function check(phase, completed, finishes, { fr = false, label = completed, attempts = 384 } = {}) {
    const count = finishes + ' / ' + attempts
    const tally = count + (fr ? ' vols · Gén. ' : ' flights · Gen ') + label
    return checkFinishCount({ ...route, phase, completed, count, tally }, fr)
  }
  return { route, button, reply, check, session, delivered }
}

it.each([[12, 8], [15, 30]])('holds %i finishes at Pause when the next reply has %i', (held, next) => {
  const { route, button, reply, check, session, delivered } = fixture()
  reply(4, 3)
  observePause(button)
  reply(5, held, { compare: true }) // After arming the listener but before the player clicks.
  button.dispatchEvent(new Event('click'))
  reply(6, next, { compare: true }) // Already in flight. The game holds this reply until Resume.
  expect(delivered).toEqual([4, 5])
  expect(route.lastSummary).toEqual({ generation: 6, completion: next / 384 })
  expect(route.atPause.comparison).toBe(5)
  expect(check('paused', 5, held)).toEqual({ finishes: held, attempts: 384 })
  expect(() => check('paused', 5, next)).toThrow('Wrong count for generation 5')
  expect(() => check('paused', 6, next)).toThrow('Dock and worker disagree')
  expect(() => check('paused', 4, 3)).toThrow('Dock and worker disagree')
  session.resume()
  expect(delivered).toEqual([4, 5, 6])
  expect(check('running', 6, next)).toEqual({ finishes: next, attempts: 384 })
  expect(() => check('running', 5, held)).toThrow('Dock and worker disagree')
  observePause(button)
  button.dispatchEvent(new Event('click'))
  expect(route.atPause.comparison).toBe(6)
  expect(check('paused', 6, next, { fr: true })).toEqual({ finishes: next, attempts: 384 })
})

it('keeps the pinned pair and offers only the comparison available at the click', () => {
  const { route, button, reply } = fixture()
  reply(4, 3, { compare: true })
  observePause(button)
  reply(5, 12, { compare: true })
  button.dispatchEvent(new Event('click'))
  reply(6, 8, { compare: true })
  expect(route.comparisons.map(pair => pair.generation)).toEqual([4, 5, 6])
  const rates = { ...route, phase: 'paused', completed: 5 }
  const replay = { rates, recorded: 4 }
  const load = { pinned: 4, offered: '5' }
  expect(checkPausedReplay(replay, load)).toBe(5)
  for (const offered of ['4', '6']) {
    expect(() => checkPausedReplay(replay, { ...load, offered })).toThrow('Load latest offered the wrong generation')
  }
  expect(() => checkPausedReplay({ rates, recorded: 5 }, load)).toThrow('The pinned recording changed')
  expect(() => checkPausedReplay({ rates, recorded: 5 }, { pinned: 5, offered: '5' })).toThrow('No new comparison')
})

it('opens the newest cached pair after several generations with graphics off', () => {
  const { route, button, reply } = fixture()
  reply(6, 8, { compare: true })
  reply(7, 12, { compare: true })
  for (let generation = 8; generation <= 10; generation++) reply(generation, 15)
  observePause(button)
  button.dispatchEvent(new Event('click'))
  reply(11, 20)
  const rates = { ...route, phase: 'paused', completed: 10 }
  expect(checkPausedReplay({ rates, recorded: 7 })).toBe(7)
  for (const recorded of [6, 10, 11]) {
    expect(() => checkPausedReplay({ rates, recorded })).toThrow('Compare did not open the latest recording')
  }
  expect(() => checkPausedReplay({ rates: { ...rates, atPause: undefined }, recorded: 7 })).toThrow('Missing or invalid comparison')
})

it('rejects stale labels even at identical rates, lost pause evidence and extra replies', () => {
  const { button, reply, check } = fixture()
  reply(5, 12)
  observePause(button)
  expect(() => check('paused', 5, 12)).toThrow('Missing worker summary')
  button.dispatchEvent(new Event('click'))
  reply(6, 12)
  expect(() => check('paused', 5, 12, { label: 6 })).toThrow()
  expect(() => check('paused', 5, 12, { attempts: 128 })).toThrow()
  reply(7, 12)
  expect(() => check('paused', 5, 12)).toThrow('Unexpected worker generation change')
})

it('keeps the click evidence only during Pause so finished and recovered results agree', () => {
  const atPause = { summary: { generation: 7, completion: 11 / 192 } }
  const paused = { phase: 'paused', completed: 7, count: '11 / 192', atPause }
  expect(rateEvidence(paused)).toStrictEqual(paused)
  const done = { phase: 'done', completed: 8, count: '18 / 192', lastSummary: { generation: 8, completion: 18 / 192 } }
  expect(rateEvidence({ ...done, atPause })).toStrictEqual(done)
  expect(rateEvidence({ ...done, atPause: undefined })).toStrictEqual(done)
})
