// Play the web build on loopback. Only the disposable hosting fixture passes
// release IDs. The single-URL check also runs against the ordinary game build.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { insist, panel, record, settled } from '../../frontend/verification/journey/deck.mjs'
import { chooseLegacy } from '../../frontend/verification/journey/guest.mjs'
import { observeSaves, onWorker } from '../../frontend/verification/journey/workers.mjs'

const { chromium } = createRequire(process.env.PLAYWRIGHT_ROOT + '/package.json')('playwright')
const [base, root, first, prior, candidate, servedBrains, newBrains] = process.argv.slice(2)
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/)
if (process.argv.length !== 3) {
  assert.equal(process.argv.length, 9)
  assert.match(root, /\/darwins-drones-site-[a-zA-Z0-9]{6}\/apps\/darwins-drones-preprod$/)
  assert.equal(process.env.GIT_ALLOW_PROTOCOL, 'file')
  const releases = [first, prior, candidate]
  for (const id of releases) assert.match(id, /^[a-f0-9]{40}-\d{14}-[a-f0-9]{8}$/)
  assert.equal(new Set(releases).size, 3)
  for (const brains of [servedBrains, newBrains]) assert.match(brains, /^(?:keep|reset)$/)
}
// A release that resets every brain starts a new age. Only bots of the same age can fly there.
// scripts/brain-resets.sh decides which releases those are. An ordinary release never is.
const age = { [first]: 0 }
age[prior] = age[first] + Number(servedBrains === 'reset')
age[candidate] = age[prior] + Number(newBrains === 'reset')
const resets = age[candidate] > age[prior]
// Every saved bot travels through these releases. The last one named in the log is where a failure happened.
const route = [
  [first, 'the first playable game'],
  [prior, 'the game already on preprod'],
  [candidate, 'the new release'],
  [prior, 'the game already on preprod, after a rollback'],
  [candidate, 'the new release, on return'],
]
let playing = ''
let failed = ''
let reason
let described
let waiting = []
const players = new Map()
try {
  if (root) nowPlaying('the new release, in an empty browser')
  const version = await profile('Empty browser', smoke)
  console.log('Chromium ' + version + ' passed credits, fonts, lazy training and bot recovery.')
  if (root) {
    await Promise.all([
      profile('First player, who uses the game already on preprod', (page, actions) => upgrade(page, actions, prior)),
      profile('Second player, who waits for the new release', (page, actions) => upgrade(page, actions, candidate)),
    ])
    console.log(resets
      ? 'The new release set the older bots aside unchanged. The new bots survived a rollback and the return.'
      : 'Both bots, their looks and the older bots survived the upgrade, a rollback and the return.')
  }
} catch (error) {
  console.error('Stopped: ' + failed + (playing && ', while playing ' + playing) + '.')
  throw error
}

function nowPlaying(label) {
  playing = label
  console.log('Now playing: ' + label + '.')
}

// Each player has a browser of their own. All pages of one browser share its graphics process, and a page that opens or
// closes a 3D picture waits for it. One player's Workshop could freeze the other player's page.
async function profile(name, check) {
  const browser = await chromium.launch()
  const context = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block' })
  context.setDefaultTimeout(90_000)
  const errors = []
  const workerRequests = []
  const workers = []
  const expected = []
  // The first playable game asks for a worker file. Later games start the worker from their own script.
  const inline = 'Worker from the script'
  const source = worker => worker.url().startsWith('blob:' + base + '/') ? inline : worker.url()
  await observeSaves(context)
  context.on('page', tab => {
    onWorker(tab, worker => workers.push(source(worker)))
    tab.on('pageerror', error => errors.push(error.message))
  })
  context.on('requestfailed', request => errors.push('Failed to load ' + request.url()))
  context.on('response', response => {
    if (root && response.url() === base + '/api/session' && response.status() === 503) return
    if (!response.ok()) errors.push(response.status() + ' ' + response.url())
  })
  await context.routeWebSocket('**/*', socket => {
    errors.push('Unexpected WebSocket: ' + socket.url())
    return socket.close()
  })
  await context.route('**/*', route => {
    const request = route.request()
    const { origin, pathname, search } = new URL(request.url())
    // The static release rehearsal has no running account service. Exercise the closed-host
    // response locally. The account journey checks automatic sign-in against Symfony.
    if (root && request.url() === base + '/api/session' && request.method() === 'GET') {
      return route.fulfill({ status: 503, json: { error: { code: 'accounts_disabled' } } })
    }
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
  // The short workers that store a save don't count.
  function checkRequests() {
    assert.deepEqual(errors, [])
    assert.deepEqual(workerRequests, expected.filter(worker => worker !== inline), 'Unexpected training worker fetch')
    assert.deepEqual(workers, expected, 'Unexpected worker start')
  }
  players.set(name, { context, errors })
  const page = await context.newPage()
  async function train(deck, name, previous) {
    if (!previous) {
      if (deck) await panel(page, 'bot')
      const field = page.getByTestId('bot-name')
      if (await field.inputValue() !== name) await field.fill(name)
    }
    if (deck) await panel(page, 'plan')
    await page.getByRole('spinbutton', { name: 'Pilots per generation' }).fill('16')
    const rounds = page.getByRole('spinbutton', { name: 'Generations' })
    await rounds.fill('1')
    await rounds.press('Tab')
    await launch(deck, previous ? 'Next level' : 'Start training')
    await page.getByRole('heading', { name: 'Training complete', exact: true }).waitFor()
    checkRequests()
    const saved = await savedBot(page, deck, name, (previous?.total ?? 0) + 1)
    if (previous) {
      assert.equal(saved.id, previous.id)
      assert.notEqual(saved.seed, previous.seed)
    }
    return saved
  }
  async function launch(deck, label) {
    checkRequests()
    await settled(page)
    const button = page.getByRole('button', { name: label, exact: true })
    let worker
    page.once('worker', thread => { worker = thread })
    await insist(button, () => button.click(), () => worker)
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
    await check(page, { train, launch, inspect })
    checkRequests()
    return browser.version()
  } catch (error) {
    // Both players can stop during the report. The log keeps the first name and the error that belongs to it.
    failed ||= name
    reason ??= error
    await (described ??= describe().catch(problem => console.error('No report: ' + problem.message)))
    throw reason
  } finally {
    players.delete(name)
    await browser.close()
  }
}

// What both players see when one of them stops. A frozen page never answers, and Playwright's own message
// is then the same as for a control that is missing.
async function describe() {
  const folder = mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), 'stopped-play-'))
  const answer = (request, seconds) => Promise.race([
    request.catch(error => error.message.split('\n')[0]),
    new Promise(resolve => setTimeout(resolve, seconds * 1000, 'NO ANSWER in ' + seconds + ' seconds')),
  ])
  const pages = [...players].flatMap(([name, { context, errors }]) => context.pages().map(page => ({ name, errors, page })))
  await Promise.all(pages.map(async ({ name, errors, page }, i) => {
    const picture = join(folder, i + 1 + '.png')
    const [headings, saved] = await Promise.all([
      answer(page.evaluate(() => [...document.querySelectorAll('h1, h2, [role=alert]')]
        .filter(part => part.checkVisibility()).map(part => part.innerText.trim()).filter(Boolean).join(' | ') || 'no heading'), 10),
      answer(page.screenshot({ path: picture }).then(() => picture), 20),
    ])
    console.error([name + ' is at ' + page.url(), 'Visible: ' + headings, 'Errors: ' + (errors.join(' | ') || 'none'), 'Picture: ' + saved].join('\n  '))
  }))
}

async function smoke(page, { train, inspect }) {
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
  assert.equal(await page.getByTestId('bot-reset').count(), 0, 'A new player was told about a reset')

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
    await stale.getByTestId('training-action').click()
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
    await page.getByRole('link', { name: 'Open test accounts', exact: true }).waitFor()
    assert.match(await page.getByTestId('account-benefits').innerText(), /Accounts aren’t open yet/)
    assert.equal(await page.locator('input[type=email], input[type=password], [data-testid=account-submit]').count(), 0)
    await page.getByRole('link', { name: /^Train(?:ing)?$/ }).click()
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

// Switch only the three-slot disposable installation. Both profiles share it, so it moves on
// only when each has finished with the release before.
function nextRelease() {
  return new Promise((resolve, reject) => {
    waiting.push({ resolve, reject })
    if (waiting.length < 2) return
    const both = waiting
    waiting = []
    try {
      const [id, label] = route.shift()
      nowPlaying(label)
      execFileSync('php', ['tests/o2switch/site-command.php', root + '/control/config.json', base, 'rollback', id])
      for (const one of both) one.resolve(id)
    } catch (error) {
      for (const one of both) one.reject(error)
    }
  })
}
// Keep one origin and browser profile, and check the actual document as well as the release ID.
async function openNextRelease(page) {
  const id = await nextRelease()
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
        checkpoint: await digest(bytes), levels: levels.length, look: meta.look,
        record: await digest(new TextEncoder().encode(JSON.stringify([meta, levels]))),
      }
    } finally {
      db.close()
    }
  }, id)
}

// Hash navigation stays in the same document, so it needs no request.
async function visit(page, name) {
  await page.goto(base + '/#/' + name)
}
async function training(page) {
  await page.getByRole('link', { name: /^Train(?:ing)?$/ }).click()
  await page.getByTestId('training-action').waitFor()
}
function savedProfile(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('darwins-drones.profile.v1')))
}
// What the browser stored for the display, the sound volumes and the sound switch.
function savedSettings(page) {
  return page.evaluate(() => ['display', 'sound', 'workshop'].map(name => localStorage.getItem(`darwins-drones.${name}.v1`)))
}
function soundOff(page) {
  return page.locator('[data-testid=workshop-sound][aria-pressed=false]').waitFor()
}
function choice(page, [group, value]) {
  return page.locator(`.dw-console input[name=${group}][value=${value}]`)
}
function tile(page, [group, value]) {
  return page.locator(`.dw-console .dw-option:has(input[name=${group}][value=${value}])`)
}
async function worn(page) {
  await page.locator('.dw-wearing').filter({ hasText: ' is wearing it.' }).waitFor()
}

// Two bots in the first playable game, then one bot and a saved look in `from`. The game on preprod
// and the new release must both be able to do that, or the next game couldn't be rehearsed.
// The player chooses one of the two bots. After a reset neither can fly, and the player trains a new one.
async function upgrade(page, { train, launch }, from) {
  await openNextRelease(page)
  await page.locator('section.activity').waitFor()
  const chosen = await train(false, 'Orbit')
  await page.getByTestId('bot-new').click()
  const other = await train(false, 'Nova')
  assert.notEqual(chosen.id, other.id)
  // Every bot that this player isn't training. No release may change or delete one.
  const aside = new Map([[other.id, await fingerprint(page, other.id)]])
  let save = await fingerprint(page, chosen.id)

  let bot = null
  let kept = null
  let settings = null

  async function untouched() {
    for (const [id, before] of aside) assert.deepEqual(await fingerprint(page, id), before, 'An older bot changed: ' + id)
    assert.deepEqual(await savedProfile(page), kept)
    if (settings) assert.deepEqual(await savedSettings(page), settings)
  }
  // Nothing may move when a release opens saves it didn't write.
  async function unchanged() {
    const slot = page.locator('[data-testid=bot-memory]:not([data-slot=checking])')
    await slot.waitFor({ state: 'attached' })
    assert.equal(await slot.getAttribute('data-slot'), 'occupied', 'A trained bot did not carry over')
    await restored(page, true, bot)
    assert.equal(await page.getByTestId('bots-archived').count(), 1)
    assert.equal(await page.getByTestId('bot-reset').count(), 0)
    assert.deepEqual(await fingerprint(page, bot.id), save)
    await untouched()
    if (!kept) return
    await visit(page, 'workshop')
    await worn(page)
    const { name, ...look } = kept.look
    for (const option of Object.entries(look)) assert(await choice(page, option).isChecked(), 'Not worn: ' + option)
    assert.equal(await page.locator('.dw-console [data-testid=status]').textContent(), 'Look saved')
    await soundOff(page)
    await training(page)
  }
  // Save a look in the Workshop, then put it on the bot. Only the look may change.
  async function dress(look) {
    await visit(page, 'workshop')
    for (const option of Object.entries(look)) {
      // The picture covers the radio button, so choose the whole tile as a player does.
      await tile(page, option).click()
      assert(await choice(page, option).isChecked(), 'Not chosen: ' + option)
    }
    await page.locator('[data-action=save-look]').click()
    // Earlier releases kept an outfit in the profile until the player applied it.
    if (!await page.getByRole('button', { name: 'Copy to profile', exact: true }).count()) {
      await page.getByTestId('hub-look').click()
    }
    await worn(page)
    await training(page)
    await page.locator('[data-testid=bot-status][data-state=saved]').waitFor({ state: 'attached' })
    kept = { version: 1, alias: 'Orion', look: { name: 'Pip', ...look } }
    const next = await fingerprint(page, bot.id)
    assert.deepEqual(next.look, { name: bot.name, ...look })
    assert.deepEqual([next.checkpoint, next.levels], [save.checkpoint, save.levels])
    save = next
    await page.reload()
    await unchanged()
  }
  async function level() {
    bot = await train(true, bot.name, bot)
    const next = await fingerprint(page, bot.id)
    assert.notDeepEqual(next.checkpoint, save.checkpoint)
    assert.deepEqual([next.levels, next.look], [save.levels + 1, save.look])
    save = next
    await page.reload()
    await unchanged()
  }

  // After a reset, the game has set `old` aside by itself. A fresh bot waits with the same name, and the page says why.
  async function setAside(old, newer) {
    await page.locator('[data-testid=bot-memory][data-slot=empty]').waitFor({ state: 'attached' })
    const reason = await page.getByTestId('bot-reset').innerText()
    assert(reason.includes(old.name) && /starts from zero/.test(reason), 'Unclear reason for a reset: ' + reason)
    assert.equal(await page.getByRole('alert').count(), 0, 'A reset on purpose looks like an error')
    await panel(page, 'bot')
    assert.equal(await page.getByTestId('bot-name').inputValue(), old.name)
    assert.equal(await page.getByTestId('bot-total').locator('b').innerText(), '0')
    // Only a bot that this game can fly is offered.
    const offered = page.getByTestId('bot-chooser').getByRole('radio')
    assert.equal(await offered.count(), newer ? 1 : 0)
    if (newer) assert.equal(await offered.and(radio(page, newer)).count(), 1)
    await untouched()
  }
  async function renew(old, look) {
    await setAside(old)
    await page.reload()
    await setAside(old)
    await panel(page, 'plan')
    assert.equal(await page.getByRole('spinbutton', { name: 'Pilots per generation' }).inputValue(), '16', 'The plan was lost')
    bot = await train(true, old.name)
    assert(!aside.has(bot.id), 'The new bot took an older bot’s place')
    save = await fingerprint(page, bot.id)
    if (look) assert.deepEqual(save.look, look)
    await page.reload()
    await unchanged()
  }

  // An older game shows the new bot but can't fly it. It must say so, leave the save alone and offer a way on.
  async function refused() {
    await unchanged()
    // Returning from the Workshop opens Results. Next level is on the full plan.
    await panel(page, 'plan')
    await launch(true, 'Next level')
    const alert = page.getByRole('alert').filter({ hasText: 'This save is incompatible with this version’s game rules. It remains unchanged.' })
    // The older game can come from before the calm phone screen or after it.
    await alert.filter({ hasText: /You can keep it and start a new bot from the Bot tab\.|Open Bot to keep it and start a new one\./ }).waitFor()
    await panel(page, 'bot')
    await page.locator('[data-testid=start-over][data-place=panel][data-kind=keep]').waitFor()
    assert.deepEqual(await fingerprint(page, bot.id), save)
    await untouched()
  }
  // From there a player can keep the new bot inactive and go on with an older one.
  async function bringBack(old) {
    const newer = { bot, save }
    await page.getByTestId('start-over-panel').press('Enter')
    await page.getByTestId('release-dialog').getByTestId('release-confirm').press('Enter')
    await page.locator('[data-testid=bot-memory][data-slot=empty]').waitFor()
    aside.set(bot.id, save)
    await untouched()
    await choose(old)
    aside.delete(old.id)
    bot = await savedBot(page, true, old.name, old.total)
    assert.deepEqual(firstPlayableView(bot), old)
    bot = await train(true, bot.name, bot)
    save = await fingerprint(page, bot.id)
    await untouched()
    return newer
  }
  async function choose(one) {
    await radio(page, one).check()
    await page.getByTestId('bot-choose').press('Enter')
    await page.locator(`[data-testid=bot-current][data-id="${one.id}"]`).waitFor()
  }

  async function start() {
    if (age[from] > age[first]) {
      aside.set(chosen.id, save)
      await renew(other) // Trained last, so this player knows Pip by that name.
    } else {
      await page.getByTestId('bot-chooser').waitFor()
      await chooseLegacy(page, [chosen, other], chosen)
      bot = await savedBot(page, true, chosen.name, chosen.total)
      assert.deepEqual(firstPlayableView(bot), chosen)
      await page.reload()
      await unchanged()
    }
    // Looks last beyond a reload only for a guest who asks this browser to remember them.
    await visit(page, 'profile')
    await page.locator('input[name=alias]').fill('Orion')
    await page.locator('input[name=remember]').check()
    await page.locator('[data-action=save-profile]').click()
    await page.getByRole('heading', { name: 'Orion', exact: true }).waitFor()
    // Two choices that differ from what a new player gets.
    await page.getByRole('button', { name: 'Display settings', exact: true }).click()
    await page.getByTestId('show-health').uncheck()
    await page.keyboard.press('Escape')
    await visit(page, 'workshop')
    await page.getByTestId('workshop-sound').click()
    await soundOff(page)
    settings = await savedSettings(page)
    assert.equal(JSON.parse(settings[0]).health, false)
    assert.equal(JSON.parse(settings[2]).muted, true)
    await dress({ palette: 'lagoon', accessory: 'beret', expression: 'wink' })
    await level()
  }

  if (from === prior) {
    await openNextRelease(page)
    await start()
  } else {
    await nextRelease() // This player never opened that game.
  }

  await openNextRelease(page)
  if (from === candidate) await start()
  else if (resets) {
    aside.set(bot.id, save)
    await renew(bot, save.look)
  } else await unchanged()
  // Pip is on her turntable, and no release may unlock a reward.
  await visit(page, 'workshop')
  await page.getByTestId('view-front').waitFor()
  const rewards = await page.getByTestId('rewards').locator('li').evaluateAll(cards => cards.map(card => card.dataset.state))
  assert(rewards.length && rewards.every(state => state === 'locked'), 'Unlocked reward: ' + rewards)
  await dress({ palette: 'orchid', accessory: 'crown', expression: 'wow' })
  await level()

  await openNextRelease(page)
  let newer = null
  if (!resets) {
    await unchanged()
    await level()
  } else {
    await refused()
    // One player waits for the new game. The other goes on with an older bot, if this game can fly one.
    if (from === candidate && age[prior] === age[first]) newer = await bringBack(chosen)
    else {
      await page.reload()
      await unchanged()
    }
  }

  await openNextRelease(page)
  if (newer) {
    aside.set(bot.id, save)
    await setAside(bot, newer.bot)
    await choose(newer.bot)
    aside.delete(newer.bot.id)
    ;({ bot, save } = newer)
  }
  await unchanged()
  if (resets) await level()
}
// The chooser names each bot with the end of its ID, because two bots can share a name.
function radio(page, one) {
  return page.getByTestId('bot-chooser').getByRole('radio', { name: '#' + one.id.slice(-6) })
}
