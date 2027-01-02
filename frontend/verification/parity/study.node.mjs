import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aggregate, counts, measure, metadata } from './study.mjs'
import { checkSaveRules, screenMs } from './route.mjs'

function mockSave(motion, generator, rewards) {
  const header = Buffer.from(JSON.stringify({ rules: { motion, generator, rewards } }))
  const prefix = Buffer.from('PIPS\x06\x00\x00')
  prefix.writeUInt16LE(header.length, 5)
  return Buffer.concat([prefix, header, Buffer.from([255])])
}

const limits = { room: 10000, route: 2 * screenMs }

// Follow the engine's clock: a pose every eighth 120 Hz tick plus the last.
// Every ending starts at x 8. The defaults crash before the first gate.
function flight(route, changes) {
  const { tick, x, ...ending } = { tick: 100, x: 20, hp: 0, checkpoint: false, finished: false, progress: 0.125, ...changes }
  const at = i => Math.round(Math.min(i * 8, tick) * 1000 / 120)
  const count = Math.ceil(tick / 8)
  const frames = Array.from({ length: count + 1 }, (_, i) =>
    i < count ? { t: at(i), x: 8, y: 5.25, hp: 100 } : { t: at(i), x, y: 9, hp: ending.hp })
  const tape = { length: 96, gate: 50, finish: 89, frames }
  if (route) Object.assign(tape, { length: 128, gate: 64, finish: 123, timeLimitMs: limits.route, checkpoints: [{ x: 64 }] })
  const { finished, checkpoint, progress, hp } = ending
  return { finished, checkpoint, ...(route && { passedCheckpoints: Number(checkpoint), checkpointCount: 1 }),
    progress, hp, ms: at(count), tape }
}

const ticks = route => (route ? limits.route : limits.room) * 120 / 1000
const timeout = route => ({ tick: ticks(route), x: 70, hp: 40, checkpoint: true, progress: 0.75 })
const finish = route => ({ tick: 700, x: route ? 123.25 : 89.25, hp: 60, checkpoint: true, finished: true, progress: 1 })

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
    const { route } = this.config
    const summary = { meanHp: 70, progress: 0.5, completion: generation / 768 + 1e-16 }
    if (route) summary.terms = { checkpoint: 200, finish: 0, progress: 320 }
    const reply = { population: count, generation, evaluated: 0, done, summary }
    if (done) {
      reply.comparison = { seed: 0x30000001, early: flight(route), latest: flight(route, timeout(route)), earlyStats: stats,
        latestStats: { ...stats, completion: this.seed / 8, medianMs: 4120 } }
      reply.validation = { seeds: [0x20000001, 0x20000002, 0x20000003],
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
    return mockSave(9, 4, 6)
  }
  free() {}
}

test('study keeps training counts, unseen results and replay data separate', () => {
  const runs = [1, 3].map(seed => measure(MockPractice, 'chamber', seed, false))
  assert.deepEqual(runs[0].config, { style: 'chamber', preset: 'balanced', population: 256, generations: 10, visible: 0 })
  assert.equal(runs[0].unseen.early.medianMs, null)
  assert.equal(JSON.stringify(runs[0].replay), JSON.stringify({ seed: 0x30000001,
    early: { finished: false, checkpoint: false, progress: 0.125, hp: 0, ms: 833, x: 20, y: 9 },
    latest: { finished: false, checkpoint: true, progress: 0.75, hp: 40, ms: 10000, x: 70, y: 9 } }))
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
  assert.equal(JSON.stringify(scrolling.replay.latest), JSON.stringify({ finished: false, checkpoint: true,
    passedCheckpoints: 1, checkpointCount: 1, progress: 0.75, hp: 40, ms: limits.route, x: 70, y: 9 }))
})

// Each bad header differs in one version. The route tests cover motion.
test('only scrolling saves use generator 4, and all use motion 9 and rewards 6', () => {
  checkSaveRules(mockSave(9, 3, 6), false, 'room')
  checkSaveRules(mockSave(9, 4, 6), true, 'scrolling')
  assert.throws(() => checkSaveRules(mockSave(9, 3, 2), false, 'room'), /rewards version/)
  assert.throws(() => checkSaveRules(mockSave(9, 4, 3), true, 'scrolling'), /rewards version/)
  assert.throws(() => checkSaveRules(mockSave(9, 3, 6), true, 'scrolling'), /generator version/)
  assert.throws(() => checkSaveRules(mockSave(9, 4, 6).subarray(0, 10), true, 'scrolling'), /header length/)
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
  assert.deepEqual({ motion, generator, rewards }, { motion: 9, generator: 4, rewards: 6 })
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
  ['a repeated validation cave', last(r => { r.validation.seeds[2] = r.validation.seeds[0] }),
    /repeated validation or replay cave/],
  ['a validation cave reused for the replay', last(r => { r.comparison.seed = r.validation.seeds[1] }),
    /repeated validation or replay cave/],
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
  assert.throws(() => measured(late(limits.route), true), /finishes without a median in time/)
})

const seeds = change => last(({ validation, comparison }) => change(validation.seeds, comparison))
for (const [name, edit, message] of [
  ['a missing replay seed', seeds((_, c) => { delete c.seed }), /invalid replay seed/],
  ['a null replay seed', seeds((_, c) => { c.seed = null }), /invalid replay seed/],
  ['a replay seed sent as text', seeds((_, c) => { c.seed = String(c.seed) }), /invalid replay seed/],
  ['a fractional replay seed', seeds((_, c) => { c.seed += 0.5 }), /invalid replay seed/],
  ['a replay of a held-out test cave', seeds((_, c) => { c.seed = 0x40000001 }), /invalid replay seed/],
  ['a replay seed beyond 32 bits', seeds((_, c) => { c.seed += 2 ** 32 }), /invalid replay seed/],
  ['a negative replay seed', seeds((_, c) => { c.seed -= 2 ** 32 }), /invalid replay seed/],
  ['missing validation seeds', last(r => { delete r.validation.seeds }), /validation caves/],
  ['validation seeds sent as text', last(r => { r.validation.seeds = 'abc' }), /validation caves/],
  ['one null validation seed', seeds(s => { s[1] = null }), /invalid validation seed/],
  ['a validation seed sent as text', seeds(s => { s[2] = String(s[2]) }), /invalid validation seed/],
  ['validation on a training cave', seeds(s => { s[0] = 0x10000001 }), /invalid validation seed/],
]) test('study rejects ' + name, () => { assert.throws(() => measured(edit), message) })

const flown = (key, values, route) => last(({ comparison }) => { comparison[key] = flight(route, values) })

for (const [kind, route] of [['single-room', false], ['scrolling', true]]) {
  const end = ticks(route)
  test(kind + ' replays may finish, crash or time out', () => {
    for (const [values, ms] of [
      [finish(route), 5833],
      [{ ...finish(route), tick: end - 1 }, end * 1000 / 120 - 8],
      [timeout(route), end * 1000 / 120],
      [{ ...timeout(route), hp: 0 }, end * 1000 / 120],
      [{ tick: 1 }, 8],
      [{ tick: 104 }, 867],
      [{ ...timeout(route), tick: 105, hp: 0 }, 875],
    ]) {
      const { replay } = measured(flown('latest', values, route), route)
      const { tape, ...result } = flight(route, values)
      assert.deepEqual(replay.latest, { ...result, ms, x: values.x ?? 20, y: 9 })
    }
  })

  const run = change => last(({ comparison }) => change(comparison.latest))
  const pose = change => run(({ tape }) => change(tape.frames.at(-1)))
  const landed = change => last(({ comparison }) => {
    comparison.latest = flight(route, finish(route))
    change(comparison.latest)
  })
  for (const [name, edit, message] of [
    ['no latest replay', last(r => { delete r.comparison.latest }), /latest replay missing tape/],
    ['no early replay', last(r => { r.comparison.early = null }), /early replay missing tape/],
    ['no tape', run(r => { delete r.tape }), /latest replay missing tape/],
    ['no poses', run(r => { r.tape.frames = [] }), /pose count/],
    ['no end time', run(r => { delete r.ms }), /invalid end time/],
    ['an end time sent as text', run(r => { r.ms = String(r.ms) }), /invalid end time/],
    ['an end time of zero', run(r => { r.ms = 0 }), /invalid end time/],
    ['an end time between ticks', run(r => { r.ms -= 1 }), /invalid end time/],
    ['an end after the time limit', flown('latest', { ...timeout(route), tick: end + 1 }, route), /invalid end time/],
    ['no HP', run(r => { delete r.hp }), /invalid HP/],
    ['HP sent as text', run(r => { r.hp = '40' }), /invalid HP/],
    ['fractional HP', run(r => { r.hp = 40.5 }), /invalid HP/],
    ['negative HP', run(r => { r.hp = -1 }), /invalid HP/],
    ['HP above 100', run(r => { r.hp = 101 }), /invalid HP/],
    ['a tape cut short', run(r => { r.tape.frames.pop() }), /pose count/],
    ['a skipped pose', run(r => { r.tape.frames[4] = r.tape.frames[5] }), /pose times/],
    ['a null pose', run(r => { r.tape.frames[4] = null }), /pose times/],
    ['a last pose at another time', pose(p => { p.t -= 1 }), /pose times/],
    ['a last pose with other HP', pose(p => { p.hp = 41 }), /last pose HP/],
    ['a last pose without HP', pose(p => { delete p.hp }), /last pose HP/],
    ['a last pose without x', pose(p => { delete p.x }), /last pose position/],
    ['a last pose with null y', pose(p => { p.y = null }), /last pose position/],
    ['no finish flag', run(r => { delete r.finished }), /finish flag/],
    ['a numeric finish flag', run(r => { r.finished = 0 }), /finish flag/],
    ['no checkpoint flag', run(r => { delete r.checkpoint }), /passedCheckpoints|checkpoint flag/],
    ['a numeric checkpoint flag', run(r => { r.checkpoint = 1 }), /checkpoint flag/],
    ['no progress', run(r => { delete r.progress }), /progress outside route/],
    ['progress behind a passed gate', run(r => { r.progress = 0.25 }), /progress behind gate/],
    ['progress past a missed gate', flown('latest', { progress: 0.75 }, route), /progress past missed gate/],
    ['an early end with HP left', flown('latest', { hp: 40 }, route), /without a finish, crash or timeout/],
    ['a finish without HP', landed(r => { r.hp = r.tape.frames.at(-1).hp = 0 }), /impossible finish/],
    ['a finish at the time limit', flown('latest', { ...finish(route), tick: end }, route), /impossible finish/],
    ['a finish with partial progress', landed(r => { r.progress = 0.99 }), /impossible finish/],
    ['a finish short of the line', landed(r => { r.tape.frames.at(-1).x = r.tape.finish - 0.25 }), /impossible finish/],
    ['a finish without the checkpoint', landed(r => {
      r.checkpoint = false
      if (route) r.passedCheckpoints = 0
    }), /finish without checkpoint sequence/],
    ['a tape without its finish line', landed(r => { delete r.tape.finish }), /progress/],
    ['replays of different caves', run(r => { r.tape.height = 45 }), /replays show different caves/],
  ]) test(`study rejects ${name} in a ${kind} replay`, () => { assert.throws(() => measured(edit, route), message) })
}

test('study rejects scrolling replays without their recorded checkpoints', () => {
  const change = edit => last(({ comparison }) => edit(comparison.early))
  assert.throws(() => measured(change(r => { delete r.tape.checkpoints }), true), /early replay tape checkpoints/)
  assert.throws(() => measured(change(r => { r.checkpointCount = 2 }), true), /early replay checkpointCount/)
  assert.throws(() => measured(change(r => { r.checkpointCount = 1 })), /early replay unexpected route counts/)
})
