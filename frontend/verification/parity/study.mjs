import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { checkProgress, checkSaveRules, checkTraining } from './route.mjs'

const budget = { population: 256, generations: 10, visible: 0, preset: 'balanced' }
const studies = [
  { group: 'unseen', styles: ['chamber'], seeds: [1031, 2027, 3041, 4051, 5077, 6089, 7001, 8123] },
  { group: 'training', styles: ['starter', 'chamber'], seeds: [347, 481, 917] },
]
const sha = data => createHash('sha256').update(data).digest('hex')

// Training averages each pilot's three completion flags before averaging
// across pilots. Only absorb the roundoff of that floating-point mean.
function counted(stats, trials) {
  const { completion, progress, meanHp } = stats
  assert(completion >= 0 && completion <= 1 && Number.isFinite(completion))
  assert(progress >= 0 && progress <= 1 && Number.isFinite(progress))
  assert(meanHp >= 0 && meanHp <= 100 && Number.isFinite(meanHp))
  const finishes = Math.round(completion * trials)
  assert(Math.abs(finishes - completion * trials) < 1e-8, 'completion does not represent whole trials')
  return { ...stats, trials, finishes }
}

export function measure(Practice, style, seed, routes) {
  const config = { ...budget, style }
  if (routes) config.route = { version: 4, screens: 2, seed }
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
      if (routes) checkTraining(reply.summary, config, `${style} seed=${seed} generation=${generation}`)
      training.push({ generation, elapsedMs, ...counted(reply.summary, budget.population * 3) })
    }
    const { comparison, validation } = reply
    assert.deepEqual(validation.champions.map(c => c.generation), [1, 10])
    assert.equal(validation.initial.trials, budget.population * 3)
    const unseen = {}
    const replay = { seed: comparison.seed }
    for (const key of ['early', 'latest']) {
      const stats = comparison[key + 'Stats']
      assert.equal(stats.trials, 8)
      unseen[key] = counted(stats, 8)
      const { tape, ...result } = comparison[key]
      assert.equal(tape.length, routes ? 128 : 96, 'unexpected course length')
      if (routes) {
        assert.equal(result.checkpointCount, config.route.screens - 1, key + ' checkpointCount')
        checkProgress(comparison[key], key)
      } else assert(!('passedCheckpoints' in result || 'checkpointCount' in result), key + ' unexpected route counts')
      const { x, y } = tape.frames.at(-1)
      replay[key] = { ...result, x, y }
    }
    if (routes) checkSaveRules(session.checkpoint(), true, style + ' seed=' + seed)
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
  emit({ type: 'metadata', study: 'practice-study-v1', group, generator: routes ? 4 : 3,
    ...(routes && { rewards: 3 }),
    revision: process.env.SOURCE_REVISION || head.stdout?.trim() || null, node: process.version,
    wasmSha256: sha(wasm), glueSha256: sha(glue), budget, trainingCaves: 3, unseenCaves: 8 })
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
