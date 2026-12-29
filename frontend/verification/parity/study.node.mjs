import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aggregate, counts, measure, metadata } from './study.mjs'
import { checkSaveRules } from './route.mjs'

function mockSave(motion, generator, rewards) {
  const header = Buffer.from(JSON.stringify({ rules: { motion, generator, rewards } }))
  const prefix = Buffer.from('PIPS\x02\x00\x00')
  prefix.writeUInt16LE(header.length, 5)
  return Buffer.concat([prefix, header, Buffer.from([255])])
}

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
    if (this.config.route) {
      run.tape.checkpoints = [{ x: 64 }]
      run.tape.finish = 123
      Object.assign(run, { passedCheckpoints: 0, checkpointCount: 1, checkpoint: false, finished: false, progress: 0 })
      summary.terms = { checkpoint: 200, finish: 0, progress: 320 }
    }
    const reply = { population: count, generation, evaluated: 0, done, summary }
    if (done) {
      reply.comparison = { seed: 33, early: run, latest: run, earlyStats: stats,
        latestStats: { ...stats, completion: this.seed / 8, medianMs: 4120 } }
      reply.validation = { seeds: [21, 22, 23],
        initial: { trials: 768, completion: 5 / 768, progress: 0.4, meanHp: 60, medianMs: 5000.5 },
        champions: [
          { generation: 1, stats: { trials: 3, completion: 0, progress: 0.25, meanHp: 0, medianMs: null } },
          { generation: 10, stats: { trials: 3, completion: 1 / 3, progress: 0.5, meanHp: 30, medianMs: 4000 } },
        ] }
    }
    return JSON.stringify(reply)
  }
  checkpoint() {
    assert(this.config.route)
    return mockSave(3, 4, 3)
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
  const scrolling = measure(MockPractice, 'starter', 3, true)
  assert.deepEqual(scrolling.config.route, { version: 4, screens: 2, seed: 3 })
  assert.equal(scrolling.replay.early.passedCheckpoints, 0)
  assert.equal(scrolling.replay.latest.checkpointCount, 1)
})

// Each bad header differs in one version. The route tests cover motion.
test('only scrolling saves use motion 3, generator 4 and rewards 3', () => {
  checkSaveRules(mockSave(2, 3, 2), false, 'legacy')
  checkSaveRules(mockSave(3, 4, 3), true, 'scrolling')
  assert.throws(() => checkSaveRules(mockSave(2, 3, 3), false, 'legacy'), /rewards version/)
  assert.throws(() => checkSaveRules(mockSave(3, 4, 2), true, 'scrolling'), /rewards version/)
  assert.throws(() => checkSaveRules(mockSave(3, 3, 3), true, 'scrolling'), /generator version/)
  assert.throws(() => checkSaveRules(mockSave(3, 4, 3).subarray(0, 10), true, 'scrolling'), /header length/)
})

// Edit each otherwise consistent reply. A failure must also free the session.
function measured(edit, routes = false) {
  let freed = false
  class Edited extends MockPractice {
    advance(count) {
      const reply = JSON.parse(super.advance(count))
      edit(reply)
      return JSON.stringify(reply)
    }
    free() { freed = true }
  }
  try {
    return measure(Edited, 'chamber', 1, routes)
  } finally {
    assert(freed)
  }
}
const last = change => reply => { if (reply.done) change(reply) }

test('fractional finish counts fail and release the session', () => {
  assert.throws(() => measured(reply => { reply.summary.completion = 0.5 / 768 }), /training completion .*whole trials/)
})

test('metadata states how each count is known without changing older fields', () => {
  const source = { revision: 'abc', node: 'v24', wasmSha256: '1', glueSha256: '2' }
  const { counts: contract, ...original } = metadata('unseen', false, source)
  assert.equal(JSON.stringify(original), JSON.stringify({ type: 'metadata', study: 'practice-study-v1',
    group: 'unseen', generator: 3, ...source,
    budget: { population: 256, generations: 10, visible: 0, preset: 'balanced' }, trainingCaves: 3, unseenCaves: 8 }))
  assert.equal(contract, counts)
  assert.deepEqual([contract.training, contract.validationInitial, contract.validationChampion, contract.unseen], [
    { trials: 768, trialsFrom: 'assumed' }, { trials: 768, trialsFrom: 'reported' },
    { trials: 3, trialsFrom: 'reported' }, { trials: 8, trialsFrom: 'reported' }])
  const { motion, generator, rewards } = metadata('all', true, source)
  assert.deepEqual({ motion, generator, rewards }, { motion: 3, generator: 4, rewards: 3 })
})

// Completion 2/512 is exactly 3/768. Odd total HP gives the wrong budget away.
// Even HP does not, which is why the metadata calls this count assumed.
test('a whole ratio alone cannot prove the training trial count', () => {
  const budget512 = health => reply => Object.assign(reply.summary, { completion: 2 / 512, meanHp: health / 512 })
  assert.throws(() => measured(budget512(30001)), /training mean HP .*whole trials/)
  assert.equal(measured(budget512(30000)).training[0].finishes, 3)
  assert.throws(() => measured(reply => { reply.summary.trials = 512 }), /training trials/)
})

const trained = values => reply => Object.assign(reply.summary, values)
const initial = values => last(({ validation }) => Object.assign(validation.initial, values))
const champion = (i, values) => last(({ validation }) => Object.assign(validation.champions[i].stats, values))
const unseen = (key, values) => last(({ comparison }) => Object.assign(comparison[key + 'Stats'], values))

for (const [name, edit, message] of [
  ['initial validation over 256 trials', initial({ trials: 256 }), /initial validation trials/],
  ['first champion without statistics', last(r => { delete r.validation.champions[0].stats }), /champion 1 validation trials/],
  ['first champion over eight trials', champion(0, { trials: 8 }), /champion 1 validation trials/],
  ['latest champion over two trials', champion(1, { trials: 2 }), /champion 10 validation trials/],
  ['champion ratio from two trials', champion(1, { completion: 0.5 }), /champion 10 validation completion .*whole trials/],
  ['champion HP from two trials', champion(1, { meanHp: 30.5 }), /champion 10 validation mean HP/],
  ['only two validation caves', last(r => { r.validation.seeds.pop() }), /validation caves/],
  ['a repeated validation cave', last(r => { r.validation.seeds[2] = 21 }), /repeated validation or replay cave/],
  ['a validation cave reused for the replay', last(r => { r.comparison.seed = 22 }), /repeated validation or replay cave/],
  ['early test over three trials', unseen('early', { trials: 3 }), /early test trials/],
  ['latest test over 64 trials', unseen('latest', { trials: 64 }), /latest test trials/],
  ['test ratio from three trials', unseen('latest', { completion: 1 / 3 }), /latest test completion .*whole trials/],
  ['a nearly exact test ratio', unseen('latest', { completion: 1 / 8 + 1e-10 }), /not finishes \/ trials/],
  ['a median with no finish', unseen('early', { medianMs: 4120 }), /early test median without a finish/],
  ['no median field with no finish', unseen('early', { medianMs: undefined }), /early test median without a finish/],
  ['a finish with no median', unseen('latest', { medianMs: null }), /latest test finishes without a median/],
  ['a median at the time limit', unseen('latest', { medianMs: 10000 }), /latest test finishes without a median/],
  ['a champion median with no finish', champion(0, { medianMs: 4000 }), /champion 1 validation median without/],
  ['a champion finish with no median', champion(1, { medianMs: null }), /champion 10 validation finishes without a median/],
  ['initial finishes with no median', initial({ medianMs: null }), /initial validation finishes without a median/],
  ['more finishes than progress', unseen('latest', { progress: 0.1 }), /latest test finishes without full progress/],
  ['finishes with no HP left', unseen('latest', { meanHp: 0 }), /latest test finishes without HP/],
  ['training finishes with no HP left', trained({ meanHp: 0 }), /training finishes without HP/],
]) test('study rejects ' + name, () => { assert.throws(() => measured(edit), message) })

test('scrolling medians use the two-screen time limit', () => {
  const late = medianMs => unseen('latest', { medianMs })
  assert.equal(measured(late(11000), true).unseen.latest.medianMs, 11000)
  assert.throws(() => measured(late(11000)), /finishes without a median in time/)
  assert.throws(() => measured(late(12000), true), /finishes without a median in time/)
})
