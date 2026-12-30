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
  const workers = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('requestfailed', request => errors.push(`Failed to load ${request.url()}`))
  page.on('response', response => {
    if (!response.ok()) errors.push(`${response.status()} ${response.url()}`)
  })
  await page.route('**/*', route => {
    const request = route.request()
    const { origin, pathname } = new URL(request.url())
    if (origin !== base || request.method() !== 'GET') {
      errors.push('Unexpected request: ' + request.url())
      return route.abort()
    }
    if (pathname.startsWith('/assets/training.worker-')) workers.push(request.url())
    return route.continue()
  })

  await page.goto(base + '/')
  await page.getByTestId('bot-total').waitFor()
  assert.equal(await page.getByTestId('bot-select').count(), 0)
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

  await page.getByRole('spinbutton', { name: 'Pilots per generation' }).fill('16')
  const rounds = page.getByRole('spinbutton', { name: 'Generations' })
  await rounds.fill('1')
  await rounds.press('Tab')
  assert.deepEqual(workers, [], 'Training worker fetched before Start')
  assert.equal(page.workers().length, 0)
  const [worker] = await Promise.all([
    page.waitForEvent('worker'),
    page.getByRole('button', { name: 'Start training', exact: true }).click(),
  ])
  await page.getByRole('heading', { name: 'Training complete', exact: true }).waitFor()
  assert.deepEqual(workers, [worker.url()])

  async function savedBot() {
    await page.locator('[data-testid=bot-status][data-state=saved]').waitFor()
    return {
      id: await page.getByTestId('bot-select').inputValue(),
      origin: await page.getByTestId('bot-origin').innerText(),
      scores: await page.locator('.history tbody tr').allTextContents(),
    }
  }
  const saved = await savedBot()
  assert(saved.id && saved.origin && saved.scores.length === 1)
  await page.reload()
  assert.deepEqual(await savedBot(), saved)
  assert.equal(workers.length, 1, 'Reload started another worker')
  assert.deepEqual(errors, [])
  console.log(`Chromium ${browser.version()} passed credits, fonts, lazy training and bot recovery.`)
} finally {
  await browser.close()
}
