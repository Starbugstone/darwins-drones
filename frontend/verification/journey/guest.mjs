import assert from 'node:assert/strict'
import { current } from '../parity/route.mjs'
import { dialogFits, panel } from './deck.mjs'
import { running } from './workers.mjs'

// Both identities originate in real training runs. Keep the saved records
// inside this offline document. Only their fingerprints cross into Node.
export async function captureBot(page, id) {
  const handle = await page.evaluateHandle(async id => {
    if (location.protocol !== 'file:' || window !== window.top) throw Error('Expected the offline guest profile')
    function read(request) {
      return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    }
    const db = await read(indexedDB.open('darwins-drones-bots', 2))
    try {
      const tx = db.transaction(['bots', 'checkpoints', 'levels'], 'readonly')
      const [meta, bytes, levels] = await Promise.all([
        read(tx.objectStore('bots').get(id)),
        read(tx.objectStore('checkpoints').get(id)),
        read(tx.objectStore('levels').getAll(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]))),
      ])
      if (!meta && bytes === undefined && !levels.length) return null
      if (meta?.id !== id || !(bytes instanceof Uint8Array) || bytes.byteLength !== meta.size || !meta.size) {
        throw Error('Incomplete guest save')
      }
      const digest = async input => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', input)))
      const fingerprint = {
        record: await digest(new TextEncoder().encode(JSON.stringify([meta, levels]))),
        checkpoint: await digest(bytes), levels: levels.length,
      }
      return { meta, bytes, levels, fingerprint }
    } finally {
      db.close()
    }
  }, id)
  const fingerprint = await handle.evaluate(saved => saved?.fingerprint ?? null)
  return { handle, fingerprint }
}

export async function fingerprint(page, id) {
  const saved = await captureBot(page, id)
  await saved.handle.dispose()
  return saved.fingerprint
}

// Model the pre-slot v2 library in the disposable memory profile. Without a
// second record, this just removes the marker from an existing single save.
// With a second record, add back the exact save released earlier in this tab.
export async function legacyLibrary(page, released = null) {
  await page.evaluate(async saved => {
    if (location.protocol !== 'file:' || window !== window.top) throw Error('Expected the offline guest profile')
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('darwins-drones-bots', 2)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(['bots', 'checkpoints', 'levels'], 'readwrite')
        tx.oncomplete = resolve
        tx.onabort = () => reject(tx.error ?? Error('Legacy setup aborted'))
        const checkpoints = tx.objectStore('checkpoints')
        if (saved) {
          tx.objectStore('bots').add(saved.meta)
          checkpoints.add(saved.bytes, saved.meta.id)
          for (const level of saved.levels) tx.objectStore('levels').add(level)
        }
        checkpoints.delete(['guest-slot'])
      })
    } finally {
      db.close()
    }
  }, released)
}

// Model a save from the game before the bigger memory. The game tells them apart by the format number
// after the first four bytes, so put back the number that game wrote. The rest is this game's own,
// with the checksum that belongs to the changed bytes. A real old save passes its check too.
export async function olderFormat(page, id) {
  await page.evaluate(async ({ id, format }) => {
    if (location.protocol !== 'file:' || window !== window.top) throw Error('Expected the offline guest profile')
    const read = request => new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const checksum = async (meta, bytes) => {
      const { id, revision, updated, total, seed, generation, done, size, history } = meta
      const { visible: _, ...plan } = meta.config
      const header = new TextEncoder().encode(JSON.stringify({
        id, revision, updated, total, seed, generation, done, size, history, plan,
      }))
      const input = new Uint8Array([...header, ...bytes])
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', input))
      return 'v2:' + Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('')
    }
    const db = await read(indexedDB.open('darwins-drones-bots', 2))
    try {
      const saves = db.transaction(['bots', 'checkpoints'], 'readonly')
      const [meta, bytes] = await Promise.all([
        read(saves.objectStore('bots').get(id)), read(saves.objectStore('checkpoints').get(id)),
      ])
      if (bytes?.[4] !== format || meta.integrity !== await checksum(meta, bytes)) throw Error('Expected a save of this game')
      // Format 3 predates the roster. A flightBody label would make this an
      // inconsistent modern record instead of a readable retired Pip.
      delete meta.flightBody
      if (meta.look) delete meta.look.chassis
      bytes[4] = 3
      const integrity = await checksum(meta, bytes)
      await new Promise((resolve, reject) => {
        const tx = db.transaction(['bots', 'checkpoints'], 'readwrite')
        tx.oncomplete = resolve
        tx.onabort = () => reject(tx.error ?? Error('Older format setup aborted'))
        tx.objectStore('bots').put({ ...meta, integrity })
        tx.objectStore('checkpoints').put(bytes, id)
      })
    } finally {
      db.close()
    }
  }, { id, format: current.save })
}

// One failure, on the actual read or write. In particular, do not consume
// the quota fault on the admission transaction before the worker starts.
// `fillBotStorage` below covers that one.
// A later level's save that finds no room tries again without the first brain, and a level saves again
// after its final exam. For 'full', every write therefore fails, in the page and in its save worker,
// until the page sets journeyRoom.
export function failBotOperation(fault) {
  if (location.protocol !== 'file:' || window !== window.top) return
  const full = fault === 'full', mode = full ? 'readwrite' : fault
  const writing = mode === 'readwrite'
  window.journeySaveFault = writing
  const method = writing ? 'put' : 'get'
  const original = IDBObjectStore.prototype[method]
  IDBObjectStore.prototype[method] = function (key, ...rest) {
    const tx = this.transaction
    const target = writing ? this.name === 'bots' :
      this.name === 'checkpoints' && Array.isArray(key) && key.length === 1 && key[0] === 'guest-slot'
    if (target && tx.db.name === 'darwins-drones-bots' && tx.mode === mode && !(full && window.journeyRoom)) {
      if (!full) {
        IDBObjectStore.prototype[method] = original
        window.journeySaveFault = false
      }
      const error = writing ? 'QuotaExceededError' : 'InvalidStateError'
      const refused = window.journeyStorageFault?.refused ?? []
      if (full) refused.push(key.history.at(-1).exam ? 'after the exam' : 'before the exam')
      window.journeyStorageFault = { mode, store: this.name, method, error, ...(full && { refused }) }
      throw new DOMException('Offline journey storage test', error)
    }
    return original.call(this, key, ...rest)
  }
}

// A disk without room for one more record. Every read works and every write fails, so a new bot
// can't even hold its place before the first worker starts.
export function fillBotStorage() {
  if (location.protocol !== 'file:' || window !== window.top) return
  window.journeyRefusals = 0
  const { put } = IDBObjectStore.prototype
  IDBObjectStore.prototype.put = function (...args) {
    if (this.transaction.db.name !== 'darwins-drones-bots') return put.apply(this, args)
    window.journeyRefusals++
    throw new DOMException('Offline journey storage test', 'QuotaExceededError')
  }
}

// Only this disposable page loses database access. Its sibling retains
// the real guest save and can check it again when this tab closes.
export function denyBotStorage() {
  if (location.protocol !== 'file:' || window !== window.top) return
  window.journeyDenied = 0
  Object.defineProperty(window, 'indexedDB', {
    configurable: true,
    get() {
      window.journeyDenied++
      throw new DOMException('Offline journey storage test', 'SecurityError')
    },
  })
}

// The browser hands out indexedDB, then refuses to open anything. Setting
// journeyAllowed stands for a player who allows storage again.
export function refuseBotOpen({ by, error }) {
  if (location.protocol !== 'file:' || window !== window.top) return
  window.journeyOpens = 0
  const { open } = IDBFactory.prototype
  IDBFactory.prototype.open = function (...args) {
    window.journeyOpens++
    if (window.journeyAllowed) return open.apply(this, args)
    const denied = new DOMException('Offline journey storage test', error)
    if (by === 'throw') throw denied
    const request = { error: denied }
    setTimeout(() => request.onerror?.(new Event('error')))
    return request
  }
}

// A disk so slow that a write never answers.
export function stallBotStorage() {
  if (location.protocol !== 'file:' || window !== window.top) return
  window.journeySaveFault = true
  IDBFactory.prototype.open = () => ({})
}

// Every place asks the same question. Afterwards the player is on the new bot's name, whichever page they left.
export async function release(page, run, bot, place = 'panel') {
  const before = await fingerprint(page, bot.id)
  assert(before, 'Expected a committed save before release')
  if (place === 'panel') await panel(page, 'bot')
  if (place === 'brain') {
    await page.locator('.masthead nav a[href="#/workshop"]').press('Enter')
    await page.locator('.hub nav a[href="#/bot"]').press('Enter')
  }
  const erase = page.getByTestId('start-over-' + place)
    .and(page.getByRole('button', { name: run.fr ? 'Repartir avec un cerveau vierge…' : 'Start with a blank brain…', exact: true }))
  await erase.waitFor()
  const dialog = page.getByTestId('release-dialog').and(page.getByRole('alertdialog'))
  await erase.press('Enter')
  await dialog.getByTestId('release-cancel').and(page.locator(':focus')).waitFor()
  const warning = await dialog.innerText()
  assert(warning.includes(bot.name) && warning.includes('#' + bot.id.slice(-6)), 'Missing identity in erase warning')
  assert.match(warning, run.fr ? /Vous perdez.*pilotes entraînés.*résultats.*niveaux/ : /You lose.*trained pilot.*results.*levels/)
  assert.match(warning, run.fr ? /Vous gardez.*profil.*atelier/ : /You keep.*profile.*Workshop/)
  if (['desktop', 'mobile'].includes(run.id)) await dialogFits(page, run)
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await erase.and(page.locator(':focus')).waitFor()
  assert.deepEqual(await fingerprint(page, bot.id), before, 'Cancel changed the save')
  await erase.press('Enter')
  const confirm = dialog.getByTestId('release-confirm')
  if (run.fr) await confirm.tap()
  else await confirm.press('Enter')
  const name = page.getByTestId('bot-name')
  await name.and(page.locator(':focus')).waitFor()
  const reuse = page.getByTestId('bot-reuse-name')
  if (bot.name !== await name.inputValue()) {
    assert((await reuse.innerText()).includes(bot.name))
    await reuse.press('Enter')
    await name.and(page.locator(':focus')).waitFor()
    assert.equal(await name.inputValue(), bot.name)
  }
  assert.equal(await reuse.count(), 0)
  assert.equal(await page.getByTestId('bot-current').count(), 0)
  assert.equal(await page.getByTestId('bot-total').locator('b').textContent(), '0')
  assert.equal(await fingerprint(page, bot.id), null, 'Release left a checkpoint, bot or archived level')
  run.releases ??= []
  run.releases.push({ id: bot.id, place, warning, levels: before.levels })
}

export async function chooseLegacy(page, choices, selected) {
  await panel(page, 'bot')
  const chooser = page.getByTestId('bot-chooser')
  const choose = page.getByTestId('bot-choose')
  const radios = chooser.getByRole('radio')
  await chooser.waitFor()
  assert.equal(await radios.count(), choices.length)
  assert(await choose.isDisabled())
  assert.equal(await page.getByTestId('bot-current').count(), 0)
  assert.equal(running(page).length, 0)
  const mandatory = choices.length > 1
  assert.match(await chooser.innerText(), /choose once.*can’t switch between bots/i)
  if (mandatory) assert.equal(await page.getByTestId('training-action').count(), 0)
  for (const { id, name, total } of choices) {
    const radio = chooser.getByRole('radio', { name: new RegExp(name) })
    assert(!await radio.isChecked())
    const label = await radio.evaluate(input => input.labels[0].innerText)
    assert(label.includes('#' + id.slice(-6)))
    assert(label.replace('#' + id.slice(-6), '').match(/\d+/g)?.includes(String(total)), 'Missing lifetime generations')
  }
  await chooser.getByRole('radio', { name: new RegExp(selected.name) }).check()
  assert((await choose.innerText()).includes(selected.name))
  if (mandatory) assert.equal(await page.getByTestId('training-action').count(), 0)
  await choose.press('Enter')
  await page.getByTestId('bot-current').waitFor({ state: 'attached' })
  await panel(page, 'bot')
  assert.equal(await chooser.count(), 0)
  if (mandatory) assert.equal(await page.getByTestId('bots-archived').innerText(),
    'One older bot stays on this device, unchanged.')
}
