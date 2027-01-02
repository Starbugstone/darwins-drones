// Exercise the opt-in game with its actual API and the disposable SMTP inbox.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { panel, settled } from '../journey/deck.mjs'

const [site, inbox] = process.argv.slice(2)
assert.match(site, /^http:\/\/localhost:\d+$/)
assert.match(inbox, /^http:\/\/127\.0\.0\.1:\d+$/)
const { chromium } = createRequire(process.env.PLAYWRIGHT_ROOT + '/package.json')('playwright')
const browser = await chromium.launch()
const email = process.env.ACCOUNT_TEST_EMAIL
const password = randomUUID()
const profile = site + '/#/profile?accounts=1'

async function mailLink(action) {
  const api = async path => (await fetch(inbox + '/api/v1/' + path)).json()
  for (let i = 0; i < 60; i++) {
    for (const msg of (await api('messages')).messages) {
      if (!msg.To.some(to => to.Address === email)) continue
      const { Text } = await api('message/' + msg.ID)
      const link = Text.split(/\s/).find(word => word.startsWith(site + '/#/' + action + '/'))
      if (link) return link
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  assert.fail('The local inbox never received the expected link')
}

const errors = []
async function device(locale = 'en-US') {
  const context = await browser.newContext({ locale })
  context.on('weberror', event => errors.push(event.error().message))
  return context.newPage()
}

const button = (page, name) => page.locator('.accounts').getByRole('button', { name, exact: true })
async function submit(page, secret = password) {
  const form = page.locator('.accounts .credentials')
  if (await form.locator('[type=email]').count()) await form.locator('[type=email]').fill(email)
  if (secret) await form.locator('[type=password]').first().fill(secret)
  await form.getByTestId('account-submit').click()
}

async function openLink(page, action) {
  const link = await mailLink(action)
  // Open the email in a new tab. Never put the link token in test output.
  const next = await page.context().newPage()
  await next.goto(link)
  await next.getByTestId('account-submit').waitFor()
  assert.equal(next.url() === profile, true)
  await page.close()
  return next
}

const saved = page => page.locator('[data-testid=bot-status][data-state=saved]').waitFor({ state: 'attached' })
async function checkBody(page, body) {
  await page.getByTestId('edit-look').press('Enter')
  const picker = page.getByTestId('body-picker')
  await picker.waitFor()
  assert.equal(await picker.locator('button:disabled').count(), 4)
  assert.equal(await picker.getByTestId('body-' + body).getAttribute('aria-pressed'), 'true')
  assert.match(await page.getByTestId('body-hint').innerText(), /free garage slot.*delete this bot and its brain/)
  assert(await page.locator('input[name=scarf]').first().isEnabled())
  await page.goto(profile)
}

async function train(page, name, body) {
  await button(page, '+ New bot').click()
  await page.getByTestId('bot-name').fill(name)
  await page.getByTestId('choose-body').press('Enter')
  const picker = page.getByTestId('body-picker')
  await picker.waitFor()
  assert.equal(await picker.locator('button:enabled').count(), 4)
  assert.equal(await picker.getByTestId('body-pip').getAttribute('aria-pressed'), 'true')
  await picker.getByTestId('body-' + body).press('Enter')
  await page.getByTestId('back-to-training').press('Enter')
  await panel(page, 'plan')
  await page.getByRole('spinbutton', { name: 'Pilots per generation' }).fill('16')
  const length = page.getByRole('spinbutton', { name: 'Generations' })
  await length.fill('2')
  await length.press('Tab')
  await settled(page)
  await page.getByRole('button', { name: 'Start training', exact: true }).click()
  await page.getByRole('heading', { name: 'Training complete', exact: true }).waitFor()
  await saved(page)
  await panel(page, 'bot')
  await checkBody(page, body)
}

// Fill all five places, including two independent bots with the same model.
// Reopening the first one must never inherit the last one's draft or brain.
async function fiveSlots(page) {
  const extras = [['Scout', 'scout'], ['Comet', 'acrobat'], ['Star', 'pip'], ['Rover', 'scout']]
  for (const [name, body] of extras) await train(page, name, body)
  await page.getByText('5 / 5 slots used', { exact: true }).waitFor()
  assert.equal(await button(page, '+ New bot').count(), 0)
  const row = name => page.locator('.accounts li').filter({ has: page.getByText(name, { exact: true }) })
  await row('Pioneer').getByRole('button', { name: 'Train' }).click()
  await saved(page)
  await checkBody(page, 'racer')
  for (const [name] of extras) {
    page.once('dialog', dialog => dialog.accept())
    await row(name).getByRole('button', { name: 'Delete bot…' }).click()
    await row(name).waitFor({ state: 'hidden' })
  }
  await page.getByText('1 / 5 slots used', { exact: true }).waitFor()
  assert(await button(page, '+ New bot').isEnabled())
}

async function exported(page) {
  await button(page, 'Download my data…').click()
  const file = page.waitForEvent('download')
  await submit(page)
  const data = JSON.parse(await readFile(await (await file).path(), 'utf8'))
  assert.equal(data.account.email, email)
  assert.equal(data.nickname, '@Voyager')
  assert.equal(data.bots.length, 1)
  const bot = data.bots[0], bytes = Buffer.from(bot.archiveBase64, 'base64')
  assert.equal(createHash('sha256').update(bytes).digest('hex'), bot.sha256)
  const split = bytes.indexOf(10)
  const { meta } = JSON.parse(bytes.subarray(0, split))
  assert.equal(meta.generation, 2)
  assert.equal(meta.config.population, 16)
  assert.equal(meta.config.chassis, 'racer')
  assert.equal(bytes.subarray(split + 1, split + 5).toString(), 'PIPS')
  return bytes.subarray(split + 1)
}

try {
  let page = await device()
  const requests = []
  page.on('request', request => { if (request.url().startsWith(site + '/api/')) requests.push(request.method()) })
  await page.goto(site)
  await page.getByTestId('account-submit').waitFor()
  await page.getByTestId('play-guest').click()
  await page.getByTestId('training-action').waitFor()
  assert.deepEqual(requests, ['GET'])
  await page.reload()
  await page.getByTestId('account-submit').waitFor()
  assert(await page.locator('[name=remember]').isChecked())
  await button(page, 'Create a free account').click()
  assert.deepEqual(requests, ['GET', 'GET'])
  // A direct registration for a different mailbox gets the same generic response, but no email.
  const refused = randomUUID() + '@example.test'
  await page.locator('.accounts [type=email]').fill(refused)
  await page.locator('.accounts [type=password]').fill(randomUUID())
  await page.getByTestId('account-submit').click()
  await button(page, 'Create a free account').click()
  await submit(page)
  await button(page, 'Sign in').waitFor()
  page = await openLink(page, 'confirm')
  const mail = await (await fetch(inbox + '/api/v1/messages')).json()
  assert.ok(mail.messages.every(message => message.To.every(to => to.Address === email)))
  await submit(page)
  await page.getByTestId('training-action').waitFor()
  const cookie = (await page.context().cookies()).find(item => item.name === '__Host-dd_session')
  assert(cookie.expires > Date.now() / 1000 + 29 * 86400 && cookie.httpOnly && cookie.secure && cookie.sameSite === 'Strict')
  // Opening a used email link while remembered must leave a route back into play.
  page = await openLink(page, 'confirm')
  await button(page, 'Cancel').click()
  await page.getByTestId('training-action').waitFor()
  await page.goto(profile)
  const nickname = page.locator('[autocomplete=nickname]')
  for (const name of ['Lune', 'Voyager']) {
    await nickname.fill(name)
    await button(page, 'Save nickname').click()
    await button(page, 'Remove nickname…').waitFor()
  }
  await button(page, 'Refresh').click()
  await train(page, 'Voyager', 'racer')
  // garage.test.ts checks the old format. Exercise its error during automatic resume.
  await page.route('**/api/garage/chunk?*', route => route.fulfill({ status: 409, json: { error: { code: 'older_brain' } } }), { times: 1 })
  await page.reload()
  await page.getByRole('alert').filter({ hasText: 'older sensors' }).waitFor()
  await button(page, 'Private garage').click()
  await page.locator('.bay-list li').getByText('Voyager', { exact: true }).waitFor()
  assert.equal(await page.locator('.bay-list li').count(), 5)
  // An unavailable garage must leave local play reachable, even with a valid cookie.
  await page.route('**/api/garage', route => route.fulfill({ status: 500, json: { error: { code: 'server_error' } } }), { times: 1 })
  await page.goto(site + '/#/workshop')
  await page.reload()
  await page.locator('.accounts [role=alert]').waitFor()
  await page.getByTestId('play-guest').click()
  await page.getByTestId('body-picker').waitFor()
  assert.equal(await page.locator('.hub .who h1').innerText(), 'Pip')
  const palette = value => page.locator(`input[name=palette][value=${value}]`)
  await palette('lagoon').check()
  await page.locator('.masthead .brand').click()
  await page.locator('.masthead .bot-link').click()
  const undo = page.locator('[data-action=undo-look]')
  assert.equal(await undo.getAttribute('aria-disabled'), 'true')
  await palette('cherry').check()
  await undo.click()
  assert(await palette('lagoon').isChecked())
  assert.equal(await undo.getAttribute('aria-disabled'), 'true')
  await page.goto(site)
  await page.reload()
  await saved(page)
  assert.equal(await page.getByTestId('play-guest').count(), 0)
  await page.locator('.masthead .bot-link').click()
  await page.locator('.bay-list li.current').getByText('Voyager', { exact: true }).waitFor()
  assert.equal(await page.locator('.bay-list li').count(), 5)
  await undo.waitFor()
  assert(!await page.locator('[data-action=save-look]').isVisible())
  const original = await page.locator('input[name=palette]:checked').inputValue()
  await palette(original === 'cherry' ? 'lagoon' : 'cherry').check()
  await undo.click()
  assert(await palette(original).isChecked())
  await page.goto(profile)
  const brain = await exported(page)
  await button(page, 'Sign out').click()
  await button(page, 'Sign in').waitFor()
  await page.context().close()

  page = await device()
  await page.goto(profile)
  await button(page, 'Sign in').waitFor()
  await page.locator('[name=remember]').uncheck()
  await submit(page)
  await saved(page)
  assert.equal((await page.context().cookies()).find(item => item.name === '__Host-dd_session').expires, -1)
  await panel(page, 'bot')
  assert.equal(await page.getByTestId('bot-total').locator('b').textContent(), '2')
  await checkBody(page, 'racer')
  await page.goto(site + '/#/bot')
  await page.locator('[data-testid=network-identity][data-storage=garage]').waitFor()
  await page.goto(profile)
  await button(page, 'Train').click()
  await page.getByTestId('bot-rename').click()
  await page.getByTestId('bot-name').fill('Pioneer')
  await page.getByTestId('bot-apply').click()
  await saved(page)
  await page.goto(profile)
  await page.locator('.accounts li').getByText('Pioneer', { exact: true }).waitFor()
  await fiveSlots(page)
  assert.equal(brain.compare(await exported(page)), 0, 'Renaming changed the engine checkpoint')
  page.once('dialog', dialog => dialog.dismiss())
  await button(page, 'Delete bot…').click()
  await button(page, 'Train').waitFor()
  page.on('dialog', dialog => dialog.accept())
  await button(page, 'Delete bot…').click()
  await button(page, 'Train').waitFor({ state: 'hidden' })
  await button(page, 'Remove nickname…').click()
  await button(page, 'Remove nickname…').waitFor({ state: 'hidden' })
  await button(page, 'Change password…').click()
  await page.locator('.accounts [autocomplete=new-password]').fill(randomUUID())
  await submit(page)
  await button(page, 'Sign out').click()
  await button(page, 'Forgot password?').click()
  await submit(page, '')
  page = await openLink(page, 'new-password')
  await submit(page)
  await button(page, 'Sign in').waitFor()
  await submit(page)
  await page.getByTestId('training-action').waitFor()
  await page.goto(profile)
  await button(page, 'Delete account…').click()
  await page.locator('.accounts [type=checkbox]').check()
  await submit(page)
  await button(page, 'Sign in').waitFor()

  await page.getByText('Account deleted.', { exact: true }).waitFor()
  const phone = await device('fr-FR')
  await phone.setViewportSize({ width: 320, height: 740 })
  await phone.goto(profile)
  await button(phone, 'Créer un compte gratuit').click()
  await phone.locator('.accounts summary').click()
  assert.match(await phone.locator('.accounts details').innerText(), /cerveaux/)
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 320)
  assert.deepEqual(errors, [])
  console.log('Confirmed, trained five bots with locked bodies, opened the network in a fresh browser, renamed, verified all ' + brain.length +
    ' checkpoint bytes, released the bot, reset the password and deleted the account.')
} finally {
  await browser.close()
}
