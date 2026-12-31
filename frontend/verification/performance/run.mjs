import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { cpus } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { choice, closePanel, compact, deck, panel, settled, visibleCount } from '../journey/deck.mjs'
import { observeSaves, onWorker } from '../journey/workers.mjs'
import { cadence, motion, round } from './metrics.mjs'

const { PLAYWRIGHT_ROOT, CHROME_BIN, BUILD_REVISION } = process.env
const { values, positionals: [file, ...extra] } = parseArgs({
  allowPositionals: true,
  options: {
    visible: { type: 'string', default: '12' }, generations: { type: 'string', default: '5' },
    population: { type: 'string', default: '256' }, screens: { type: 'string', default: '2' },
    mobile: { type: 'boolean', default: false }, fallback: { type: 'boolean', default: false },
    swiftshader: { type: 'boolean', default: false },
  },
})
const { mobile, fallback, swiftshader } = values
assert(!(fallback && swiftshader), 'Choose either --fallback or --swiftshader')
const visible = Number(values.visible), generations = Number(values.generations)
const population = Number(values.population), screens = Number(values.screens)
assert(isAbsolute(file ?? '') && /\.html?$/i.test(file) && !extra.length &&
  /^\d+$/.test(values.visible) && visible <= Math.min(64, population) &&
  /^\d+$/.test(values.population) && population >= 16 && population <= 1024 &&
  /^[2-6]$/.test(values.screens) &&
  /^\d+$/.test(values.generations) && generations >= 1 && generations <= 100,
  'Usage: node run.mjs /absolute/index.html [--population=16..1024] [--visible=0..64] [--generations=1..100] ' +
  '[--screens=2..6] [--mobile] [--swiftshader | --fallback]')
const launchMode = fallback ? 'fallback' : swiftshader ? 'swiftshader' : 'chromium-default'
const args = fallback ? ['--disable-webgl'] : swiftshader
  ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []
const ignoreDefaultArgs = fallback ? ['--enable-unsafe-swiftshader'] : []
assert(isAbsolute(PLAYWRIGHT_ROOT ?? ''), 'Set PLAYWRIGHT_ROOT to the directory containing node_modules')
const require = createRequire(import.meta.url)
const pkg = join(PLAYWRIGHT_ROOT, 'node_modules/playwright')
const { chromium } = require(pkg)
const viewport = mobile ? { width: 360, height: 800 } : { width: 1440, height: 960 }
const report = {
  revision: BUILD_REVISION, htmlSha256: createHash('sha256').update(await readFile(file)).digest('hex'),
  host: [process.platform, process.arch, cpus()[0]?.model], node: process.version,
  playwright: require(join(pkg, 'package.json')).version, mobile, viewport, fallback,
  launchMode, args, ignoreDefaultArgs, renderer: null,
  generationSignal: 'dock.data-generation', course: 'chamber', screens, population, pace: 'balanced', generations, visible, workers: 0, errors: [],
}

// Observe the game's own context requests. Asking a blank canvas for WebGL could create it.
function observeContexts() {
  const types = new WeakMap()
  window.markerFrame = null
  const original = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (...args) {
    const context = original.apply(this, args)
    if (context && !types.has(this)) {
      types.set(this, args[0])
      // Both renderers draw Pip's ring at the translated origin on the 2D
      // overlay. Observe the draw without reading back pixels or forcing layout.
      if (args[0] === '2d' && this.matches('.dd-stage canvas')) {
        const arc = context.arc
        context.arc = function (x, y, ...rest) {
          arc.call(this, x, y, ...rest)
          if (x === 0 && y === 0) window.markerFrame = document.timeline.currentTime
        }
      }
    }
    return context
  }
  window.contextType = canvas => types.get(canvas)
}

// Score rows live on Record. Keep the cave on screen and use the generation
// counter in the training dock, from the Start gesture to the final update.
function arm(button, { visible, generations }) {
  let scene, inView = false
  const view = new IntersectionObserver(entries => {
    inView = entries.at(-1).intersectionRatio >= .99
  }, { threshold: .99 })
  const heap = () => performance.memory?.usedJSHeapSize ?? null
  const frames = [], playing = [], boundaries = [], tasks = []
  const record = entries => tasks.push(...entries.map(e => [e.startTime, e.duration]))
  const observer = PerformanceObserver.supportedEntryTypes.includes('longtask')
    ? new PerformanceObserver(list => record(list.getEntries())) : null
  let start, end, frame, last, timeline, firstDraw, before, after
  let marker = window.markerFrame
  function tick(now) {
    if (last !== undefined) frames.push(now - last)
    last = now
    // Continuing after a graphics-off unlock run mounts the stage on Start.
    if (!scene) {
      scene = document.querySelector('.scene')
      if (scene) {
        scene.scrollIntoView({ block: 'center' })
        view.observe(scene)
      }
    }
    if (!timeline?.isConnected) timeline = document.querySelector('.timeline input')
    const active = inView && !document.hidden && timeline &&
      timeline.closest('.timeline').querySelector('button')?.getAttribute('aria-label') === 'Pause playback'
    // The game's callback can run after this one. Keep the draw's frame
    // timestamp, so a stall isn't shifted to the next interval.
    if (active && window.markerFrame !== marker && window.markerFrame >= start) {
      firstDraw ??= window.markerFrame
      playing.push([window.markerFrame, timeline.valueAsNumber])
    } else if (playing.at(-1)) {
      playing.push(null)
    }
    marker = window.markerFrame
    frame = requestAnimationFrame(tick)
  }
  // On a phone, Train is in a sheet over the dock.
  const dock = document.querySelector('[data-testid=dock]')
  let running = false
  const scores = new MutationObserver(() => {
    const count = Number(dock.dataset.generation)
    // Admission may leave the unlock level's last count visible for a turn.
    if (dock.dataset.phase === 'running' && count === 0) running = true
    if (!running || count !== boundaries.length + 1) return
    boundaries.push(performance.now())
    if (count === generations) {
      end = boundaries.at(-1)
      after = heap()
      if (visible) cancelAnimationFrame(frame)
      view.disconnect()
      scores.disconnect()
    }
  })
  button.addEventListener('click', () => {
    start = performance.now()
    before = heap()
    observer?.observe({ type: 'longtask' })
    scores.observe(dock, { attributes: true, attributeFilter: ['data-generation', 'data-phase'] })
    if (visible) frame = requestAnimationFrame(tick)
  }, { capture: true, once: true })

  window.measurement = () => {
    if (!end) throw Error('Missing final score timestamp')
    if (observer) record(observer.takeRecords())
    observer?.disconnect()
    return {
      elapsedMs: end - start, generationMs: boundaries.map((t, i) => t - (boundaries[i - 1] ?? start)),
      start, firstDraw,
      frames, playing, heapBytes: { before, after },
      longTasks: observer ? tasks.filter(([t, ms]) => t < end && t + ms > start).map(([, ms]) => ms) : null,
    }
  }
}

async function train(page) {
  await page.goto(pathToFileURL(file).href)
  let action = page.getByTestId('training-action')
  const pilotsInput = page.getByRole('spinbutton', { name: /Pilots per generation/ })
  const rounds = page.getByRole('spinbutton', { name: /Generations/ })
  const route = page.getByTestId('route-length').locator('strong')
  const status = page.getByTestId('bot-status')
  await action.waitFor()
  await panel(page, 'plan')
  assert(await page.getByRole('radio', { name: 'Open chamber', exact: true }).isChecked())
  assert.equal(await pilotsInput.inputValue(), '256')
  assert.equal(await (await visibleCount(page)).inputValue(), '12')
  await panel(page, 'plan')
  assert.equal(await route.innerText(), '2 screens')
  assert.equal(await page.getByRole('combobox', { name: mobile ? 'Training pace' : 'Pace', exact: true }).inputValue(), report.pace)

  async function configure(size, length, shown) {
    await panel(page, 'plan')
    await pilotsInput.fill(String(size))
    await rounds.fill(String(length))
    await rounds.press('Tab')
    assert.equal(await pilotsInput.inputValue(), String(size))
    assert.equal(await rounds.inputValue(), String(length))
    // On a phone this moves to the flight options once there is a flight.
    const count = await visibleCount(page)
    await count.fill(String(shown))
    await count.press('Tab')
    assert.equal(await count.inputValue(), String(shown))
    await panel(page, 'plan')
  }

  async function run() {
    await Promise.all([page.waitForEvent('worker'), page.keyboard.press('Enter')])
    await page.locator('.report h1').filter({ hasText: /Training (complete|interrupted)/ }).waitFor({ timeout: 300_000 })
    const result = await page.locator('.report').innerText()
    assert(result.includes('Training complete'), result)
  }
  // In the dock of a large screen, and in a phone's Results.
  const seed = async () => Number(await page.getByTestId('run-seed').getAttribute('data-seed'))

  if (screens > 2) {
    // Unlock longer plans through the same bot's lifetime progress.
    report.unlock = { screens: 2, population: 16, generations: (screens - 2) * 5, visible: 0 }
    await configure(report.unlock.population, report.unlock.generations, report.unlock.visible)
    await deck(page)
    await action.focus()
    await run()
    report.unlock.seed = await seed()
    await page.locator('[data-testid=bot-status][data-state=saved]').waitFor({ state: 'attached' })
    await panel(page, 'plan')
    for (let size = 2; size < screens; size++) await page.getByTestId('route-add').click()
  }
  await configure(population, generations, visible)
  assert.equal(await route.innerText(), screens + ' screens')
  report.planSeed = Number(await page.getByTestId('route-seed').inputValue())
  assert(Number.isInteger(report.planSeed) && report.planSeed > 0)
  await closePanel(page)
  if (screens > 2 && await compact(page)) {
    // A phone asks where to go next. The button that starts the level is under the answers.
    await choice(page)
    action = page.getByTestId('choice-train')
  }
  await settled(page)
  await action.focus()
  const stage = page.locator('.scene')
  if (!visible) assert.equal(await page.locator('.dark-view strong').innerText(), 'Group graphics off')
  onWorker(page, () => report.workers++)
  await action.evaluate(arm, { generations, visible })
  await run()
  const sample = await page.evaluate(() => window.measurement())
  report.elapsedMs = round(sample.elapsedMs)
  report.generationMs = sample.generationMs.map(round)
  if (visible) {
    const { first, intervals } = motion(sample.playing)
    report.firstDrawMs = sample.firstDraw == null ? null : round(sample.firstDraw - sample.start)
    report.firstMotionMs = first == null ? null : round(first - sample.start)
    report.playingRaf = cadence(intervals)
    report.pageRaf = cadence(sample.frames)
  } else {
    report.playingRaf = null
  }
  report.heapBytes = sample.heapBytes
  const tasks = sample.longTasks
  report.mainLongTasks = tasks && {
    count: tasks.length, totalMs: tasks.reduce((sum, ms) => sum + ms, 0), worstMs: Math.max(0, ...tasks),
  }
  await panel(page, 'results')
  // Match labels so extra readouts can appear anywhere in Run details.
  const details = await page.getByTestId('training-performance').locator('.details dt').evaluateAll(labels =>
    Object.fromEntries(labels.map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()])))
  const [checkpoint] = await page.locator(`[data-testid=run-save][data-generation="${generations}"] dd`).allTextContents()
  report.gameSecondsPerSecond = details['Game seconds / s'] ?? null
  report.pilots = Number(details['Pilots evaluated'].replaceAll(',', ''))
  report.pilotsPerSecond = round(report.pilots * 1000 / sample.elapsedMs)
  report.completed = Number(details['Completed generations'])
  report.seed = await seed()
  report.checkpointBytes = checkpoint ? Number(checkpoint.replace(/,| bytes/g, '')) : null
  await page.locator('[data-testid=bot-status]:not([data-state=saving])').waitFor({ state: 'attached' })
  report.saveState = await status.getAttribute('data-state')
  assert.equal(report.workers, 1)
  assert.equal(details['Training workers'], '0')
  assert.equal(report.completed, generations)
  assert.equal(report.generationMs.length, generations)
  assert.equal(report.pilots, generations * report.population)
  assert(Number.isInteger(report.seed))
  assert.equal(details['Latest group / visible limit'], visible ? visible + ' / ' + visible : 'Off')
  if (visible) {
    const contexts = await stage.locator('canvas:visible').evaluateAll(nodes => nodes.map(window.contextType))
    assert(contexts.includes('2d'), 'Missing cave layers')
    report.renderer = contexts.includes('webgl2') ? 'webgl2' : '2d'
    if (swiftshader) assert.equal(report.renderer, 'webgl2')
    if (fallback) assert.equal(report.renderer, '2d')
    const description = await stage.getByRole('img').getAttribute('aria-label')
    assert(description.startsWith('Training, generation ') && description.includes('Showing ' + visible + ' pilot'))
    assert(description.includes('Course of ' + screens + ' sections'), 'Unexpected recorded course length')
    if (generations > 1) assert(report.playingRaf.count, 'No advancing on-screen flight during training')
  } else {
    report.renderer = 'off'
    assert.equal(await stage.count(), 0)
  }
  assert.equal(report.saveState, 'saved')
  assert(report.checkpointBytes > 0, 'Missing final checkpoint')
}

let browser
try {
  browser = await chromium.launch({ executablePath: CHROME_BIN || undefined, args, ignoreDefaultArgs })
  report.chromium = browser.version()
  const context = await browser.newContext({
    viewport, isMobile: mobile, hasTouch: mobile, locale: 'en-US', reducedMotion: 'no-preference',
    offline: true, serviceWorkers: 'block', acceptDownloads: false,
  })
  context.on('weberror', err => report.errors.push(String(err.error())))
  context.on('console', msg => { if (msg.type() === 'error') report.errors.push(msg.text()) })
  await observeSaves(context)
  await context.addInitScript(observeContexts)
  await train(await context.newPage())
} catch (error) {
  report.errors.push(error.message)
} finally {
  await browser?.close().catch(error => report.errors.push(error.message))
  if (browser?.isConnected()) report.errors.push('Browser teardown unconfirmed')
  if (report.errors.length) process.exitCode = 1
  console.log(JSON.stringify(report))
}
