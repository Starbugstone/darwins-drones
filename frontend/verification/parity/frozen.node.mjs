import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkParentWeights, plan, run, verifyRelease } from './frozen.mjs'

test('fixed study and smoke schedules are distinct and require an explicit choice', () => {
  const { population, seeds, exams, fresh } = plan('--study')
  assert.equal(population, 256)
  assert.deepEqual(seeds, Array.from({ length: 16 }, (_, i) => 90000001 + i * 1111111))
  assert.deepEqual(exams, seeds)
  assert(fresh.every(row => row.length === 9))
  assert.deepEqual(fresh.flat(), Array.from({ length: 144 }, (_, i) => 200000001 + i))
  assert.deepEqual(plan('--smoke'), { population: 16, seeds: [1031], exams: [1031, 2027], fresh: [[2027]] })
  assert.throws(() => plan(), /choose/)
  assert.throws(() => verifyRelease(Buffer.of(1), Buffer.of(2)), /SHA-256/)
})

const protocol = { seeds: [1, 2], exams: [1, 2], fresh: [[3, 4], [5, 6]], population: 256 }
const stats = (trials, wins) => ({ trials, completion: wins / trials, progress: 0.75,
  meanHp: 50, medianMs: wins ? 5000 : null })

function replay(seed) {
  const wall = y => Array.from({ length: 33 }, (_, i) => [i * 4, y])
  const frames = [{ x: 5, y: seed / 4 + 1.25, a: 0, t: 0, hp: 100 }, { x: 6, y: 10, t: 67, hp: 0 }]
  return { finished: false, checkpoint: false, passedCheckpoints: 0, checkpointCount: 1,
    progress: 0.01, ms: 67, hp: 0, tape: { length: 128, height: 44, screenWidth: 64, timeLimitMs: 12000,
      gate: 64, finish: 123, floor: wall(seed / 4), roof: wall(38), frames,
      checkpoints: [{x: 64, window: [12, 28]}], gateWindow: [12, 28], finishWindow: [13, 30] } }
}

// Independent binary64 fixtures in the engine's serialized term order.
const one = 0x3ff0000000000000n, three = 0x4008000000000000n
const digits = n => JSON.rawJSON(String(n))

test('parent multipliers keep their sign, signed zero, order and least significant bit', () => {
  const expected = { damage: 3, loss: -0, spin: 0, time: -2, health: 1, checkpoint: -1.5, progress: 1, finish: 1 }
  const bits = [one, one, 0xbff8000000000000n, one, 0xc000000000000000n, three, 0n, 1n << 63n]
  const check = weights => checkParentWeights(JSON.stringify({ weights }), expected)
  const valid = bits.map(digits)
  check(valid)
  for (const [i, value] of bits.entries()) {
    assert.throws(() => check(valid.with(i, digits(value + 1n))), /parent reward multipliers/)
  }
  for (const malformed of [valid.with(2, digits(0x3ff8000000000000n)), valid.with(7, 0), valid.with(6, digits('-0')),
    valid.with(5, digits(one)), valid.with(0, String(one)), valid.slice(1), [...valid, 0], undefined]) {
    assert.throws(() => check(malformed), /parent reward multipliers/)
  }
})

function simulate({ edit = () => {}, editSave = () => {}, corrupt = false, settings = protocol } = {}) {
  const rows = [], originals = []
  let locked = false, active = 0, finals = 0
  class Fake {
    generation = 0
    constructor(json, seed) {
      this.config = JSON.parse(json)
      this.seed = seed
      active++
      assert.equal(this.config.visible, 0)
      assert.equal(this.config.preset, 'balanced')
      assert.deepEqual({ ...this.config.weights, damage: 1 },
        { finish: 1, progress: 1, health: 1, checkpoint: 1, time: 1, damage: 1, spin: 1, loss: 1 })
      assert.deepEqual(this.config.route, { version: 4, seed, screens: 2 })
    }
    checkpoint() {
      const rules = { generator: 4, motion: 3, rewards: 3, input_order: 1, seed_schedule: 1,
        evolution: 1, layout: 1, dimensions: [32, 24, 16, 12, 2], parameters: 2990 }
      const damage = this.config.weights.damage === 3 ? three : one
      const saved = { ...this.config, rules, seed: this.seed, generation: this.generation, continued: false,
        weights: [one, one, one, one, one, damage, one, one].map(digits) }
      editSave(saved)
      const header = Buffer.from(JSON.stringify(saved))
      const prefix = Buffer.from('PIPS\x02\x00\x00')
      prefix.writeUInt16LE(header.length, 5)
      const bytes = Buffer.concat([prefix, header, Buffer.of(this.seed, this.generation)])
      originals.push([bytes, Buffer.from(bytes)])
      return bytes
    }
    static continueOn(bytes, json, seed) {
      assert(locked)
      const child = new Fake(json, seed)
      assert.equal(child.config.style, 'chamber')
      assert.equal(child.config.weights.damage, 1)
      child.prior = bytes.at(-1)
      if (corrupt) bytes[0]++
      return child
    }
    advance(population) {
      assert.equal(population, this.config.population)
      const generation = ++this.generation, done = generation === this.config.generations
      // Only seed 3 beats its own baseline. Seed 4 ties it. Held-out scores
      // favour the later generation, and never enter random selection.
      const best = [3, 4].includes(this.seed) ? 250 : 200
      const summary = { best, median: 50, simulatedMs: 200000, completion: 0, meanHp: 60, progress: 0.4,
        terms: { finish: 0, progress: best, checkpoint: 0, health: 0, time: 0, damage: 0, spin: 0, loss: 0 } }
      const reply = { generation, population, done, evaluated: 0, summary }
      if (!done) {
        assert.equal(population, settings.population)
        edit(reply)
        return JSON.stringify(reply)
      }
      if (this.prior) {
        assert.equal(population, 16)
        reply.comparison = { seed: 0x30000000 + this.seed, early: replay(this.seed),
          earlyStats: stats(8, this.prior === 1 ? 0 : 4), latestStats: null, latest: null }
        delete reply.summary
        edit(reply)
        return JSON.stringify(reply)
      }
      finals++
      // JSON.parse must not coerce this reply before the global lock.
      return { toString: () => {
        assert(locked, 'parsed an outcome before selection')
        reply.comparison = { seed: 0x30000000 + this.seed, early: replay(this.seed), latest: replay(this.seed),
          earlyStats: stats(8, 0), latestStats: stats(8, 4) }
        reply.validation = { seeds: [0x20000001, 0x20000002, 0x20000003], initial: stats(population * 3, 2),
          champions: [1, 10].map(generation => ({ generation, stats: stats(3, 1) })) }
        edit(reply)
        return JSON.stringify(reply)
      } }
    }
    free() { active-- }
  }
  try {
    run(Fake, settings, row => {
      if (row.type === 'locked') {
        assert.equal(finals, settings.seeds.length * 3)
        assert.deepEqual(row.selections.map(s => s.seed), settings.seeds)
        for (const { checkpointSha256 } of row.selections) {
          assert.equal(Object.keys(checkpointSha256).length, 5)
          for (const hash of Object.values(checkpointSha256)) assert.match(hash, /^[0-9a-f]{64}$/)
        }
        locked = true
      }
      rows.push(row)
    })
  } finally {
    assert.equal(active, 0)
    for (const [bytes, original] of originals) assert.deepEqual(bytes, original)
  }
  return rows
}

test('check both damage saves and reject a changed multiplier even in an unselected fresh draw', () => {
  for (const generation of [1, 10]) {
    assert.throws(() => simulate({ editSave(s) {
      if (s.generation === generation && s.weights[5].rawJSON === String(three)) s.weights[5] = digits(one)
    } }), /parent reward multipliers/)
  }
  assert.throws(() => simulate({ editSave(s) {
    if (s.seed === 6) s.weights[5] = digits(three)
  } }), /parent reward multipliers/)
})

test('lock every selection before reading outcomes, keep ties early and score only the frozen pilot', () => {
  const rows = simulate()
  assert.equal(rows[0].type, 'locked')
  assert.deepEqual(rows[0].selections.map(s => s.winner), [3, 2])
  const runs = rows.filter(r => r.type === 'training')
  assert.equal(runs.length, 10)
  for (const r of runs) {
    assert.equal(r.summaries.length, r.arm === 'fresh' ? 1 : 10)
    assert.equal(r.settings.style, r.arm === 'style' ? 'gentle' : 'chamber')
    assert.equal(r.settings.weights.damage, r.arm === 'damage' ? 3 : 1)
  }
  const exams = rows.filter(r => r.type === 'exam')
  assert.equal(exams.length, 20)
  assert.equal(exams.filter(r => r.originalMatch).length, 7)
  assert(exams.filter(r => r.arm === 'style').every(r => r.originalMatch === null))
  assert.equal(new Set(exams.map(r => [r.seed, r.arm, r.exam].join('/'))).size, 20)
  const { pooled, differences } = rows.at(-1)
  assert.equal(pooled.evolved.finishes, 16)
  assert.equal(pooled.first.failures, 32)
  assert.equal(pooled['random.best'].finishes, 0)
  assert.equal(differences[0].completion, null)
  assert.equal(differences[2].completion, 0.5)
  assert.notEqual(rows[0].selections[0].checkpointSha256['random.best'], rows[0].selections[0].checkpointSha256.first)
  assert.equal(rows[0].selections[1].checkpointSha256['random.best'], rows[0].selections[1].checkpointSha256.first)
})

test('full synthetic schedule freezes 80 entries and retains all 1,280 exam blocks', () => {
  // Synthetic IDs only. No release module or study seeds enter the fake.
  const seeds = Array.from({ length: 16 }, (_, i) => i + 1)
  const fresh = seeds.map((_, i) => Array.from({ length: 9 }, (_, j) => 17 + 9 * i + j))
  const rows = simulate({ settings: { population: 256, seeds, exams: seeds, fresh } })
  assert.equal(rows[0].selections.length, 16)
  const training = rows.filter(r => r.type === 'training')
  assert.equal(training.length, 192)
  assert.equal(training.flatMap(r => r.summaries).length, 624)
  assert.equal(rows.filter(r => r.type === 'exam').length, 1280)
  assert.equal(rows.filter(r => r.type === 'paired').length, 16)
  assert.equal(rows.at(-1).pooled.evolved.trials, 16 * 128)
  assert.equal(rows.length, 1490) // The CLI adds one protocol row.
})

test('small format check includes both exam blocks and complete hidden histories', () => {
  const settings = { population: 16, seeds: [1], fresh: [[2]], exams: [1, 2] }
  const rows = simulate({ settings })
  assert.equal(rows.filter(r => r.type === 'training').length, 4)
  assert.equal(rows.filter(r => r.type === 'exam').length, 10)
  assert.equal(rows.at(-1).pooled.first.trials, 16)
})

test('report regressions and keep exam failure causes separate from replay failures', () => {
  const rows = simulate({ edit(r) {
    if (r.comparison?.earlyStats.completion === 0) r.comparison.earlyStats = stats(8, 6)
  } })
  const exam = rows.find(r => r.type === 'exam')
  assert.equal(exam.replay.cause, 'crash')
  assert.equal(exam.stats.failures, 2)
  assert(!('cause' in exam.stats))
  assert.equal(rows.find(r => r.type === 'paired').differences[2].completion, -0.25)
})

for (const [name, edit, expected] of [
  ['fractional training count', r => { if (!r.done) r.summary.completion = 0.5 / 768 }, /trial counts/],
  ['training roundoff outside contract', r => { if (!r.done) r.summary.completion = 1e-6 / 768 }, /fractional finishes/],
  ['inexact test ratio', r => { if (r.population === 16) r.comparison.earlyStats.completion = 1e-15 }, /inexact reported/],
  ['fractional test count', r => { if (r.population === 16) r.comparison.earlyStats.completion = 0.5 / 8 }, /fractional finishes/],
  ['wrong validation count', r => { if (r.validation) r.validation.initial.trials = 767 }, /trial count/],
  ['median without a finish', r => { if (r.validation) r.comparison.earlyStats.medianMs = 1 }, /median without/],
  ['changed frozen stats', r => { if (r.validation) r.comparison.latestStats.meanHp = 51 }, /frozen winner/],
  ['changed start', r => { if (r.validation) r.comparison.early.tape.frames[0].y++ }, /invalid start on ledge/],
  ['changed replay', r => { if (r.validation) r.comparison.early.tape.frames[1].y++ }, /frozen winner/],
]) test(name, () => assert.throws(() => simulate({ edit }), expected))

test('reject mutation of a disposable input while retaining the original', () => {
  assert.throws(() => simulate({ corrupt: true }), /changed checkpoint/)
})
