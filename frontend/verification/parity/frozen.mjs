// Descriptive comparison on the release Practice interface. See frozen.md.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { checkProgress, checkRoute, checkSaveRules, checkTraining } from './route.mjs'
import { counts } from './study.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const digest = value => sha(JSON.stringify(value))
const release = {
  commit: '049e35ec7026635af797f870275f78edff6576b6',
  tree: '0380c992f21d7e07756b794dd7afc88c9b774eab',
  wasm: '0e656c89ee1b73673e45040b0d8009ccce860bb9ab9a63563d77fd954c9ba2e6',
  glue: '0e281edd74a69bd69a94c78326b94760bb258804518605f63f29a7db8c505789',
}
const arms = ['first', 'evolved', 'random.best', 'damage', 'style']
const rules = { generator: 4, motion: 3, rewards: 3, input_order: 1, seed_schedule: 1, evolution: 1,
  layout: 1, dimensions: [32, 24, 16, 12, 2], parameters: 2990 }
const weights = { finish: 1, progress: 1, checkpoint: 1, health: 1, time: 1, damage: 1, spin: 1, loss: 1 }

export function plan(mode) {
  if (mode === '--smoke') return { population: 16, seeds: [1031], exams: [1031, 2027], fresh: [[2027]] }
  assert.equal(mode, '--study', 'choose --smoke or --study explicitly')
  const seeds = Array.from({ length: 16 }, (_, i) => 90000001 + 1111111 * i)
  const fresh = seeds.map((_, i) => Array.from({ length: 9 }, (_, j) => 200000001 + 9 * i + j))
  return { population: 256, seeds, exams: seeds, fresh }
}

function config(seed, population, arm) {
  return { population, generations: arm === 'exam' ? 1 : 10, visible: 0, preset: 'balanced',
    style: arm === 'style' ? 'gentle' : 'chamber', route: { version: 4, screens: 2, seed },
    weights: { ...weights, damage: arm === 'damage' ? 3 : 1 } }
}

function statistics(s, trials, training = false) {
  if (!training || 'trials' in s) assert.equal(s.trials, trials, 'trial count')
  const { completion, meanHp, progress, medianMs } = s
  assert([completion, meanHp, progress].every(Number.isFinite))
  assert(completion >= 0 && completion <= progress && progress <= 1 && meanHp >= 0 && meanHp <= 100)
  const finishes = Math.round(completion * trials)
  const hp = Math.round(meanHp * trials)
  assert(Math.abs(finishes - completion * trials) < 1e-8, 'fractional finishes')
  assert(Math.abs(hp - meanHp * trials) < 1e-5 && hp >= finishes, 'invalid total HP')
  if (!training) {
    assert.equal(completion, finishes / trials, 'inexact reported rate')
    if (!finishes) assert.equal(medianMs, null, 'median without finishers')
    else assert(Number.isFinite(medianMs) && medianMs > 0 && medianMs < 12000 &&
      Number.isInteger(medianMs * (finishes % 2 ? 1 : 2)),
      'invalid median finish time')
  }
  return { ...s, trials, finishes, failures: trials - finishes }
}

function boundary(raw, settings, generation) {
  const reply = JSON.parse(raw)
  assert.equal(reply.generation, generation)
  assert.equal(reply.population, settings.population)
  assert.equal(reply.evaluated, 0)
  assert.equal(reply.done, generation === settings.generations)
  assert(!('sample' in reply))
  assert.equal('comparison' in reply, reply.done)
  assert.equal('validation' in reply, generation === 10)
  return reply
}

function training(reply, settings) {
  const s = reply.summary
  checkTraining(s, settings, 'training')
  const terms = Object.keys(weights).map(key => s.terms[key])
  assert(terms.every(Number.isFinite) && Number.isFinite(s.best) && Number.isFinite(s.median))
  assert.equal(s.best, terms.reduce((a, b) => a + b), 'winner reward')
  const trials = settings.population * 3
  assert(Number.isInteger(s.simulatedMs) && s.simulatedMs > 0 && s.simulatedMs <= trials * 12000)
  return statistics(s, trials, true)
}

// Rust writes the eight f64 bit patterns as decimal u64s. Compare the
// original digits before JS can round two adjacent patterns to one Number.
export function checkParentWeights(json, expected) {
  const saved = JSON.parse(json, function (_key, value, context) {
    if (Array.isArray(this) && typeof value === 'number' && /^\d+$/.test(context.source)) return BigInt(context.source)
    return value
  }).weights
  const values = Float64Array.from(Object.keys(weights), key => expected[key])
  const bits = new BigUint64Array(values.buffer)
  assert(Array.isArray(saved) && saved.length === bits.length && bits.every((n, i) => saved[i] === n),
    'parent reward multipliers')
}

function save(session, settings, generation) {
  const bytes = Uint8Array.from(session.checkpoint())
  checkSaveRules(bytes, true, 'training', undefined, { save: 2, motion: 3, rewards: 3 })
  // Only the bounded JSON header. Leave all pilot records opaque.
  const view = Buffer.from(bytes.buffer)
  const json = view.toString('utf8', 7, 7 + view.readUInt16LE(5))
  checkParentWeights(json, settings.weights)
  const header = JSON.parse(json)
  assert.deepEqual(header.rules, rules)
  assert.equal(header.generation, generation)
  assert.equal(header.seed, settings.route.seed)
  assert.deepEqual(header.route, settings.route)
  assert.equal(header.continued, false)
  for (const key of ['population', 'generations', 'visible', 'style', 'preset']) assert.equal(header[key], settings[key])
  return { bytes, sha256: sha(bytes) }
}

// The first generation has no comparison. Leave every generation-ten string
// opaque, even to the validator, until all seeds' selections have been emitted.
function select(Practice, population, seed, fresh) {
  const runs = []
  function train(arm, id) {
    const settings = config(id, population, arm)
    const session = new Practice(JSON.stringify(settings), id)
    const raw = [], elapsedMs = []
    try {
      const advance = () => {
        const start = performance.now()
        raw.push(session.advance(population))
        elapsedMs.push(performance.now() - start)
      }
      advance()
      const first = training(boundary(raw[0], settings, 1), settings)
      const initial = save(session, settings, 1)
      if (arm !== 'fresh') while (raw.length < 10) advance()
      runs.push({ arm, sessionSeed: id, settings, raw, elapsedMs, initialSha256: initial.sha256 })
      return { id, best: first.best, initial, final: arm === 'fresh' ? undefined : save(session, settings, 10) }
    } finally { session.free() }
  }
  const reference = train('evolved', seed)
  const damage = train('damage', seed), style = train('style', seed)
  const rounds = [{ sessionSeed: seed, best: reference.best }]
  let winner = reference
  for (const id of fresh) {
    const challenger = train('fresh', id)
    rounds.push({ sessionSeed: id, best: challenger.best })
    if (challenger.best > winner.best) winner = challenger
  }
  const saves = { first: reference.initial, evolved: reference.final, 'random.best': winner.initial,
    damage: damage.final, style: style.final }
  const checkpointSha256 = Object.fromEntries(arms.map(arm => [arm, saves[arm].sha256]))
  return { seed, runs, saves, lock: { seed, rounds, winner: winner.id, checkpointSha256 } }
}

function assessment(comparison, side, settings) {
  const { seed } = comparison
  assert(Number.isInteger(seed) && Math.floor(seed / 2 ** 28) === 3, 'replay domain')
  const stats = statistics(comparison[side + 'Stats'], 8)
  const run = comparison[side]
  const { tape, ...end } = run
  const { frames, ...course } = tape
  // This release gave six seconds per screen.
  checkRoute(course, settings, 'replay', 6000)
  checkProgress(run, 'replay')
  const last = frames.at(-1)
  const tick = Math.round(run.ms * 120 / 1000)
  assert(tick > 0 && tick <= 1440 && frames.length === Math.ceil(tick / 8) + 1)
  assert(frames.every((f, i) => f.t === Math.round(Math.min(i * 8, tick) * 1000 / 120)))
  assert(last.t === run.ms && last.hp === run.hp && Number.isFinite(last.x) && Number.isFinite(last.y))
  assert(Number.isInteger(run.hp) && run.hp >= 0 && run.hp <= 100)
  if (run.finished) assert(run.hp > 0 && tick < 1440 && run.progress === 1 && last.x >= course.finish)
  else assert(run.hp === 0 || tick === 1440)
  const { x, y } = frames[0]
  assert(x >= 4 && x <= 7 && frames[0].hp === 100 && frames[0].a === 0, 'invalid start')
  assert.equal(y, Math.fround(course.floor[0][1] + 1.25), 'invalid start on ledge')
  const cause = run.finished ? 'finish' : run.hp === 0 ? 'crash' : 'timeout'
  return { stats, replay: { seed, ...end, cause, x: last.x, y: last.y, start: [x, y],
    courseSha256: digest([course, x, y]), sha256: digest(run) } }
}

function auditTraining(group, emit) {
  const controls = {}
  for (const { arm, sessionSeed, settings, raw, elapsedMs, initialSha256 } of group.runs) {
    const row = { type: 'training', seed: group.seed, arm, sessionSeed, settings, initialSha256,
      elapsedMs, repliesSha256: digest(raw) }
    row.summaries = raw.map((text, i) => {
      const reply = boundary(text, settings, i + 1)
      if (reply.done) {
        const { comparison, validation: v } = reply
        assert.equal(v.seeds.length, 3)
        assert(v.seeds.every(s => Number.isInteger(s) && Math.floor(s / 2 ** 28) === 2))
        assert.equal(new Set(v.seeds).size, 3)
        assert.deepEqual(v.champions.map(c => c.generation), [1, 10])
        statistics(v.initial, settings.population * 3)
        for (const c of v.champions) statistics(c.stats, 3)
        row.validation = v
        const early = assessment(comparison, 'early', settings)
        const latest = assessment(comparison, 'latest', settings)
        assert.equal(early.replay.courseSha256, latest.replay.courseSha256, 'different original replay course or start')
        row.original = { early, latest }
        if (arm === 'evolved') controls.first = early
        if (arm !== 'style') controls[arm] = latest
      }
      return training(reply, settings)
    })
    emit(row)
  }
  if (group.lock.winner === group.seed) controls['random.best'] = controls.first
  return controls
}

function examine(Practice, saved, seed) {
  const settings = config(seed, 16, 'exam')
  const copy = saved.bytes.slice()
  const session = Practice.continueOn(copy, JSON.stringify(settings), seed)
  try {
    const { comparison } = boundary(session.advance(16), settings, 1)
    return assessment(comparison, 'early', settings)
  } finally {
    session.free()
    assert.equal(sha(copy), saved.sha256, 'changed checkpoint')
  }
}

function pool(rows) {
  const sum = key => rows.reduce((total, row) => total + row[key], 0)
  const trials = sum('trials'), finishes = sum('finishes')
  return { trials, finishes, failures: trials - finishes, completion: finishes / trials,
    progress: sum('progress') / rows.length, meanHp: sum('meanHp') / rows.length }
}

// One paired difference per training seed. Keep individual failures visible
// even when completion cannot distinguish the two arms across the cohort.
function differences(results, cohort = false) {
  const pairs = [['random.best', 'first'], ['evolved', 'first'], ['evolved', 'random.best'],
    ['damage', 'evolved'], ['style', 'evolved']]
  return pairs.map(([left, right]) => {
    const a = results[left], b = results[right]
    const extreme = Math.max(a.completion, b.completion) < 0.05 || Math.min(a.completion, b.completion) > 0.95
    return { left, right, completion: cohort && extreme ? null : a.completion - b.completion,
      progress: a.progress - b.progress, meanHp: a.meanHp - b.meanHp }
  })
}

export function run(Practice, { population, seeds, exams, fresh }, emit) {
  const groups = seeds.map((seed, i) => select(Practice, population, seed, fresh[i]))
  const selections = groups.map(g => g.lock)
  emit({ type: 'locked', selections, sha256: digest(selections) })
  const courses = new Map()
  const totals = Object.fromEntries(arms.map(arm => [arm, []]))
  for (const group of groups) {
    const controls = auditTraining(group, emit)
    const results = {}
    for (const arm of arms) {
      const blocks = exams.map(exam => {
        const result = examine(Practice, group.saves[arm], exam)
        const check = exam === group.seed && controls[arm]
        if (check) assert.deepEqual(result, check, 'frozen winner mismatch')
        const { seed, courseSha256 } = result.replay
        if (!courses.has(exam)) courses.set(exam, { seed, courseSha256 })
        assert.deepEqual({ seed, courseSha256 }, courses.get(exam), 'different replay course')
        emit({ type: 'exam', seed: group.seed, arm, exam, originalMatch: check ? true : null, ...result })
        return result.stats
      })
      results[arm] = pool(blocks)
      totals[arm].push(results[arm])
    }
    emit({ type: 'paired', seed: group.seed, results, differences: differences(results) })
  }
  const pooled = Object.fromEntries(arms.map(arm => [arm, pool(totals[arm])]))
  emit({ type: 'complete', pooled, differences: differences(pooled, true) })
}

export function verifyRelease(wasm, glue) {
  assert.equal(sha(wasm), release.wasm, 'wrong Wasm SHA-256')
  assert.equal(sha(glue), release.glue, 'wrong glue SHA-256')
}

if (import.meta.main) {
  assert.equal(process.argv.length, 3, 'expected --smoke or --study')
  const mode = process.argv[2], protocol = plan(mode)
  const read = path => readFileSync(new URL(path, import.meta.url))
  const wasm = read('../../generated/dd_web_bg.wasm'), glue = read('../../generated/dd_web.js')
  verifyRelease(wasm, glue)
  const { Practice, initSync } = await import('data:text/javascript;base64,' + glue.toString('base64'))
  initSync({ module: wasm })
  // Synchronously write the lock before parsing ANY final training reply.
  const emit = row => writeFileSync(1, JSON.stringify(row) + '\n')
  const sources = ['frozen.mjs', 'study.mjs', 'route.mjs'].map(file => [file, sha(read(file))])
  emit({ type: 'protocol', version: '1.0', mode, ...protocol, arms, rules,
    protocolSha256: '71b04c00d51f966431a6d664555cb295ef06e8585861c88a0b90faa331d19dab',
    scriptBase: 'a1746780aa43fb32ff9c23e76fc2843c160b37ad',
    release, sources, node: process.version, counts: { ...counts, training: { ...counts.training,
      trials: protocol.population * 3 }, validationInitial: { ...counts.validationInitial, trials: protocol.population * 3 } } })
  run(Practice, protocol, emit)
}
