// Drives the web build where play-preprod.mjs stops: watching both recordings, and training a
// saved bot further after a reload. Run it through game-verify.sh.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(process.env.PLAYWRIGHT_ROOT + '/package.json')('playwright')
const [address, offline, out] = process.argv.slice(2)
const base = new URL(address)
assert(base.protocol === 'http:' && base.hostname === '127.0.0.1' && offline && out, 'Run this through game-verify.sh')
const file = pathToFileURL(offline).href
const problems = []

const browser = await chromium.launch()
const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
context.setDefaultTimeout(30_000)
context.on('weberror', error => problems.push(String(error.error())))
context.on('response', response => { if (!response.ok()) problems.push(`${response.status()} ${response.url()}`) })
await context.route(/^(?:https?|file):/, route => {
  const target = route.request().url()
  if (route.request().method() === 'GET' && (new URL(target).origin === base.origin || target.split('#')[0] === file)) return route.continue()
  problems.push('Unexpected request: ' + target)
  return route.abort()
})
const page = await context.newPage()
const button = name => page.getByRole('button', { name, exact: true })
const bot = part => page.getByTestId('bot-' + part)
const slider = page.getByRole('slider', { name: 'Playback position' })
const position = () => slider.evaluate(el => el.valueAsNumber)
const rows = () => page.locator('.history tbody tr').allTextContents()
const step = text => console.log('ok', text)

async function capture(name, target = page) {
  await target.screenshot({ path: join(out, name + '.png'), animations: 'disabled' })
  await writeFile(join(out, name + '.aria.txt'), await target.locator('body').ariaSnapshot())
}

async function train(label, generations) {
  await page.getByRole('spinbutton', { name: 'Pilots per generation' }).fill('16')
  const rounds = page.getByRole('spinbutton', { name: 'Generations' })
  await rounds.fill(String(generations))
  await rounds.press('Tab')
  const [worker] = await Promise.all([page.waitForEvent('worker'), button(label).click()])
  assert.match(new URL(worker.url()).pathname, /^\/assets\/training\.worker-/, 'Expected the web build’s own worker')
  await page.getByRole('heading', { name: 'Training complete', exact: true }).waitFor()
  await page.locator('[data-testid=bot-status][data-state=saved]').waitFor()
}

const saved = async () => ({ id: await bot('select').inputValue(), total: await bot('total').innerText(), rows: await rows() })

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

/** The recording must move by itself, change the picture, hold on Pause and reach its end. */
async function watch(name) {
  const stage = page.locator('.scene')
  await stage.scrollIntoViewIfNeeded()
  await slider.fill('0')
  assert.equal(await position(), 0)
  const recording = await caption()
  const end = Number(await slider.getAttribute('max'))
  const first = await stage.screenshot()
  await writeFile(join(out, name + '-start.png'), first)
  await button('Play flight').click()
  await page.waitForFunction(() => document.querySelector('.timeline input').valueAsNumber >= 600)
  await button('Pause playback').click()
  const held = await position()
  const later = await stage.screenshot()
  await writeFile(join(out, name + '-playing.png'), later)
  assert(!first.equals(later), 'The picture did not change during playback')
  await delay(300)
  assert.equal(await position(), held, 'Pause did not hold the recording')
  assert(held < end, 'The recording ended before it could be paused')
  await page.getByRole('combobox', { name: 'Playback speed' }).selectOption('2')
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
  await button('Start training').waitFor()
  assert.equal(await page.title(), 'Training · Darwin’s Drones')
  assert.equal(await page.getByText(/mock data|scripted replay/i).count(), 0, 'This is a mock, not the game')
  assert.equal(await bot('select').count(), 0, 'Expected a new browser profile')
  await train('Start training', 2)

  await openLatestGroup(2)
  assert.match(await page.getByTestId('group-count').innerText(), /^12 shown of 16/)
  await watch('group')
  await button('Compare flights').click()
  await page.getByText('Unseen cave', { exact: true }).waitFor()
  await watch('comparison')
  const results = page.getByTestId('results')
  assert.match(await results.getByRole('heading', { level: 2 }).innerText(), /^Same unseen cave #\d+ \(cave seed\)$/)
  assert.deepEqual((await results.getByRole('heading', { level: 3 }).allTextContents()).map(text => text.trim()),
    ['First champion · Gen 1', 'Latest champion · Gen 2'])

  const before = await saved()
  assert.equal(before.rows.length, 2)
  await page.reload()
  await page.locator('[data-testid=bot-status][data-state=saved]').waitFor()
  assert.deepEqual(await saved(), before)
  assert(await page.getByTestId('compare').isDisabled(), 'Recordings are not saved, so Compare must wait for new ones')
  await capture('after-reload')
  step('the bot, its count and its scores survive a reload')

  await train('Next level', 1)
  assert.match(await bot('origin').innerText(), /^Generations inherited · 2 /)
  assert.match(await bot('total').innerText(), /3$/)
  assert.equal(await bot('select').inputValue(), before.id)
  assert.match(await page.getByTestId('group-origins').innerText(), /^Gen 1 · 1 unchanged · .*First pilot inherited from the previous level$/)
  await capture('next-level')
  step('the next level trains the saved population')

  const other = await context.newPage()
  await other.goto(file)
  await other.locator('[data-testid=bot-status][data-state=local]').waitFor()
  assert.equal(await other.getByTestId('bot-select').count(), 0, 'The offline file must not see web saves')
  await capture('offline-has-no-web-bot', other)
  await other.close()
  step('the offline file keeps separate saves')
  assert.deepEqual(problems, [])
  console.log(`Chromium ${browser.version()} passed web playback and continued a saved bot.`)
} catch (error) {
  for (const [index, tab] of context.pages().entries()) {
    await capture(index ? `failure-tab-${index + 1}` : 'failure', tab).catch(() => {})
  }
  for (const problem of problems) console.error(problem)
  throw error
} finally {
  await browser.close()
}
