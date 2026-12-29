import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aggregate, measure } from './study.mjs'

// Synthetic public replies only. Importing the study must not load Wasm.
class MockPractice {
  generation = 0
  constructor(json, seed) {
    this.config = JSON.parse(json)
    this.seed = seed
  }
  advance(count) {
    assert.equal(count, 256)
    const generation = ++this.generation, done = generation === 10
    const stats = { trials: 8, meanHp: 50, progress: 0.75, completion: 0, medianMs: null }
    const run = { tape: { length: this.config.route ? 128 : 96, frames: [{ x: 9, y: 8 }] } }
    const summary = { meanHp: 70, progress: 0.5, completion: generation / 768 + 1e-16 }
    const reply = { population: count, generation, evaluated: 0, done, summary }
    if (done) {
      reply.comparison = { seed: 33, early: run, latest: run, earlyStats: stats,
        latestStats: { ...stats, completion: this.seed / 8, medianMs: 4120 } }
      reply.validation = { initial: { trials: 768 }, champions: [{ generation: 1 }, { generation: 10 }] }
    }
    return JSON.stringify(reply)
  }
  free() {}
}

test('study keeps training counts, unseen results and replay data separate', () => {
  const runs = [1, 3].map(seed => measure(MockPractice, 'chamber', seed, false))
  assert.deepEqual(runs[0].config, { style: 'chamber', preset: 'balanced', population: 256, generations: 10, visible: 0 })
  assert.equal(runs[0].unseen.early.medianMs, null)
  assert.deepEqual(runs[0].replay.latest, { x: 9, y: 8 })
  assert.match(runs[0].repliesSha256, /^[0-9a-f]{64}$/)
  const { training, unseen } = aggregate(runs)
  assert.equal(training[0].trials, 1536)
  assert.equal(training[0].finishes, 2)
  assert.equal(training[9].finishes, 20)
  assert.equal(unseen.early.finishes, 0)
  assert.equal(unseen.latest.trials, 16)
  assert.equal(unseen.latest.finishes, 4)
  assert.deepEqual(unseen.finishDeltaRange, [1, 3])
  assert(!('medianMs' in unseen.latest))
  assert.deepEqual(measure(MockPractice, 'starter', 3, true).config.route, { version: 4, screens: 2, seed: 3 })
})

test('fractional finish counts fail and release the session', () => {
  let freed = false
  class Invalid extends MockPractice {
    advance(count) {
      const reply = JSON.parse(super.advance(count))
      reply.summary.completion = 0.5 / 768
      return JSON.stringify(reply)
    }
    free() { freed = true }
  }
  assert.throws(() => measure(Invalid, 'starter', 1, false), /whole trials/)
  assert(freed)
})
