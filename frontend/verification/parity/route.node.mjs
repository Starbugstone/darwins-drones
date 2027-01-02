import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkCourse, inspect } from './check.mjs'
import {
  checkBatch, checkLiveTiming, checkPosition, checkProgress, checkSaveRules, checkTraining, expectedPilots, screenMs,
} from './route.mjs'
import { play } from './play.mjs'
import { starterFinish, verifyContinuation } from './routes.mjs'

const config = { style: 'chamber', route: { version: 4, screens: 6, seed: 4729 } }

function room() {
  const wall = y => Array.from({ length: 97 }, (_, i) => [4 * i, y])
  const checkpoints = [64, 128, 192, 256, 320].map(x => ({ x, window: [12, 27] }))
  return { length: 384, height: 44, screenWidth: 64, timeLimitMs: 6 * screenMs, floor: wall(4), roof: wall(38),
    gate: 64, gateWindow: [12, 27], checkpoints, finish: 379, finishWindow: [10, 25] }
}

test('scrolling routes require full outlines and ordered checkpoints distinct from the finish', () => {
  const check = changes => checkCourse({ ...room(), ...changes }, config, 'six')
  check({})
  assert.throws(() => checkCourse(room(), { style: 'chamber' }, 'legacy'), /legacy length/)
  assert.throws(() => check({ screenWidth: 32 }), /screen width/)
  assert.throws(() => check({ timeLimitMs: 10000 }), /time limit/)
  assert.throws(() => check({ roof: room().roof.slice(0, -1) }), /knot count/)
  assert.throws(() => check({ gateWindow: [10, 12] }), /gate window/)
  assert.throws(() => check({ finish: 380 }), /finish/)
  const { checkpoints } = room()
  assert.throws(() => check({ checkpoints: checkpoints.slice(1) }), /checkpoint count/)
  checkpoints[2].x = checkpoints[1].x
  assert.throws(() => check({ checkpoints }), /gate order/)
  checkpoints[2].x = 192
  checkpoints[2].window[1] = 39
  assert.throws(() => check({ checkpoints }), /invalid window/)
})

test('the hitbox clears slopes, corners and ends at recorded positions', () => {
  const course = room()
  course.floor[32][1] = 8
  const check = (x, y) => checkPosition(course, x, y, 'pose')
  check(1.25, 5.25)
  check(128, 9.25)
  check(382.75, 36.75)
  assert.throws(() => check(382.8, 24), /end contact/)
  assert.throws(() => check(126, 7.3), /intersects floor/)
  assert.throws(() => check(128, 9.24), /intersects floor/)
  assert.throws(() => check(100, 36.8), /intersects roof/)
})

test('markers match selected hazards and cover alternating screens for random routes', () => {
  const course = room()
  course.hazards = [32, 160, 288].map(tip => {
    course.roof[tip / 4][1] -= 5
    return { tip, start: tip - 4, end: tip + 4, kind: 'ice', side: 'roof' }
  })
  const sections = ['ice', 'none', 'random', undefined, 'ice', 'none'].map(hazard => ({ hazard }))
  const check = style => checkCourse(course, { ...config, style, sections }, style)
  check('custom')
  check('random')
  course.hazards.splice(1, 1)
  assert.throws(() => check('custom'), /missing random marker/)
  assert.throws(() => check('random'), /missing alternating hazards/)
})

test('ordered gate counts bound progress and only the complete sequence permits a finish', () => {
  const tape = { ...room(), frames: [{ x: 8 }] }
  const check = changes => checkProgress({ tape, progress: 0.75, checkpoint: false, finished: false,
    passedCheckpoints: 4, checkpointCount: 5, ...changes }, 'run')
  check({})
  check({ progress: 0.9, passedCheckpoints: 5, checkpoint: true })
  check({ progress: 1, passedCheckpoints: 5, checkpoint: true, finished: true })
  assert.throws(() => check({ progress: 0.9 }), /missed gate/)
  assert.throws(() => check({ passedCheckpoints: 5, checkpoint: true }), /behind gate/)
  assert.throws(() => check({ finished: true }), /finish without checkpoint sequence/)
  assert.throws(() => check({ checkpoint: true }), /checkpoint flag/)
  assert.throws(() => check({ passedCheckpoints: 5 }), /checkpoint flag/)
  for (const n of [undefined, null, -1, 2.5, '4', 6]) {
    assert.throws(() => check({ passedCheckpoints: n }), /passedCheckpoints/)
    assert.throws(() => check({ checkpointCount: n }), /checkpointCount/)
  }
  assert.throws(() => check({ checkpointCount: 4 }), /checkpointCount/)
  check({ tape: { frames: tape.frames } })
})

test('every attainable partial score uses integer passes across three routes', () => {
  const check = (gates, checkpoint, finishes = 0, weight = 1, backtrack = 0) => {
    const terms = { checkpoint, backtrack, progress: 450, finish: 1000 * (finishes / 3) }
    const plan = { population: 16, route: { screens: gates + 1 }, weights: { checkpoint: weight } }
    checkTraining({ completion: finishes / 48, progress: 0.25, meanHp: 75, terms }, plan, 'summary')
  }
  for (let gates = 1; gates <= 5; gates++) {
    for (let passed = 0; passed <= gates; passed++) {
      const checkpoints = room().checkpoints.slice(0, gates)
      const tape = { checkpoints, frames: [{ x: 8 }], finish: 64 * (gates + 1) - 5 }
      const progress = passed ? (checkpoints[passed - 1].x - 8) / (tape.finish - 8) : 0
      checkProgress({ tape, progress, checkpoint: passed === gates, passedCheckpoints: passed,
        checkpointCount: gates, finished: false }, 'run')
      for (let b = 0; b <= gates; b++) for (let c = 0; c <= gates; c++) {
        const full = [passed, b, c].filter(n => n === gates).length
        const share = (passed + b + c) / (3 * gates)
        for (const weight of [-3, -1.5, 0.1, 1, 2.5]) check(gates, weight * 200 * share, full, weight)
      }
    }
    assert.throws(() => check(gates, 200 * ((gates - 1) / (3 * gates)), 1), /finish without checkpoint/)
    assert.throws(() => check(gates, 200 * (0.5 / gates / 3)), /checkpoint normalization/)
  }
  check(5, 200 / 15)
  check(5, -400 / 15, 0, -2)
  // Both [4, 1, 1] and [1, 1, 4] earn exactly six fifteenths.
  check(5, 80)
  assert.throws(() => check(5, 80.00000000000001), /checkpoint normalization/)
  assert.throws(() => check(5, -80.00000000000001, 0, -1), /checkpoint normalization/)
  check(2, 100, 0, 1, -0.1 * 3 / 3)
  check(2, 0, 0, 0, -0.1 / 3)
  assert.throws(() => check(2, 100, 0, 1, -0.1 * 4 / 3), /return without a cleared/)
  for (const cost of [-0.1 * 7 / 3, -0.01, 1, NaN]) {
    assert.throws(() => check(2, 0, 0, 0, cost), /backtrack normalization/)
  }
  check(5, 0, 1, 0)
  assert.throws(() => check(5, 1, 0, 0), /disabled checkpoint/)
  assert.throws(() => check(1, 200 / 15), /checkpoint normalization/)
  for (const invalid of [200 / 16, 100, -1, 201, null, '0']) {
    assert.throws(() => check(5, invalid), /checkpoint normalization/)
  }
})

test('training needs at least one whole HP per finish across all pilots', () => {
  const terms = { checkpoint: 200, progress: 500, finish: 1000 }
  const check = total => checkTraining({ terms, completion: 3 / 48, meanHp: total / 48, progress: 0.5 },
    { ...config, population: 16 }, 'summary')
  check(3)
  assert.throws(() => check(2), /finishes without HP/)
})

test('starter evidence identifies a measured finish without mistaking timeouts or crashes for one', () => {
  const track = (ms, hp) => [[0, 5, 6, 0, 100, 0, 0, 0, 0], [4000, 65, 20, 0, 100, 40, 0, 0, 60], [ms, 123, 14, 0, hp, 40, 0, 0, 60]]
  const sample = { gate: 64, finish: 123, timeLimitMs: 2 * screenMs, pilots: [{ slot: 0 }, { slot: 15 }],
    tracks: [track(2 * screenMs, 100), track(9000, 0)] }
  const comparison = { seed: 33, latest: { finished: false } }
  const strict = () => starterFinish(sample, comparison, { requireClean: true })
  assert.equal(starterFinish(sample, comparison), null)
  assert.throws(strict, /100 HP/)
  sample.tracks[0] = track(8400, 60)
  assert.equal(starterFinish(sample, comparison).clean, false)
  assert.throws(strict, /100 HP/)
  comparison.latest = { finished: true, hp: 99, ms: 8200, passedCheckpoints: 1, checkpointCount: 1,
    tape: { frames: [{ x: 123, y: 15 }] } }
  assert.equal(starterFinish(sample, comparison).hp, 99)
  assert.throws(strict, /100 HP/)
  sample.tracks[1] = track(9200, 100)
  assert.deepEqual(strict(),
    { source: 'training', slot: 15, afterGateMs: 4000, x: 123, y: 14, ms: 9200, hp: 100, clean: true })
  comparison.latest.hp = 100
  assert.equal(starterFinish(sample, comparison).source, 'replay')
  assert.equal(strict().source, 'replay')
  sample.tracks[1].splice(1, 1)
  assert.throws(() => starterFinish(sample, comparison), /between gate and exit/)
})

test('a live route sample may outlast the legacy time limit but cannot exceed its own', () => {
  const limit = room().timeLimitMs
  const track = Array.from({ length: limit / 200 + 1 }, (_, i) => [200 * i, 8, 5.25, 0, 100, 0, 0, 0, 0])
  const sample = { ...room(), generation: 1, tracks: [track], pilots: [{ slot: 0, origin: 'fresh' }] }
  const first = { generation: 0, population: 16, evaluated: 8, done: false }
  const last = { generation: 1, population: 16, evaluated: 0, done: true, comparison: {} }
  const run = { config: { ...config, population: 16, generations: 1 }, seed: 731, batch: 8, visible: [1] }
  const reference = { samples: [sample], results: [last] }
  const check = () => inspect([JSON.stringify({ ...first, sample }), JSON.stringify(last)], run, { reference })
  check()
  assert.throws(() => inspect([JSON.stringify(first), JSON.stringify({ ...last, sample })], run, { reference }),
    /missing sample for slot 0/)
  track.at(-1)[0]++
  assert.throws(check, RegExp('invalid pose time ' + (limit + 1)))
})

test('scrolling samples span the population with the expected origin mix', () => {
  const shown = expectedPilots(256, 12, true)
  assert.deepEqual(shown.map(p => p.slot), [0, 23, 46, 69, 92, 115, 139, 162, 185, 208, 231, 255])
  assert.deepEqual(shown.map(p => p.origin), ['unchanged', ...Array(10).fill('mutated'), 'fresh'])
  assert.deepEqual(expectedPilots(16, 2, true), [{ slot: 0, origin: 'unchanged' }, { slot: 15, origin: 'fresh' }])
  assert.deepEqual(expectedPilots(16, 1, false), [{ slot: 0, origin: 'fresh' }])
  assert.deepEqual(expectedPilots(16, 1, true), [{ slot: 0, origin: 'unchanged' }])
  assert.deepEqual(expectedPilots(16, 0, false), [])
})

test('a partial route sample waits for the last slot and matches those exact tracks', () => {
  const first = { generation: 0, population: 16, evaluated: 8, done: false }
  const last = { generation: 1, population: 16, evaluated: 0, done: true, comparison: {} }
  const run = { config: { ...config, population: 16, generations: 1 }, seed: 731, batch: 8, visible: [5] }
  const tracks = Array.from({ length: 16 }, (_, i) => [[0, 8, 5.25, 0, 100, 0, 0, 0, 0], [8, 8, 5.25, i / 100, 0, 0, 0, 0, 0]])
  const slots = [0, 3, 7, 11, 15]
  for (const changedCourse of [false, true]) {
    const pilots = expectedPilots(16, 16, changedCourse)
    const all = { ...room(), generation: 1, pilots, tracks }
    const reference = { samples: [all], results: [last] }
    const sample = { ...all, tracks: slots.map(s => tracks[s]), pilots: slots.map(s => pilots[s]) }
    const check = (part, end) => inspect([JSON.stringify({ ...first, sample: part }),
      JSON.stringify({ ...last, sample: end })], run, { reference, changedCourse })
    check(undefined, sample)
    assert.throws(() => check(sample, undefined), /unexpected sample/)
    assert.throws(() => check(undefined, undefined), /missing sample for slot 15/)
    assert.throws(() => check(undefined, { ...sample, pilots: undefined }), /pilots/)
    assert.throws(() => check(undefined, { ...sample, pilots: pilots.slice(0, 5) }), /pilots\[1\].slot/)
    assert.throws(() => check(undefined, { ...sample, tracks: tracks.slice(0, 5) }), /tracks\[1\]/)
    const wrong = expectedPilots(16, 5, !changedCourse)
    assert.throws(() => check(undefined, { ...sample, pilots: wrong }), /pilots\[0\].origin/)
  }
})

test('five visible pilots match both generations of a full run, including learning in each batch', () => {
  const run = { config: { ...config, population: 16, generations: 2 }, seed: 731, batch: 8, visible: [5, 5] }
  const reference = { batch: 8, samples: [], updates: [], results: [] }
  const replies = []
  for (const generation of [1, 2]) {
    const first = { generation: generation - 1, population: 16, evaluated: 8, done: false }
    const last = { generation, population: 16, evaluated: 0, done: generation === 2, summary: { best: generation },
      comparison: { seed: 42 } }
    const tracks = Array.from({ length: 16 }, (_, i) => [[0, 8, 5.25, 0, 100, 0, 0, 0, 0], [8, 8, 5.25, i / 100, 0, 0, 0, 0, 0]])
    const pilots = expectedPilots(16, 16, generation === 2)
    const all = { ...room(), generation, pilots, tracks }
    reference.samples.push(all)
    reference.updates.push(first, last)
    reference.results.push(last)
    const slots = [0, 3, 7, 11, 15]
    const sample = { ...all, tracks: slots.map(s => tracks[s]), pilots: slots.map(s => pilots[s]) }
    replies.push(first, { ...last, sample })
  }
  const check = () => inspect(replies.map(reply => JSON.stringify(reply)), run, { reference })
  check()
  const last = replies[3]
  last.sample.pilots[2] = { slot: 7, origin: 'fresh' }
  assert.throws(check, /pilots\[2\].origin/)
  last.sample.pilots[2].origin = 'mutated'
  last.sample.tracks[2] = reference.samples[1].tracks[8]
  assert.throws(check, /sample 2.tracks\[2\]/)
  last.sample.tracks[2] = reference.samples[1].tracks[7]
  replies[2] = { ...replies[2], extra: true }
  assert.throws(check, /reply\[2\].extra/)
  delete replies[2].extra
  last.summary = { best: 3 }
  assert.throws(check, /reply\[3\].summary.best/)
})

test('live samples keep the measured stride and exact last tick', () => {
  for (const [stride, count, lastTick] of [[1, 99, 785], [2, 50, 793], [3, 67, 1585]]) {
    const poses = Array.from({ length: count }, (_, i) => [Math.round(i * stride * 1000 / 15)])
    poses.push([Math.round(lastTick * 1000 / 120)])
    checkLiveTiming(poses, 'sample')
    poses[1][0]++
    assert.throws(() => checkLiveTiming(poses, 'sample'), /live pose time/)
  }
})

test('a resumed plan returns both saves and needs no continuation plan', () => {
  class Session {
    round = 0
    advance() { return String(++this.round) }
    checkpoint() { return Uint8Array.of(this.round) }
    static resume(bytes) { return Object.assign(new Session(), { round: bytes[0] }) }
    setVisible(n) { assert.equal(n, 0) }
    free() {}
  }
  const run = { config: { population: 16, generations: 2 }, seed: 731, visible: [16, 16], batch: 16 }
  const result = play(Session, [run], { checkpointAt: 1, compareSaves: true })
  assert.deepEqual(result.traces, [['1', '2']])
  assert.deepEqual(result.children, [])
  assert.deepEqual(result.checkpoints, [Uint8Array.of(1), Uint8Array.of(2)])
})

function save(header, marker = 0, format = 7) {
  const json = Buffer.from(JSON.stringify(header))
  const prefix = Buffer.from('PIPS\x00\x00\x00')
  prefix[4] = format
  prefix.writeUInt16LE(json.length, 5)
  return Buffer.concat([prefix, json, Buffer.from([marker])])
}

const scrolling = { generator: 4, rewards: 6, motion: 9 }
test('every save uses the motion without gravity, including one-room parent saves', () => {
  const room = { generator: 3, rewards: 6, motion: 9 }
  for (const rules of [scrolling, room]) {
    const check = motion => checkSaveRules(save({ rules: { ...rules, motion } }), rules === scrolling, 'mock')
    check(rules.motion)
    assert.throws(() => check(undefined), /motion version/)
    for (const old of [2, 3, 5, 6]) assert.throws(() => check(old), /motion version/)
    for (const old of [1, 2, 3, 4, 5, 6]) {
      assert.throws(() => checkSaveRules(save({ rules }, 0, old), rules === scrolling, 'mock'), /save prefix/)
    }
  }
})

// Binary64 bit patterns in the save's reward order. Set checkpoint to
// -1.5, time to -2 and damage to 0.5. Keep the low bits for the drift test.
const one = 4607182418800017408n
const weights = [one, one, 13832806255468478464n, one, 13835058055282163712n, 4602678819172646912n, one, one]
  .map(value => JSON.rawJSON(String(value)))
const child = { rules: scrolling, continued: true, preset: 'precision', weights }

test('the restored child must retain the parent link, generation, preset and exact signed multipliers', () => {
  const expected = { generation: 1, preset: 'precision', weights: { checkpoint: -1.5, time: -2, damage: 0.5 } }
  const check = changes => checkSaveRules(save({ ...child, generation: 1, ...changes }), true, 'child', expected)
  check({})
  assert.throws(() => check({ continued: false }), /continued generation/)
  assert.throws(() => check({ generation: 2 }), /continued generation/)
  assert.throws(() => check({ preset: 'balanced' }), /continued preset/)
  assert.throws(() => check({ weights: weights.with(4, weights[0]) }), /multipliers/)
  assert.throws(() => check({ weights: weights.with(0, JSON.rawJSON(String(one + 1n))) }), /multipliers/)
})

test('signed continuation resumes its own checkpoint and matches all replies and final bytes', async () => {
  const parent = Uint8Array.of(17)
  const plan = ({ seed, ...config }, batch, [visible]) => ({
    seed, config: { ...config, population: 16, visible }, visible: [visible, visible], batch,
  })
  const wall = y => Array.from({ length: 33 }, (_, i) => [4 * i, y])
  const course = { length: 128, height: 44, screenWidth: 64, timeLimitMs: 2 * screenMs, floor: wall(4), roof: wall(38),
    gate: 64, checkpoints: [{ x: 64 }], finish: 123 }
  const frames = [0, 8].map(t => ({ t, x: 8, y: 5.25, a: 0, hp: t ? 0 : 100,
    choices: [0, 0], jets: [0, 0, 0, 0], memory: Array(32).fill(0), rays: Array(22).fill([0, 0]) }))
  const replay = { finished: false, checkpoint: false, checkpointCount: 1, passedCheckpoints: 0,
    progress: 0, ms: 8, hp: 0, tape: { ...course, frames } }
  const stats = { trials: 8, meanHp: 0, progress: 0, completion: 0, medianMs: null }
  const comparison = { seed: 33, early: replay, latest: replay, earlyStats: stats, latestStats: stats }
  // Deliberately serialize the terms in a different order from the engine's sum.
  const terms = { finish: 0, progress: 0, checkpoint: 0, health: 0, loss: -60, damage: -25, spin: 0, time: 0.008 }
  let best = -84.992, simulatedMs = 16 * (8 + 8 + 8)
  const pilots = expectedPilots(16, 5, true)
  const tracks = pilots.map(({ slot }) => [[0, 8, 5.25, 0, 100, 0, 0, 0, 0], [8, 8, 5.25, slot / 100, 0, 0, 0, 0, 0]])
  let fault, continuations = 0, restores = 0
  class Session {
    batches = 0
    static continueOn(bytes, json, seed) {
      assert.deepEqual(bytes, parent)
      assert.equal(seed, 1987)
      assert.equal(JSON.parse(json).weights.time, -2)
      continuations++
      return new Session()
    }
    static resume(bytes) {
      assert.deepEqual(bytes, save({ ...child, generation: 1 }))
      restores++
      return Object.assign(new Session(), { batches: 2, restored: true })
    }
    advance(count) {
      assert.equal(count, 8)
      const generation = Math.floor(++this.batches / 2)
      if (this.batches % 2) return JSON.stringify({ generation, population: 16, evaluated: 8, done: false })
      const summary = { best, median: best, completion: 0, progress: 0, meanHp: 0, simulatedMs, terms }
      if (this.restored && fault === 'score') summary.best++
      return JSON.stringify({ generation, population: 16, evaluated: 0, done: generation === 2, comparison, summary,
        sample: { ...course, tracks, pilots, generation } })
    }
    checkpoint() { return save({ ...child, generation: this.batches / 2 }, this.restored && fault === 'save' ? 1 : 0) }
    setVisible(n) { assert.equal(n, 0) }
    free() {}
  }
  const compare = (_label, runs, options) => {
    const result = play(Session, runs, options)
    return { ...result, sizes: result.checkpoints.map(bytes => bytes.length) }
  }
  const check = () => verifyContinuation(compare, plan, parent)
  await assert.rejects(() => verifyContinuation(compare, plan), /Missing chamber save/)
  const receipt = await check()
  assert.equal(continuations, 2)
  assert.equal(restores, 1)
  assert.equal(receipt.saveBytes.length, 3)
  assert(!('parent' in receipt))
  fault = 'score'
  await assert.rejects(check, /reply\[3\].*summary.best/)
  fault = 'save'
  await assert.rejects(check, /checkpoint differs at byte/)
  fault = undefined
  best = 0
  await assert.rejects(check, /summary.best.*term sum/)
  // The same terms added in JSON key order differ by one rounding step.
  simulatedMs = 16 * (8 + 83 + 83)
  terms.time = 0.058
  best = -60 - 25 + terms.time
  await assert.rejects(check, /summary.best.*term sum/)
  best = terms.time - 25 - 60
  await check()
  simulatedMs = 16 * (8 + 8 + 8)
  terms.time = -0.004
  best = terms.time - 25 - 60
  await assert.rejects(check, /lost signed time reward/)
})

test('three-trial totals must account for the entire first course', () => {
  const sample = { tracks: [[[6400, 124, 9, 0, 90]], [[12000, 8, 5.25, 0, 100]]], timeLimitMs: 12000 }
  const check = changes => checkBatch(sample, { simulatedMs: 66400, meanHp: 90, completion: 1 / 6, ...changes }, 'batch')
  check({})
  assert.throws(() => check({ simulatedMs: 66401 }), /time budget/)
  assert.throws(() => check({ meanHp: 30 }), /health/)
  assert.throws(() => check({ completion: 0 }), /finishes/)
  // First-course HP cannot be spent again on the two remaining courses.
  const twoMore = { completion: 3 / 6, simulatedMs: 66384 }
  check({ ...twoMore, meanHp: 192 / 6 })
  assert.throws(() => check({ ...twoMore, meanHp: 191 / 6 }), /health/)
  assert.throws(() => check({ ...twoMore, meanHp: 192 / 6, simulatedMs: 66392 }), /time budget/)
  // At least 350 HP across four non-finishes requires four timeouts.
  assert.throws(() => check({ simulatedMs: 66392 }), /time budget/)
  assert.throws(() => check({ meanHp: 190 / 6, simulatedMs: 18401 }), /time budget/)
})
