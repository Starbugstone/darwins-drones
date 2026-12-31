import assert from 'node:assert/strict'
import { compact, deck, settled } from './deck.mjs'
import { onWorker } from './workers.mjs'

function viewportClip({ x, y, width, height }, viewport) {
  const left = Math.floor(x), top = Math.floor(y)
  const clip = { x: left, y: top, width: Math.ceil(x + width) - left, height: Math.ceil(y + height) - top }
  assert(width > 0 && height > 0 && clip.x >= 0 && clip.y >= 0 && clip.x + clip.width <= viewport.width &&
    clip.y + clip.height <= viewport.height, 'Scene would be clipped by the viewport ' + JSON.stringify({ clip, viewport }))
  return clip
}

// Playwright 1.61 tests the promise returned by an async waitForFunction
// predicate for truthiness. Await the actual frames inside evaluate instead.
export async function sceneClip(page) {
  const stage = page.locator('.scene')
  await stage.waitFor()
  const box = await stage.evaluate(async el => {
    let previous, frame, timer
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Scene did not settle in 20 s. Last bounds ' +
        JSON.stringify(previous))), 20_000)
    })
    try {
      await Promise.race([document.fonts.ready, deadline])
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
      for (;;) {
        const paint = new Promise(resolve => { frame = requestAnimationFrame(resolve) })
        await Promise.race([paint, deadline])
        if (!el.isConnected) throw new Error('Scene detached during measurement')
        const next = el.getBoundingClientRect()
        if (previous && next.width && next.height &&
          ['x', 'y', 'width', 'height'].every(key => previous[key] === next[key])) return next.toJSON()
        previous = next
      }
    } finally {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
    }
  })
  return viewportClip(box, page.viewportSize())
}

// A worker update can add a row below the cave between measuring it and
// capturing the PNG. The PNG dimensions alone cannot detect a stale crop.
export async function checkSceneClip(page, clip, name) {
  const box = await page.locator('.scene').boundingBox()
  assert(box, 'Scene disappeared during ' + name)
  const after = viewportClip(box, page.viewportSize())
  assert.deepEqual(after, clip, 'Scene bounds changed during ' + name + ' ' + JSON.stringify({ clip, after }))
}

// Pip's ring is drawn after the scenery in the same call. Keep the canvas size of the first two
// draws. A different size means the scenery was painted again before the first flight could move.
export function observeScenery() {
  const sizes = window.journeyScenery = []
  const { arc } = CanvasRenderingContext2D.prototype
  CanvasRenderingContext2D.prototype.arc = function (x, y, ...rest) {
    arc.call(this, x, y, ...rest)
    if (sizes.length < 2 && x === 0 && y === 0 && this.canvas.matches('.dd-stage [role=img] > canvas:nth-of-type(3)')) {
      sizes.push([this.canvas.width, this.canvas.height])
    }
  }
}

// Each frame starts by clearing the flight layer. Puffs are the only pictures it then puts behind
// what is already there. Keep where the latest frame drew them, and where Pip's ring is. The pilot in
// front takes her puffs from the first row of the game's sheet, so nobody else's count as hers.
export function observePuffs() {
  const layer = canvas => canvas.matches('.dd-stage [role=img] > canvas:nth-of-type(3)')
  const { arc, clearRect, drawImage } = CanvasRenderingContext2D.prototype
  window.journeyPuffs = { drawn: [], pip: undefined }
  CanvasRenderingContext2D.prototype.clearRect = function (...args) {
    if (layer(this.canvas)) window.journeyPuffs = { drawn: [], pip: undefined }
    return clearRect.apply(this, args)
  }
  CanvasRenderingContext2D.prototype.arc = function (x, y, ...rest) {
    if (x === 0 && y === 0 && layer(this.canvas)) {
      const { a, e, f } = this.getTransform()
      window.journeyPuffs.pip = { x: e, y: f, radius: rest[0] * a }
    }
    return arc.call(this, x, y, ...rest)
  }
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    if (args.length === 9 && this.globalCompositeOperation === 'destination-over' && layer(this.canvas)) {
      const [x, y, width, height] = args.slice(5)
      const middle = this.getTransform().transformPoint({ x: x + width / 2, y: y + height / 2 })
      window.journeyPuffs.drawn.push([middle.x, middle.y, args[2] < 192])
    }
    return drawImage.apply(this, args)
  }
}

// Observe the game's own requests. An unavailable WebGL context and an
// explicit choice to skip WebGL both display 2D, for different reasons.
export function observeRenderer() {
  const contexts = new WeakMap()
  const attempted = new WeakSet()
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (...args) {
    if (args[0] === 'webgl2') attempted.add(this)
    const result = getContext.apply(this, args)
    if (result) contexts.set(this, { type: args[0], context: result })
    return result
  }
  window.journeyContext = canvas => {
    const observed = contexts.get(canvas)
    return {
      type: observed?.type, lost: observed?.context.isContextLost?.(),
      bitmapX: observed?.context.getTransform?.().e, requestedWebGL: attempted.has(canvas),
    }
  }
}

export async function graphicsMenu(page, { fr, fallback, reducedMotion = fr }) {
  // A phone has the same settings in its menu, with the language, the volumes and the links.
  const small = await compact(page)
  if (small) await deck(page)
  const trigger = page.getByRole('button', { name: small ? 'Menu' : fr ? 'Affichage' : 'Display settings', exact: true })
  await trigger.scrollIntoViewIfNeeded()
  await trigger.press('Enter')
  const panel = page.locator(small ? '.sheet:visible' : '.preferences')
  const checkbox = name => panel.getByRole('checkbox', { name, exact: true })
  const choice = checkbox(fr ? 'Utiliser le rendu 2D' : 'Use 2D graphics').and(page.getByTestId('use-2d'))
  const large = checkbox(fr ? 'Agrandir le texte' : 'Larger text')
  const reduced = checkbox(fr ? 'Réduire les animations' : 'Reduced motion')
  const health = checkbox(fr ? 'Afficher la barre de vie' : 'Show health bar').and(page.getByTestId('show-health'))
  const status = panel.getByRole('status').and(page.getByTestId('graphics-status'))
  const labels = fr ? {
    webgl2: 'WebGL 2 actif.', '2d': 'Rendu 2D actif.', off: 'Aucune scène active.',
    fallback: 'WebGL indisponible. Rendu 2D actif.',
  } : {
    webgl2: 'WebGL 2 active.', '2d': '2D graphics active.', off: 'No active scene.',
    fallback: 'WebGL unavailable. Using 2D graphics.',
  }
  await choice.waitFor()
  if (small) await settled(page)

  async function read(manual, off = false) {
    const mode = off ? 'off' : manual || fallback ? '2d' : 'webgl2'
    assert.equal(await choice.isChecked(), manual)
    assert.equal(await reduced.isChecked(), reducedMotion)
    await status.waitFor()
    assert.equal(await status.getAttribute('data-renderer'), mode)
    const text = await status.innerText()
    assert.equal(text, labels[!off && !manual && fallback ? 'fallback' : mode])
    return { manual, mode, text }
  }
  return {
    panel, read, large, reduced, health,
    async tabToChoice() {
      await panel.getByRole('button', { name: fr ? 'Fermer' : 'Close', exact: true }).press('Tab')
      const focused = choice.and(page.locator(':focus-visible'))
      const count = await panel.locator('button:visible, input:visible, a:visible').count()
      for (let i = 1; i < count && !await focused.isVisible(); i++) await page.keyboard.press('Tab')
      assert(await focused.isVisible(), 'The renderer control is missing from keyboard navigation')
      assert(await focused.evaluate(el => {
        const box = el.getBoundingClientRect()
        return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth &&
          parseFloat(getComputedStyle(el).outlineWidth) > 0
      }), 'The renderer control has no visible keyboard focus')
    },
    async switchTo(manual) {
      assert.equal(await choice.isChecked(), !manual)
      assert(await choice.isEnabled())
      await choice.press('Space')
      assert(await choice.and(page.locator(':focus-visible')).isVisible())
      return read(manual)
    },
    async close() {
      await page.keyboard.press('Escape')
      await trigger.and(page.locator(':focus-visible')).waitFor()
    },
  }
}

// Only installed in disposable preference pages. Denial applies to one
// operation on one key. Bot transactions and other storage calls pass through.
function observeDisplayStorage({ key, deny }) {
  if (location.protocol !== 'file:' || window !== window.top) return
  const counts = { getItem: 0, setItem: 0, otherWrites: 0, botWrites: 0 }
  window.journeyDisplay = counts
  for (const method of ['getItem', 'setItem']) {
    const original = Storage.prototype[method]
    Storage.prototype[method] = function (name, ...args) {
      if (this === localStorage && name === key) {
        counts[method]++
        if (method === deny) throw new DOMException('Offline display storage test', 'SecurityError')
      } else if (method === 'setItem') counts.otherWrites++
      return original.call(this, name, ...args)
    }
  }
  const transaction = IDBDatabase.prototype.transaction
  IDBDatabase.prototype.transaction = function (stores, mode, ...args) {
    if (this.name === 'darwins-drones-bots' && mode === 'readwrite') counts.botWrites++
    return transaction.call(this, stores, mode, ...args)
  }
}

export async function checkDisplayPreferences(page, url, evidence) {
  const key = 'darwins-drones.display.v1'
  evidence.workerStarts = 0
  async function open(tab, deny) {
    onWorker(tab, () => { evidence.workerStarts++ })
    await tab.addInitScript(observeDisplayStorage, { key, deny })
    await tab.goto(url)
    await tab.locator('[data-testid=bot-status][data-state=local]').waitFor({ state: 'attached' })
  }
  async function inspect(tab) {
    const counts = await tab.evaluate(() => window.journeyDisplay)
    assert.equal(counts.otherWrites, 0)
    assert.equal(counts.botWrites, 0)
    assert.equal(evidence.workerStarts, 0)
    assert(await tab.getByTestId('training-action').isEnabled())
    return counts
  }
  async function stored(expected) {
    const actual = await page.evaluate(key => ({
      keys: Object.keys(localStorage), data: JSON.parse(localStorage[key] ?? 'null'),
    }), key)
    assert.deepEqual(actual, { keys: expected ? [key] : [], data: expected })
    return actual.data
  }

  await open(page)
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  assert.equal(await page.locator('html[data-large], html[data-reduced]').count(), 0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('html[data-reduced]').waitFor()
  await stored(null)
  evidence.defaults = await inspect(page)
  assert.equal(evidence.defaults.setItem, 0)
  const french = page.getByRole('button', { name: 'Français', exact: true })
  await french.press('Enter')
  await stored({ lang: 'fr' })
  const menu = await graphicsMenu(page, { fr: true })
  await menu.read(false)
  await menu.large.press('Space')
  await menu.switchTo(true)
  const choices = { lang: 'fr', large: true, use2d: true }
  await stored(choices)
  assert(await menu.health.isChecked())
  await menu.health.press('Space')
  assert(!await menu.health.isChecked())
  await menu.reduced.press('Space')
  assert(!await menu.reduced.isChecked())
  assert.equal(await page.locator('html[data-reduced]').count(), 0)
  await menu.close()
  evidence.chosen = await stored({ ...choices, health: false, reduced: false })
  evidence.beforeReload = await inspect(page)

  // A deliberate opt-out works in the current document. A reload or a
  // new system request must honour reduced motion without saving a change.
  await page.reload()
  await page.locator('html[lang=fr][data-large][data-reduced]').waitFor()
  assert.equal(await french.getAttribute('aria-pressed'), 'true')
  const restored = await graphicsMenu(page, { fr: true })
  assert(await restored.large.isChecked())
  assert(!await restored.health.isChecked())
  evidence.restored = await restored.read(true)
  await surfaceState(page, { fallback: false }, true)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.locator('html:not([data-reduced])').waitFor()
  assert(!await restored.reduced.isChecked())
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('html[data-reduced]').waitFor()
  await restored.read(true)
  await restored.close()
  evidence.afterReload = await inspect(page)
  assert.equal(evidence.afterReload.setItem, 0)
  await stored(evidence.chosen)

  for (const deny of ['getItem', 'setItem']) {
    const tab = await page.context().newPage()
    try {
      await open(tab, deny)
      const loaded = deny === 'setItem'
      const settings = await graphicsMenu(tab, { fr: loaded, reducedMotion: false })
      assert.equal(await settings.large.isChecked(), loaded)
      assert.equal(await settings.health.isChecked(), !loaded)
      await settings.read(loaded)
      await settings.switchTo(!loaded)
      await settings.close()
      await surfaceState(tab, { fallback: false }, !loaded)
      const counts = await inspect(tab)
      evidence[deny] = counts
      assert(counts[deny] > 0, 'Storage denial did not exercise ' + deny)
      if (!loaded) assert.equal(counts.setItem, 0, 'Attempted to overwrite unreadable choices')
    } finally {
      await tab.close()
    }
    await stored(evidence.chosen)
  }
}

export async function surfaceState(page, { fallback }, manual) {
  const canvases = page.locator('.dd-stage canvas')
  assert.equal(await canvases.count(), 4)
  const surface = canvases.last()
  const actual = await surface.evaluate(el => window.journeyContext(el))
  const gpu = !manual && !fallback
  assert.equal(actual.requestedWebGL, !manual, 'Only automatic mode should request WebGL')
  assert.equal(actual.type, gpu ? 'webgl2' : undefined)
  assert.equal(await surface.isVisible(), gpu, 'Unused WebGL surface must be hidden')
  assert(!actual.lost)
  return actual
}

// Sample the background, cave walls and replay overlay in a separate small
// bitmap. A valid context alone does not establish that it was painted.
export function artwork(layers) {
  const copy = document.createElement('canvas')
  copy.width = 128
  copy.height = 64
  const brush = copy.getContext('2d', { willReadFrequently: true })
  return layers.slice(0, 3).map(layer => {
    brush.clearRect(0, 0, copy.width, copy.height)
    brush.drawImage(layer, 0, 0, copy.width, copy.height)
    const { data } = brush.getImageData(0, 0, copy.width, copy.height)
    const colours = new Set()
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]) colours.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
    }
    return colours.size
  })
}

// Forced colours paint every ordinary background alike, so a bar can match its
// track. Check on a light and a dark theme, then give the page its colours back.
export async function forcedColors(page, check) {
  try {
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ forcedColors: 'active', colorScheme: theme })
      await check(theme)
    }
  } finally {
    await page.emulateMedia({ forcedColors: 'none', colorScheme: 'light' })
  }
}

// Playwright can leave a bar under the fixed dock or "Back to training".
// Scroll it clear first, as a player would.
function uncover(el) {
  const covered = () => {
    const { x, y, width, height } = el.getBoundingClientRect()
    const hit = document.elementFromPoint(x + width / 2, y + height / 2)
    const fixed = hit?.closest('[data-testid=dock], [data-testid=back-to-training]')
    return !hit || !!fixed && !fixed.contains(el)
  }
  if (covered()) el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
  return !covered()
}

// Count the columns in the bar's middle row that carry the text colour.
// `width` runs in the page and says how many there should be. A rounded end only
// paints part of its columns, so the picture is taken with square ends.
export async function checkBar(bar, width, slack = 2) {
  assert(await bar.evaluate(uncover), `${bar} stays under a fixed button`)
  const png = (await bar.screenshot({ style: '* { border-radius: 0 !important }' })).toString('base64')
  const { forced, painted } = await bar.evaluate(async (el, png) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + png
    await image.decode()
    const { naturalWidth: columns, naturalHeight: rows } = image
    const brush = new OffscreenCanvas(columns, rows).getContext('2d')
    brush.drawImage(image, 0, 0)
    const { data } = brush.getImageData(0, Math.floor(rows / 2), columns, 1)
    const own = el.style.color
    el.style.color = 'CanvasText'
    const ink = getComputedStyle(el).color.match(/\d+/g).slice(0, 3).map(Number)
    el.style.color = own
    return {
      forced: matchMedia('(forced-colors: active)').matches,
      painted: Array.from({ length: columns }, (_, x) => ink.every((value, i) => Math.abs(data[x * 4 + i] - value) < 16)).filter(Boolean).length,
    }
  }, png)
  const expected = await bar.evaluate(width)
  assert(forced, 'Forced colours changed during capture')
  assert(Math.abs(painted - expected) <= slack, `${bar} paints ${painted} of ${expected} columns in forced colours`)
  return { painted, expected }
}

/** An outlined track around its fill. The share comes from the value, so a fill that the layout drops still counts as missing. */
export const filled = el => {
  const { paddingLeft, paddingRight } = getComputedStyle(el)
  const inside = el.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
  return inside * parseFloat(el.firstElementChild.style.width) / 100 + 2
}

export async function forcedBars(page, run, name, bars) {
  const seen = (run.forcedBars ??= {})[name] = []
  assert(bars.length, 'No bars to check in ' + name)
  await forcedColors(page, async theme => {
    for (const [bar, width, slack] of bars) seen.push({ theme, ...await checkBar(bar, width, slack) })
  })
}
