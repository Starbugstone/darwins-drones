import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import {
  checkChoices, checkLength, checkPlan, checkRecordings, chooseLength, customChoices,
  observeRoutes, planSeed, repeatSeed, selectedLength, undoReroll,
} from './routes.mjs'

const [file, out, flag, ...extra] = process.argv.slice(2)
const { PLAYWRIGHT_ROOT, CHROME_BIN, BUILD_REVISION } = process.env
const scenarios = ['desktop', 'mobile', 'fallback']
const only = flag?.match(/^--only=(desktop|mobile|fallback|memory)$/)?.[1]
assert(isAbsolute(file ?? '') && /\.html?$/i.test(file) && isAbsolute(out ?? '') &&
  !extra.length && (flag === undefined || flag === '--memory' || only),
  'Usage: node journey.mjs /absolute/index.html /absolute/new-directory [--memory | --only=desktop|mobile|fallback|memory]')
assert(isAbsolute(PLAYWRIGHT_ROOT ?? ''), 'Set PLAYWRIGHT_ROOT to the directory containing node_modules')
const require = createRequire(import.meta.url)
const pkg = join(PLAYWRIGHT_ROOT, 'node_modules/playwright')
const { chromium } = require(pkg)
const url = pathToFileURL(file).href
const digest = data => createHash('sha256').update(data).digest('hex')
const report = {
  argv: process.argv, env: { PLAYWRIGHT_ROOT, CHROME_BIN, BUILD_REVISION },
  checkout: spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: new URL('.', import.meta.url), encoding: 'utf8',
  }).stdout?.trim() || null,
  htmlSha256: digest(await readFile(file)), scriptSha256: digest(await readFile(new URL(import.meta.url))),
  routesSha256: digest(await readFile(new URL('./routes.mjs', import.meta.url))),
  node: process.version, playwright: require(join(pkg, 'package.json')).version, runs: [], errors: [],
}
await mkdir(out)

const action = page => page.getByTestId('training-action')
const timeline = page => page.locator('.timeline input[type=range]')
const visible = page => page.locator('#visible-count')
const population = page => page.getByRole('spinbutton', { name: /Pilots per generation|Pilotes par génération/ })
const generations = page => page.getByRole('spinbutton', { name: /Generations|Générations/ })
const rows = page => page.locator('.history tbody tr')
const button = (page, name) => page.getByRole('button', { name, exact: true })
const radio = (page, name) => page.getByRole('radio', { name, exact: true })
const bot = (page, part) => page.getByTestId('bot-' + part)
const saved = page => page.locator('[data-testid=bot-status][data-state=saved]').waitFor()
const stageImage = page => page.locator('.scene').getByRole('img')
const course = page => page.locator('.setup .options input[name$="-style"]:checked').inputValue()
const elapsed = start => Math.round(performance.now() - start)
const nextLabel = fr => fr ? 'Niveau suivant' : 'Next level'
const resumeLabel = fr => fr ? 'Reprendre ce niveau' : 'Resume this level'
const trainingLabel = (fr, seed) => fr ? `Graine ${seed} (entraînement)` : `Seed ${seed} (training)`

function savedSeed(origin, fr) {
  const label = origin.split(' · ').at(-1)
  const seed = Number(label.match(/\d+/)?.[0])
  assert(Number.isInteger(seed) && seed > 0, origin)
  assert.equal(label, trainingLabel(fr, seed))
  return seed
}

async function selectedBot(page) {
  const select = bot(page, 'select')
  const id = await select.inputValue()
  assert(id)
  const [suffix, name] = (await select.locator('option:checked').textContent()).trim().split(' · ')
  assert.equal(suffix, '#' + id.slice(-6))
  assert(name)
  return { id, name }
}

async function setBudget(page, pilots, rounds) {
  await population(page).fill(String(pilots))
  await generations(page).fill(String(rounds))
  await generations(page).press('Tab')
}

async function start(page, run, pilots, rounds, { resume = false, screens = 2 } = {}) {
  if (!resume) await setBudget(page, pilots, rounds)
  const trigger = resume ? bot(page, 'resume') : action(page)
  await trigger.waitFor()
  assert(await trigger.isEnabled())
  const prior = Number(await bot(page, 'total').locator('b').textContent())
  const mode = resume ? 'resume' : prior ? 'continue' : 'new'
  const label = resume ? resumeLabel(run.fr) : prior ? nextLabel(run.fr) : run.fr ? 'Démarrer' : 'Start training'
  assert(await trigger.and(button(page, label)).isVisible(), 'Expected ' + label)
  const previous = prior ? savedSeed(await bot(page, 'origin').innerText(), run.fr) : null
  const fromGeneration = resume ? await rows(page).count() : 0
  const started = performance.now()
  const [worker] = await Promise.all([page.waitForEvent('worker'), trigger.press('Enter')])
  const protocol = new URL(worker.url()).protocol
  assert(['blob:', 'data:'].includes(protocol), 'Expected the embedded training worker')
  const job = { pilots, rounds, prior, mode, resume, fromGeneration, protocol, launchedMs: elapsed(started) }
  run.jobs.push(job)
  worker.once('close', () => { job.closedMs = elapsed(started) })
  job.style = await course(page)
  const observed = await page.evaluate(() => {
    const { plan, mode, population, trainingSeed, fromGeneration } = window.journeyRoute
    return { plan, mode, population, trainingSeed, fromGeneration }
  })
  assert.equal(observed.mode, mode)
  assert.equal(observed.population, pilots)
  assert.equal(observed.fromGeneration, fromGeneration)
  job.trainingSeed = observed.trainingSeed
  assert(Number.isInteger(job.trainingSeed) && job.trainingSeed > 0)
  if (resume) assert.equal(job.trainingSeed, previous, 'Resume changed the training seed')
  if (mode === 'continue') assert.notEqual(job.trainingSeed, previous, 'Next level reused the previous level')
  job.plan = observed.plan
  checkPlan(job.plan, job.style, screens)
  assert.equal(await planSeed(page), job.plan.route.seed)
  assert.equal(await selectedLength(page), screens)
  return { worker, job }
}

// Seeds have separate roles. Their values can coincide by chance.
async function trainingReport(page, fr, job) {
  const completed = await rows(page).count()
  const line = (fr ? 'générations terminées' : 'generations complete') + ' · ' + trainingLabel(fr, job.trainingSeed)
  const report = page.locator('.run-controls .report')
  assert.equal((await report.locator('p').innerText()).split('\n')[0], completed + '/' + job.rounds + ' ' + line)
  job.result = await report.innerText()
}

// Keep the timeout on stalled progress, not the combined duration of a long level.
async function completedRows(page, target) {
  const history = rows(page)
  for (let n = await history.count(); n < target; n++) {
    await history.nth(n).waitFor({ state: 'attached' })
  }
}

async function finished(page, run, job) {
  await completedRows(page, job.rounds)
  await page.getByRole('heading', { name: run.fr ? 'Entraînement terminé' : 'Training complete', exact: true }).waitFor()
  await trainingReport(page, run.fr, job)
  assert.equal(await rows(page).count(), job.rounds)
  assert.equal(await population(page).inputValue(), String(job.pilots))
  assert.equal(await generations(page).inputValue(), String(job.rounds))
  assert(await population(page).isEnabled())
  job.recordings = checkRecordings(await page.evaluate(() => window.journeyRoute), await visible(page).inputValue() !== '0')
}

async function finishTrial(page, run, pilots, rounds, options) {
  const { job } = await start(page, run, pilots, rounds, options)
  await finished(page, run, job)
  await saved(page)
  return job
}

async function stoppedChoices(page, fr) {
  assert(await action(page).and(button(page, nextLabel(fr))).isVisible())
  assert(await bot(page, 'resume').and(button(page, resumeLabel(fr))).isVisible())
  const prompt = fr
    ? 'Un nouveau niveau remplacera la sauvegarde après une génération. Vous pouvez aussi reprendre ce niveau dans Mémoire du bot.'
    : 'A new level replaces this save after one generation. You can also resume it in Bot memory.'
  assert((await page.locator('.run-controls .report p').innerText()).endsWith(prompt))
}

async function stopTrial(page, run, worker, job) {
  const controls = page.locator('.run-controls')
  await Promise.all([worker.waitForEvent('close'), button(controls, run.fr ? 'Arrêter' : 'Stop').click()])
  await controls.getByRole('heading', { name: run.fr ? 'Entraînement arrêté' : 'Training stopped', exact: true }).waitFor()
  assert(await action(page).evaluate(el => el === document.activeElement))
  assert(await population(page).isEnabled())
  const state = await checkpoint(page, run.fr)
  assert.equal(state.trainingSeed, job.trainingSeed)
  assert.equal(state.inherited, job.prior - job.fromGeneration)
  await trainingReport(page, run.fr, job)
  await stoppedChoices(page, run.fr)
  return state
}

async function pause(page, run) {
  await action(page).press('Space')
  await action(page).and(button(page, run.fr ? 'Reprendre' : 'Resume')).waitFor()
  assert.equal(await bot(page, 'resume').count(), 0, 'A paused worker is still active')
  const progress = page.getByRole('progressbar')
  const paused = await progress.evaluate(p => p.value)
  const position = await timeline(page).count() ? await timeline(page).inputValue() : null
  await delay(300) // Longer than the UI's 100 ms progress throttle.
  assert.equal(await progress.evaluate(p => p.value), paused)
  if (position !== null) {
    assert.equal(await timeline(page).inputValue(), position)
    assert(await page.locator('.timeline button').isDisabled())
  }
  return { paused, positionMs: position === null ? null : Number(position) }
}

async function shot(target, run, name, options = {}) {
  const image = run.id + '-' + name + '.png'
  const png = await target.screenshot(options)
  if (options.clip) {
    // The PNG header must describe exactly the requested stage, not the page.
    assert.equal(png.readUInt32BE(16), options.clip.width, image + ' width')
    assert.equal(png.readUInt32BE(20), options.clip.height, image + ' height')
  }
  await writeFile(join(out, image), png)
  run.shots[image] = digest(png)
  return run.shots[image]
}

// Observe successful context creation without asking the app's canvas for a new context.
function observeRenderer() {
  const contexts = new WeakMap()
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (...args) {
    const result = getContext.apply(this, args)
    if (result) contexts.set(this, { type: args[0], context: result })
    return result
  }
  window.journeyContext = canvas => {
    const observed = contexts.get(canvas)
    return {
      type: observed?.type, lost: observed?.context.isContextLost?.(),
      bitmapX: observed?.context.getTransform?.().e,
    }
  }
}

// Use the two paint frames needed by the renderer to check layout as well.
// A viewport clip avoids a second scroll and stability wait during playback.
async function sceneClip(page) {
  const stage = page.locator('.scene')
  await stage.waitFor()
  await stage.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }))
  const bounds = await page.waitForFunction(async () => {
    await document.fonts.ready
    const el = document.querySelector('.scene')
    if (!el) return false
    const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve(el.getBoundingClientRect())))
    const first = await frame()
    const next = await frame()
    if (!el.isConnected || !next.width || !next.height ||
        ['x', 'y', 'width', 'height'].some(key => first[key] !== next[key])) return false
    const x = Math.floor(next.left), y = Math.floor(next.top)
    return { x, y, width: Math.ceil(next.right) - x, height: Math.ceil(next.bottom) - y }
  })
  const clip = await bounds.jsonValue()
  await bounds.dispose()
  const viewport = page.viewportSize()
  assert(clip.x >= 0 && clip.y >= 0 && clip.x + clip.width <= viewport.width &&
    clip.y + clip.height <= viewport.height, 'Scene would be clipped by the viewport')
  return clip
}

// The wall bitmap holds two sections, refilling in half-screen steps. A CSS
// translation alone loses the distance already shifted out of the bitmap.
function framing(frame, fr, screens, view) {
  const { description, canvases } = frame
  assert(description.includes((fr ? 'Parcours de ' : 'Course of ') + screens + ' sections.'))
  const gates = screens === 2 ? (fr ? 'point de contrôle 01' : 'checkpoint 01')
    : (screens - 1) + (fr ? ' points de contrôle lumineux dans l’ordre' : ' illuminated checkpoints in order')
  assert(description.includes(gates), description)
  const wall = canvases[1]
  assert.equal(wall.type, '2d')
  if (view === 'full') {
    assert(description.endsWith(fr ? 'Vue d’ensemble fixe.' : 'Fixed full view.'))
    assert.equal(wall.scale, 1, 'Full course still uses a scrolling strip')
    assert.equal(wall.left, 0)
    assert.equal(wall.bitmapX, 0)
  } else if (view === 'follow') {
    assert.match(description, fr ? /parcours complet en médaillon/ : /full course shown in the inset/)
    assert(wall.scale > 4, 'Follow did not enlarge the cave')
  } else {
    assert.match(description, fr ? /une section par écran/ : /one section per screen/)
    if (fr) assert(description.includes('Activez Parcours complet pour une vue fixe.'))
    assert.equal(wall.scale, 2, 'The viewport should show half the two-section wall strip')
    const offset = -2 * wall.bitmapX / wall.width - wall.left / wall.viewportWidth
    assert(offset >= -0.003 && offset <= screens - 1 + 0.003, 'Camera outside the route')
    return { view, screens, offsetScreens: offset }
  }
  return { view, screens }
}

async function scene(page, run, name, view = 'scroll') {
  assert.equal(name.endsWith('-full'), view === 'full', 'Only a fixed full-course scene can be labeled full')
  const clip = await sceneClip(page)
  const image = stageImage(page)
  const description = await image.getAttribute('aria-label')
  const canvases = await image.locator('canvas:visible').evaluateAll(nodes => nodes.map(c => ({
    ...window.journeyContext(c), width: c.width, height: c.height, viewportWidth: c.parentElement.clientWidth,
    scale: Number((c.getBoundingClientRect().width / c.parentElement.getBoundingClientRect().width).toFixed(3)),
    left: c.getBoundingClientRect().left - c.parentElement.getBoundingClientRect().left,
  })))
  const frame = { description, canvases, clip, positionMs: Number(await timeline(page).inputValue()) }
  run.scenes[name] = frame
  assert(canvases.some(c => c.type === '2d'), 'Missing cave layers at ' + name)
  assert(!canvases.some(c => c.lost), 'Lost canvas context at ' + name)
  assert.equal(canvases.some(c => c.type === 'webgl2'), !run.fallback, 'Unexpected canvas route at ' + name)
  const screens = await page.evaluate(() => window.journeyRoute.plan.route.screens)
  frame.camera = framing(frame, run.fr, screens, view)
  return shot(page, run, name, { clip, scale: 'css' })
}

async function seek(page, ms) {
  await timeline(page).fill(String(ms))
  assert.equal(Number(await timeline(page).inputValue()), ms)
}

// Reuse a paused group and a scrubbed comparison. No extra training or timer.
async function compactLabels(page, run, replay) {
  if (run.fallback) return
  const viewport = page.viewportSize()
  const labels = replay
    ? ['.playback .legend > span', '[data-testid=results] h2', '[data-testid=results] h3']
    : ['label[for=visible-count]', '[data-testid=group-count]', '[data-testid=group-origins]', '[data-testid=route-current]']
  const selectors = ['#plan-heading', '.scene-label', '.camera button', '.run-controls .actions button', '.report', ...labels]
  try {
    await page.setViewportSize({ width: 320, height: viewport.height })
    await sceneClip(page)
    const clipped = await page.evaluate(selectors => selectors.filter(selector => {
      const nodes = [...document.querySelectorAll(selector)]
      return !nodes.length || nodes.some(el => {
        const box = el.getBoundingClientRect()
        const stage = el.closest('.scene')?.getBoundingClientRect()
        return !box.width || !box.height || box.left < 0 || box.right > 320 ||
          el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 ||
          (stage && (box.left < stage.left || box.right > stage.right || box.top < stage.top || box.bottom > stage.bottom))
      })
    }), selectors)
    await shot(page.locator('.flight'), run, replay ? 'compact-comparison' : 'compact-training')
    assert.deepEqual(clipped, [], 'Missing or clipped labels at 320 CSS pixels')
  } finally {
    await page.setViewportSize(viewport)
  }
}

async function frameIntervals() {
  const frames = []
  do {
    frames.push(await new Promise(resolve => requestAnimationFrame(resolve)))
  } while (frames.length < 21 && frames.at(-1) - frames[0] < 1500)
  return frames.slice(1).map((t, i) => Math.round((t - frames[i]) * 10) / 10)
}

function fullyRandom(page, fr) {
  return radio(page, fr ? 'Tout aléatoire' : 'Fully random')
}

async function checkCourses(page, run) {
  await bot(page, 'total').waitFor()
  run.initialProfile = {
    ...await page.evaluate(() => window.journeyProfile),
    status: await bot(page, 'status').getAttribute('data-state'),
    botSelectors: await bot(page, 'select').count(), generations: await rows(page).count(),
  }
  assert.deepEqual(run.initialProfile, {
    protocol: 'file:', online: false, local: 0, session: 0, databases: 0,
    status: 'local', botSelectors: 0, generations: 0,
  })
  assert.equal(await bot(page, 'name').inputValue(), 'Pip')
  run.defaultStyle = await course(page)
  assert.equal(run.defaultStyle, 'chamber')
  assert(await radio(page, run.fr ? 'Salle ouverte' : 'Open chamber').isChecked())
  assert.equal(await radio(page, run.fr ? 'Premier vol' : 'First flight').inputValue(), 'starter')
  assert.equal(await radio(page, run.fr ? 'Virage large' : 'Wide bend').inputValue(), 'breeze')
  assert.equal(await page.locator('#plan-heading').innerText(), run.fr ? 'Plan d’entraînement' : 'Training plan')
  const label = run.fr ? 'Pilotes visibles' : 'Visible pilots'
  assert(await visible(page).and(page.getByRole('spinbutton', { name: label, exact: true })).isVisible())
  assert.equal(await page.locator('label[for="visible-count"]').innerText(), label)
  assert.equal(await page.locator('.visible-bots input[type=range]').getAttribute('aria-label'), label)
  assert.equal(await visible(page).inputValue(), '12')
  assert.equal(await population(page).inputValue(), '256')
  assert(await page.getByTestId('compare').isDisabled())
  await checkLength(page, 0, 2)
}

const shortEdits = [
  { shape: 'drop', difficulty: 'hard', hazard: 'thorns' },
  { shape: 'chimney', difficulty: 'hard', hazard: 'magma' },
]

async function customCave(page, run) {
  await radio(page, run.fr ? 'Sur mesure' : 'Custom').check()
  await checkLength(page, 0, 2)
  const seed = page.getByTestId('route-seed')
  const label = run.fr ? 'Graine du plan' : 'Plan seed'
  assert(await seed.and(page.getByRole('textbox', { name: label, exact: true })).isVisible())
  const hint = await seed.evaluate(el => document.getElementById(el.getAttribute('aria-describedby'))?.innerText)
  assert(hint?.startsWith(run.fr
    ? 'Cette graine influence le relief dans tous les modes et détermine les cinq suggestions du mode Sur mesure. Chaque grotte enregistrée a sa propre graine.'
    : 'This seed shapes the terrain in every mode and sets the five Custom suggestions. Each recorded cave has its own seed.'))
  run.seedCheck = await repeatSeed(page)
  run.custom = await customChoices(page, [4, 1], shortEdits)
  await undoReroll(page, run.custom)
  await shot(page.locator('.planner'), run, 'custom')
}

async function graphicsOff(page, run) {
  await page.getByText(run.fr ? 'Affichage du groupe désactivé' : 'Group graphics off', { exact: true }).waitFor()
  assert.equal(await page.locator('.scene').count(), 0)
  assert.equal(await visible(page).inputValue(), '0')
  await noGroup(page)
}

async function noGroup(page) {
  assert.equal(await page.getByTestId('group-count').count(), 0)
  assert.equal(await page.getByTestId('group-origins').count(), 0)
}

function originCaption(fr, generation, origins) {
  const parts = [(fr ? 'Gén. ' : 'Gen ') + generation]
  for (const [kind, singular, plural] of [
    ['unchanged', 'inchangé', 'inchangés'], ['mutated', 'muté', 'mutés'], ['fresh', 'nouveau', 'nouveaux'],
  ]) {
    const n = origins.filter(value => value === kind).length
    if (n) parts.push(n + ' ' + (fr ? (n === 1 ? singular : plural) : kind))
  }
  if (generation === 1) {
    const first = fr ? 'Inclut le tout premier pilote de ce bot' : 'Includes this bot’s first-ever pilot'
    const inherited = fr ? 'Premier pilote hérité du niveau précédent' : 'First pilot inherited from the previous level'
    parts.push(origins[0] === 'fresh' ? first : inherited)
  }
  return parts.join(' · ')
}

// Inspect the displayed recording, even if training has already moved on.
async function groupEvidence(page, run, name, n) {
  const { fr } = run
  const job = run.jobs.at(-1)
  const label = page.getByTestId('group-origins')
  const group = page.getByTestId('group-count')
  await label.waitFor()
  await group.waitFor()
  const generation = Number(await label.getAttribute('data-generation'))
  const sample = await page.evaluate(gen => window.journeyRoute.groups.find(g => g.generation === gen), generation)
  assert(sample && n <= sample.trackCount, 'Unknown group recording')
  const shown = Array.from({ length: n }, (_, i) =>
    sample.pilots[n === 1 ? 0 : Math.floor(i * (sample.trackCount - 1) / (n - 1))])
  const origins = shown.map(pilot => pilot.origin)
  const fresh = generation === 1 && job.mode === 'new'
  if (fresh) assert(origins.every(origin => origin === 'fresh'))
  else {
    assert.equal(origins[0], 'unchanged')
    if (n > 1) assert.equal(origins.at(-1), 'fresh')
    if (n > 2) assert(origins.includes('mutated'))
  }
  const count = await group.innerText()
  const caption = await label.innerText()
  const hidden = job.pilots - n
  assert.equal(count, fr
    ? `${n} visibles sur ${job.pilots} · ${hidden} hors écran`
    : `${n} shown of ${job.pilots} · ${hidden} off screen`)
  assert.equal(caption, originCaption(fr, generation, origins))
  assert.equal((await page.locator('.scene-label').innerText()).trim(),
    (fr ? 'Vol enregistré · Gén. ' : 'Recorded flight · Gen ') + generation)
  const description = await stageImage(page).getAttribute('aria-label')
  assert(description.startsWith(fr
    ? `Entraînement, génération ${generation}. ${n} ${n === 1 ? 'pilote visible' : 'pilotes visibles'}.`
    : `Training, generation ${generation}. Showing ${n} ${n === 1 ? 'pilot' : 'pilots'}.`))
  job.groups ??= {}
  job.groups[name] = { generation, count, caption, shown }
  return generation
}

async function fullCourse(page, run, prefix) {
  const map = button(page, run.fr ? 'Parcours complet' : 'Full course')
  const original = await stageImage(page).getAttribute('aria-label')
  const position = await timeline(page).inputValue()
  assert.equal(await map.getAttribute('aria-pressed'), 'false')
  if (run.fr) await map.tap()
  else await map.press('Enter')
  assert.equal(await map.getAttribute('aria-pressed'), 'true')
  await scene(page, run, prefix + '-full', 'full')
  assert.equal(run.scenes[prefix + '-full'].positionMs, Number(position))
  await map.press('Space')
  assert.equal(await map.getAttribute('aria-pressed'), 'false')
  assert.equal(await stageImage(page).getAttribute('aria-label'), original)
  assert.equal(await timeline(page).inputValue(), position)
}

async function camera(page, run, prefix, scroll) {
  const { fr } = run
  const { name } = await selectedBot(page)
  const follow = button(page, (fr ? 'Suivre ' : 'Follow ') + name)
  const effects = button(page, fr ? 'Effets animés' : 'Animated effects')
  assert.match(scroll.description, fr ? /^Entraînement, génération / : /^Training, generation /)
  assert.equal(await follow.getAttribute('aria-pressed'), 'false')
  if (fr) {
    assert.equal(await effects.count(), 0, 'Animated effects exposed with reduced motion')
    await follow.tap()
  } else {
    assert.equal(await effects.getAttribute('aria-pressed'), 'true')
    await effects.press('Space')
    assert.equal(await effects.getAttribute('aria-pressed'), 'false')
    await effects.press('Space')
    assert.equal(await effects.getAttribute('aria-pressed'), 'true')
    await follow.press('Enter')
  }
  // The actual scenery must zoom and return, even if a button also changes pixels.
  assert.equal(await follow.getAttribute('aria-pressed'), 'true')
  await scene(page, run, prefix + '-follow', 'follow')
  const close = run.scenes[prefix + '-follow']
  assert.equal(close.positionMs, scroll.positionMs)
  const scales = frame => frame.canvases.map(c => c.scale)
  assert(close.canvases[1].scale > scroll.canvases[1].scale)
  await follow.press('Space')
  assert.equal(await follow.getAttribute('aria-pressed'), 'false')
  await scene(page, run, prefix + '-restored')
  const restored = run.scenes[prefix + '-restored']
  assert.equal(restored.positionMs, scroll.positionMs)
  assert.equal(restored.description, scroll.description)
  assert.deepEqual(scales(restored), scales(scroll))
  assert(Math.abs(restored.camera.offsetScreens - scroll.camera.offsetScreens) < 0.003)
}

async function startup(page, run, style) {
  assert.equal(await course(page), style)
  await seek(page, Math.min(350, Math.round(Number(await timeline(page).getAttribute('max')) / 2)))
  await fullCourse(page, run, style)
  await scene(page, run, style + '-scroll')
  const scroll = run.scenes[style + '-scroll']
  assert.match(scroll.description, run.fr ? /12 pilotes visibles/ : /Showing 12 pilots/)
  if (style === 'starter') assert.match(scroll.description, run.fr ? /du sol au plafond/ : /full height of the cave/)
  else assert.match(scroll.description, run.fr ? /hors de la lumière.*ne compte pas/ : /outside the light.*does not count/)
  await camera(page, run, style, scroll)
}

function countOf(text, attempts) {
  const pair = text.trim().match(/^(\d+)\s*\/\s*(\d+)$/)
  assert(pair, 'Expected a count and denominator, got ' + text)
  assert.equal(Number(pair[2]), attempts)
  const count = Number(pair[1])
  assert(count <= attempts)
  return count
}

function checkRate(text, successes, attempts) {
  const percent = text.replace(/\s/g, '').replace(',', '.')
  assert.match(percent, /^\d+(\.\d+)?%$/)
  assert(Math.abs(parseFloat(percent) - successes * 100 / attempts) <= 0.051,
    text + ' disagrees with ' + successes + ' finishes in ' + attempts + ' attempts')
}

async function trainingEvidence(page, fr, pilots, { inherited = false, run } = {}) {
  const start = page.locator('.activity .start')
  await start.getByRole('heading', { name: fr ? 'Entraînement de la génération 1' : 'Generation 1 training' }).waitFor()
  const text = await start.innerText()
  assert(text.includes(fr ? 'Arrivées / essais' : 'Finishes / attempts'))
  const population = text.match(fr ? /(\d+) pilotes × 3 grottes d’entraînement/ : /(\d+) pilots × 3 training caves/)
  assert.equal(Number(population?.[1]), pilots, text)
  assert.match(text, fr ? /premier champion.*meilleur score/i : /first champion.*highest training score/i)
  const origin = start.locator('details.origin')
  const toggle = origin.locator('summary')
  const title = await toggle.innerText()
  const fresh = fr ? 'Premier niveau · 0 génération héritée' : 'Fresh start · 0 prior generations'
  const continued = fr ? 'Population héritée du niveau précédent' : 'Continued from this bot’s trained population'
  assert.equal(title, inherited ? continued : fresh)
  await toggle.press('Enter')
  const paragraphs = origin.locator('p')
  await paragraphs.last().waitFor()
  const [source, shared, resume] = await paragraphs.allInnerTexts()
  if (inherited) assert.match(source, fr
    ? /pilotes déjà entraînés.*variantes.*nouveaux pilotes créés au hasard/
    : /pilots from the previous level.*variants.*new random pilots/)
  else assert.match(source, fr ? /poids aléatoires.*Aucun modèle préentraîné/ : /random weights.*No pretrained model/)
  assert.match(shared, fr
    ? /partagent 3 nouvelles grottes.*un essai par grotte.*remise à zéro avant chaque vol/
    : /shares 3 new caves.*one attempt per cave.*resets before every flight/)
  assert.match(resume, fr ? /même plan.*dernière génération sauvegardée/ : /same plan.*last saved generation/)
  if (run) await shot(start, run, inherited ? 'inherited-start' : 'fresh-start')
  await toggle.press('Enter')
  const attempts = pilots * 3
  const finishes = countOf(await start.locator('strong').innerText(), attempts)
  if (run) {
    const job = run.jobs.at(-1)
    assert.equal(job.mode, inherited ? 'continue' : 'new')
    assert.equal(job.prior > 0, inherited)
    assert.equal(Math.round(job.recordings.firstSummary.completion * attempts), finishes)
  }
  checkRate(await start.locator('span').innerText(), finishes, attempts)
  checkRate(await rows(page).first().locator('td').nth(2).textContent(), finishes, attempts)
  await page.getByRole('heading', { name: fr ? 'Scores d’entraînement' : 'Training scores', exact: true }).waitFor()
  assert(await page.locator('.overview .legend .best strong').isVisible())
  assert(await page.locator('.overview .legend .median strong').isVisible())
  return { pilots, attempts, finishes, text, origin: { title, source, shared, resume } }
}

async function validationEvidence(page, fr, pilots, completed) {
  const panel = page.locator('.activity .validation')
  const generation = completed - completed % 10
  const title = fr ? 'Dernière validation · Génération ' : 'Latest validation · Generation '
  await panel.getByRole('heading', { name: title + generation, exact: true }).waitFor()
  const text = await panel.innerText()
  assert.match(text, fr ? /trois mêmes nouvelles grottes hors entraînement/ : /same 3 new caves outside training/)
  for (const [group, attempts] of [['initial', pilots * 3], ['early', 3], ['latest', 3]]) {
    const values = panel.locator('.groups > .' + group + ' dd')
    const finishes = countOf(await values.first().innerText(), attempts)
    assert.equal(Number(await values.nth(1).innerText()), attempts - finishes)
  }
  return text
}

// Inspect each champion's own clause. A dash or HP value belonging to the
// other track must never satisfy the check, even when both pilots overlap.
function checkTracks(details, fr, titles, health) {
  const words = text => ' ' + text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' '
  const text = words(details)
  const [first, second] = titles.map(words)
  const left = text.indexOf(first)
  const right = text.indexOf(second)
  assert(left >= 0 && right > left, 'Missing or misplaced champion titles in ' + details)
  const tracks = [text.slice(left + first.length, right), text.slice(right + second.length)]
  const lines = fr ? [/pointillés?|tirets/iu, /\b(?:plein|continu)e?\b/i] : [/\bdash(?:ed)?\b/i, /\bsolid\b/i]
  assert.equal(health.length, 2, 'Expected one final HP value per result card')
  for (const [i, track] of tracks.entries()) {
    const readings = [...track.matchAll(/\b(?:(\d+) (HP|PV)|(HP|PV) (\d+))\b/g)]
    const values = readings.map(([, n, unit, label, value]) => [n ?? value, unit ?? label])
    assert.deepEqual(values, [[health[i].trim(), fr ? 'PV' : 'HP']], titles[i] + ' final HP')
    assert.match(track.slice(0, readings[0].index), lines[i], titles[i] + ' line style')
    assert.doesNotMatch(track, lines[1 - i], titles[i] + ' has the other line style')
  }
}

function resultHealth(page, fr) {
  return page.getByTestId('results').locator('article dl > div')
    .filter({ has: page.getByText(fr ? 'PV' : 'HP', { exact: true }) }).locator('dd').allTextContents()
}

async function recordingDescription(page, fr, seed, titles) {
  const { name } = await selectedBot(page)
  const prefix = fr ? 'Vols enregistrés de ' + name + ', grotte ' : 'Recorded flights of ' + name + ' in cave '
  const description = await stageImage(page).getAttribute('aria-label')
  const intro = prefix + seed + '.'
  assert(description?.startsWith(intro), 'Wrong bot or cave in comparison: ' + description)
  checkTracks(description.slice(intro.length), fr, titles, await resultHealth(page, fr))
  return description
}

// The legend and result cards name the champions. Activity uses short column
// headings and prints the recorded generation separately above the table.
function expectedChampions(fr, inherited, earlier, recorded) {
  const labels = fr ? {
    first: ['Premier champion · Gén. 1', 'Premier'],
    previous: ['Champion précédent', 'Précédent'],
    current: ['Dernier champion', 'Dernier'],
    recorded: ['Dernier vol enregistré', 'Archivé'],
  } : {
    first: ['First champion · Gen 1', 'First'],
    previous: ['Previous champion', 'Previous'],
    current: ['Latest champion', 'Latest'],
    recorded: ['Last recorded champion', 'Recorded'],
  }
  const [baseline, left] = inherited ? labels.previous : labels.first
  const [champion, right] = earlier ? labels.recorded : labels.current
  return {
    titles: [baseline, champion + (fr ? ' · Gén. ' : ' · Gen ') + recorded],
    columns: [left, right],
  }
}

async function openReplay(page, run, { inherited = false, earlier = false, prompt = false } = {}) {
  const { fr } = run
  const compare = page.getByTestId('compare')
  const trigger = prompt ? button(page, fr ? 'Comparer les vols' : 'Compare flights') : compare
  await trigger.press('Enter')
  assert.equal(await compare.getAttribute('aria-pressed'), 'true')
  await noGroup(page)
  await page.getByText(fr ? 'Grotte inédite' : 'Unseen cave', { exact: true }).waitFor()
  const results = page.getByTestId('results')
  const comparison = await results.innerText()
  assert.equal(await results.locator('dd').count(), 8)
  const legend = page.locator('.playback .legend')
  const completed = await rows(page).count()
  const recent = (await legend.locator('.latest').textContent()).trim()
  const recorded = Number(recent.match(/(\d+)$/)?.[1])
  assert(recorded > 0 && (earlier ? recorded < completed : recorded === completed), recent + ' vs ' + completed)
  const tape = await page.evaluate(generation =>
    window.journeyRoute.comparisons.find(record => record.generation === generation), recorded)
  assert(tape, 'Missing worker recording for generation ' + recorded)
  const cave = fr ? 'Même grotte inédite #' + tape.seed + ' (graine de la grotte)'
    : 'Same unseen cave #' + tape.seed + ' (cave seed)'
  assert.equal(await results.getByRole('heading', { level: 2 }).innerText(), cave)
  const duration = Number(await timeline(page).getAttribute('max'))
  assert(duration > 0 && duration <= tape.latest.timeLimitMs)
  const expected = expectedChampions(fr, inherited, earlier, recorded)
  const baseline = (await legend.locator('.early').textContent()).trim()
  assert.deepEqual([baseline, recent], expected.titles, 'Replay legend')
  const titles = await results.getByRole('heading', { level: 3 }).allTextContents()
  assert.deepEqual(titles.map(s => s.trim()), expected.titles, 'Replay result cards')
  const description = await recordingDescription(page, fr, tape.seed, titles)
  const explanation = await results.locator('.explanation').innerText()
  assert.match(explanation, fr ? /meilleur score d’entraînement.*réservée à la rediffusion/ : /top training score.*only for the replay/)
  if (inherited) assert.match(explanation, fr ? /champion du niveau précédent/ : /previous level’s champion/)
  else if (recorded === 1) assert.match(explanation, fr ? /même champion de la génération 1/ : /same generation 1 champion/)

  const table = page.getByRole('table', { name: fr ? 'Comparatif des champions' : 'Champion comparison' })
  await table.waitFor()
  const panel = page.locator('.overview section').filter({ has: table })
  const stamp = await panel.locator('.stamp span').allTextContents()
  const generation = (fr ? 'Génération ' : 'Generation ') + recorded
  assert.deepEqual(stamp, earlier ? [fr ? 'Enregistrement antérieur' : 'Earlier recording', generation] : [generation])
  assert.deepEqual(await table.locator('thead .key').allTextContents(), expected.columns, 'Activity champion columns')
  const notes = await panel.innerText()
  assert.match(notes, fr ? /8 grottes de test.*hors entraînement et validation/ : /8 test caves.*kept out of training and validation/)
  assert.match(notes, fr ? /rediffusion montre une autre grotte/ : /replay shows one separate cave/)
  if (inherited) assert.match(notes, fr ? /champion précédent vient/ : /previous champion comes/)
  if (!inherited && recorded === 1) {
    assert.match(notes, fr ? /deux colonnes présentent/ : /Both columns show/)
    for (const row of await table.locator('tbody tr').all()) {
      const [a, b] = await row.locator('td').allTextContents()
      assert.equal(a, b, 'The same first champion has different results')
    }
  }
  const rates = table.locator('tbody tr.rate td')
  const failures = table.locator('tbody tr').nth(1).locator('td')
  for (const index of [0, 1]) {
    const failed = countOf(await failures.nth(index).innerText(), 8)
    checkRate(await rates.nth(index).innerText(), 8 - failed, 8)
  }
  const champions = await table.innerText()
  assert(!/NaN|undefined/.test(comparison + champions))
  return { completed, recorded, comparison, champions, titles, description, tape }
}

// The comparison belongs to the last run, even while editing the next one.
async function shorterDraft(page, tape, screens) {
  assert.equal(await selectedLength(page), screens)
  assert.equal(tape.latest.length, screens * 64)
  await seek(page, 0)
  const display = () => Promise.all([
    stageImage(page).getAttribute('aria-label'), page.locator('.scene-label').innerText(),
    timeline(page).getAttribute('max'), page.getByTestId('results').innerText(),
  ])
  const recorded = await display()
  await chooseLength(page, 2)
  assert.deepEqual(await display(), recorded, 'Draft length changed the recorded replay')
}

// The camera tracks the latest champion at 36% of the screen with a soft
// stop at either end. Check position even if a beginner never starts a pan.
function checkScroll(frame, x, screenWidth) {
  const { camera } = frame
  const target = Math.min(camera.screens - 1, Math.max(0, x / screenWidth - 0.36))
  camera.championX = x
  camera.targetScreens = target
  assert(Math.abs(camera.offsetScreens - target) < 0.04,
    `Camera at ${camera.offsetScreens} screens, expected near ${target} at ${frame.positionMs} ms`)
}

async function scrollReplay(page, run, prefix, tape) {
  const { farthest, latest } = tape
  await seek(page, 0)
  if (prefix === 'inherited') await compactLabels(page, run, true)
  if (prefix !== 'first') await fullCourse(page, run, prefix)
  await scene(page, run, prefix + '-comparison')
  const start = run.scenes[prefix + '-comparison']
  assert.equal(start.positionMs, 0)
  checkScroll(start, tape.startX, latest.screenWidth)
  if (!farthest.ms) return
  await seek(page, farthest.ms)
  await scene(page, run, prefix + '-farthest')
  const end = run.scenes[prefix + '-farthest']
  assert.equal(end.positionMs, farthest.ms)
  checkScroll(end, farthest.x, latest.screenWidth)
  end.camera.travelScreens = end.camera.offsetScreens - start.camera.offsetScreens
  if (end.camera.targetScreens > start.camera.targetScreens) assert(end.camera.travelScreens > 0)
}

async function largeText(page, fr, enabled) {
  const settings = button(page, fr ? 'Affichage' : 'Display settings')
  await settings.scrollIntoViewIfNeeded()
  await settings.press('Enter')
  const toggle = page.getByRole('checkbox', { name: fr ? 'Agrandir le texte' : 'Larger text' })
  await toggle.press('Space')
  assert.equal(await toggle.isChecked(), enabled)
  assert.equal(await page.locator('html[data-large]').count(), Number(enabled))
  await page.keyboard.press('Escape')
  await settings.and(page.locator(':focus-visible')).waitFor()
}

// Read the definition list as shown. A missing measurement must not turn into zero.
function namedFields(list) {
  return Object.fromEntries([...list.querySelectorAll('dt')].map(term =>
    [term.textContent.trim(), term.nextElementSibling.textContent.trim()]))
}

function meterLabels(fr) {
  return fr ? {
    details: 'Détails de l’essai', pilots: 'Pilotes évalués', completed: 'Générations terminées',
    game: 'Secondes de jeu / s', fps: 'Images / s en lecture (est.)', waiting: 'À l’arrêt ou en attente',
    workers: 'Workers d’entraînement', group: 'Dernier groupe / limite visible', off: 'Désactivé',
  } : {
    details: 'Run details', pilots: 'Pilots evaluated', completed: 'Completed generations',
    game: 'Game seconds / s', fps: 'Playback frames / s (est.)', waiting: 'Inactive or waiting',
    workers: 'Training workers', group: 'Latest group / visible limit', off: 'Off',
  }
}

function positiveRate(display, fr) {
  const format = new Intl.NumberFormat(fr ? 'fr' : 'en', { maximumFractionDigits: 1 })
  assert.equal(typeof display, 'string', 'Missing rate')
  if (display === '< ' + format.format(0.1)) return
  const rate = Number(fr ? display.replace(/\s/g, '').replace(',', '.') : display.replaceAll(',', ''))
  assert(Number.isFinite(rate) && rate > 0, 'Expected a measured rate, got ' + display)
  assert.equal(display, format.format(rate))
}

async function runDetails(page, run, { pilots, completed, workers, group }, capture) {
  const labels = meterLabels(run.fr)
  const panel = page.getByTestId('training-performance')
  const toggle = button(panel, labels.details)
  await toggle.press('Enter')
  const list = panel.locator('.details dl')
  await list.waitFor()
  const fields = await list.evaluate(namedFields)
  if (capture) await shot(panel, run, capture)
  const counts = new Intl.NumberFormat(run.fr ? 'fr' : 'en')
  assert.equal(fields[labels.pilots], counts.format(pilots))
  assert.equal(fields[labels.completed], counts.format(completed))
  assert.equal(fields[labels.workers], String(workers))
  assert.equal(fields[labels.group], group ?? labels.off)
  // The save spans the whole level. Throughput excludes restored generations.
  const generation = await rows(page).count()
  const save = list.getByTestId('run-save')
  assert(await save.isVisible())
  assert.equal(await save.getAttribute('data-generation'), String(generation))
  const size = await page.evaluate(gen => window.journeyRoute.saveSizes[gen], generation)
  assert(Number.isInteger(size) && size > 0)
  const title = (run.fr ? 'Sauvegarde · gén. ' : 'Save · gen ') + generation
  assert.equal(fields[title], counts.format(size) + (run.fr ? ' octets' : ' bytes'))
  positiveRate(fields[labels.game], run.fr)
  assert.equal(fields[labels.fps], labels.waiting)
  await toggle.press('Enter')
  return fields
}

// Chromium can expose a draft "-0" as positive zero. Exercise each keyboard
// event and check the committed result, leaving intermediate text to the UI.
async function elapsedEditor(page, run) {
  const setup = page.locator('.setup')
  const panel = setup.locator('details').filter({ hasText: 'Tune rewards' })
  const toggle = panel.locator('summary')
  await toggle.press('Enter')
  const label = { name: 'Elapsed time', exact: true }
  const field = panel.getByRole('spinbutton', label)
  const slider = panel.getByRole('slider', label)
  const reset = button(panel, 'Restore preset · Balanced')
  run.rewardEdits ??= []

  async function record(action, expected) {
    const reading = await field.evaluate(input => ({
      display: input.value, number: input.valueAsNumber, valid: input.validity.valid,
      effect: document.getElementById(input.getAttribute('aria-describedby'))?.innerText,
    }))
    run.rewardEdits.push({
      action, expected, ...reading, slider: await slider.inputValue(),
      warning: await setup.locator('.alerts').innerText(), canReset: await reset.isEnabled(),
    })
  }
  return {
    panel, record, close: () => toggle.press('Enter'),
    async type(text) {
      await field.click()
      await page.keyboard.press('ControlOrMeta+a')
      for (const key of text) await page.keyboard.press(key)
      await page.keyboard.press('Tab')
      await record('Typed ' + text, Number(text))
    },
    async arrow(key, expected) {
      await slider.press(key)
      await record(key, expected)
    },
    async restore() {
      await reset.press('Enter')
      await record('Restore preset', 1)
    },
  }
}

// Keep the evidence from the real worker even if the UI lost a minus sign.
function checkElapsedReward(run, job, multiplier) {
  assert.equal(job.plan.weights.time, multiplier, 'Worker received the wrong Elapsed time multiplier')
  assert.equal(job.plan.preset, 'balanced')
  const points = job.recordings.firstSummary.timePoints
  assert(Number.isFinite(points) && points * multiplier < 0, 'Elapsed time should reverse the usual penalty for negative weights')
  for (const edit of run.rewardEdits) {
    const { action, expected } = edit
    assert(edit.valid && Number(edit.display) === expected, action + ' produced ' + edit.display)
    assert.equal(edit.number, expected, action)
    assert.equal(Number(edit.slider), expected, action)
    assert.equal(edit.effect, expected < 0 ? 'Reward' : 'Penalty', action)
    assert.equal(edit.warning, expected < 0 ? 'Extra time earns points. Pilots may learn to wait.' : '', action)
    assert.equal(edit.canReset, expected !== 1, action)
  }
}

async function chamber(page, run) {
  // Keep the factory population and display count. Limit this first run to
  // one generation so both columns must show the same first champion.
  const initial = await finishTrial(page, run, 256, 1)
  assert.equal(initial.recordings.firstGroup.generation, 1)
  assert.equal(initial.recordings.firstGroup.trackCount, 12)
  run.initialBot = await selectedBot(page)
  assert.equal(run.initialBot.name, 'Pip')
  assert.equal(await groupEvidence(page, run, 'fresh', 12), 1)
  await shot(page.locator('.group-info'), run, 'fresh-group')
  await startup(page, run, 'chamber')
  await largeText(page, run.fr, true)
  run.initial = await trainingEvidence(page, run.fr, 256, { run })
  run.initial.runDetails = await runDetails(page, run, {
    pilots: 256, completed: 1, workers: 0, group: '12 / 12',
  }, 'run-details')
  run.firstReplay = await openReplay(page, run, { prompt: true })
  const compare = page.getByTestId('compare')
  await compare.and(page.locator(':focus-visible')).waitFor()
  assert(await compare.evaluate(el => {
    const box = el.getBoundingClientRect()
    return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth &&
      parseFloat(getComputedStyle(el).outlineWidth) > 0 && document.documentElement.scrollWidth <= innerWidth
  }), 'Large text clipped the keyboard focus or overflowed the page')
  await shot(page, run, 'large-focus')
  await shot(page.locator('section.activity'), run, 'large-evidence')
  await largeText(page, run.fr, false)
  await scrollReplay(page, run, 'first', run.firstReplay.tape)

  if (run.id === 'desktop') {
    const editor = await elapsedEditor(page, run)
    for (const text of ['-0.5', '-1.5', '-0.7', '-.5']) await editor.type(text)
    await editor.arrow('ArrowRight', -0.4)
    await editor.arrow('ArrowLeft', -0.5)
    await editor.restore()
    await editor.type('-0.5')
    await shot(editor.panel, run, 'signed-reward')
    await editor.close()
  }

  // A minimum-budget continuation gives a stable mixed recording. Changing
  // the displayed subset must keep the original first and last pilots.
  const continued = await finishTrial(page, run, 16, 1)
  if (run.id === 'desktop') checkElapsedReward(run, continued, -0.5)
  assert.equal(continued.mode, 'continue')
  assert.deepEqual(await selectedBot(page), run.initialBot)
  await seek(page, 0)
  assert.equal(await groupEvidence(page, run, 'inherited', 12), 1)
  await shot(page.locator('.group-info'), run, 'inherited-group')
  for (const n of [3, 2, 1, 12]) {
    await visible(page).fill(String(n))
    assert.equal(await groupEvidence(page, run, 'subset-' + n, n), 1)
  }

  // Start the editable course with an independent identity and a clean history.
  await bot(page, 'new').press('Enter')
  await bot(page, 'name').fill('Kite')
  assert.equal(await bot(page, 'select').inputValue(), '')
  assert.equal(await rows(page).count(), 0)
}

async function earlierReplay(page, run, pilots) {
  // Cross a validation boundary, then freeze training while inspecting the
  // cached pair. No group has been rendered for at least one full generation.
  await completedRows(page, 10)
  const { paused } = await pause(page, run)
  await graphicsOff(page, run)
  run.pausedDetails = await runDetails(page, run, {
    pilots: Math.round(paused * pilots), completed: await rows(page).count(), workers: 1,
  })
  run.customStart = await trainingEvidence(page, run.fr, pilots)
  run.earlier = await openReplay(page, run, { earlier: true })
  assert(await page.locator('.playback .legend .earlier').isVisible())
  run.validation = await validationEvidence(page, run.fr, pilots, run.earlier.completed)
  const { farthest, latest } = run.earlier.tape
  await seek(page, farthest.ms)
  await scene(page, run, 'last-recorded-scene')
  checkScroll(run.scenes['last-recorded-scene'], farthest.x, latest.screenWidth)
  await shot(page.getByTestId('results'), run, 'last-recorded')
  await shot(page.locator('.activity .validation'), run, 'validation')
  assert.equal(await rows(page).count(), run.earlier.completed)
  await button(page, run.fr ? 'Groupe' : 'Group').click()
  await graphicsOff(page, run)
  await action(page).press('Enter')
}

async function train(page, run) {
  const count = visible(page)
  const progress = page.getByRole('progressbar')
  const slider = timeline(page)
  const group = page.getByTestId('group-count')
  const status = page.locator('.scene-label')
  const pilots = 128
  assert.equal(await count.inputValue(), '12')
  assert.equal(await population(page).inputValue(), '256')
  assert(await page.getByTestId('compare').isDisabled())
  await customCave(page, run)
  if (run.id === 'desktop') {
    const editor = await elapsedEditor(page, run)
    await editor.type('-0.7')
    await editor.close()
  }
  await count.fill('0')
  const { worker, job } = await start(page, run, pilots, 100)
  checkChoices(job.plan, run.custom)
  await page.waitForFunction(() => document.querySelector('progress')?.value > 0)
  const change = async n => {
    await count.fill(String(n))
    assert.equal(await count.inputValue(), String(n))
    assert.equal(await population(page).inputValue(), String(pilots))
    assert(await population(page).isDisabled())
    if (n) {
      const shown = run.fr ? 'visibles sur' : 'shown of'
      await group.filter({ hasText: new RegExp('^' + n + ' ' + shown + ' ' + pilots + ' ') }).waitFor()
      await status.filter({ hasText: run.fr ? /Vol enregistré/ : /Recorded flight/ }).waitFor()
      await page.locator('.dd-stage canvas:visible').first().waitFor()
    } else await graphicsOff(page, run)
    const before = await rows(page).count()
    // The visibility request can land part-way through a generation. Allow another
    // complete generation with graphics off, including its real result row.
    await rows(page).nth(before + (n ? 0 : 1)).waitFor({ state: 'attached' })
    if (!n) await graphicsOff(page, run)
    const after = await rows(page).count()
    const result = await rows(page).nth(after - 1).evaluate(row => [...row.cells].map(cell => cell.textContent))
    assert.equal(Number(result[0]), after)
    assert.equal(result.length, 6)
    run.visibility.push({ visible: n, before, after, result, report: await page.locator('.report').innerText() })
    assert(page.workers().includes(worker), 'Worker changed during training')
  }

  await change(12)
  if (run.fr) assert.equal(await slider.inputValue(), '0', 'Reduced motion must wait for Play')
  await seek(page, 0)
  const prior = await groupEvidence(page, run, 'live', 12)
  assert(prior > 1, 'The first generation started with graphics off')
  const latest = page.locator('.group-info').getByRole('button', {
    name: run.fr ? /Voir le dernier groupe/ : /Show latest group/,
  })
  await latest.press('Enter')
  assert(await groupEvidence(page, run, 'latest', 12) > prior)
  assert.equal(await slider.inputValue(), '0')
  const duration = Number(await slider.getAttribute('max'))
  const first = await scene(page, run, 'group-early')
  await page.locator('.timeline button').press('Space')
  await page.waitForFunction(() => document.querySelector('.timeline input')?.valueAsNumber >= 200)
  run.frameIntervalsMs = await page.evaluate(frameIntervals)
  assert.notEqual(await scene(page, run, 'group-playing'), first, 'Playing group did not move')
  await seek(page, Math.min(1150, Math.round(duration * 0.5)))
  assert.notEqual(await scene(page, run, 'group-later'), first, 'Group scene did not move')
  await camera(page, run, 'group', run.scenes['group-later'])
  assert(await progress.isVisible())
  await page.getByRole('banner').scrollIntoViewIfNeeded()
  await shot(page, run, 'training')
  await slider.press('Home')
  await page.locator('.timeline button').press('Space')
  await page.waitForFunction(() => document.querySelector('.timeline input')?.valueAsNumber > 0)

  run.pause = await pause(page, run)
  assert.notEqual(run.pause.positionMs, null)
  await compactLabels(page, run, false)
  await action(page).press('Enter')
  await page.waitForFunction(previous => document.querySelector('progress')?.value > previous, run.pause.paused)
  run.pause.resumed = await progress.evaluate(p => p.value)
  await change(0)
  await shot(page, run, 'graphics-off')
  await earlierReplay(page, run, pilots)
  await change(1)
  await seek(page, Math.min(350, Math.round(Number(await slider.getAttribute('max')) / 2)))
  await groupEvidence(page, run, 'single', 1)
  await scene(page, run, 'single')
  const stopped = await stopTrial(page, run, worker, job)
  job.recordings = checkRecordings(await page.evaluate(() => window.journeyRoute), true)
  if (run.id === 'desktop') checkElapsedReward(run, job, -0.7)
  run.customBot = { id: stopped.id, name: stopped.name }
  assert.equal(run.customBot.name, 'Kite')
  assert.notEqual(run.customBot.id, run.initialBot.id)
  const { total } = stopped
  assert(total >= 10)
  await checkLength(page, total, 2, true)

  // Rebuild every choice from the saved plan in a fresh document. Resume
  // briefly to check the actual seed and picks, then stop via the UI.
  await page.reload()
  assert.deepEqual(await checkpoint(page, run.fr), stopped, 'Reload changed a stopped level')
  await stoppedChoices(page, run.fr)
  await checkLength(page, total, 2)
  const restored = await customChoices(page, run.custom.picks, shortEdits, true)
  assert.deepEqual(restored, run.custom, 'Saved choices changed on reload')
  if (run.id === 'desktop') {
    const editor = await elapsedEditor(page, run)
    await editor.record('Reload', -0.7)
    await editor.restore() // Resume must use the save even with a different draft.
    await editor.close()
  }
  const recovery = await start(page, run, pilots, 100, { resume: true })
  assert.deepEqual(recovery.job.plan, job.plan, 'Custom route or rewards changed on recovery')
  if (run.id === 'desktop') {
    await completedRows(page, recovery.job.fromGeneration + 1)
    recovery.job.recordings = checkRecordings(await page.evaluate(() => window.journeyRoute), true)
    checkElapsedReward(run, recovery.job, -0.7)
  }
  run.stopped = await stopTrial(page, run, recovery.worker, recovery.job)
  assert.equal(run.stopped.id, stopped.id)
  assert.deepEqual(run.stopped.scores.slice(0, stopped.scores.length), stopped.scores)
  if (run.id === 'desktop') {
    const editor = await elapsedEditor(page, run)
    await editor.record('Resume this level', -0.7)
    await editor.restore()
    await editor.close()
  }
}

function checkReadings(fields, fr, start) {
  for (const command of fr ? ['Gauche', 'Droite'] : ['Left', 'Right']) {
    const text = fields[command]
    assert.match(text, fr ? /^\d+(,\d)?\s%$/ : /^\d+(\.\d)?%$/, command + ' command')
    const value = parseFloat(text.replace(',', '.'))
    assert(value <= 100, command + ' command out of range')
    if (start) assert.equal(value, 0, command + ' must start idle')
  }
  const hp = fields[fr ? 'PV' : 'HP']
  assert.match(hp, /^\d+$/)
  assert(Number(hp) <= 100)
  return hp
}

// Fresh comparisons record both commands. Check their displayed percentages
// at the same positions as HP and memory, including the shorter flight's end.
async function replayReadings(page, run, recorded, duration) {
  const { fr } = run
  const caption = (fr ? 'Mémoire en rediffusion · Gén. ' : 'Replay memory · Gen ') + recorded
  const panel = page.locator('section.activity details').filter({ has: page.getByText(caption, { exact: true }) })
  const toggle = panel.locator('summary')
  await toggle.press('Enter')
  const samples = panel.locator('.sample')
  await samples.nth(1).waitFor()
  const columns = await page.locator('table.comparison thead .key').allTextContents()
  assert.deepEqual(await samples.locator('h3 .key').allTextContents(), columns)
  const pilots = await samples.all()
  assert.equal(pilots.length, 2)
  for (const pilot of pilots) assert.equal(await pilot.locator('.units dd').count(), 16)
  const results = await resultHealth(page, fr)
  run.readings = {}
  for (const ms of [0, Math.round(duration * 0.55), duration]) {
    await seek(page, ms)
    const readings = {}
    for (const [i, pilot] of pilots.entries()) {
      const row = pilot.locator('.readings')
      assert.equal(await row.getAttribute('aria-label'), fr ? 'Commandes et santé' : 'Commands and health')
      const heading = await pilot.locator('h3').textContent()
      const fields = await row.evaluate(namedFields)
      const hp = checkReadings(fields, fr, ms === 0)
      if (ms === duration) {
        assert.notEqual(heading, run.readings[0][columns[i]].heading, 'Replay sample time did not advance')
        assert.equal(hp, results[i], columns[i] + ' final HP differs from result card')
      }
      readings[columns[i]] = { heading, ...fields }
    }
    run.readings[ms] = readings
    if (ms > 0 && ms < duration) await shot(panel, run, 'replay-readings')
  }
  await toggle.press('Enter')
}

async function replayRate(page, run, duration) {
  const labels = meterLabels(run.fr)
  const panel = page.getByTestId('training-performance')
  const toggle = button(panel, labels.details)
  await toggle.press('Enter')
  const fps = panel.locator('.details dl > div')
    .filter({ has: page.getByText(labels.fps, { exact: true }) }).locator('dd')
  assert.equal(await fps.innerText(), labels.waiting)
  await page.locator('.timeline select').selectOption('0.25')
  await button(page, run.fr ? 'Revoir le vol' : 'Replay flight').press('Enter')
  await page.waitForFunction(end => {
    const t = document.querySelector('.timeline input').valueAsNumber
    return t > 0 && t < end
  }, duration)
  // Allow two 500 ms sampling windows at quarter speed before requiring a rate.
  if (duration * 4 >= 1000) {
    await fps.filter({ hasText: /\d/ }).waitFor()
    run.playbackFps = await fps.innerText()
    positiveRate(run.playbackFps, run.fr)
  }
  await toggle.press('Enter')
}

async function compare(page, run) {
  const { fr } = run
  const slider = timeline(page)
  assert.deepEqual(await selectedBot(page), run.customBot)
  run.randomStart = await trainingEvidence(page, fr, 32, { inherited: true, run })
  const current = await openReplay(page, run, { inherited: true })
  assert.equal(current.recorded, 3)
  const results = page.getByTestId('results')
  run.results = current.comparison
  run.champions = current.champions
  run.titles = current.titles
  const duration = Number(await slider.getAttribute('max'))
  assert(duration > 100)
  if (fr) assert.equal(await slider.inputValue(), '0')
  await slider.press('End')
  await slider.press('Home')
  assert.equal(await slider.inputValue(), '0')
  await shorterDraft(page, current.tape, 4)
  run.randomReplay = current.tape
  await scrollReplay(page, run, 'inherited', current.tape)
  await slider.press('Home')
  await slider.press('ArrowRight')
  assert.equal(await slider.inputValue(), '100')
  const first = await scene(page, run, 'compare-start')
  await seek(page, Math.round(duration * 0.55))
  const later = await scene(page, run, 'compare-middle')
  assert.notEqual(first, later, 'Comparison scene did not move')
  const trails = button(page, fr ? 'Tracés' : 'Trails')
  const sensors = button(page, fr ? 'Capteurs' : 'Sensors')
  await trails.click()
  assert.equal(await trails.getAttribute('aria-pressed'), 'false')
  assert.notEqual(await scene(page, run, 'compare-no-trails'), later, 'Trails had no visible effect')
  await trails.click()
  if (fr) await sensors.tap()
  else await sensors.click()
  assert.equal(await sensors.getAttribute('aria-pressed'), 'true')
  assert.notEqual(await scene(page, run, 'compare-sensors'), later, 'Sensors had no visible effect')
  await shot(page, run, 'comparison')
  await shot(results, run, 'results')
  await slider.press('End')
  assert.equal(Number(await slider.inputValue()), duration)
  await replayReadings(page, run, current.recorded, duration)
  await replayRate(page, run, duration)
  assert.equal(await results.innerText(), run.results)
  await button(page, fr ? 'Groupe' : 'Group').click()
  await graphicsOff(page, run)
}

async function editors(page, run) {
  const selected = await selectedBot(page)
  const navigate = name => page.getByRole('navigation').getByRole('link', { name, exact: true }).press('Enter')
  await navigate(run.fr ? 'Atelier' : 'Workshop')
  await page.locator('input[name=name]').fill('Nova')
  await page.locator('input[name=palette][value=lagoon]').check()
  await page.locator('[data-action=save-look]').click()
  assert.equal(await page.getByTestId('preview-name').innerText(), 'Nova')
  await navigate(run.fr ? 'Profil' : 'Profile')
  await page.getByRole('heading', { name: 'Nova', exact: true }).waitFor()
  await page.locator('input[name=alias]').fill('Orion')
  await page.locator('[data-action=save-profile]').click()
  await page.getByRole('heading', { name: 'Orion', exact: true }).waitFor()
  await navigate(run.fr ? 'Entraînement' : 'Training')
  await action(page).waitFor()
  assert.equal(await rows(page).count(), 3)
  await bot(page, 'look').click()
  await saved(page)
  assert.deepEqual(await selectedBot(page), selected)
  const palette = run.fr ? 'Lagon' : 'Lagoon'
  await bot(page, 'portrait').and(page.getByRole('img', { name: selected.name + ', ' + palette + ',' })).waitFor()
  const compare = page.getByTestId('compare')
  await compare.click()
  assert.equal(await compare.getAttribute('aria-pressed'), 'true')
  assert.equal(await page.getByTestId('results').innerText(), run.results)
  run.look = await recordingDescription(page, run.fr, run.randomReplay.seed, run.titles)
}

async function history(page) {
  return rows(page).evaluateAll(list => list.map(row => [...row.cells].map(cell => cell.textContent)))
}

// Compare only what a player can inspect. Wait for the transaction to commit
// before switching identities or reloading, even when the worker is done.
async function checkpoint(page, fr = false) {
  await saved(page)
  const { id, name } = await selectedBot(page)
  const total = Number(await bot(page, 'total').locator('b').textContent())
  const scores = await history(page)
  const inherited = total - scores.length
  const origin = (await bot(page, 'origin').innerText()).trim()
  const trainingSeed = savedSeed(origin, fr)
  const label = inherited ? (fr ? 'Acquis au départ · ' : 'Generations inherited · ') + inherited
    : fr ? 'Premier niveau' : 'First level'
  assert.equal(origin, label + ' · ' + trainingLabel(fr, trainingSeed))
  return {
    id, name, total, inherited, trainingSeed, scores,
    style: await course(page), screens: await selectedLength(page), planSeed: await planSeed(page),
    pilots: Number(await population(page).inputValue()), rounds: Number(await generations(page).inputValue()),
    visible: Number(await visible(page).inputValue()),
  }
}

async function finalOutcomes(page, run) {
  const replay = await openReplay(page, run, { inherited: true })
  return { scores: await history(page), ...replay }
}

async function loadedBot(page, expected) {
  assert.deepEqual(await checkpoint(page), expected)
  await checkLength(page, expected.total, expected.screens)
  // Saved scores survive a reload or selection. Replay tapes are session-only.
  assert(await page.getByTestId('compare').isDisabled())
  assert.equal(await page.locator('table.comparison').count(), 0)
  assert.equal(await page.getByTestId('training-performance').count(), 0)
  assert.equal(await page.locator('.activity .readings').count(), 0)
  await trainingEvidence(page, false, expected.pilots, { inherited: expected.inherited > 0 })
}

async function recover(page, run, first) {
  // Keep the original worker alive as a control. A fresh tab in this same
  // profile must restore the committed boundary without any in-memory state.
  const pilots = 64, rounds = 8
  await radio(page, 'Gentle turns').check()
  await chooseLength(page, 3)
  await visible(page).fill('0')
  const { worker, job } = await start(page, run, pilots, rounds, { screens: 3 })
  await page.waitForFunction(prior =>
    Number(document.querySelector('[data-testid=bot-total] b')?.textContent) > prior, first.total)
  await pause(page, run)
  await graphicsOff(page, run)
  const partial = await checkpoint(page)
  run.partial = partial
  assert.equal(partial.id, first.id)
  assert.equal(partial.name, first.name)
  assert.equal(partial.inherited, first.total)
  assert(partial.scores.length > 0 && partial.scores.length < rounds)
  assert.equal(partial.style, 'gentle')
  assert.equal(partial.screens, 3)

  const restored = await page.context().newPage()
  try {
    await restored.goto(url)
    await loadedBot(restored, partial)
    await restored.reload()
    await loadedBot(restored, partial)
    await bot(restored, 'resume').waitFor()
    await shot(bot(restored, 'memory'), run, 'interrupted')

    // Recovery must discard the draft budget and course but keep visibility.
    await fullyRandom(restored, false).check()
    await chooseLength(restored, 2)
    await setBudget(restored, 16, 1)
    await visible(restored).fill('1')
    const resumed = await finishTrial(restored, run, pilots, rounds, { resume: true, screens: job.plan.route.screens })
    assert.deepEqual(resumed.plan, job.plan, 'Recovery used the draft instead of the interrupted route')
    run.resumed = await checkpoint(restored)
    await checkLength(restored, first.total + rounds, 3, true)
    const { scores: priorScores, ...plan } = partial
    const { scores, ...restoredPlan } = run.resumed
    assert.deepEqual(restoredPlan, { ...plan, visible: 1, total: first.total + rounds })
    assert.deepEqual(scores.slice(0, priorScores.length), priorScores)
    assert.equal(await bot(restored, 'resume').count(), 0)
    run.recoveredOutcomes = await finalOutcomes(restored, run)
    await timeline(restored).press('End')
    const completed = rounds - priorScores.length
    run.resumedDetails = await runDetails(restored, run, {
      pilots: completed * pilots, completed, workers: 0, group: '1 / 1',
    })
  } catch (error) {
    // The scenario-level failure capture sees only the paused control tab.
    if (!restored.isClosed()) await shot(restored, run, 'recovery-failed').catch(e => report.errors.push(e.message))
    throw error
  } finally {
    await restored.close()
  }

  // This now-stale tab must finish without overwriting the recovered save.
  await page.bringToFront()
  assert(page.workers().includes(worker))
  await action(page).press('Enter')
  await finished(page, run, job)
  await graphicsOff(page, run)
  await bot(page, 'status').filter({ hasText: 'Another tab changed this bot' }).waitFor()
  run.controlOutcomes = await finalOutcomes(page, run)
  assert.deepEqual(run.controlOutcomes, run.recoveredOutcomes)
  await page.reload()
  await loadedBot(page, run.resumed)
  assert.equal(await bot(page, 'resume').count(), 0)
}

async function longerCourses(page, run) {
  // The recovered bot now has 13 completed generations. Reach the next two
  // thresholds with the minimum population and keep the other bot untouched.
  for (const [screens, rounds, total] of [[4, 2, 15], [5, 5, 20]]) {
    await chooseLength(page, screens)
    await finishTrial(page, run, 16, rounds, { screens })
    await checkLength(page, total, screens, true)
  }
  await radio(page, 'Custom').check()
  await chooseLength(page, 6)
  const picks = [1, 3, 2, 4, 0, 2]
  const edits = [
    { shape: 'rise', difficulty: 'hard', hazard: 'ice' },
    { shape: 'random', difficulty: 'random', hazard: 'random' },
    { shape: 'straight', difficulty: 'medium', hazard: 'none' },
  ]
  run.longCustom = await customChoices(page, picks, edits)
  await shot(page.locator('.planner'), run, 'six-sections')
  const job = await finishTrial(page, run, 16, 1, { screens: 6 })
  checkChoices(job.plan, run.longCustom)
  run.longest = await checkpoint(page)
  assert.equal(run.longest.total, 21)
  assert.equal(run.longest.screens, 6)
  await checkLength(page, run.longest.total, 6)
  const replay = await openReplay(page, run, { inherited: true })
  assert.equal(replay.tape.latest.checkpoints.length, 5)
  await shorterDraft(page, replay.tape, 6)
  await scrollReplay(page, run, 'six', replay.tape)
  await page.reload()
  await loadedBot(page, run.longest)
  assert.deepEqual(await customChoices(page, picks, edits, true), run.longCustom)
}

async function savedBots(page, run) {
  const select = bot(page, 'select')
  assert.equal(await bot(page, 'name').inputValue(), 'Pip')
  await radio(page, 'First flight').check()
  await finishTrial(page, run, 16, 4)
  const pip = await checkpoint(page)
  assert.equal(pip.name, 'Pip')
  assert.equal(pip.total, 4)
  assert.equal(pip.style, 'starter')
  await startup(page, run, 'starter')
  run.starter = await trainingEvidence(page, false, pip.pilots)
  await bot(page, 'rename').click()
  await bot(page, 'name').fill('Aurora')
  await bot(page, 'apply').click()
  const first = { ...pip, name: 'Aurora' }
  run.first = first
  assert.deepEqual(await checkpoint(page), first)
  await page.reload()
  await loadedBot(page, first)

  await bot(page, 'new').click()
  await bot(page, 'name').fill('Mistral')
  assert.equal(await select.inputValue(), '')
  assert.equal(await rows(page).count(), 0)
  await radio(page, 'Wide bend').check()
  await finishTrial(page, run, 16, 3)
  const second = await checkpoint(page)
  run.second = second
  assert.notEqual(first.id, second.id)
  assert.equal(second.name, 'Mistral')
  assert.equal(second.total, 3)
  assert.equal(second.style, 'breeze')
  run.breeze = await trainingEvidence(page, false, second.pilots)
  await shot(bot(page, 'memory'), run, 'two-bots')

  // Selecting A without saving it leaves B as the most recent durable save.
  await select.selectOption(first.id)
  await loadedBot(page, first)
  await page.reload()
  await loadedBot(page, second)
  await select.selectOption(first.id)
  await loadedBot(page, first)
  await finishTrial(page, run, 16, 1)
  const unlocked = await checkpoint(page)
  assert.equal(unlocked.id, first.id)
  assert.equal(unlocked.total, 5)
  await checkLength(page, unlocked.total, 2, true)
  await shot(bot(page, 'memory'), run, 'unlocked')
  await recover(page, run, unlocked)
  await longerCourses(page, run)
  await select.selectOption(second.id)
  await loadedBot(page, second)
}

async function journey(page, run) {
  await page.goto(url)
  await action(page).waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'), run.fr ? 'fr' : 'en')
  assert.equal(await page.locator('html[data-reduced]').count(), Number(run.fr))
  assert.equal(page.workers().length, 0)
  await page.keyboard.press('Tab')
  assert(await page.locator('.skip:focus-visible').isVisible())
  await page.keyboard.press('Enter')
  assert(await page.locator('main:focus').isVisible())
  await checkCourses(page, run)
  if (run.id === 'memory') return savedBots(page, run)

  await chamber(page, run)
  await train(page, run)
  await fullyRandom(page, run.fr).check()
  assert.equal(await page.locator('.planner').count(), 0)
  assert.equal(await page.getByTestId('route-choice').count(), 0)
  await visible(page).fill('0')
  await chooseLength(page, 4)
  const random = await finishTrial(page, run, 32, 3, { screens: 4 })
  if (run.id === 'desktop') checkElapsedReward(run, random, 1)
  const next = await checkpoint(page, run.fr)
  assert.equal(next.id, run.stopped.id)
  assert.equal(next.inherited, run.stopped.total)
  assert.equal(next.trainingSeed, random.trainingSeed)
  assert.equal(await bot(page, 'resume').count(), 0)
  await graphicsOff(page, run)
  assert(await fullyRandom(page, run.fr).isChecked())
  assert.equal(random.plan.style, 'random')
  await compare(page, run)
  await editors(page, run)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow')
}

async function scenario(id, fr, fallback) {
  const started = performance.now()
  const viewport = fr ? { width: 360, height: 800 } : { width: 1440, height: 960 }
  const launchMode = fallback ? 'fallback' : 'chromium-default'
  const args = fallback ? ['--disable-webgl'] : []
  const ignoreDefaultArgs = fallback ? ['--enable-unsafe-swiftshader'] : []
  const run = { id, fr, fallback, viewport, launchMode, args, ignoreDefaultArgs, jobs: [], visibility: [], scenes: {}, shots: {} }
  run.remoteAttempts = { http: 0, https: 0, ws: 0, wss: 0 }
  report.runs.push(run)
  const fail = message => report.errors.push(id + ' ' + message)
  function blocked(target) {
    const scheme = new URL(target).protocol.slice(0, -1)
    if (Object.hasOwn(run.remoteAttempts, scheme)) run.remoteAttempts[scheme]++
    fail('Blocked ' + scheme + ' request')
  }
  let browser, context, page
  try {
    browser = await chromium.launch({ executablePath: CHROME_BIN || undefined, args, ignoreDefaultArgs })
    run.chromium = browser.version()
    context = await browser.newContext({
      viewport, locale: fr ? 'fr-FR' : 'en-US', reducedMotion: fr ? 'reduce' : 'no-preference',
      hasTouch: fr, isMobile: fr, offline: true, serviceWorkers: 'block', acceptDownloads: false,
    })
    context.setDefaultTimeout(20_000)
    const { cookies, origins } = await context.storageState({ indexedDB: true })
    run.initialStorage = { cookies: cookies.length, origins: origins.length }
    assert.deepEqual(run.initialStorage, { cookies: 0, origins: 0 })
    context.on('weberror', err => fail(err.error()))
    context.on('console', message => { if (message.type() === 'error') fail(message.text()) })
    context.on('requestfailed', req => fail(req.failure()?.errorText + ' ' + req.url().slice(0, 160)))
    await context.routeWebSocket('**/*', socket => {
      blocked(socket.url())
      return socket.close()
    })
    await context.route('**/*', route => {
      const target = route.request().url()
      if (target.split('#')[0] === url || /^(blob|data):/.test(target)) return route.continue()
      blocked(target)
      return route.abort()
    })
    await context.addInitScript(observeRenderer)
    await context.addInitScript(observeRoutes)
    page = await context.newPage()
    // Capture counts before the app can create its empty bot database.
    await page.addInitScript(() => {
      if (location.protocol !== 'file:' || window !== window.top) return
      const state = {
        protocol: location.protocol, online: navigator.onLine,
        local: localStorage.length, session: sessionStorage.length,
      }
      window.journeyProfile = indexedDB.databases().then(dbs => ({ ...state, databases: dbs.length }))
    })
    await journey(page, run)
    assert.deepEqual(run.remoteAttempts, { http: 0, https: 0, ws: 0, wss: 0 })
    run.finished = true
  } catch (error) {
    fail(error.stack)
    if (page && !page.isClosed()) await shot(page, run, 'failed').catch(e => fail(e.message))
  } finally {
    if (context) await context.close().catch(e => fail(e.message))
    if (browser) {
      await browser.close().catch(e => fail(e.message))
      run.closed = !browser.isConnected() && browser.contexts().length === 0
      if (!run.closed) fail('Browser teardown unconfirmed')
    }
    run.elapsedMs = elapsed(started)
    await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n')
    console.log(id, run.elapsedMs + ' ms', 'browser closed:', run.closed ?? 'never launched')
  }
}

if (flag === '--memory') scenarios.push('memory')
for (const id of only ? [only] : scenarios) await scenario(id, id === 'mobile', id === 'fallback')
console.log(join(out, 'report.json'))
for (const error of report.errors) console.error(error)
if (report.errors.length) process.exitCode = 1
