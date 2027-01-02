import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { equal } from './check.mjs'

// Pin the entire practiceFixtures() text to the version emitted by the game.
const baseline = {
  version: 3,
  sha256: '09e425f4bc6c3180ebcc658e923df9665c7ba8ddd5261bc34e029e6405997ef9',
}

const scenarios = [
  { id: 'finish', tag: 'Pip!', style: 'chamber' },
  { id: 'impact', tag: 'BOOM', style: 'chamber' },
  { id: 'timeout', tag: 'Pip!', style: 'gentle' },
]
const sides = ['left', 'right', 'floor', 'roof']
const numbers = ['x', 'y', 'a', 'dx', 'dy', 'progress']
const rowKeys = [...numbers, 'tick', 'jets', 'choices', 'hp', 'touching', 'checkpoint', 'finished']

function shape(value, keys, path) {
  assert(value && typeof value === 'object' && !Array.isArray(value), path + ' requires an object')
  for (const key of keys) assert(Object.hasOwn(value, key), path + ' missing ' + key)
  for (const key of Object.keys(value)) assert(keys.includes(key), path + ' unexpected ' + key)
}

function compareReports(node, worker) {
  for (const [i, { id }] of scenarios.entries()) {
    const a = node?.fixtures?.[i], b = worker?.fixtures?.[i]
    if (!Array.isArray(a?.rows) || !Array.isArray(b?.rows)) break
    for (const key of ['id', 'seed', 'style']) equal(a[key], b[key], id + '.' + key)
    for (let j = 0; j < Math.max(a.rows.length, b.rows.length); j++) {
      equal(a.rows[j], b.rows[j], `${id} tick ${j + 1}`)
    }
    equal(a.score, b.score, id + '.score')
  }
  equal(node, worker, 'practiceFixtures')
  throw Error('practiceFixtures differs in JSON encoding')
}

function checkScore({ id, score }, { tick, finished, checkpoint, progress, hp }) {
  // The game widens progress from Float32 before scoring. Sum the eight signed
  // contributions in the order used by Terms::values. Pip no longer turns, so
  // the rotation term is always zero.
  const expected = {
    finish: finished ? 1000 : 0,
    progress: 500 * Math.fround(progress),
    checkpoint: checkpoint ? 200 : 0,
    health: finished ? 0.5 * hp : 0,
    time: -0.0005 * Math.round(tick * 1000 / 120),
    damage: -0.5 * (100 - hp),
    spin: 0,
    loss: hp === 0 ? -60 : 0,
  }
  shape(score, ['total', 'terms'], id + '.score')
  shape(score.terms, Object.keys(expected), id + '.score.terms')
  assert(Number.isFinite(score.total), id + '.score.total')
  let sum = 0
  for (const [key, points] of Object.entries(expected)) {
    const value = score.terms[key]
    assert(Number.isFinite(value) && value === points,
      `${id}.score.terms.${key}: expected ${points}, got ${value}`)
    sum += value
  }
  assert(sum === score.total, `${id}.score.total ${score.total} differs from term sum ${sum}`)
}

function inspectFixture(fixture, index) {
  const { id, tag, style } = scenarios[index]
  shape(fixture, ['id', 'seed', 'style', 'rows', 'score'], id)
  const { seed, rows, score } = fixture
  equal(id, fixture.id, `fixtures[${index}].id`)
  equal(style, fixture.style, id + '.style')
  equal(Buffer.from(tag).readUInt32BE(), seed, id + '.seed')
  assert(Array.isArray(rows) && rows.length > 0 && rows.length <= 1200, id + ' invalid row count')

  const contacts = { left: [], right: [], floor: [], roof: [] }
  const hpLoss = []
  let checkpointTick = null, finishTick = null
  let previous = { hp: 100, touching: [false, false, false, false], progress: 0 }
  for (const [i, row] of rows.entries()) {
    const tick = i + 1
    const path = `${id} tick ${tick}`
    shape(row, rowKeys, path)
    equal(tick, row.tick, path + '.tick')
    for (const key of numbers) assert(Number.isFinite(row[key]), path + '.' + key)
    assert(Array.isArray(row.choices) && row.choices.length === 2 &&
      row.choices.every(v => Number.isFinite(v) && Math.abs(v) <= 1), path + '.choices')
    assert(Array.isArray(row.jets) && row.jets.length === 4 &&
      row.jets.every(v => Number.isFinite(v) && v >= 0 && v <= 1) &&
      !(row.jets[0] && row.jets[1]) && !(row.jets[2] && row.jets[3]), path + '.jets')
    assert(Array.isArray(row.touching) && row.touching.length === 4 &&
      row.touching.every(v => typeof v === 'boolean'), path + '.touching')
    assert(Number.isInteger(row.hp) && row.hp >= 0 && row.hp <= previous.hp, path + '.hp')
    assert(previous.progress <= row.progress && row.progress <= 1, path + '.progress')
    assert(typeof row.checkpoint === 'boolean' && typeof row.finished === 'boolean', path + ' flags')
    if (row.checkpoint && checkpointTick === null) {
      assert(row.hp > 0 && tick < 1200, path + ' invalid checkpoint')
      checkpointTick = tick
    }
    assert(row.checkpoint === (checkpointTick !== null), path + ' checkpoint cleared')
    if (row.finished) {
      assert(checkpointTick !== null && checkpointTick < tick, path + ' finish before checkpoint')
      assert(row.progress === 1 && row.hp > 0 && tick < 1200, path + ' invalid finish')
      finishTick = tick
    }
    if (row.finished || row.hp === 0) equal(tick, rows.length, path + ' terminal tick')
    const entered = sides.filter((_, n) => row.touching[n] && !previous.touching[n])
    for (const side of entered) contacts[side].push(tick)
    if (row.hp < previous.hp) {
      assert(entered.length, path + ' HP loss without new contact')
      hpLoss.push([tick, previous.hp - row.hp])
    }
    previous = row
  }

  const { tick: terminalTick, hp } = previous
  if (id === 'finish') assert(finishTick === terminalTick && hp === 100, 'expected a clean finish')
  if (id === 'impact') assert(hpLoss.length >= 2 && hp === 0 && terminalTick < 1200,
    'expected a surviving hit followed by a lethal hit')
  if (id === 'timeout') assert(terminalTick === 1200 && hp > 0 && !finishTick, 'expected a live timeout')
  checkScore(fixture, previous)
  return { id, seed, style, checkpointTick, finishTick, contacts, hpLoss, terminalTick, hp, score: score.total }
}

function parseReport(raw, runtime) {
  assert.equal(typeof raw, 'string', runtime + ' practiceFixtures must return JSON text')
  try {
    return JSON.parse(raw)
  } catch {
    throw Error(runtime + ' practiceFixtures returned invalid JSON')
  }
}

export function compareTicks(nodeRaw, workerRaw) {
  const report = parseReport(nodeRaw, 'Node')
  if (nodeRaw !== workerRaw) compareReports(report, parseReport(workerRaw, 'Worker'))
  shape(report, ['version', 'fixtures'], 'practiceFixtures')
  equal(baseline.version, report.version, 'practiceFixtures.version')
  assert(Array.isArray(report.fixtures) && report.fixtures.length === scenarios.length, 'expected three fixtures')
  return {
    version: report.version,
    sha256: createHash('sha256').update(nodeRaw).digest('hex'),
    fixtures: report.fixtures.map(inspectFixture),
  }
}

export function verifyTicks(nodeRaw, workerRaw) {
  const receipt = compareTicks(nodeRaw, workerRaw)
  if (receipt.sha256 !== baseline.sha256) {
    throw Error(`practiceFixtures v${receipt.version} SHA-256 mismatch. Expected ${baseline.sha256}, ` +
      `got ${receipt.sha256} in both runtimes. Review the trace before updating the baseline.`)
  }
  return receipt
}
