// Exercise the real web entry point in the disposable Apache release.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { chromium } = createRequire(process.env.PLAYWRIGHT_ROOT + '/package.json')('playwright')
const base = process.argv[2]
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/)
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ locale: 'en-US' })
  page.setDefaultTimeout(90_000)
  const errors = []
  const workerRequests = []
  const workers = []
  page.on('worker', worker => workers.push(worker.url()))
  page.on('pageerror', error => errors.push(error.message))
  page.on('requestfailed', request => errors.push(`Failed to load ${request.url()}`))
  page.on('response', response => {
    if (!response.ok()) errors.push(`${response.status()} ${response.url()}`)
  })
  await page.context().routeWebSocket('**/*', socket => {
    errors.push('Unexpected WebSocket: ' + socket.url())
    return socket.close()
  })
  await page.context().route('**/*', route => {
    const request = route.request()
    const { origin, pathname, search } = new URL(request.url())
    const asset = /^\/assets\/[\w.-]+$/.test(pathname)
    if (origin !== base || request.method() !== 'GET' || search || !(pathname === '/' || asset)) {
      errors.push('Unexpected request: ' + request.url())
      return route.abort()
    }
    if (pathname.startsWith('/assets/training.worker-')) workerRequests.push(request.url())
    return route.continue()
  })

  // The pinned release shows the plan, saved bots and scores together. The
  // flight deck has separate panels and a Record page. Never retry a failed
  // check against the other layout.
  await page.goto(base + '/')
  const bot = part => page.getByTestId('bot-' + part)
  const total = bot('total').locator('b')
  await total.waitFor({ state: 'attached' })
  const layout = page.locator('section.activity, #deck-panel')
  assert.equal(await layout.count(), 1, 'Expected exactly one known training layout')
  const deck = await layout.getAttribute('id') === 'deck-panel'
  const openBot = async () => {
    if (deck) await page.locator('.opener.badge[aria-controls=deck-panel]').click()
  }

  await openBot()
  await total.waitFor()
  assert.equal(await total.innerText(), '0')
  assert.equal(await bot('status').getAttribute('data-state'), 'local')
  assert.equal(await bot('select').or(bot('current')).count(), 0)
  assert.equal(await bot('name').inputValue(), 'Pip')
  await bot('name').fill('Orbit')
  if (deck) await page.locator('#tab-plan').click()
  await page.getByRole('spinbutton', { name: 'Pilots per generation' }).fill('16')
  const rounds = page.getByRole('spinbutton', { name: 'Generations' })
  await rounds.fill('1')
  await rounds.press('Tab')
  assert.deepEqual(workerRequests, [], 'Training worker fetched before Start')
  assert.deepEqual(workers, [], 'Worker started before Start')
  const [worker] = await Promise.all([
    page.waitForEvent('worker'),
    page.getByRole('button', { name: 'Start training', exact: true }).click(),
  ])
  await page.getByRole('heading', { name: 'Training complete', exact: true }).waitFor()
  assert.deepEqual(workerRequests, [worker.url()])
  assert.deepEqual(workers, [worker.url()])

  async function savedBot() {
    await openBot()
    await page.locator('[data-testid=bot-status][data-state=saved]').waitFor()
    assert.equal(await total.innerText(), '1')
    const origin = await bot('origin').innerText()
    assert.match(origin, /^First level · Seed [1-9]\d* \(training\)$/)
    const current = deck ? bot('current') : bot('select')
    const id = deck ? await current.getAttribute('data-id') : await current.inputValue()
    assert.match(id?.replaceAll('-', ''), /^[\da-f]{32}$/)
    const suffix = '#' + id.slice(-6)
    if (deck) {
      assert.equal(await current.locator('code').innerText(), suffix)
      assert.equal(await current.locator('bdi').innerText(), 'Orbit')
      // Go straight to Record. Opening Brain would start its own worker.
      await page.locator('#tab-results').click()
      await page.getByRole('link', { name: /Open the full record/ }).click()
    } else {
      assert.equal((await current.locator('option:checked').textContent()).trim(), suffix + ' · Orbit')
    }
    await page.locator('.history > summary').click()
    const scores = await page.locator('.history tbody tr').evaluate(row => [...row.cells].map(cell => cell.innerText))
    assert.equal(scores[0], '1')
    assert.equal(scores.length, 6)
    assert(scores.every(value => /\d/.test(value)))
    return { id, origin, scores }
  }
  const saved = await savedBot()
  const notices = page.getByTestId('notices')
  await notices.getByText('Credits and licenses', { exact: true }).click()
  assert.deepEqual(await notices.locator('h2').allTextContents(), ['Interface and graphics', 'Flight engine', 'Fonts'])
  for (const font of ['Manrope', 'Exo 2']) {
    await notices.getByText(font, { exact: true }).click()
  }
  assert.equal(await notices.locator('pre:visible').count(), 2)
  assert.equal(await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts].filter(font => font.status === 'loaded').length
  }), 2)

  if (deck) {
    await page.getByRole('link', { name: 'Training', exact: true }).click()
    await page.getByTestId('training-action').waitFor()
  }
  await page.reload()
  assert.deepEqual(await savedBot(), saved)
  assert.deepEqual(workerRequests, [worker.url()], 'Unexpected worker fetch after training')
  assert.deepEqual(workers, [worker.url()], 'Unexpected worker after training')
  assert.deepEqual(errors, [])
  console.log(`Chromium ${browser.version()} passed credits, fonts, lazy training and bot recovery.`)
} finally {
  await browser.close()
}
