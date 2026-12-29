import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkCourse, inspect } from './check.mjs'
import { checkBatch, checkLiveTiming, checkPosition, checkProgress, checkTraining, expectedPilots } from './route.mjs'
import { play } from './play.mjs'
import { starterFinish } from './routes.mjs'

const config = { style: 'chamber', route: { version: 4, screens: 6, seed: 4729 } }

function room() {
  const wall = y => Array.from({ length: 97 }, (_, i) => [4 * i, y])
  const checkpoints = [64, 128, 192, 256, 320].map(x => ({ x, window: [12, 27] }))
  return { length: 384, height: 44, screenWidth: 64, timeLimitMs: 36000, floor: wall(4), roof: wall(38),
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
  const check = (gates, checkpoint, finishes = 0, weight = 1) => {
    const terms = { checkpoint, progress: 450, finish: 1000 * (finishes / 3) }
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
        const score = 200 * ((passed / gates + b / gates + c / gates) / 3)
        const full = [passed, b, c].filter(n => n === gates).length
        check(gates, score, full)
      }
    }
    assert.throws(() => check(gates, 200 * ((gates - 1) / gates / 3), 1), /finish without checkpoint/)
    assert.throws(() => check(gates, 200 * (0.5 / gates / 3)), /checkpoint normalization/)
  }
  check(5, 200 / 15)
  check(5, -400 / 15, 0, -2)
  check(5, 0, 1, 0)
  assert.throws(() => check(5, 1, 0, 0), /disabled checkpoint/)
  assert.throws(() => check(1, 200 / 15), /checkpoint normalization/)
  for (const invalid of [200 / 16, 100, -1, 201, null, '0']) {
    assert.throws(() => check(5, invalid), /checkpoint normalization/)
  }
})

test('starter evidence identifies a measured finish without mistaking timeouts or crashes for one', () => {
  const track = (ms, hp) => [[0, 5, 6, 0, 100], [4000, 65, 20, 0, 100], [ms, 123, 14, 0, hp]]
  const sample = { gate: 64, finish: 123, timeLimitMs: 12000, pilots: [{ slot: 0 }, { slot: 15 }],
    tracks: [track(12000, 100), track(9000, 0)] }
  const comparison = { seed: 33, latest: { finished: false } }
  assert.equal(starterFinish(sample, comparison), null)
  sample.tracks[0] = track(8400, 60)
  assert.equal(starterFinish(sample, comparison).clean, false)
  sample.tracks[1] = track(9200, 100)
  assert.deepEqual(starterFinish(sample, comparison),
    { source: 'training', slot: 15, afterGateMs: 4000, x: 123, y: 14, ms: 9200, hp: 100, clean: true })
  comparison.latest = { finished: true, hp: 100, ms: 8200, passedCheckpoints: 1, checkpointCount: 1,
    tape: { frames: [{ x: 123, y: 15 }] } }
  assert.equal(starterFinish(sample, comparison).source, 'replay')
  sample.tracks[1].splice(1, 1)
  assert.throws(() => starterFinish(sample, comparison), /between gate and exit/)
})

test('a live route sample may outlast the legacy time limit but cannot exceed its own', () => {
  const track = Array.from({ length: 181 }, (_, i) => [200 * i, 8, 5.25, 0, 100])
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
  assert.throws(check, /invalid pose time 36001/)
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
  const tracks = Array.from({ length: 16 }, (_, i) => [[0, 8, 5.25, 0, 100], [8, 8, 5.25, i / 100, 0]])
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

test('three-trial totals must account for the entire first course', () => {
  const sample = { tracks: [[[6400, 124, 9, 0, 90]], [[12000, 8, 5.25, 0, 100]]], timeLimitMs: 12000 }
  const check = changes => checkBatch(sample, { simulatedMs: 66400, meanHp: 90, completion: 1 / 6, ...changes }, 'batch')
  check({})
  assert.throws(() => check({ simulatedMs: 66401 }), /time budget/)
  assert.throws(() => check({ meanHp: 30 }), /health/)
  assert.throws(() => check({ completion: 0 }), /finishes/)
})
