import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import { checkProgress, checkSaveRules, checkTraining, screenMs } from './route.mjs'

const budget = { population: 256, generations: 10, visible: 0, preset: 'balanced' }
const studies = [
  { group: 'unseen', styles: ['chamber'], seeds: [1031, 2027, 3041, 4051, 5077, 6089, 7001, 8123] },
  { group: 'training', styles: ['starter', 'chamber'], seeds: [347, 481, 917] },
]
const sha = data => createHash('sha256').update(data).digest('hex')

// The engine never reports a finish count. State how each one is known, so a
// reader can tell a checked trial count from an assumed one.
export const counts = {
  contract: 1,
  finishes: 'inferred as round(completion * trials)',
  training: { trials: budget.population * 3, trialsFrom: 'assumed' },
  validationInitial: { trials: budget.population * 3, trialsFrom: 'reported' },
  validationChampion: { trials: 3, trialsFrom: 'reported' },
  unseen: { trials: 8, trialsFrom: 'reported' },
  limits: [
    'A whole count is necessary, not proof. A ratio over another number of trials can also be whole.',
    'Training replies omit their trial count. It is the reported population times three caves by protocol.',
    'Replies omit the eight test cave seeds. Only the number of test trials is checked.',
  ],
}

// Training averages each pilot's three completion flags before averaging
// across pilots. Only absorb the roundoff of that floating-point mean.
// HP and progress give the inferred count a chance to contradict itself.
function counted(stats, trials, label) {
  const { completion, progress, meanHp } = stats
  if ('trials' in stats) assert.equal(stats.trials, trials, label + ' trials')
  assert(completion >= 0 && completion <= 1 && Number.isFinite(completion))
  assert(progress >= 0 && progress <= 1 && Number.isFinite(progress))
  assert(meanHp >= 0 && meanHp <= 100 && Number.isFinite(meanHp))
  const finishes = Math.round(completion * trials)
  assert(Math.abs(finishes - completion * trials) < 1e-8, label + ' completion does not represent whole trials')
  const health = Math.round(meanHp * trials)
  assert(Math.abs(health - meanHp * trials) < 1e-5, label + ' mean HP does not represent whole trials')
  assert(health >= finishes, label + ' finishes without HP')
  assert(progress >= completion, label + ' finishes without full progress')
  return { ...stats, trials, finishes }
}

// These statistics name their own trial count and divide by it once, so the
// ratio must match exactly. A median exists only if somebody finished.
function reported(stats, trials, limitMs, label) {
  assert.equal(stats?.trials, trials, label + ' trials')
  const result = counted(stats, trials, label)
  const { finishes, medianMs } = result
  assert.equal(stats.completion, finishes / trials, label + ' completion is not finishes / trials')
  if (finishes === 0) assert.equal(medianMs, null, label + ' median without a finish')
  else assert(Number.isFinite(medianMs) && medianMs > 0 && medianMs < limitMs, label + ' finishes without a median in time')
  return result
}

// The engine puts a cave's domain in its seed's top four bits. Dividing
// also rejects negative and oversized numbers, which a shift would wrap.
const domains = { validation: 2, replay: 3 }
function checkSeed(seed, domain, label) {
  assert(Number.isInteger(seed) && Math.floor(seed / 2 ** 28) === domains[domain], `${label} invalid ${domain} seed`)
}

// A replay has a pose every eighth 120 Hz tick and one at its exact end.
// It ends in a finish, a crash or a timeout, and the last pose must agree.
function checkEnding(run, routes, limitMs, label) {
  if (run.deadlineMs !== undefined) {
    assert(run.deadlineMs > 0 && run.deadlineMs <= limitMs)
    limitMs = run.deadlineMs
  }
  const { tape, finished, checkpoint, progress, hp, ms } = run
  const { frames, gate, finish } = tape
  const msAt = tick => Math.round(tick * 1000 / 120)
  const last = Math.round(ms * 120 / 1000)
  assert(ms > 0 && ms <= limitMs && ms === msAt(last), label + ' invalid end time')
  assert(Number.isInteger(hp) && hp >= 0 && hp <= 100, label + ' invalid HP')
  assert.equal(frames.length, Math.ceil(last / 8) + 1, label + ' pose count')
  assert(frames.every((pose, i) => pose?.t === msAt(Math.min(i * 8, last))), label + ' pose times')
  const end = frames.at(-1)
  assert.equal(end.hp, hp, label + ' last pose HP')
  assert(Number.isFinite(end.x) && Number.isFinite(end.y), label + ' last pose position')
  // A single room has one checkpoint, at its gate, and reports only the flag.
  checkProgress(routes ? run : { ...run, checkpointCount: 1, passedCheckpoints: Number(checkpoint),
    tape: { ...tape, checkpoints: [{ x: gate }] } }, label)
  if (finished) assert(hp > 0 && ms < limitMs && progress === 1 && end.x >= finish, label + ' impossible finish')
  else assert(hp === 0 || ms === limitMs, label + ' ends without a finish, crash or timeout')
}

export function measure(Practice, style, seed, routes) {
  const config = { ...budget, style }
  if (routes) config.route = { version: 4, screens: 2, seed }
  const label = `${style} seed=${seed}`
  const limitMs = routes ? screenMs * config.route.screens : 10000
  const session = new Practice(JSON.stringify(config), seed)
  const training = []
  const hash = createHash('sha256')
  try {
    let reply
    for (let generation = 1; generation <= budget.generations; generation++) {
      const start = performance.now()
      const raw = session.advance(budget.population)
      const elapsedMs = performance.now() - start
      hash.update(raw)
      reply = JSON.parse(raw)
      assert.equal(reply.generation, generation)
      assert.equal(reply.population, budget.population)
      assert.equal(reply.evaluated, 0)
      assert.equal(reply.done, generation === budget.generations)
      assert(!('sample' in reply), 'unexpected hidden sample')
      assert.equal('comparison' in reply, reply.done)
      assert.equal('validation' in reply, reply.done)
      if (routes) checkTraining(reply.summary, config, `${label} generation=${generation}`)
      training.push({ generation, elapsedMs,
        ...counted(reply.summary, counts.training.trials, `${label} generation=${generation} training`) })
    }
    const { comparison, validation } = reply
    assert.deepEqual(validation.champions.map(c => c.generation), [1, 10])
    assert(Array.isArray(validation.seeds) && validation.seeds.length === counts.validationChampion.trials,
      label + ' validation caves')
    assert.equal(new Set([...validation.seeds, comparison.seed]).size, validation.seeds.length + 1,
      label + ' repeated validation or replay cave')
    for (const cave of validation.seeds) checkSeed(cave, 'validation', label)
    checkSeed(comparison.seed, 'replay', label)
    reported(validation.initial, counts.validationInitial.trials, limitMs, label + ' initial validation')
    for (const { generation, stats } of validation.champions) {
      reported(stats, counts.validationChampion.trials, limitMs, `${label} champion ${generation} validation`)
    }
    const unseen = {}
    const replay = { seed: comparison.seed }
    for (const key of ['early', 'latest']) {
      unseen[key] = reported(comparison[key + 'Stats'], counts.unseen.trials, limitMs, `${label} ${key} test`)
      const name = `${label} ${key} replay`
      assert(Array.isArray(comparison[key]?.tape?.frames), name + ' missing tape')
      const { tape, ...result } = comparison[key]
      assert.equal(tape.length, routes ? 128 : 96, 'unexpected course length')
      if (routes) {
        assert.equal(tape.checkpoints?.length, config.route.screens - 1, name + ' tape checkpoints')
        assert.equal(result.checkpointCount, config.route.screens - 1, name + ' checkpointCount')
      } else assert(!('passedCheckpoints' in result || 'checkpointCount' in result), name + ' unexpected route counts')
      checkEnding(comparison[key], routes, limitMs, name)
      const { x, y } = tape.frames.at(-1)
      replay[key] = { ...result, x, y }
    }
    // One seed is reported for both replays, so both must show its cave.
    const [early, latest] = [comparison.early, comparison.latest].map(({ tape }) => ({ ...tape, frames: null }))
    assert(isDeepStrictEqual(early, latest), label + ' replays show different caves')
    if (routes) checkSaveRules(session.checkpoint(), true, label)
    return { seed, config, training, unseen, validation, replay, repliesSha256: hash.digest('hex') }
  } finally {
    session.free()
  }
}

function pool(rows) {
  const sum = key => rows.reduce((total, row) => total + row[key], 0)
  const trials = sum('trials'), finishes = sum('finishes')
  const mean = key => rows.reduce((total, row) => total + row[key] * row.trials, 0) / trials
  return { trials, finishes, completion: finishes / trials, progress: mean('progress'), meanHp: mean('meanHp') }
}

export function aggregate(runs) {
  const training = runs[0].training.map(({ generation }, i) => ({
    generation, ...pool(runs.map(run => run.training[i])),
  }))
  const deltas = runs.map(({ unseen }) => unseen.latest.finishes - unseen.early.finishes)
  return { seeds: runs.map(run => run.seed), training,
    unseen: { early: pool(runs.map(run => run.unseen.early)), latest: pool(runs.map(run => run.unseen.latest)),
      finishDeltaRange: [Math.min(...deltas), Math.max(...deltas)] } }
}

export function metadata(group, routes, source) {
  return { type: 'metadata', study: 'practice-study-v1', group, generator: routes ? 4 : 3,
    ...(routes && { motion: 9, rewards: 6 }),
    ...source, budget, trainingCaves: 3, unseenCaves: 8, counts }
}

if (import.meta.main) {
  const { values: { group, routes } } = parseArgs({ options: {
    group: { type: 'string', default: 'all' }, routes: { type: 'boolean', default: false },
  } })
  assert(['all', 'unseen', 'training'].includes(group), '--group expects all, unseen or training')
  const read = name => readFileSync(new URL('../../generated/' + name, import.meta.url))
  const wasm = read('dd_web_bg.wasm'), glue = read('dd_web.js')
  const { Practice, initSync } = await import('data:text/javascript;base64,' + glue.toString('base64'))
  initSync({ module: wasm })
  const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: import.meta.dirname, encoding: 'utf8' })
  const emit = row => console.log(JSON.stringify(row))
  emit(metadata(group, routes, {
    revision: process.env.SOURCE_REVISION || head.stdout?.trim() || null, node: process.version,
    wasmSha256: sha(wasm), glueSha256: sha(glue) }))
  for (const study of studies) {
    if (group !== 'all' && study.group !== group) continue
    for (const style of study.styles) {
      const runs = study.seeds.map(seed => {
        const run = measure(Practice, style, seed, routes)
        emit({ type: 'seed', group: study.group, style, ...run })
        return run
      })
      emit({ type: 'pooled', group: study.group, style, ...aggregate(runs) })
    }
  }
}
