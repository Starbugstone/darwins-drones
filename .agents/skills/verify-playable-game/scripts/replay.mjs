// Drives the web build where play-preprod.mjs stops: watching both recordings, reading the saved
// network, and training the bot further after a reload. Run it through game-verify.sh.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { observeSaves, onWorker } from '../../../../frontend/verification/journey/workers.mjs'

const { chromium } = createRequire(process.env.PLAYWRIGHT_ROOT + '/package.json')('playwright')
const [address, offline, out] = process.argv.slice(2)
const base = new URL(address)
assert(base.protocol === 'http:' && base.hostname === '127.0.0.1' && offline && out, 'Run this through game-verify.sh')
const file = pathToFileURL(offline).href
const problems = []
const requests = []

const browser = await chromium.launch()
// The engine that launch built beside both versions of the game. Doctor checks that it hasn't changed.
const engine = await readFile(new URL('../generated/dd_web_bg.wasm', file), 'base64')
const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
context.setDefaultTimeout(30_000)
context.on('weberror', error => problems.push(String(error.error())))
context.on('response', response => { if (!response.ok()) problems.push(`${response.status()} ${response.url()}`) })
await context.route(/^(?:https?|file):/, route => {
  const target = route.request().url()
  requests.push(target)
  if (route.request().method() === 'GET' && (new URL(target).origin === base.origin || target.split('#')[0] === file)) return route.continue()
  problems.push('Unexpected request: ' + target)
  return route.abort()
})
// Keep the network that the worker sends, so the numbers on screen can be compared with it.
await context.addInitScript(() => {
  window.Worker = class extends Worker {
    constructor(...options) {
      super(...options)
      this.addEventListener('message', ({ data }) => {
        if (data?.champion) window.sentChampion = data.champion
        if (data?.snapshot?.sample) window.lastGroup = data.snapshot.sample
      })
    }
  }
})
// The worker starts from a copy of its code in the game's script, and drops that address at once.
// Keep the code, so the engine that really starts can be compared with the one that was built.
await context.addInitScript(() => {
  const create = URL.createObjectURL
  window.objects = new Map()
  URL.createObjectURL = object => {
    const url = create.call(URL, object)
    window.objects.set(url, object)
    return url
  }
})
await observeSaves(context)
const page = await context.newPage()
let workers = 0
let opened = 0
onWorker(page, () => { workers++ })
page.on('load', () => { opened++ })
const button = name => page.getByRole('button', { name, exact: true })
const bot = part => page.getByTestId('bot-' + part)
const network = part => page.getByTestId('network-' + part)
const slider = page.getByRole('slider', { name: 'Playback position' })
const position = () => slider.evaluate(el => el.valueAsNumber)
const step = text => console.log('ok', text)

async function capture(name, target = page) {
  await target.screenshot({ path: join(out, name + '.png'), animations: 'disabled' })
  await writeFile(join(out, name + '.aria.txt'), await target.locator('body').ariaSnapshot())
}

const panel = page.locator('#deck-panel')
const opener = name => page.locator('.opener[aria-controls=deck-panel]').nth(['bot', 'plan', 'results'].indexOf(name))

/** The dock opens the panel. Its tabs switch between Plan, Results and Bot. */
async function openPanel(name) {
  await (await panel.isVisible() ? page.locator('#tab-' + name) : opener(name)).click()
  await page.locator('#panel-' + name).waitFor()
}

async function closePanel() {
  if (await panel.isVisible()) await button('Close panel').click()
  await panel.waitFor({ state: 'hidden' })
}

async function panelByKeyboard() {
  await opener('plan').press('Enter')
  await page.locator('#tab-plan[aria-selected=true]:focus').waitFor()
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  await opener('plan').and(page.locator(':focus')).waitFor()
  step('the panel opens and closes by keyboard')
}

/**
 * The host can refuse a visitor's later requests. Each time the game opens, it must take only the
 * page and its script, with the fonts, Pip and the training worker inside. Nothing else may ask.
 */
function checkRequests(when) {
  const asked = requests.map(target => new URL(target).pathname.replace(/-[\w-]+\.js$/, ''))
  assert.deepEqual(asked, Array(opened).fill(['/', '/assets/index']).flat(), `${when} asked for other files`)
}

/** Follow a control that must start this build's own worker, with this build's engine inside. */
async function startsWorker(control) {
  const [worker] = await Promise.all([page.waitForEvent('worker'), control.click()])
  const url = worker.url()
  assert(url.startsWith('blob:' + base.origin + '/'), 'Expected a worker from the game’s script, not ' + url.slice(0, 100))
  const code = await page.evaluate(url => window.objects.get(url)?.text(), url)
  assert(code, 'The page did not make the code of this worker')
  assert.equal(code.split(';base64,' + engine).length - 1, 1, 'The worker must hold one copy of the engine that launch built')
  return worker
}

// The status is in the Bot panel, which stays on the page while it is closed.
const savedHere = () => page.locator('[data-testid=bot-status][data-state=saved]').waitFor({ state: 'attached' })

async function train(label, generations) {
  await openPanel('plan')
  await page.getByRole('spinbutton', { name: 'Pilots per generation' }).fill('16')
  const rounds = page.getByRole('spinbutton', { name: 'Generations' })
  await rounds.fill(String(generations))
  await rounds.press('Tab')
  // The training buttons ignore a press for half a second after others have come in their place.
  await delay(600)
  await startsWorker(button(label))
  await page.getByRole('heading', { name: 'Training complete', exact: true }).waitFor()
  await savedHere()
  checkRequests(label)
}

/** Read the bot from its panel and its scores from Record, and stay on Record. */
async function saved() {
  await openPanel('bot')
  assert.equal(await bot('memory').getAttribute('data-slot'), 'occupied')
  assert.equal(await bot('new').or(bot('list')).count(), 0, 'A guest must have only one bot')
  const id = await bot('current').getAttribute('data-id')
  assert.equal(await bot('current').locator('code').innerText(), '#' + id.slice(-6))
  const total = await bot('total').innerText()
  await openPanel('results')
  await page.getByRole('link', { name: /^Open the full record/ }).click()
  await page.locator('.history > summary').click()
  return { id, total, rows: await page.locator('.history tbody tr').allInnerTexts() }
}

async function backToTraining() {
  await page.getByTestId('back-to-training').click()
  await page.getByTestId('training-action').waitFor()
}

/** Open Brain from Record. The network must belong to the saved bot, and its worker must stop. */
async function openBrain({ id, total }) {
  const tabs = page.getByRole('navigation', { name: 'Bot pages' })
  const worker = await startsWorker(tabs.getByRole('link', { name: 'Brain', exact: true }))
  await page.locator('[data-testid=network-status][data-state=ready]').waitFor({ state: 'attached' })
  const { bot, generation, total: trained, storage } = await network('identity').evaluate(el => ({ ...el.dataset }))
  assert.deepEqual({ bot, generation, storage }, { bot: id, generation: '2', storage: 'browser' })
  assert.equal(trained, total.match(/\d+$/)[0])
  if (page.workers().includes(worker)) await worker.waitForEvent('close')
  checkRequests('Brain')
}

/** Choose one encoder weight by keyboard. Row 1, column 2 of its 29 inputs is number 31. */
async function readWeight() {
  for (const key of ['PageUp', 'Home', 'ArrowDown', 'ArrowRight', 'ArrowRight']) await network('matrix').press(key)
  const shown = await network('cell').evaluate(el => ({
    place: [el.dataset.row, el.dataset.col, el.dataset.index].map(Number),
    values: [...el.querySelectorAll('data')].map(item => Number(item.value)),
  }))
  assert.deepEqual(shown.place, [1, 2, 31])
  return shown.values
}

/** The same two numbers as the engine sent for that weight: now, and in the first champion. */
const sentWeights = () => page.evaluate(() => {
  const { weights, reference } = JSON.parse(window.sentChampion)
  return [weights[31], reference.weights[31]]
})

const caption = async () => (await page.locator('.scene-label').innerText()).trim()

/**
 * Playback moves to a newer group by itself when a flight ends. Pause first, then choose the last
 * generation, so that one recording is watched from start to end.
 */
async function openLatestGroup(generation) {
  await slider.fill('0')
  const shown = await caption()
  const newer = page.getByRole('button', { name: /^Show latest group/ })
  if (await newer.count()) await newer.click()
  await page.locator('.scene-label').filter({ hasText: new RegExp(`^\\s*Recorded flight · Gen ${generation}\\s*$`) }).waitFor()
  assert.equal(await newer.count(), 0, 'A newer group is still waiting')
  step(`group playback starts from generation ${generation} (first shown: ${shown})`)
}

/**
 * The recording must move by itself, hold on Pause and reach its end. Compare pictures of the cave
 * without the reaction portrait and the camera buttons, which change even if the cave is frozen.
 */
async function watch(name) {
  await closePanel()
  const stage = page.locator('.scene')
  const cave = () => stage.screenshot({ style: '.flight-portrait, .camera { visibility: hidden !important }' })
  const effects = button('Animated effects')
  await stage.scrollIntoViewIfNeeded()
  await slider.fill('0')
  assert.equal(await position(), 0)
  const recording = await caption()
  const end = Number(await slider.getAttribute('max'))
  const speed = page.getByRole('combobox', { name: 'Playback speed' })
  await speed.selectOption('1')
  const first = await cave()
  await stage.screenshot({ path: join(out, name + '-start.png') })
  await button('Play flight').click()
  await page.waitForFunction(() => document.querySelector('.timeline input').valueAsNumber >= 600)
  await button('Pause playback').click()
  const held = await position()
  assert(held < end, 'The recording ended before it could be paused')
  const later = await cave()
  await stage.screenshot({ path: join(out, name + '-playing.png') })
  assert(!first.equals(later), 'The cave did not change during playback')
  await delay(300)
  assert.equal(await position(), held, 'Pause did not hold the recording')
  assert(later.equals(await cave()), 'The cave kept moving while paused')

  // Without the moving scenery, only the flight itself can change the picture.
  assert.equal(await effects.getAttribute('aria-pressed'), 'true')
  await effects.click()
  assert.equal(await effects.getAttribute('aria-pressed'), 'false')
  const still = await cave()
  assert(!later.equals(still), 'Animated effects did not change the cave')
  await slider.fill('0')
  assert(!still.equals(await cave()), 'The pilots did not move')
  await effects.click()

  await speed.selectOption('2')
  await button('Play flight').click()
  await button('Replay flight').waitFor()
  assert.equal(await caption(), recording, 'Playback switched to another recording')
  assert.equal(Number(await slider.getAttribute('max')), end, 'The recording changed length during playback')
  assert.equal(await position(), end)
  await capture(name + '-end')
  step(`${name} plays, pauses at ${Math.round(held)} ms and ends at ${end} ms`)
}

try {
  await page.goto(base.href)
  await button('Teach Pip to fly').waitFor()
  assert.equal(await page.title(), 'Training · Darwin’s Drones')
  assert.equal(await page.getByText(/mock data|scripted replay/i).count(), 0, 'This is a mock, not the game')
  assert.equal(await panel.count(), 1, 'Expected the training page with its Plan, Results and Bot panels')
  assert.equal(await bot('current').or(bot('chooser')).count(), 0, 'Expected a new browser profile')

  await page.waitForFunction(() => {
    const pips = [...document.querySelectorAll('img.portrait')]
    return [...document.fonts].filter(font => font.status === 'loaded').length === 2 &&
      pips.length && pips.every(pip => pip.complete && pip.naturalWidth)
  })
  assert.equal(opened, 1)
  checkRequests('Opening the game')
  assert.match(await page.locator('#quick-cards').innerText(), /Explorer.*\+ Distance/)
  await page.locator('#choose-course').press('Enter')
  const plan = page.getByRole('dialog', { name: 'Training plan' })
  await plan.waitFor()
  assert.match(await plan.innerText(), /What earns points\?[\s\S]*Where\?/)
  assert.match(await plan.getByTestId('preview-body').innerText(), /Training locks this choice/)
  await delay(650)
  await page.keyboard.press('Escape')
  await plan.waitFor({ state: 'hidden' })
  await panelByKeyboard()
  await train('Start training', 2)
  step('the game opens with two requests, fonts and Pip included, and trains without another')
  assert.equal(await button('Sound').getAttribute('aria-pressed'), 'true', 'Sound must stay on until the player turns it off')

  await button('Simple view').click()
  const summary = page.getByTestId('champion-test')
  await summary.waitFor()
  assert.match(await summary.innerText(), /Same 8 new caves[\s\S]*First · Gen 1[\s\S]*\d \/ 8[\s\S]*Latest · Gen 2[\s\S]*\d \/ 8/)
  assert.match(await page.locator('.plain > b').innerText(), /12 shown of 16/)
  const tracks = await summary.locator('.result div').evaluateAll(rows => rows.map(row => row.getBoundingClientRect().width))
  assert.equal(tracks[0], tracks[1], 'Both champions need the same scale')
  await capture('simple-results')
  // A timed guide step can resize the cave between the two paused frames.
  await button('Skip guide').click()
  await openPanel('plan')
  await closePanel()
  await openLatestGroup(2)
  assert.match(await page.getByTestId('group-count').innerText(), /^12 shown of 16/)
  const pin = page.locator('.watch .pin')
  assert.equal(await pin.count(), 0)
  const next = button('Watch next pilot')
  await next.waitFor()
  const pilotNumber = () => page.locator('.watch').getAttribute('data-pilot')
  const original = await pilotNumber()
  await watch('group')
  assert.equal(await pilotNumber(), original)
  await slider.fill('0')
  await next.press('Enter')
  assert.equal(await pilotNumber(), String(await page.evaluate(() => window.lastGroup.pilots[1].slot + 1)))
  assert.equal(await position(), 0)
  await button('Display settings').click()
  const auto = page.getByTestId('auto-switch')
  assert.equal(await auto.isChecked(), false)
  await auto.check()
  await page.keyboard.press('Escape')
  await pin.click()
  assert.equal(await pin.getAttribute('aria-pressed'), 'true')
  // Inspect the selected track at the same instant, independently of the game's ranker.
  const chance = await page.evaluate(() => {
    const { tracks, pilots, trackProgress, otherEvents } = window.lastGroup
    const current = pilots.findIndex(p => p.slot + 1 === Number(document.querySelector('.watch').dataset.pilot))
    for (let t = Math.floor((tracks[current].at(-1)[0] - 1) / 100) * 100; t >= 0; t -= 100) {
      const progress = tracks.map((track, i) => track.at(-1)[0] <= t ? -1 :
        trackProgress[i][track.findLastIndex(point => point[0] <= t)])
      const i = progress.indexOf(Math.max(...progress))
      if (i === current) continue
      const hits = (i ? otherEvents[i - 1] : window.lastGroup.leadEvents).filter(e => e.kind === 'impact' && e.t <= t)
      return { t, pilot: pilots[i].slot + 1, hp: hits.at(-1)?.hp ?? 100, end: tracks[i].at(-1)[0] }
    }
  })
  if (chance) {
    await slider.fill(String(chance.t))
    await capture('watch-leader')
    await button('Watch leader').press('Enter')
    assert(await button('Watch leader').evaluate(el => el === document.activeElement), 'Keyboard focus left the pilot controls')
    assert.equal(await position(), chance.t)
    assert.equal(await slider.getAttribute('max'), String(chance.end))
    assert.equal(await page.locator('.watch').getAttribute('data-pilot'), String(chance.pilot))
    assert.equal(await page.locator('.flight-portrait .hp').innerText(), String(chance.hp))
    await capture('following-leader')
    step(`followed pilot #${chance.pilot} at ${chance.t} ms`)
  } else assert.fail('The second pilot already led at every frame including launch')
  await pin.click()
  assert.equal(await pin.getAttribute('aria-pressed'), 'false')
  await button('Compare flights').click()
  await page.locator('.scene-label').getByText('Unseen cave', { exact: true }).waitFor()
  await watch('comparison')
  await openPanel('results')
  const results = page.getByTestId('results')
  const [, seed] = (await results.getByRole('heading', { level: 2 }).innerText()).match(/^Same unseen cave #(\d+) \(cave seed\)$/)
  assert.deepEqual((await results.getByRole('heading', { level: 3 }).allTextContents()).map(text => text.trim()),
    ['First champion · Gen 1', 'Latest champion · Gen 2'])

  // Pause the comparison at one moment. Record and Brain must agree on what the bot remembered then.
  const moment = 500
  await slider.fill(String(moment))
  const before = await saved()
  assert.equal(before.rows.length, 2)
  await page.getByText(/^Replay memory/).click()
  const recorded = Number(await page.locator('.sample.latest .units dd').nth(3).innerText())
  await capture('record')

  await openBrain(before)
  await capture('brain')
  const [current, earlier] = await sentWeights()
  assert.deepEqual(await readWeight(), [current])
  await network('mode-change').click()
  assert.deepEqual(await readWeight(), [current, earlier, current - earlier])
  await capture('brain-weight')
  await network('mode-memory').click()
  assert.equal(await network('recording').getAttribute('data-seed'), seed, 'Brain shows a flight from another cave')
  assert.equal(await network('recording').getAttribute('data-missing'), '0')
  const time = network('recording').getByRole('slider')
  await time.fill(String(Math.min(moment, Number(await time.getAttribute('max')))))
  await page.locator('[data-unit=memory-3]').press('Enter')
  const remembered = Number(await network('now').getAttribute('value'))
  assert(remembered && Math.abs(remembered - recorded) < 0.0051, `Brain shows ${remembered} where Record shows ${recorded}`)
  await capture('brain-memory')
  await backToTraining()
  assert.equal(await position(), moment, 'Visiting the bot pages moved the paused comparison')
  step('Brain shows the saved network and what it remembered in the recorded flight')

  const started = workers
  assert.equal(started, 2, 'The first level and Brain must each start one new worker')
  await page.reload()
  await savedHere()
  await openPanel('plan')
  assert(await page.getByTestId('compare').isDisabled(), 'Recordings are not saved, so Compare must wait for new ones')
  await openPanel('bot')
  await capture('after-reload')
  assert.deepEqual(await saved(), before)
  assert.equal(workers, started, 'A worker started by itself after the reload')
  await openBrain(before)
  assert.deepEqual(await readWeight(), [current], 'The reload changed the network')
  assert(await network('mode-memory').isDisabled(), 'Recordings are not saved, so Brain has no flight to show')
  await backToTraining()
  step('the bot, its count, its scores and its network survive a reload')

  await train('Next level', 1)
  assert.equal(workers, started + 2, 'Brain and the next level must each start one new worker')
  await openPanel('bot')
  assert.match(await bot('origin').innerText(), /^Generations inherited · 2 /)
  assert.match(await bot('total').innerText(), /3$/)
  assert.equal(await bot('current').getAttribute('data-id'), before.id)
  assert.match(await page.getByTestId('group-origins').innerText(), /^Gen 1 · 1 unchanged · .*First pilot inherited from the previous level$/)
  await capture('next-level')
  step('the next level trains the saved population')

  const other = await context.newPage()
  await other.goto(file)
  await other.locator('.opener.badge').click()
  await other.locator('[data-testid=bot-memory][data-slot=empty]').waitFor()
  assert.equal(await other.getByTestId('bot-current').or(other.getByTestId('bot-chooser')).count(), 0, 'The offline file must not see web saves')
  await capture('offline-has-no-web-bot', other)
  await other.close()
  step('the offline file keeps separate saves')
  assert.deepEqual(problems, [])
  console.log(`Chromium ${browser.version()} passed web playback, read the saved network and continued the bot.`)
} catch (error) {
  for (const [index, tab] of context.pages().entries()) {
    await capture(index ? `failure-tab-${index + 1}` : 'failure', tab).catch(() => {})
  }
  for (const problem of problems) console.error(problem)
  throw error
} finally {
  await browser.close()
}
