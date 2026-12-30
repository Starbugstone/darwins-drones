// Play the web build on loopback. Only the disposable hosting fixture passes
// release IDs. The single-URL check also runs against the ordinary game build.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { panel, record } from '../../frontend/verification/journey/deck.mjs'
import { chooseLegacy } from '../../frontend/verification/journey/guest.mjs'

const { chromium } = createRequire(process.env.PLAYWRIGHT_ROOT + '/package.json')('playwright')
const [base, root, prior, candidate] = process.argv.slice(2)
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/)
if (process.argv.length !== 3) {
  assert.equal(process.argv.length, 6)
  assert.match(root, /\/darwins-drones-site-[a-zA-Z0-9]{6}\/apps\/darwins-drones-preprod$/)
  assert.equal(process.env.GIT_ALLOW_PROTOCOL, 'file')
  for (const id of [prior, candidate]) assert.match(id, /^[a-f0-9]{40}-\d{14}-[a-f0-9]{8}$/)
  assert.notEqual(prior, candidate)
}
const browser = await chromium.launch()
try {
  await profile(smoke)
  console.log('Chromium ' + browser.version() + ' passed credits, fonts, lazy training and bot recovery.')
  if (root) {
    await profile(upgrade)
    console.log('Both guest saves survived the choice, continued training and rollback.')
  }
} finally {
  await browser.close()
}

async function profile(check) {
  const context = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block' })
  context.setDefaultTimeout(90_000)
  const errors = []
  const workerRequests = []
  const workers = []
  const expected = []
  // The pinned release asks for its worker file. Later builds start the worker from their own script.
  const inline = 'Worker from the script'
  const source = worker => worker.url().startsWith('blob:' + base + '/') ? inline : worker.url()
  context.on('page', tab => {
    tab.on('worker', worker => workers.push(source(worker)))
    tab.on('pageerror', error => errors.push(error.message))
  })
  context.on('requestfailed', request => errors.push('Failed to load ' + request.url()))
  context.on('response', response => {
    if (!response.ok()) errors.push(response.status() + ' ' + response.url())
  })
  await context.routeWebSocket('**/*', socket => {
    errors.push('Unexpected WebSocket: ' + socket.url())
    return socket.close()
  })
  await context.route('**/*', route => {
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

  // Count starts even if the worker has already stopped. One worker, and one
  // request if it has its own file, per click across the whole profile, including reloads and other tabs.
  function checkRequests() {
    assert.deepEqual(errors, [])
    assert.deepEqual(workerRequests, expected.filter(worker => worker !== inline), 'Unexpected training worker fetch')
    assert.deepEqual(workers, expected, 'Unexpected worker start')
  }
  const page = await context.newPage()
  async function train(deck, name, previous) {
    if (!previous) {
      if (deck) await panel(page, 'bot')
      await page.getByTestId('bot-name').fill(name)
    }
    if (deck) await panel(page, 'plan')
    await page.getByRole('spinbutton', { name: 'Pilots per generation' }).fill('16')
    const rounds = page.getByRole('spinbutton', { name: 'Generations' })
    await rounds.fill('1')
    await rounds.press('Tab')
    checkRequests()
    const [worker] = await Promise.all([
      page.waitForEvent('worker'),
      page.getByRole('button', { name: previous ? 'Next level' : 'Start training', exact: true }).click(),
    ])
    // The disposable release's verified files decide which worker is due,
    // including after a rollback. A blob must never stand in for a missing file.
    if (root) {
      const assets = readdirSync(root + '/current/public/assets')
      const external = assets.filter(name => /^training\.worker-[\w-]+\.js$/.test(name))
      if (!external.length) {
        assert(deck && assets.length === 1 && /^index-[\w-]+\.js$/.test(assets[0]))
        expected.push(inline)
      } else {
        assert.equal(external.length, 1)
        expected.push(base + '/assets/' + external[0])
      }
    } else {
      if (!deck) assert.notEqual(source(worker), inline)
      expected.push(source(worker))
    }
    await page.getByRole('heading', { name: 'Training complete', exact: true }).waitFor()
    checkRequests()
    const saved = await savedBot(page, deck, name, (previous?.total ?? 0) + 1)
    if (previous) {
      assert.equal(saved.id, previous.id)
      assert.notEqual(saved.seed, previous.seed)
    }
    return saved
  }
  async function inspect(saved) {
    await panel(page, 'bot')
    checkRequests()
    // Reading the saved champion starts a fresh worker from the same bundle.
    expected.push(expected[0])
    await page.getByTestId('bot-memory').getByRole('link', { name: 'Brain', exact: true }).click()
    const identity = page.getByTestId('network-identity')
    await identity.getByText('Saved champion', { exact: true }).waitFor()
    assert.equal(await identity.locator('bdi').innerText(), saved.name)
    assert(await identity.getByText('#' + saved.id.slice(-6), { exact: true }).isVisible())
    const { bot, generation, total, storage } = await identity.evaluate(el => ({ ...el.dataset }))
    assert.deepEqual({ bot, generation, total, storage }, {
      bot: saved.id, generation: '1', total: String(saved.total), storage: 'browser',
    })
  }
  try {
    await check(page, train, inspect)
    checkRequests()
  } finally {
    await context.close()
  }
}

async function smoke(page, train, inspect) {
  await page.goto(base + '/')
  const total = page.getByTestId('bot-total').locator('b')
  await total.waitFor({ state: 'attached' })
  const layout = page.locator('section.activity, #deck-panel')
  assert.equal(await layout.count(), 1, 'Expected exactly one known training layout')
  const deck = await layout.getAttribute('id') === 'deck-panel'
  if (root) assert(deck, 'The replacement must have the single guest slot')
  if (deck) await panel(page, 'bot')
  await total.waitFor()
  assert.equal(await total.innerText(), '0')
  assert.equal(await page.getByTestId('bot-status').getAttribute('data-state'), 'local')
  assert.equal(await page.locator('[data-testid=bot-select], [data-testid=bot-current]').count(), 0)
  assert.equal(await page.getByTestId('bot-name').inputValue(), 'Pip')

  // Open a second empty guest before the first tab claims the only slot.
  const stale = root ? await page.context().newPage() : null
  if (stale) {
    await stale.goto(base + '/')
    await stale.locator('[data-testid=bot-memory][data-slot=empty]').waitFor({ state: 'attached' })
    await panel(stale, 'bot')
    await stale.getByTestId('bot-name').fill('Nova')
    await page.bringToFront()
  }
  const saved = await train(deck, 'Orbit')
  if (deck) await record(page, () => checkCredits(page))
  else await checkCredits(page)
  if (stale) {
    await stale.bringToFront()
    await stale.getByRole('button', { name: 'Start training', exact: true }).click()
    await stale.locator('[data-testid=bot-memory][data-slot=blocked] [data-testid=bot-status][role=alert]').waitFor()
    // This tab already read the library. It can retry, never claim a second bot.
    for (const control of ['training-action', 'guest-tab-only', 'dock-tab-only']) {
      assert.equal(await stale.getByTestId(control).count(), 0)
    }
    await stale.getByTestId('guest-retry').click()
    await restored(stale, true, saved)
    await stale.close()
    await page.bringToFront()
    await page.getByRole('link', { name: 'Profile', exact: true }).click()
    assert.match(await page.getByTestId('account-benefits').innerText(), /Accounts aren’t open yet/)
    assert.equal(await page.locator('input[type=email], input[type=password], [data-testid=account-submit]').count(), 0)
    await page.getByRole('link', { name: 'Training', exact: true }).click()
    await page.getByTestId('training-action').waitFor()
  }
  await page.reload()
  await restored(page, deck, saved)
  if (deck) assert.equal(await page.getByTestId('bots-archived').count(), 0)
  if (root) await inspect(saved)
}

async function checkCredits(page) {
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
}

async function savedBot(page, deck, name, total) {
  if (deck) await panel(page, 'bot')
  // A missed checkpoint can leave the earlier state intact but show “Check save”.
  await page.locator('[data-testid=bot-status][data-state=saved]').filter({ hasText: /^\s*Saved here\s*$/ }).waitFor()
  assert.equal(await page.getByTestId('bot-total').locator('b').innerText(), String(total))
  const origin = (await page.getByTestId('bot-origin').innerText()).trim()
  const seed = origin.match(/ · Seed ([1-9]\d*) \(training\)$/)?.[1]
  assert(seed)
  const level = total === 1 ? 'First level' : 'Generations inherited · ' + (total - 1)
  assert.equal(origin, level + ' · Seed ' + seed + ' (training)')
  const current = page.getByTestId(deck ? 'bot-current' : 'bot-select')
  const id = deck ? await current.getAttribute('data-id') : await current.inputValue()
  assert.match(id?.replaceAll('-', ''), /^[\da-f]{32}$/)
  const suffix = '#' + id.slice(-6)
  if (deck) {
    assert.equal(await current.locator('code').innerText(), suffix)
    assert.equal(await current.locator('bdi').innerText(), name)
    assert.equal(await page.getByTestId('bot-memory').getAttribute('data-slot'), 'occupied')
    assert.equal(await page.locator(
      '[data-testid=bot-select], [data-testid=bot-new], [data-testid=bot-chooser], [data-testid=bot-list], [data-testid=bot-name]',
    ).count(), 0)
  } else {
    assert.equal((await current.locator('option:checked').textContent()).trim(), suffix + ' · ' + name)
  }
  // Record is reachable from Results without starting the Brain worker.
  async function readScores() {
    const history = page.locator('.history')
    if (await history.getAttribute('open') === null) await history.locator('summary').click()
    return history.locator('tbody tr').evaluate(row => [...row.cells].map(cell => cell.innerText))
  }
  const scores = deck ? await record(page, readScores) : await readScores()
  assert.equal(scores[0], '1')
  assert.equal(scores.length, 6)
  assert(scores.every(value => /\d/.test(value)))
  return { id, name, total, seed, scores }
}

async function restored(page, deck, saved) {
  await page.locator('[data-testid=bot-status][data-state=saved]').waitFor({ state: 'attached' })
  assert.deepEqual(await savedBot(page, deck, saved.name, saved.total), saved)
}

// Only the cross-release comparison needs the old rounding of finish rate
// and progress. Reloads within a version compare every label exactly.
function firstPlayableView(bot) {
  const scores = bot.scores.slice()
  for (const column of [3, 4]) {
    if (scores[column] === '<0.1%') scores[column] = '0%'
    if (scores[column] === '>99.9%') scores[column] = '100%'
  }
  return { ...bot, scores }
}

// Switch only the three-slot disposable installation. Keep one origin and
// browser profile, and check the actual document as well as the release ID.
async function switchRelease(page, id) {
  execFileSync('php', ['tests/o2switch/site-command.php', root + '/control/config.json', base, 'rollback', id])
  const marker = await page.request.get(base + '/release.txt')
  assert.equal(await marker.text(), id + '\n')
  const response = await (page.url() === 'about:blank' ? page.goto(base + '/') : page.reload())
  assert.deepEqual(await response.body(), readFileSync(root + '/releases/' + id + '/public/index.html'))
}

// Fingerprint only the disposable guest's committed data. All writes,
// including creation of both older saves, happen through player controls.
async function fingerprint(page, id) {
  return page.evaluate(async id => {
    function read(request) {
      return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    }
    const request = indexedDB.open('darwins-drones-bots')
    request.onupgradeneeded = () => request.transaction.abort()
    const db = await read(request)
    try {
      const tx = db.transaction(['bots', 'checkpoints', 'levels'], 'readonly')
      const [meta, bytes, levels] = await Promise.all([
        read(tx.objectStore('bots').get(id)),
        read(tx.objectStore('checkpoints').get(id)),
        read(tx.objectStore('levels').getAll(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]))),
      ])
      if (db.version !== 2 || meta?.id !== id || !(bytes instanceof Uint8Array) || bytes.length !== meta.size || !meta.size) {
        throw Error('Incomplete v2 guest save')
      }
      const digest = async data => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)))
      return {
        checkpoint: await digest(bytes), levels: levels.length,
        record: await digest(new TextEncoder().encode(JSON.stringify([meta, levels]))),
      }
    } finally {
      db.close()
    }
  }, id)
}

async function upgrade(page, train) {
  await switchRelease(page, prior)
  await page.locator('section.activity').waitFor()
  const chosen = await train(false, 'Orbit')
  await page.getByTestId('bot-new').click()
  const other = await train(false, 'Nova')
  assert.notEqual(chosen.id, other.id)
  const before = await fingerprint(page, chosen.id)
  const inactive = await fingerprint(page, other.id)

  await switchRelease(page, candidate)
  await page.getByTestId('bot-chooser').waitFor()
  await chooseLegacy(page, [chosen, other], chosen)
  const picked = await savedBot(page, true, chosen.name, chosen.total)
  assert.deepEqual(firstPlayableView(picked), chosen)
  await page.reload()
  await restored(page, true, picked)
  assert.equal(await page.getByTestId('bots-archived').count(), 1)
  assert.deepEqual(await fingerprint(page, chosen.id), before)
  assert.deepEqual(await fingerprint(page, other.id), inactive)
  const advanced = await train(true, chosen.name, chosen)
  await page.reload()
  await restored(page, true, advanced)
  const after = await fingerprint(page, chosen.id)
  assert.notDeepEqual(after.checkpoint, before.checkpoint)
  assert.equal(after.levels, before.levels + 1)
  assert.deepEqual(await fingerprint(page, other.id), inactive)

  await switchRelease(page, prior)
  const select = page.getByTestId('bot-select')
  await page.locator('[data-testid=bot-status][data-state=saved]').waitFor()
  assert.equal(await select.locator('option').count(), 2)
  for (const saved of [other, firstPlayableView(advanced)]) {
    await select.selectOption(saved.id)
    await restored(page, false, saved)
  }
  assert.deepEqual(await fingerprint(page, chosen.id), after)
  assert.deepEqual(await fingerprint(page, other.id), inactive)
  const continued = await train(false, chosen.name, advanced)
  await page.reload()
  await restored(page, false, continued)
  assert.deepEqual(await fingerprint(page, other.id), inactive)
}
