import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import { chamberRanges, checkExam, equal, inspect, recordReplays, sameTrace, verifyCheckpoints } from './check.mjs'
import { fly } from './official.mjs'
import { examPilots, play, sameCheckpoint } from './play.mjs'
import { verifyRooms } from './rooms.mjs'
import { verifyRoutes, verifyStarter } from './routes.mjs'
import { verifyTicks } from './ticks.mjs'

const { values } = parseArgs({ options: {
  recovery: { type: 'boolean' }, courses: { type: 'boolean' }, ticks: { type: 'boolean' },
  routes: { type: 'boolean' }, 'route-finish': { type: 'boolean' }, rooms: { type: 'boolean' },
} })
const finishOnly = values['route-finish']
if ((values.routes || values.rooms || finishOnly) && Object.keys(values).length > 1) throw Error('Run each route suite separately')
const playwrightRoot = process.env.PLAYWRIGHT_ROOT || resolve(import.meta.dirname, '../../../arcade-tests')
const require = createRequire(resolve(playwrightRoot, 'package.json'))
const { chromium } = require('playwright')
const read = path => readFileSync(new URL(path, import.meta.url))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const moduleUrl = bytes => 'data:text/javascript;base64,' + bytes.toString('base64')
const wasm = read('../../generated/dd_web_bg.wasm')
const glue = read('../../generated/dd_web.js')
const engine = await import(moduleUrl(glue))
const { Practice, initSync, practiceFixtures } = engine
if (values.ticks) assert(typeof practiceFixtures === 'function', '--ticks requires a build exporting practiceFixtures()')
initSync({ module: wasm })

// A blob module worker can fail before evaluation on an offline about:blank page.
const workerUrl = moduleUrl(Buffer.from(`
  import * as engine from '${moduleUrl(glue)}'
  import { fly } from '${moduleUrl(read('./official.mjs'))}'
  import { play } from '${moduleUrl(read('./play.mjs'))}'
  self.onmessage = ({ data: { binary, runs, options, ticks, flights, preview } }) => {
    try {
      engine.initSync({ module: Uint8Array.from(atob(binary), c => c.charCodeAt(0)) })
      if (preview) self.postMessage({ raw: engine.previewRooms(...preview) })
      else if (flights) self.postMessage({ flown: fly(engine, flights) })
      else self.postMessage(ticks ? { raw: engine.practiceFixtures() } : play(engine.Practice, runs, options))
    } catch (error) {
      self.postMessage({ error: String(error) })
    }
  }
`))

async function inWorker({ url, label, ...job }) {
  const worker = new Worker(url, { type: 'module' })
  let timer
  try {
    return await new Promise((resolve, reject) => {
      const fail = reason => reject(Error(`${label}: ${reason}`))
      timer = setTimeout(() => fail('Worker timeout'), 120000)
      worker.onerror = event => fail(event.message || 'Module worker failed to load or execute')
      worker.onmessageerror = () => fail('Unreadable worker reply')
      worker.onmessage = ({ data }) => 'error' in data ? fail(data.error) : resolve(data)
      worker.postMessage(job)
    })
  } finally {
    clearTimeout(timer)
    worker.terminate()
  }
}

const population = 16
const basics = [
  { seed: 731, generations: 10, style: 'chamber' },
  { seed: 1987, generations: 4, style: 'gentle' },
]
const marked = { seed: 4729, generations: 4, style: 'custom', sections: [
  { shape: 'chimney', difficulty: 'easy', hazard: 'ice' },
  { shape: 'drop', difficulty: 'medium', hazard: 'magma' },
  { shape: 'straight', difficulty: 'hard', hazard: 'thorns' },
  { shape: 'rise', difficulty: 'easy' },
  { shape: 'dip', difficulty: 'easy', hazard: 'none' },
] }
const courses = [
  { seed: 731, generations: 4, style: 'custom', sections: [
    { shape: 'rise', difficulty: 'easy' }, { shape: 'dip', difficulty: 'hard' },
  ] },
  { seed: 731, generations: 4, style: 'random' },
  marked,
  { seed: 731, generations: 4, style: 'starter' },
  { seed: 731, generations: 4, style: 'breeze' },
]

function plan({ seed, ...settings }, batch, counts) {
  const visible = Array.from({ length: settings.generations }, (_, i) => counts[i % counts.length])
  const config = { population, preset: 'balanced', ...settings, visible: visible[0] }
  return { seed, config, batch, visible }
}

async function matrix(compare, fixture, examples) {
  const schedules = [
    [16, [population]], [8, [0]], [1, [1]], [8, [12]], [5, [12, 0, 1, population]], [8, [12]],
  ]
  let full, repeat
  for (const [batch, visibility] of schedules) {
    const run = plan(fixture, batch, visibility)
    const label = `${fixture.style} seed=${run.seed} batch=${batch} visible=${visibility}`
    const { traces: [trace] } = await compare(label, [run])
    if (batch === 8 && visibility[0] === 12) {
      if (repeat) sameTrace(repeat, trace, label + ' repeat')
      repeat = trace
    }
    const result = inspect(trace, run, { reference: full })
    full ??= result
  }
  const { earlyStats, latestStats, seed, early } = full.results.at(-1).comparison
  const { frames, ...geometry } = early.tape
  recordReplays(examples, fixture, full.results)
  const distances = [geometry.finish - frames[0].x, ...full.samples.map(s => s.finish - s.tracks[0][0][1])]
  if (fixture.style === 'starter' || fixture.style === 'breeze') {
    const layouts = [geometry, ...full.samples].map(({ roof, floor }) => JSON.stringify([roof, floor]))
    assert.equal(new Set(layouts).size, layouts.length, fixture.style + ' repeated a wall layout')
  }
  return { ...fixture, schedules, replaySeed: seed, earlyStats, latestStats,
    windowCentreRanges: fixture.style === 'chamber' ? chamberRanges(full.samples) : undefined,
    distanceRange: [Math.min(...distances), Math.max(...distances)],
    replayCourseSha256: sha(JSON.stringify(geometry)),
    outcomesSha256: sha(JSON.stringify(full.results)) }
}

// The exam crowns the same pilot whether pilots are shown or hidden, and after a restore.
async function exams(compare, fixtures) {
  const results = []
  for (const fixture of fixtures) {
    const label = `exam ${fixture.style} seed=${fixture.seed}`
    const runs = [0, 12].map(count => plan({ ...fixture, generations: 10 }, 5, [count]))
    const whole = await compare(label, runs, { exam: true, compareSaves: true })
    const restored = await compare(label + ' restored', runs.slice(0, 1), { checkpointAt: 5, exam: true, compareSaves: true })
    sameCheckpoint(whole.checkpoints[0], restored.checkpoints.at(-1), label + ' restored')
    const [hidden, shown, resumed] = [...whole.traces, ...restored.traces].map(trace => trace.slice(-examPilots))
    sameTrace(hidden, shown, label + ' shown')
    sameTrace(hidden, resumed, label + ' restored')
    results.push({ style: fixture.style, seed: fixture.seed, ...checkExam(hidden, runs[0], label) })
  }
  assert(results.some(result => result.newChampion), 'No exam changed the champion')
  return results
}

async function recovery(compare, examples) {
  const save = 5
  const fixtures = [...basics, marked]
  const runs = fixtures.map(fixture => ({
    ...plan({ ...fixture, generations: 10 }, 5, [12]),
    child: plan({ ...fixture, generations: 4, preset: 'speed', weights: { time: 2, progress: 1.5 } }, 8, [1]),
  }))
  const controls = [], finalBytes = []
  const visible = [0, 1, 12]
  for (const [i, run] of runs.entries()) {
    const solo = (await compare('solo ' + run.seed, [run])).traces[0]
    controls.push(solo)
    const reference = inspect(solo, run)
    if (run.config.style === 'chamber') chamberRanges(reference.samples)
    recordReplays(examples, fixtures[i], reference.results)
    const plans = visible.map(count => plan({ ...fixtures[i], generations: 10 }, run.batch, [count]))
    const { traces, sizes } = await compare('visibility ' + run.seed, plans, { compareSaves: true })
    sameTrace(solo, traces[2], 'repeat ' + run.seed)
    plans.forEach((plan, index) => inspect(traces[index], plan, { reference }))
    equal(visible.map(() => sizes[0]), sizes, 'final checkpoint sizes')
    finalBytes.push(sizes[0])
  }
  const { traces, sizes, children } = await compare('interleaved recovery', runs, { checkpointAt: save })
  const parents = runs.map((run, i) => {
    sameTrace(controls[i], traces[i], 'resume ' + run.seed)
    return inspect(traces[i], run).results[save - 1].comparison
  })
  assert.equal(new Set(parents.map(p => p.seed)).size, runs.length, 'indistinguishable replay seeds')
  runs.forEach(({ child }, i) => {
    assert(!parents.slice(0, i).some(p => isDeepStrictEqual(p.latest, parents[i].latest)),
      'indistinguishable controls')
    const { results } = inspect(children[i], child, { inherited: parents[i] })
    assert(results.slice(1).some(r => !isDeepStrictEqual(r.comparison.latest, results[0].comparison.latest)),
      'no observed champion change in branch ' + child.seed)
  })
  return { save, sizes, seeds: runs.map(run => run.seed), childGenerations: 4, visible, finalBytes, exams: await exams(compare, fixtures) }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined })
try {
  const page = await browser.newPage({ offline: true })
  const workerJob = { url: workerUrl, binary: wasm.toString('base64') }
  const digest = createHash('sha256')
  const checkpointDigest = createHash('sha256')
  let replies = 0
  async function compare(label, runs, options) {
    const node = play(Practice, runs, options)
    const worker = await page.evaluate(inWorker, { ...workerJob, label, runs, options })
    const count = (options?.checkpointAt ? runs.length : 0) + (options?.compareSaves ? runs.length : 0)
    const sizes = verifyCheckpoints(node.checkpoints, worker.checkpoints, count, label, checkpointDigest)
    for (const key of ['traces', 'children']) {
      assert.equal(node[key].length, worker[key].length)
      node[key].forEach((trace, i) => {
        sameTrace(trace, worker[key][i], `${label} ${key}[${i}]`)
        digest.update(JSON.stringify(trace))
        replies += trace.length
      })
    }
    return { ...node, sizes }
  }
  // Official flights have a digest of their own, so the one for practice stays comparable.
  const flightDigest = createHash('sha256')
  async function official(label, flights) {
    const node = fly(engine, flights)
    const worker = await page.evaluate(inWorker, { ...workerJob, label, flights })
    const parts = flown => flown.map(({ brain, recording, ...rest }) =>
      JSON.stringify({ ...rest, brain: brain && sha(brain), recording: recording && sha(recording) }))
    assert.deepEqual(parts(worker.flown), parts(node), label + ' differs in Chromium')
    parts(node).forEach(part => flightDigest.update(part))
    return node
  }

  const revision = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: import.meta.dirname, encoding: 'utf8' })
  const examples = { cleanFinish: null, hpLoss: null, timeout: null }
  const receipt = {
    fixture: 'practice-parity-v4', revision: process.env.SOURCE_REVISION || revision.stdout?.trim() || null,
    node: process.version, playwright: require('playwright/package.json').version,
    chromium: browser.version(), wasmSha256: sha(wasm), glueSha256: sha(glue), population, cases: [],
  }
  if (finishOnly) {
    receipt.fixture = 'practice-route-finish-v3'
    const { receipt: starter } = await verifyStarter(compare, plan, examples, { requireClean: true })
    receipt.cases.push(starter)
  } else if (values.routes) {
    receipt.fixture = 'practice-routes-v4'
    const { cases, ...routes } = await verifyRoutes(compare, plan, examples)
    receipt.cases = cases
    receipt.routes = { ...routes, checkpointsSha256: checkpointDigest.digest('hex') }
  } else if (values.rooms) {
    receipt.fixture = 'practice-rooms-v2'
    async function example(route, seed) {
      const preview = [JSON.stringify(route), seed]
      const node = engine.previewRooms(...preview)
      const worker = await page.evaluate(inWorker, { ...workerJob, label: 'custom preview', preview })
      sameTrace([node], [worker.raw], 'custom preview')
      return JSON.parse(node)
    }
    const { cases, ...rooms } = await verifyRooms(compare, plan, official, example)
    receipt.cases = cases
    receipt.rooms = { ...rooms, checkpointsSha256: checkpointDigest.digest('hex'), flightsSha256: flightDigest.digest('hex') }
  } else if (!values.recovery && !values.courses) {
    for (const fixture of basics) receipt.cases.push(await matrix(compare, fixture, examples))
  }
  if (values.courses) {
    for (const fixture of courses) receipt.cases.push(await matrix(compare, fixture, examples))
    const [custom, random, , starter, breeze] = receipt.cases
    assert.equal(custom.replaySeed, random.replaySeed)
    assert.notEqual(custom.replayCourseSha256, random.replayCourseSha256, 'same course for both styles')
    assert.equal(starter.replaySeed, breeze.replaySeed)
    assert(starter.distanceRange[1] < breeze.distanceRange[0], 'First flight must be shorter than Wide bend')
  }
  if (values.recovery) {
    receipt.recovery = await recovery(compare, examples)
    receipt.recovery.checkpointsSha256 = checkpointDigest.digest('hex')
  }
  if (values.ticks) {
    const node = practiceFixtures()
    const worker = await page.evaluate(inWorker, { ...workerJob, label: 'practiceFixtures', ticks: true })
    receipt.tickFixtures = verifyTicks(node, worker.raw)
  }
  receipt.replayEvidence = { examples, missing: Object.keys(examples).filter(key => !examples[key]) }
  console.log(JSON.stringify({ ...receipt, replies, repliesSha256: digest.digest('hex'), ok: true }))
} finally {
  await browser.close()
}
