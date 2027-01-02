import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import './frozen.node.mjs'
import './route.node.mjs'
import './study.node.mjs'
import './ticks.node.mjs'
import { chamberRanges, checkCourse, checkExam, inspect, sameTrace, verifyCheckpoints } from './check.mjs'
import { examPilots, play } from './play.mjs'
import { screenMs } from './route.mjs'

function outline(step, gate = 50, length = 96) {
  const floor = Array.from({ length: length / step + 1 }, (_, i) => {
    const x = step * i
    return [x, 4 + Math.max(0, 2 - Math.abs(x - gate) / 4)]
  })
  const roof = floor.map(([x, y]) => [x, y + 31])
  return { length, height: 44, gate, finish: 89, roof, floor }
}

const bands = { gateWindow: [10, 18], finishWindow: [16, 24] }

test('each style requires its own grid and only starter omits both windows', () => {
  for (const style of ['starter', 'breeze', 'chamber', 'gentle', 'custom', 'random']) {
    const step = ['chamber', 'gentle'].includes(style) ? 8 : 4
    const room = outline(step, style === 'starter' ? 76 : style === 'breeze' ? 64 : 48)
    if (style !== 'starter') Object.assign(room, bands)
    if (style === 'random') {
      room.floor[6][1] += 19
      room.roof[6][1] += 7
      room.hazards = [{ start: 20, tip: 24, end: 28, side: 'floor', kind: 'magma' }]
    }
    const config = style === 'custom' ? { style, sections: [{ shape: 'arch', difficulty: 'easy' }] } : { style }
    const check = changes => checkCourse({ ...room, ...changes }, config, style)
    check({})
    assert.throws(() => check({ floor: outline(step === 4 ? 8 : 4).floor }), /floor knot count/)
    if (style === 'starter') assert.throws(() => check(bands), /omit both windows/)
    else for (const key of Object.keys(bands)) {
      const partial = { ...room }
      delete partial[key]
      assert.throws(() => checkCourse(partial, config, style), new RegExp(key))
    }
  }
})

function generation(route) {
  const frame = { t: 0, x: 5, y: 5.25, a: 0, hp: 100, memory: Array(32).fill(0),
    rays: Array(22).fill([5, 5.25]), choices: [0, 0], jets: [0, 0, 0, 0] }
  const frames = [frame, { ...frame, t: 8, hp: 0, choices: [1, -0.25], jets: [0.1, 0, 0, 0.05] }]
  const room = route ? { ...outline(4, 64, 128), screenWidth: 64, timeLimitMs: 2 * screenMs, finish: 123,
    checkpoints: [{ x: 64, window: bands.gateWindow }] } : outline(8)
  const tape = { ...room, ...bands, frames }
  const early = { finished: false, checkpoint: false, progress: 0, hp: 0, ms: 8, tape }
  if (route) Object.assign(early, { checkpointCount: 1, passedCheckpoints: 0 })
  const stats = { trials: 8, completion: 0, progress: 0, meanHp: 0, medianMs: null }
  const comparison = { seed: 123, early, latest: structuredClone(early), earlyStats: stats, latestStats: stats }
  const terms = { finish: 0, progress: 0, checkpoint: 0, health: 0, time: 0, damage: 0, spin: 0, loss: 0 }
  const summary = { best: 0, median: 0, completion: 0, progress: 0, meanHp: 0, terms, simulatedMs: 480000 }
  const reply = { generation: 1, population: 16, evaluated: 0, done: true, summary, comparison }
  const config = { style: 'chamber', generations: 1, population: 16, route }
  const check = (sample, options) => inspect([JSON.stringify({ ...reply, sample })],
    { seed: 731, config, batch: 16, visible: [sample ? 1 : 0] }, options)
  return { check, summary, comparison }
}

for (const route of [undefined, { version: 4, screens: 2, seed: 4729 }]) {
  test(`G${route?.version ?? 3} replays share a start and cannot regain HP`, () => {
    const { check, comparison } = generation(route)
    // On a continued course the two pilots can differ from generation one.
    const verify = () => check(undefined, { changedCourse: true })
    const { latest } = comparison
    const [start, end] = latest.tape.frames
    latest.ms = 200
    end.t = latest.ms
    const middle = { ...end, t: 133, hp: 80 }
    latest.tape.frames = [start, { ...end, t: 67, hp: 80 }, middle, end]
    verify()
    start.x++
    assert.throws(verify, /replay course\.start\.x/)
    start.x--
    middle.hp++
    assert.throws(verify, /latest invalid HP at 133ms/)
    middle.hp = 0
    assert.throws(verify, /latest pose after zero HP at 133ms/)
  })
}

test('diagnostics identify malformed live samples and replay tapes', () => {
  const { check, comparison } = generation()
  const room = { ...outline(8), ...bands, finishWindow: [20, 10] }
  const sample = { ...room, generation: 1, tracks: [[]] }
  assert.throws(() => check(sample), /chamber seed=731 generation=1 sample finishWindow/)
  comparison.early.tape = room
  assert.throws(check, /chamber seed=731 generation=1 early finishWindow/)
})

test('one-room samples keep the first slots, arrive with their last track and omit pilots', () => {
  const config = { style: 'chamber', population: 16, generations: 1 }
  const first = { generation: 0, population: 16, evaluated: 8, done: false }
  const last = { generation: 1, population: 16, evaluated: 0, done: true, comparison: {} }
  const tracks = Array.from({ length: 16 }, (_, i) => [[0, 8, 5.25, 0, 100, 0, 0, 0, 0], [8, 8, 5.25, i / 100, 0, 10, 0, 0, 5]])
  const all = { ...outline(8), ...bands, generation: 1, tracks }
  const sample = { ...all, tracks: tracks.slice(0, 2) }
  const reference = { samples: [all], results: [last] }
  const check = changes => inspect([JSON.stringify({ ...first, sample: { ...sample, ...changes } }), JSON.stringify(last)],
    { config, seed: 731, batch: 8, visible: [2] }, { reference })
  check({})
  assert.throws(() => check({ pilots: [] }), /legacy sample must omit pilots/)
  assert.throws(() => check({ tracks: [tracks[0], tracks[15]] }), /tracks\[1\]/)
})

test('one-room comparison reports omit scrolling gate counts', () => {
  for (const key of ['passedCheckpoints', 'checkpointCount']) {
    const { check, comparison } = generation()
    comparison.early[key] = 0
    assert.throws(check, /unexpected route counts/)
  }
})

test('completed generations report bounded training time', () => {
  const { check, summary } = generation()
  check()
  for (const ms of [undefined, '5', 0, -1, 1.5, 480001]) {
    summary.simulatedMs = ms
    assert.throws(check, /simulatedMs/)
  }
})

test('hidden generations omit comparisons until the final reply', () => {
  const { summary, comparison } = generation()
  const first = { generation: 1, population: 16, evaluated: 0, done: false, summary }
  const last = { ...first, generation: 2, done: true }
  const reference = { results: [{ ...first, comparison }, { ...last, comparison }] }
  const config = { style: 'chamber', population: 16, generations: 2 }
  const check = (a, b) => inspect([JSON.stringify(a), JSON.stringify(b)],
    { seed: 731, config, batch: 16, visible: [0, 0] }, { reference })
  check(first, reference.results[1])
  assert.throws(() => check(...reference.results), /generation=1 hidden generation must omit comparison/)
  assert.throws(() => check(first, last), /generation=2 missing comparison/)
})

test('recovery checks saved and final bytes across runtimes without printing their values', () => {
  class Session {
    constructor(_, seed) { this.seed = seed }
    generation = 0
    advance() { return String(++this.generation) }
    checkpoint() { return Uint8Array.of(this.generation, this.seed, 202) }
    static resume(bytes) { return Object.assign(new Session('', bytes[1]), { generation: bytes[0] }) }
    static continueOn() { return new Session() }
    setVisible() {}
    free() {}
  }
  const run = { config: { population: 1, generations: 2, visible: 0 }, seed: 201, visible: [0, 0], batch: 1 }
  const runs = [{ ...run, child: run }]
  const saved = play(Session, runs, { checkpointAt: 1 })
  const final = play(Session, runs, { compareSaves: true })
  const digest = createHash('sha256')
  for (const { checkpoints } of [final, saved]) {
    const worker = structuredClone(checkpoints)
    const check = () => verifyCheckpoints(checkpoints, worker, 1, 'test', digest)
    assert.deepEqual(check(), [3])
    worker[0].fill(203, 1)
    assert.throws(check, { message: 'test run[0] checkpoint differs at byte 1' })
    worker[0] = worker[0].slice(0, 2)
    assert.throws(check, /checkpoint length differs/)
    worker.pop()
    assert.throws(check, /worker checkpoint count/)
  }
  const bytes = Uint8Array.of(2, 201, 202, 1, 201, 202)
  assert.equal(digest.digest('hex'), createHash('sha256').update(bytes).digest('hex'))
  assert.throws(() => play(Session, [run, { ...run, seed: 204 }], { compareSaves: true }),
    /checkpoint differs at byte 1/)
})

test('the exam adds one reply per pilot before the final saves, and only its last one has a result', () => {
  class Session {
    calls = 0
    advance() { return String(++this.calls) }
    checkpoint() { return Uint8Array.of(this.calls) }
    setVisible() {}
    free() {}
  }
  const run = { config: { population: 16, generations: 2 }, seed: 1, visible: [0, 0], batch: 16 }
  const { traces: [trace], checkpoints } = play(Session, [run], { exam: true, compareSaves: true })
  assert.equal(trace.length, 2 + examPilots)
  assert.deepEqual(checkpoints, [Uint8Array.of(2 + examPilots)])

  const replies = Array.from({ length: examPilots }, (_, i) => ({
    generation: 2, evaluated: 0, population: 16, done: true, exam: { pilots: examPilots, caves: 16, flown: i + 1 },
  }))
  const last = replies.at(-1)
  last.exam.finishes = 13
  const check = (at, change) => {
    const changed = structuredClone(replies)
    change?.(changed.at(at))
    return checkExam(changed.map(reply => JSON.stringify(reply)), run, 'test')
  }
  assert.deepEqual(check(), { finishes: 13, newChampion: false })
  assert.deepEqual(check(-1, reply => { reply.comparison = {} }), { finishes: 13, newChampion: true })
  assert.throws(() => check(3, reply => { reply.exam.flown++ }), /exam progress 4/)
  assert.throws(() => check(3, reply => { reply.summary = {} }), /exam reply 4/)
  assert.throws(() => check(3, reply => { reply.comparison = {} }), /early exam result/)
  assert.throws(() => check(-1, reply => { reply.exam.finishes = 17 }), /exam finishes 17/)
})

test('early and latest choices and jets start at zero and stay within the game range', () => {
  const { check, comparison } = generation()
  for (const side of ['early', 'latest']) for (const key of ['choices', 'jets']) {
    const [first, last] = comparison[side].tape.frames
    const valid = last[key]
    first[key][1] = 0.1
    assert.throws(check, new RegExp(`${side} initial ${key}`))
    first[key][1] = 0
    for (const four of [undefined, [1.01, 0], [0, -1.01], [1, 0, 1], [1, 0, 1, 0, 1], [null, 0, 0, 0], [0, 0, 0, '0'],
      [-0.1, 1, 0, 0], [0, 0, 0, 1.1], [1, 1, 0, 0], [0, 0, 1, 1]]) {
      last[key] = four
      assert.throws(check, new RegExp(`${side} frame 1 ${key}`))
    }
    last[key] = valid
  }
  check()
})

test('live poses hold whole jet percentages and a small lean', () => {
  const config = { style: 'chamber', population: 16, generations: 1 }
  const check = (last, start = [0, 8, 5.25, 0, 100, 0, 0, 0, 0]) => {
    const sample = { ...outline(8), ...bands, generation: 1, tracks: [[start, last]] }
    const reply = { generation: 1, population: 16, evaluated: 0, done: true, comparison: {} }
    const all = { samples: [sample], results: [reply] }
    inspect([JSON.stringify({ ...reply, sample })], { config, seed: 731, batch: 16, visible: [1] }, { reference: all })
  }
  check([8, 8, 5.25, -0.35, 0, 100, 0, 0, 50])
  for (const lean of [-0.36, 0.36]) {
    assert.throws(() => check([8, 8, 5.25, lean, 0, 0, 0, 0, 0]), /invalid lean at 8ms/)
  }
  for (const jets of [[0.5, 0, 0, 0], [101, 0, 0, 0], [0, 0, 0, -1]]) {
    assert.throws(() => check([8, 8, 5.25, 0, 0, ...jets]), /jets at 8ms/)
  }
  assert.throws(() => check([8, 8, 5.25, 0, 0]), /The expression|false|length/)
  assert.throws(() => check([8, 8, 5.25, 0, 0, 0, 0, 0, 0], [0, 8, 5.25, 0, 100, 1, 0, 0, 0]), /initial pose/)
})

test('windows fit the interpolated wall heights at each opening', () => {
  const room = { ...outline(8), ...bands }
  room.floor[6][1] = 4
  room.floor[7][1] = 12
  room.roof[11][1] = 35
  room.roof[12][1] = 27
  const check = fields => checkCourse({ ...room, ...fields }, { style: 'chamber' }, 'sample')
  check({ gateWindow: [6.5, 15], finishWindow: [16, 33.5] })
  for (const gateWindow of [null, [], [9], [9, 10, 11], [9, Infinity], ['9', 10],
    [0, 10], [10, 10], [14, 12], [5.5, 10]]) {
    assert.throws(() => check({ gateWindow }), /sample gateWindow at x=50/)
  }
  assert.throws(() => check({ finishWindow: [16, 34.5] }), /sample finishWindow at x=89/)
})

test('both chamber target heights must change, even if window widths vary', () => {
  const other = { gateWindow: [9, 21], finishWindow: [10, 20] }
  assert.deepEqual(chamberRanges([bands, other]), { gateWindow: [14, 15], finishWindow: [15, 20] })
  for (const key of Object.keys(bands)) {
    const [a, b] = bands[key]
    assert.throws(() => chamberRanges([bands, { ...other, [key]: [a - 1, b + 1] }]), new RegExp(key))
  }
})

test('cross-runtime drift names the first differing endpoint', () => {
  const trace = value => [JSON.stringify({ generation: 1, evaluated: 0,
    comparison: { latest: { tape: { finishWindow: [16, value] } } } })]
  assert.throws(() => sameTrace(trace(24), trace(24.00001), 'test'),
    /comparison.latest.tape.finishWindow\[1\]: expected 24, got 24.00001/)
})
