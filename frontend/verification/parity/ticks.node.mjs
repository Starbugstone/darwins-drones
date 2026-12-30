import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { compareTicks, verifyTicks } from './ticks.mjs'

const row = (tick, fields = {}) => ({
  tick, x: 8, y: 6, a: 0, dx: 0, dy: 0, jets: [0, 0, 0, 0], choices: [0.5, 0.5, 0.5, 0.5],
  hp: 100, touching: [false, false, false, false], checkpoint: false, finished: false,
  progress: 0, ...fields,
})

function fixture(id, tag, style, rows, edits) {
  const terms = { finish: 0, progress: 0, checkpoint: 0, health: 0, time: 0, damage: 0, spin: 0, loss: 0, ...edits }
  const total = Object.values(terms).reduce((a, b) => a + b, 0)
  return { id, seed: Buffer.from(tag).readUInt32BE(), style, rows, score: { total, terms } }
}

const hit = { touching: [true, false, false, false], hp: 60 }
const raw = JSON.stringify({ version: 2, fixtures: [
  fixture('finish', 'Pip!', 'chamber', [
    row(1), row(2, { checkpoint: true }), row(3, { checkpoint: true, finished: true, progress: 1 }),
  ], { finish: 1000, progress: 500, checkpoint: 200, health: 50, time: -0.0125 }),
  fixture('impact', 'BOOM', 'chamber', [
    row(1, hit), row(2, hit), row(3, { hp: 60 }),
    row(4, { touching: [true, false, true, false], hp: 0 }),
  ], { time: -0.0165, damage: -50, loss: -60 }),
  fixture('timeout', 'Pip!', 'gentle', Array.from({ length: 1200 }, (_, i) => row(i + 1)), { time: -5 }),
] })

function change(edit) {
  const report = JSON.parse(raw)
  edit(...report.fixtures)
  return JSON.stringify(report)
}

test('tick receipt distinguishes new contacts, continued contact and simultaneous sides', () => {
  const { version, sha256, fixtures: [finish, impact, timeout] } = compareTicks(raw, raw)
  assert.equal(version, 2)
  assert.equal(sha256, createHash('sha256').update(raw).digest('hex'))
  assert.equal(finish.checkpointTick, 2)
  assert.equal(finish.finishTick, 3)
  assert.deepEqual(impact.contacts, { left: [1, 4], right: [], floor: [4], roof: [] })
  assert.deepEqual(impact.hpLoss, [[1, 40], [4, 60]])
  assert.equal(impact.terminalTick, 4)
  assert.equal(timeout.terminalTick, 1200)
  assert.equal(timeout.finishTick, null)
  assert.equal(timeout.score, -5)
  assert(!('rows' in timeout))
})

test('the real fixture check rejects matching traces that drift from the versioned digest', () => {
  const drift = change(finish => { finish.rows[0].x += 0.125 })
  const hash = createHash('sha256').update(drift).digest('hex')
  assert.throws(() => verifyTicks(drift, drift),
    new RegExp(`practiceFixtures v2 SHA-256 mismatch. Expected [a-f0-9]{64}, got ${hash} in both runtimes`))
})

test('invalid JSON and an unexpected fixture version fail before the digest check', () => {
  assert.throws(() => verifyTicks('{', '{'), /Node practiceFixtures returned invalid JSON/)
  assert.throws(() => verifyTicks(raw, '{'), /Worker practiceFixtures returned invalid JSON/)
  const unknown = JSON.stringify({ ...JSON.parse(raw), version: 3 })
  assert.throws(() => verifyTicks(unknown, unknown), /practiceFixtures\.version: expected 2, got 3/)
})

test('the first changed tick and field precede later drift and the final score', () => {
  const worker = change((_, impact) => {
    impact.rows[1].choices[0] = 0.25
    impact.rows[2].hp = 59
    impact.score.total = 0
  })
  assert.throws(() => verifyTicks(raw, worker), /impact tick 2.choices\[0\]: expected 0.5, got 0.25/)
  const shorter = change((_, __, timeout) => timeout.rows.pop())
  assert.throws(() => verifyTicks(raw, shorter), /timeout tick 1200: expected object, got undefined/)
})

test('tick comparisons reject a changed score term, total or raw encoding', () => {
  const terms = change(finish => { finish.score.terms.finish = 999 })
  assert.throws(() => verifyTicks(raw, terms), /finish.score.terms.finish: expected 1000, got 999/)
  const total = change((_, __, timeout) => { timeout.score.total = 0 })
  assert.throws(() => verifyTicks(raw, total), /timeout.score.total: expected -5, got 0/)
  assert.throws(() => verifyTicks(raw, raw + '\n'), /JSON encoding/)
})

test('agreement cannot mask invalid tick fields, events or scores', () => {
  const reject = (edit, pattern) => {
    const invalid = change(edit)
    assert.throws(() => verifyTicks(invalid, invalid), pattern)
  }
  reject(finish => { finish.seed++ }, /finish.seed/)
  reject((_, impact) => { impact.style = 'gentle' }, /impact.style/)
  reject(finish => { delete finish.rows[0].jets }, /finish tick 1 missing jets/)
  reject(finish => { finish.rows[0].jets.pop() }, /finish tick 1.jets/)
  reject(finish => { finish.rows[0].choices[3] = 1.5 }, /finish tick 1.choices/)
  reject(finish => { finish.rows[0].turn = 0 }, /finish tick 1 unexpected turn/)
  reject(finish => { finish.rows[1].tick++ }, /finish tick 2.tick/)
  reject(finish => { finish.rows[0].a = null }, /finish tick 1.a/)
  reject(finish => { finish.rows[1].checkpoint = false }, /finish before checkpoint/)
  reject((_, impact) => { impact.rows[0].touching[0] = false }, /HP loss without new contact/)
  reject((_, impact) => { impact.rows[1].hp++ }, /impact tick 2.hp/)
  reject((_, __, timeout) => timeout.rows.pop(), /expected a live timeout/)
  reject((_, impact) => { impact.score.terms.damage++; impact.score.total++ }, /impact.score.terms.damage/)
  reject(finish => { finish.score.total++ }, /differs from term sum/)
})
