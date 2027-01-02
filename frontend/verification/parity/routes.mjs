import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { equal, inspect, recordReplays, sameTrace } from './check.mjs'
import { sameCheckpoint } from './play.mjs'
import { checkBatch, checkSaveRules, current } from './route.mjs'

const visible = [16, 5, 1, 0]
const route = screens => ({ version: 4, seed: 4729, screens })
const chamber = { style: 'chamber', route: route(2) }
// Sixteen untrained pilots rarely finish cleanly. After 731, the seed of the
// other plans, this is the first one that includes a clean finish.
const starter = { style: 'starter', route: route(2), seed: 732, generations: 1 }
const random = { style: 'random', route: route(3) }
const custom = { style: 'custom', route: { ...route(6), picks: [4, 2, 0, 3, 1, 2] },
  sections: [
    { shape: 'chimney', difficulty: 'easy', hazard: 'ice' },
    { shape: 'drop', difficulty: 'medium', hazard: 'magma' },
    { shape: 'straight', difficulty: 'hard', hazard: 'thorns' },
    { shape: 'rise', difficulty: 'easy' },
    { shape: 'dip', difficulty: 'hard', hazard: 'none' },
    { shape: 'arch', difficulty: 'medium', hazard: 'ice' },
  ] }

const layout = ({ floor, roof }) => JSON.stringify([floor, roof])
const minGap = ({ floor, roof }) => Math.min(...floor.map(([, y], i) => roof[i][1] - y))

async function checkResume(compare, label, run, control) {
  const resumed = await compare(label + ' resume', [run], { checkpointAt: 1, compareSaves: true })
  sameTrace(control.traces[0], resumed.traces[0], label + ' resume')
  sameCheckpoint(control.checkpoints[0], resumed.checkpoints[1], label + ' resumed final')
  const check = (bytes, generation) => {
    const child = run.parent && { preset: run.config.preset, weights: run.config.weights, generation }
    checkSaveRules(bytes, true, label, child)
  }
  for (const bytes of control.checkpoints) check(bytes, run.config.generations)
  check(resumed.checkpoints[0], 1)
  check(resumed.checkpoints[1], run.config.generations)
  return resumed.sizes
}

async function matrix(compare, plan, config, examples) {
  const fixture = { seed: 731, generations: 2, ...config }
  const label = `route ${config.style} screens=${config.route.screens}`
  const runs = visible.map(count => plan(fixture, 8, [count]))
  const control = await compare(label, runs, { compareSaves: true })
  const reference = inspect(control.traces[0], runs[0])
  let sparsePilots
  for (let i = 1; i < runs.length; i++) {
    const { samples } = inspect(control.traces[i], runs[i], { reference })
    if (visible[i] === 5) sparsePilots = samples.map(sample => sample.pilots)
  }
  const saveBytes = await checkResume(compare, label, runs[0], control)

  const { samples, results } = reference
  const replay = results[0].comparison.early.tape
  const layouts = [...samples, replay].map(layout)
  assert.equal(new Set(layouts).size, layouts.length, label + ' repeated layout')
  samples.forEach((sample, i) => checkBatch(sample, results[i].summary, label + ' generation ' + (i + 1)))
  recordReplays(examples, fixture, results)
  const receipt = { ...fixture, length: replay.length, timeLimitMs: replay.timeLimitMs,
    minGap: minGap(samples[0]), sparsePilots, checkpointXs: replay.checkpoints.map(c => c.x),
    saveBytes, progress: results.map(r => r.summary.progress) }
  return { layouts, sample: samples[0], finalSave: control.checkpoints[0], receipt }
}

// Both runtimes start from the same byte-checked chamber ranks. Recreate
// the child twice, with a restore between generations only in the second run.
export async function verifyContinuation(compare, plan, parent) {
  assert(parent instanceof Uint8Array && parent.length > 0, 'Missing chamber save for continuation')
  const fixture = { ...starter, seed: 1987, generations: 2, preset: 'precision',
    weights: { checkpoint: -1.5, time: -2, damage: 0.5 } }
  const run = { ...plan(fixture, 8, [5]), parent }
  const label = 'chamber to starter with signed rewards'
  const control = await compare(label, [run], { compareSaves: true })
  const { results } = inspect(control.traces[0], run, { changedCourse: true })
  // The checkpoint term may vanish. Every trial takes time, so reversing
  // this penalty must produce a positive contribution in both generations.
  const timeRewards = results.map(result => result.summary.terms.time)
  assert(timeRewards.every(value => value > 0), label + ' lost signed time reward')
  const sizes = await checkResume(compare, label, run, control)
  return { ...fixture, parentStyle: chamber.style, checkpointAt: 1, batch: run.batch, visible: run.config.visible, timeRewards,
    saveBytes: [...control.sizes, ...sizes] }
}

async function checkPicks(compare, plan, first) {
  // Rotate each pick through the other four options with the seeds, shapes,
  // difficulties and hazards held fixed. Compare each screen separately.
  const runs = [0, 1, 2, 3, 4].map(shift => {
    const picks = custom.route.picks.map(pick => (pick + shift) % 5)
    return plan({ ...custom, route: { ...custom.route, picks }, seed: 731, generations: 1 }, 16, [1])
  })
  const { traces } = await compare('six-screen picks', runs)
  const rooms = runs.map((run, i) => inspect(traces[i], run).samples[0])
  assert(layout(first) === layout(rooms[0]), 'custom layout changed with the generation budget')
  for (let i = 0; i < custom.route.screens; i++) {
    const inside = ([x]) => i * 64 < x && x < (i + 1) * 64
    const shapes = rooms.map(({ floor, roof }) => layout({ floor: floor.filter(inside), roof: roof.filter(inside) }))
    assert.equal(new Set(shapes).size, 5, `screen ${i + 1} needs five distinct options`)
  }
}

// Two independent old plans continue on exactly the same new route. A fresh
// restart would give both children the same early replay and statistics.
async function continueLegacy(compare, plan) {
  const seeds = [731, 1987]
  const child = plan({ ...custom, seed: 731, generations: 2 }, 16, [1])
  const runs = seeds.map(seed => ({
    ...plan({ style: 'chamber', seed, generations: 1 }, 16, [1]), child,
  }))
  const { traces, children, checkpoints } = await compare('legacy to six screens', runs, { checkpointAt: 1 })
  const earlyRuns = runs.map((run, i) => {
    checkSaveRules(checkpoints[i], false, 'legacy parent ' + run.seed)
    inspect(traces[i], run)
    // The old replay used a different course. Freeze the first assessment
    // on this course for the next generation instead.
    const { results } = inspect(children[i], child, { changedCourse: true })
    return results[0].comparison.early
  })
  const [{ frames: a, ...left }, { frames: b, ...right }] = earlyRuns.map(run => run.tape)
  equal(left, right, 'continued route geometry')
  assert(!isDeepStrictEqual(a, b), 'different legacy populations produced identical early replays')
  return seeds
}

// Inspect only the fixed starter plan. Its single gate is full height.
// Tracks expose poses, not the replay's checkpoint or finish flags.
export function starterFinish(sample, comparison, { requireClean = false } = {}) {
  const { latest, seed } = comparison
  const candidates = []
  if (latest.finished) {
    const { x, y } = latest.tape.frames.at(-1)
    candidates.push({ source: 'replay', replaySeed: seed, x, y, ms: latest.ms, hp: latest.hp,
      passedCheckpoints: latest.passedCheckpoints, checkpointCount: latest.checkpointCount })
  }
  for (const [i, track] of sample.tracks.entries()) {
    const [ms, x, y, , hp] = track.at(-1)
    if (ms >= (sample.trackDeadlinesMs?.[i] ?? sample.timeLimitMs) || hp <= 0 || x < sample.finish) continue
    const afterGate = track.find(p => p[1] >= sample.gate && p[1] < sample.finish)
    assert(afterGate && afterGate[0] < ms, 'starter finish lacks a recorded pose between gate and exit')
    candidates.push({ source: 'training', slot: sample.pilots[i].slot, afterGateMs: afterGate[0], x, y, ms, hp })
  }
  const result = candidates.find(c => c.hp === 100) ?? candidates[0]
  if (requireClean) assert(result?.hp === 100, 'No 100 HP finish on the fixed starter plan')
  return result ? { ...result, clean: result.hp === 100 } : null
}

export async function verifyStarter(compare, plan, examples, options) {
  const run = plan(starter, 16, [16])
  const { traces } = await compare('two-screen starter', [run])
  const { samples, results } = inspect(traces[0], run)
  checkBatch(samples[0], results[0].summary, 'starter')
  recordReplays(examples, starter, results)
  const finish = starterFinish(samples[0], results[0].comparison, options)
  return { sample: samples[0], receipt: { ...starter, finish } }
}

// The same initial pilots meet the same cave in every body. Pause the visible
// run at a generation boundary and compare its save to the uninterrupted one.
async function verifyBodies(compare, plan) {
  const receipts = [], paths = new Set(), layouts = new Set()
  for (const chassis of ['pip', 'scout', 'racer', 'acrobat']) {
    const config = { ...chamber, seed: 731, generations: 2, chassis }
    const label = 'body ' + chassis
    const runs = [1, 0].map(count => plan(config, 8, [count]))
    const control = await compare(label, runs, { compareSaves: true })
    const reference = inspect(control.traces[0], runs[0])
    inspect(control.traces[1], runs[1], { reference })
    const resumed = await compare(label + ' resume', runs.slice(0, 1), { checkpointAt: 1, compareSaves: true })
    sameTrace(control.traces[0], resumed.traces[0], label)
    sameCheckpoint(control.checkpoints[0], resumed.checkpoints[1], label)
    const rules = chassis === 'pip' ? current : { ...current, motion: 10, chassis }
    for (const bytes of resumed.checkpoints) checkSaveRules(bytes, true, label, undefined, rules)
    layouts.add(layout(reference.samples[0]))
    paths.add(JSON.stringify(reference.samples[0].tracks[0]))
    receipts.push({ chassis, motion: rules.motion, saveBytes: resumed.sizes })
  }
  assert.equal(layouts.size, 1, 'a body changed the cave')
  assert.equal(paths.size, receipts.length, 'two bodies had the same flight')
  return receipts
}

export async function verifyRoutes(compare, plan, examples) {
  const cases = []
  let chamberSave
  for (const config of [chamber, random, custom]) {
    const { layouts, sample, receipt, finalSave } = await matrix(compare, plan, config, examples)
    cases.push(receipt)
    if (config === chamber) chamberSave = finalSave
    if (config === custom) await checkPicks(compare, plan, sample)
    const variant = { ...config.route, seed: 4730 }
    const run = plan({ ...config, seed: 731, generations: 2, route: variant }, 8, [1])
    const { traces } = await compare('change route seed ' + config.style, [run])
    const { samples, results } = inspect(traces[0], run)
    assert(layout(samples[0]) !== layouts[0], config.style + ' route seed ignored in training')
    assert(layout(results[0].comparison.early.tape) !== layouts.at(-1), config.style + ' route seed ignored in replay')
  }
  const probe = await verifyStarter(compare, plan, examples)
  const styles = ['breeze', 'gentle']
  const runs = styles.map(style => plan({ style, route: route(2), seed: 731, generations: 1 }, 16, [1]))
  const { traces } = await compare('two-screen styles', runs)
  const rooms = [probe.sample, ...runs.map((run, i) => inspect(traces[i], run).samples[0])]
  assert.equal(new Set(rooms.map(layout)).size, rooms.length, 'repeated introductory route')
  const starterGap = minGap(rooms[0])
  assert(cases.find(c => c.style === 'custom').minGap < starterGap, 'hard custom route no narrower than starter')
  const legacySeeds = await continueLegacy(compare, plan)
  const continuation = await verifyContinuation(compare, plan, chamberSave)
  const bodies = await verifyBodies(compare, plan)
  return { generator: 4, motion: 9, rewards: 6, visible, cases, bodies, variantSeed: 4730,
    styles: ['starter', ...styles], starter: probe.receipt, starterGap, legacySeeds, continuation }
}
