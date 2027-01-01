// Plays the web build and counts requests on the server. Playwright's routing
// would turn off the browser's cache, so nothing is intercepted here.
import assert from 'node:assert/strict'
import { readdir, readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { isAbsolute, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { insist, panel, settled } from '../journey/deck.mjs'
import { observeSaves, onWorker, saveWorkers } from '../journey/workers.mjs'
import { checkAdvanced, checkRefused, checkRestored } from './checks.mjs'

const [dist, ...extra] = process.argv.slice(2)
assert(isAbsolute(dist ?? '') && !extra.length, 'Usage: node run.mjs /absolute/frontend/dist')
const { chromium } = createRequire(process.env.PLAYWRIGHT_ROOT + '/package.json')('playwright')
const day = 86_400_000
const seenIn = (steps, ...names) => names.flatMap(name => steps[name]).map(({ path, status }) => status + ' ' + path)
const script = /^200 \/assets\/index-[\w-]+\.js$/
const savedBot = page => page.locator('[data-testid=bot-status][data-state=saved]').waitFor({ state: 'attached' })

const browser = await chromium.launch()
try {
  const files = new Map()
  for (const name of (await readdir(dist, { recursive: true })).sort()) {
    if ((await stat(join(dist, name))).isFile()) files.set('/' + name, await readFile(join(dist, name)))
  }
  const report = {
    chromium: browser.version(),
    files: Object.fromEntries([...files].map(([path, body]) => [path, { bytes: body.length, gzip: gzipSync(body).length }])),
    // Without a cache lifetime, the browser guesses one from the age of the file.
    justDeployed: await visit(files, 0),
    deployedLastMonth: await visit(files, 30 * day),
    blockedAfterOpening: await blocked(files),
  }
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}

// Same caching headers as site/.htaccess and Apache's defaults.
async function host(files, age) {
  const changed = new Date(Date.now() - age).toUTCString()
  const site = { log: [], limit: Infinity }
  const server = createServer((request, response) => {
    const path = request.url === '/' ? '/index.html' : request.url
    const body = request.method === 'GET' ? files.get(path) : undefined
    const etag = body && `"${body.length.toString(16)}-${age}"`
    const status = site.log.length >= site.limit ? 429 : !body ? 404 : request.headers['if-none-match'] === etag ? 304 : 200
    site.log.push({ path, status, bytes: status === 200 ? body.length : 0 })
    if (status === 429 || status === 404) return response.writeHead(status, { 'Content-Type': 'text/plain' }).end('Refused')
    const headers = { ETag: etag, 'Last-Modified': changed }
    if (path.endsWith('.html')) headers['Cache-Control'] = 'no-cache'
    if (status === 304) return response.writeHead(304, headers).end()
    headers['Content-Type'] = path.endsWith('.html') ? 'text/html' : 'text/javascript'
    response.writeHead(200, { ...headers, 'Content-Length': body.length }).end(body)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  site.base = `http://127.0.0.1:${server.address().port}`
  site.close = () => { server.close(); server.closeAllConnections() }
  return site
}

// A new context starts with an empty cache and no saves.
async function play(files, age, run) {
  const site = await host(files, age)
  const context = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block' })
  context.setDefaultTimeout(30_000)
  const problems = []
  context.on('weberror', error => problems.push(String(error.error())))
  context.on('request', request => {
    if (!/^(?:data|blob):/.test(request.url()) && new URL(request.url()).origin !== site.base) problems.push('Left the site: ' + request.url())
  })
  const engines = []
  await observeSaves(context)
  context.on('page', page => onWorker(page, worker => engines.push(worker.url())))
  const steps = {}
  let seen = 0
  // Run one part of the visit and keep the requests it made.
  async function step(name, act) {
    const result = await act()
    steps[name] = site.log.slice(seen)
    seen = site.log.length
    return result
  }
  try {
    await run({ page: await context.newPage(), context, site, step, steps, engines })
    assert.deepEqual(problems, [])
    assert.equal(seen, site.log.length, 'A request arrived after its step ended')
    return steps
  } finally {
    await context.close()
    site.close()
  }
}

async function open(page, base) {
  await page.goto(base + '/')
  await page.getByTestId('training-action').waitFor()
  await artwork(page)
}

// A refused font or picture leaves the page working, so ask the browser about each one.
// Text that names a font the page doesn't have would silently use another one.
async function artwork(page) {
  const { fonts, names, broken } = await page.evaluate(async () => {
    await document.fonts.ready
    const pictures = await Promise.allSettled([...document.images].map(image => image.decode()))
    return {
      fonts: [...document.fonts].map(font => font.status + ' ' + font.family.replaceAll('"', '')).sort(),
      names: [...new Set([...document.body.querySelectorAll('*')].filter(element => element.checkVisibility() && element.innerText?.trim())
        .map(element => getComputedStyle(element).fontFamily.split(',')[0].replaceAll('"', '')))].sort(),
      broken: pictures.filter(({ status }) => status === 'rejected').length,
    }
  })
  assert.deepEqual(fonts, ['loaded Exo 2', 'loaded Manrope'], 'Each font must load once')
  assert.deepEqual(names, ['Exo 2', 'Manrope'], 'Text names a font the page does not have')
  assert.equal(broken, 0, 'A picture did not load')
}

async function train(page) {
  await panel(page, 'bot')
  await page.getByTestId('bot-name').fill('Orbit')
  await panel(page, 'plan')
  await page.getByRole('spinbutton', { name: 'Pilots per generation' }).fill('16')
  const rounds = page.getByRole('spinbutton', { name: 'Generations' })
  await rounds.fill('1')
  await rounds.press('Tab')
  await page.getByRole('button', { name: 'Start training', exact: true }).click()
  await page.getByRole('heading', { name: 'Training complete', exact: true }).waitFor()
  await savedBot(page)
}

// Every training run starts a new worker. Give its result: trained or error.
async function nextLevel(page) {
  if (await page.locator('.flightdeck.simple').count()) await panel(page, 'plan')
  const total = Number(await page.getByTestId('bot-total').locator('b').textContent()) + 1
  await settled(page)
  const next = page.getByRole('button', { name: 'Next level', exact: true })
  let started = false
  onWorker(page, () => { started = true })
  await insist(next, () => next.click(), () => started)
  const dock = page.getByTestId('dock'), failed = dock.and(page.locator('[data-phase=failed]'))
  await page.getByTestId('bot-total').locator('b', { hasText: new RegExp(`^${total}$`) }).or(failed).waitFor({ state: 'attached' })
  // The game saves after every generation. The total has moved, so this can't be the previous level's end.
  await dock.and(page.locator('[data-phase=done]')).or(failed).waitFor({ state: 'attached' })
  if (await failed.count()) return 'error'
  await savedBot(page)
  return 'trained'
}

async function settings(page) {
  await page.getByRole('button', { name: 'Display settings', exact: true }).click()
  await page.getByTestId('graphics-status').waitFor()
  await page.keyboard.press('Escape')
  await page.getByTestId('graphics-status').waitFor({ state: 'hidden' })
}

// Reading a saved champion starts the worker again.
async function brain(page) {
  await panel(page, 'bot')
  await page.getByTestId('bot-memory').getByRole('link', { name: 'Brain', exact: true }).click()
  const status = page.locator('[data-testid=network-status]:is([data-state=ready], [data-state=error])')
  await status.waitFor({ state: 'attached' })
  return status.getAttribute('data-state')
}

async function workshop(page) {
  await page.getByRole('link', { name: 'Workshop', exact: true }).click()
  await page.locator('.dw-scene').waitFor()
  await artwork(page)
}

async function profile(page) {
  await page.getByRole('link', { name: 'Profile', exact: true }).click()
  await page.getByTestId('notices').waitFor()
  await artwork(page)
}

async function training(page) {
  await page.getByRole('link', { name: 'Training', exact: true }).click()
  await page.getByTestId('training-action').waitFor()
}

// Read the guest's bot from the browser's storage. The page must show the same one.
async function saved(page) {
  await savedBot(page)
  const bots = await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('darwins-drones-bots')
    request.onupgradeneeded = () => request.transaction.abort()
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const all = db.transaction('bots').objectStore('bots').getAll()
      all.onerror = () => { db.close(); reject(all.error) }
      all.onsuccess = () => {
        db.close()
        resolve(all.result.map(({ id, name, total, integrity }) => ({ id, name, total, integrity })))
      }
    }
  }))
  assert.equal(bots.length, 1, 'A guest must have one saved bot')
  const [bot] = bots
  const current = page.getByTestId('bot-current')
  assert.deepEqual({
    id: await current.getAttribute('data-id'),
    name: await current.locator('bdi').textContent(),
    total: Number(await page.getByTestId('bot-total').locator('b').textContent()),
  }, { id: bot.id, name: 'Orbit', total: bot.total }, 'The page shows another bot than the saved one')
  return bot
}

async function restored(page, before) {
  checkRestored(before, await saved(page))
  await artwork(page)
}

// Use every part of the game once. Only opening it may reach the server. Give the bot it saved.
async function tour({ page, site, step, steps, engines }) {
  await step('open', () => open(page, site.base))
  const opened = seenIn(steps, 'open')
  assert.equal(opened.length, 2, 'Opening the game must take two requests: ' + opened)
  assert.equal(opened[0], '200 /index.html')
  assert.match(opened[1], script)
  assert.deepEqual(engines, [], 'The engine started before it was needed')

  await step('train', () => train(page))
  assert.equal(await step('nextLevel', () => nextLevel(page)), 'trained')
  await step('settings', () => settings(page))
  assert.equal(await step('brain', () => brain(page)), 'ready')
  await step('workshop', () => workshop(page))
  await step('profile', () => profile(page))
  assert.equal(await step('levelAfterBrain', async () => { await training(page); return nextLevel(page) }), 'trained')
  assert.equal(await step('brainAgain', () => brain(page)), 'ready')
  const bot = await step('saved', async () => { await training(page); return saved(page) })
  assert.equal(bot.total, 3, 'Each level must add one generation')
  assert.deepEqual(seenIn(steps, ...Object.keys(steps).filter(name => name !== 'open')), [], 'Only opening the game may need the server')

  // Three levels and two inspections. Each needs its own worker, started from the script's copy.
  assert.equal(engines.length, 5, 'Each level and inspection must start one worker: ' + engines)
  assert.equal(new Set(engines).size, 5, 'A worker was used twice')
  assert(engines.every(url => url.startsWith('blob:' + site.base + '/')), 'A worker came from elsewhere: ' + engines)
  // The page starts no more of them once it has to save by itself.
  // Each level saves its one generation, and once more after its final exam.
  assert.equal(saveWorkers(page.context()), 6, 'Each level must store both its saves in a worker')
  return bot
}

async function visit(files, age) {
  return play(files, age, async visitor => {
    const { page, context, site, step, steps, engines } = visitor
    const bot = await tour(visitor)
    await step('reload', async () => { await page.reload(); await restored(page, bot) })
    await step('newTab', async () => {
      const tab = await context.newPage()
      await open(tab, site.base)
      await restored(tab, bot)
    })
    assert.equal(engines.length, 5, 'Restoring a save started the engine')
    // After the first visit the browser may ask whether a file changed, but never download it again.
    const later = [...steps.reload, ...steps.newTab]
    assert(later.every(({ status }) => status === 304), 'A cached file was downloaded again: ' + JSON.stringify(later))
  })
}

// A host that refuses everything once the game is open, just after a release.
async function blocked(files) {
  const works = {}
  const steps = await play(files, 0, async visitor => {
    const { page, site, step, steps } = visitor
    site.limit = 2
    const bot = await tour(visitor)
    works.reload = await step('reload', async () => (await page.reload()).status())
    checkRefused(works.reload, steps.reload)
    // Once the host answers again, the same bot must still be there and gain one generation.
    site.limit = Infinity
    await step('unblocked', async () => { await page.goto(site.base + '/'); await restored(page, bot) })
    assert.equal(await step('levelAfterReload', () => nextLevel(page)), 'trained')
    const trained = await saved(page)
    checkAdvanced(bot, trained)
    works.generations = [bot.total, trained.total]
  })
  return { works, steps }
}
