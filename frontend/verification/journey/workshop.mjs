import assert from 'node:assert/strict'
import { resize } from './deck.mjs'
import { fingerprint } from './guest.mjs'

// The previous guest was erased through the confirmation dialog. A fresh
// bot can try every body without losing a custom name or a draft outfit.
export async function tryBodies(page, run, name, shot) {
  const picker = page.getByTestId('body-picker')
  const choose = id => picker.getByTestId('body-' + id)
  const pick = (slot, value) => page.locator(`input[name="${slot}"][value="${value}"]`)
  await picker.waitFor()
  assert.equal(await picker.locator('button:enabled').count(), 4)
  assert.match(await page.getByTestId('body-hint').innerText(), run.fr ? /avant l’entraînement/ : /before training/)
  assert.equal(await choose('pip').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('input[name=palette]').count(), 16)
  assert.equal(await page.locator('input[name=scarf]').count(), 8)
  const outfit = { palette: 'onyx', accessory: 'sprout', scarf: 'sky', badge: 'bolt', expression: 'grin' }
  for (const [slot, value] of Object.entries(outfit)) await pick(slot, value).check()
  const portraits = new Set()
  for (const [body, model, stat] of [['scout', 'Miso', 80], ['racer', 'Zip', 125], ['acrobat', 'Luma', 180], ['pip', 'Pip', 100]]) {
    await choose(body).press('Enter')
    await choose(body).and(page.locator('[aria-pressed=true]')).waitFor()
    const info = await page.getByTestId('body-stats').innerText()
    assert(info.includes(model) && info.includes(stat + '%'), info)
    assert.equal(await picker.locator('button[aria-pressed=true]').count(), 1)
    assert.equal(await page.locator('.hub .who h1').innerText(), name)
    for (const [slot, value] of Object.entries(outfit)) assert(await pick(slot, value).isChecked())
    const details = await page.locator('.dw-appearance').textContent()
    assert(details.includes('Onyx') && details.includes(run.fr ? 'Ciel' : 'Sky'), details)
    portraits.add(await page.locator('.dw-flat svg').evaluate(svg =>
      [...svg.querySelectorAll('path')].map(path => path.getAttribute('d')).join(' ')))
    if (body === 'acrobat') await shot(page, run, 'workshop-body')
  }
  assert.equal(portraits.size, 4)
  await page.locator('[data-action=undo-look]').press('Enter')
  for (const [slot, value] of Object.entries(outfit)) assert(!await pick(slot, value).isChecked())
  run.bodies = { portraits: portraits.size }
}

export async function lockedBody(page, run, selected, shot, body = 'pip') {
  const before = await fingerprint(page, selected.id)
  assert(before)
  const picker = page.getByTestId('body-picker')
  await picker.waitFor()
  assert.equal(await picker.locator('button:disabled').count(), 4)
  assert.match(await page.getByTestId('body-hint').innerText(), run.fr ? /Repartir avec un cerveau vierge/ : /Start with a blank brain/)
  for (const id of ['pip', 'scout', 'racer', 'acrobat']) {
    const choice = picker.getByTestId('body-' + id)
    assert(await choice.isDisabled())
    await choice.evaluate(button => button.click())
    assert.equal(await picker.getByTestId('body-' + body).getAttribute('aria-pressed'), 'true')
  }
  assert.equal(await page.locator('.hub .who h1').innerText(), selected.name)
  assert(await page.locator('input[name=palette]').first().isEnabled())
  await picker.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await shot(page, run, 'workshop-locked')
  assert.deepEqual(await fingerprint(page, selected.id), before, 'A body choice changed a trained bot')
  run.bodies = { ...run.bodies, locked: body, checkpointUnchanged: true }
}

// The desktop journey is in English and the phone's is in French, so together
// they cover every size in both languages. `stage` is the width in CSS pixels
// that Pip's square must keep. With `beside`, the form sits next to her.
const sizes = [
  { name: 'desktop', width: 1280, height: 800, stage: 480, beside: true },
  { name: 'laptop', width: 1280, height: 720, stage: 420, beside: true },
  { name: 'small-window', width: 1024, height: 640, stage: 340, beside: true },
  { name: 'short-window', width: 1280, height: 540, stage: 272, beside: true },
  { name: 'wide-phone', width: 932, height: 430, stage: 218 },
  { name: 'landscape', width: 844, height: 390, stage: 195 },
  { name: 'narrow-landscape', width: 667, height: 375, stage: 187 },
  { name: 'small-phone', width: 320, height: 640, stage: 250 },
]

// Six views from five buttons. A second press on Side shows her other side.
const turns = fr => fr ? [
  ['side', 'Côté', 'De côté, vers la droite'], ['side', 'Côté', 'De côté, vers la gauche'], ['back', 'Dos', 'De dos'],
  ['top', 'Dessus', 'Vue de dessus'], ['under', 'Dessous', 'Vue de dessous'], ['front', 'Face', 'De face'],
] : [
  ['side', 'Side', 'Side view, facing right'], ['side', 'Side', 'Side view, facing left'], ['back', 'Back', 'Back view'],
  ['top', 'Top', 'Seen from above'], ['under', 'Under', 'Seen from below'], ['front', 'Front', 'Front view'],
]

// Runs in the page. Layout follows scrollTo at once, so one pass can read every
// scroll position without waiting for frames.
async function sweep() {
  await document.fonts.ready
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
  const box = element => element.getBoundingClientRect()
  const bar = document.querySelector('[data-testid=back-to-training]')
  const stage = document.querySelector('.dw-scene')
  const tools = [...document.querySelectorAll('.dw-tools button')]
  const parts = new Map([['stage', stage], ...tools.map(tool => [tool.dataset.testid, tool])])
  // A short window keeps the title for screen readers only, one pixel wide.
  const title = document.querySelector('.dw-display h1')
  if (box(title).width > 1) parts.set('title', title)
  for (const field of document.querySelectorAll('.dw-console :is(.dw-input, .dw-option, button), .wear button')) {
    parts.set(field.dataset.testid ?? field.dataset.action ?? field.querySelector('input')?.value ?? 'name', field)
  }
  // One line of text has one rectangle.
  const broken = tools.filter(tool => tool.scrollWidth > tool.clientWidth || [...tool.childNodes].some(node => {
    if (node.nodeType !== Node.TEXT_NODE || !node.data.trim()) return false
    const text = document.createRange()
    text.selectNodeContents(node)
    return text.getClientRects().length > 1
  })).map(tool => tool.innerText.trim())
  const start = scrollY, last = document.documentElement.scrollHeight - innerHeight
  const lost = [], together = [], covered = {}, unseen = new Set(parts.keys())
  for (let y = 0; ; y = Math.min(y + 4, last)) {
    scrollTo({ top: y, behavior: 'instant' })
    const b = box(bar)
    if (b.top < -.5 || b.left < -.5 || b.bottom > innerHeight + .5 || b.right > innerWidth + .5) lost.push(y)
    let whole = true
    for (const [name, part] of parts) {
      const p = box(part)
      const under = p.left < b.right - .5 && p.right > b.left + .5 && p.top < b.bottom - .5 && p.bottom > b.top + .5
      if (under) (covered[name] ??= []).push(y)
      if (!under && p.top >= -.5 && p.bottom <= innerHeight + .5) unseen.delete(name)
      else if (name === 'stage' || tools.includes(part)) whole = false
    }
    if (whole) together.push(y)
    if (y >= last) break
  }
  scrollTo({ top: start, behavior: 'instant' })
  return {
    stage: Math.round(box(stage).width), bar: Math.round(box(bar).width), page: Math.round(box(document.querySelector('.dw-studio')).width),
    last, lost, broken, covered, unseen: [...unseen], together: together.length && [together[0], together.at(-1)],
    overflow: document.documentElement.scrollWidth - innerWidth,
  }
}

// Presses what is really at that point of the screen. A locator would first
// scroll a covered button into view and hide the fault.
async function pressAt(page, id, touch) {
  const { x, y, hit } = await page.getByTestId(id).evaluate(button => {
    const { left, top, width, height } = button.getBoundingClientRect()
    const y = top + height / 2
    const hit = [.15, .5, .85].every(part => button.contains(document.elementFromPoint(left + width * part, y)))
    return { x: left + width / 2, y, hit }
  })
  assert(hit, 'Something covers ' + id)
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
}

// The picker is already in reach while the bottom of the stage is still visible.
// Keep a single portrait on screen and let the player bring it back to full size.
async function phonePortrait(page, fallback) {
  const stage = page.locator('.dw-scene')
  const portrait = page.getByTestId('portrait')
  const original = await portrait.elementHandle()
  try {
    await stage.evaluate(scene => {
      const box = scene.getBoundingClientRect()
      scrollBy({ top: box.top + box.height / 2, behavior: 'instant' })
    })
    await page.locator('.dw-mini [data-testid=portrait]').waitFor()
    const box = await portrait.boundingBox()
    assert(box && box.y >= 0 && box.y + box.height <= page.viewportSize().height)
    await page.getByTestId('full-robot').click()
    await stage.getByTestId('portrait').waitFor()
    assert(await portrait.evaluate((node, before) => node === before, original))
    const focus = fallback ? page.locator('.dw-display h1') : page.getByTestId('turntable')
    assert(await focus.evaluate(node => node === document.activeElement))
  } finally {
    await original.dispose()
  }
}

// The label must leave the goggles, antenna and wing tips visible even in French.
async function previewLabel(page, at) {
  await page.getByTestId('try-scarf').click()
  const label = page.getByTestId('try-on')
  // While the page scrolls up from the shelf the canvas is still beside
  // the name. Measure the label only after the stage has it back.
  await page.waitForFunction(() => {
    const scene = document.querySelector('.dw-scene')
    const box = scene.getBoundingClientRect()
    return scene.querySelector('.dw-canvas canvas') && box.top >= -1 && box.bottom <= innerHeight + 1
  })
  const lines = await label.evaluate(pill => [...pill.querySelectorAll('span, button')].map(part => {
    const text = document.createRange()
    text.selectNodeContents(part)
    return text.getClientRects().length
  }))
  assert.deepEqual(lines, [1, 1], at + ': the label over a reward on trial takes more than one line')
  const clearance = await label.evaluate(pill => {
    const canvas = pill.parentElement.querySelector('.dw-canvas canvas')
    return canvas.getBoundingClientRect().top - pill.getBoundingClientRect().bottom
  })
  assert(clearance >= 0, at + ': the preview controls cover part of the 3D stage')
  await label.getByRole('button').click()
  await label.waitFor({ state: 'detached' })
}

/** Runs in the page before the game. Notes each WebGL call for Pip's stage that
 * would freeze the page: one that needs a shader which the browser hasn't said
 * is ready, or that waits for the graphics card by itself. It counts calls, not
 * time, so a slow computer gives the same answer as a fast one. */
export function observePipStage() {
  const seen = window.pipStageUse = { contexts: 0, shaders: 0, frozen: [] }
  const stages = new WeakMap(), canvases = new WeakSet(), getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (kind, wishes) {
    const gl = getContext.call(this, kind, wishes)
    // The flights have a context of their own, without this wish.
    if (gl && kind === 'webgl2' && !stages.has(gl) && wishes?.powerPreference === 'low-power') {
      stages.set(gl, { order: 0, finished: 0, linked: new WeakMap(), fences: new WeakMap() })
      canvases.add(this)
      seen.contexts++
    }
    return gl
  }
  const wrap = (name, note) => {
    const own = WebGL2RenderingContext.prototype[name]
    WebGL2RenderingContext.prototype[name] = function (...args) {
      const stage = stages.get(this)
      if (!stage) return own.apply(this, args)
      const asked = note.before?.(stage, ...args)
      if (asked) seen.frozen.push(name + ': ' + asked)
      const answer = own.apply(this, args)
      note.after?.(stage, answer, ...args)
      return answer
    }
  }
  const COMPLETION_STATUS = 0x91B1, ALREADY_SIGNALED = 0x911A, CONDITION_SATISFIED = 0x911C
  const unready = ({ linked, finished }, shader) => shader && !(linked.get(shader) <= finished) && 'the shader was not ready'
  wrap('linkProgram', { after: (stage, _, shader) => { seen.shaders++; stage.linked.set(shader, ++stage.order) } })
  wrap('fenceSync', { after: (stage, fence) => { if (fence) stage.fences.set(fence, stage.order) } })
  wrap('clientWaitSync', {
    before: (_stage, _fence, _flags, wait) => wait > 0 && 'the page waited',
    after(stage, answer, fence) {
      if (answer === ALREADY_SIGNALED || answer === CONDITION_SATISFIED) stage.finished = Math.max(stage.finished, stage.fences.get(fence))
    },
  })
  wrap('getProgramParameter', {
    before: (stage, shader, name) => name !== COMPLETION_STATUS && unready(stage, shader),
    after: (stage, answer, shader, name) => { if (name === COMPLETION_STATUS && answer) stage.linked.set(shader, 0) },
  })
  for (const name of ['useProgram', 'getProgramInfoLog', 'getActiveUniform', 'getActiveAttrib', 'getUniformLocation', 'getAttribLocation']) {
    wrap(name, { before: unready })
  }
  for (const name of ['finish', 'readPixels', 'getError', 'getShaderInfoLog', 'getShaderParameter', 'getBufferSubData']) {
    wrap(name, { before: () => 'the page waited' })
  }
  /** True while her stage is on show, and not a picture of it. */
  window.pipStageShown = () => canvases.has(document.querySelector('.dw-canvas canvas, .pip-stage .live canvas'))
}

/** Pip's 3D stage must never freeze the page while it opens, in the Workshop and beside her cards. */
export async function stageOpens(page) {
  await page.waitForFunction(() => window.pipStageShown(), null, { timeout: 60_000 })
  const use = await page.evaluate(() => window.pipStageUse)
  assert.deepEqual(use.frozen, [], 'Opening Pip’s 3D stage freezes the page')
  assert(use.shaders > 8, `Only ${use.shaders} shaders were seen, so this check no longer sees how Pip is drawn`)
  return use
}

export async function workshopLayout(page, run, shot) {
  const { fr, fallback, viewport } = run
  if (!fallback) {
    await page.getByTestId('view-front').waitFor()
    const first = await stageOpens(page)
    await page.locator('.hub nav a[href="#/bot/record"]').press('Enter')
    await page.waitForFunction(() => !document.querySelector('.dw-canvas'))
    await page.locator('.hub nav a[href="#/workshop"]').press('Enter')
    const again = await stageOpens(page)
    run.pipStageUse = { first, again }
    // Each stage needs a context of its own.
    assert.equal(again.contexts, first.contexts, 'Opening the Workshop again builds Pip’s stage again')
  }
  run.workshop = []
  for (const { name, width, height, stage, beside } of sizes) {
    await resize(page, { width, height })
    const at = `${name} ${width}x${height}`
    const layout = await page.evaluate(sweep)
    run.workshop.push({ name, width, height, ...layout })
    assert.deepEqual(layout.lost, [], at + ': Back to training leaves the screen')
    assert.deepEqual(layout.unseen, [], at + ': no scroll position shows these whole')
    assert.deepEqual(layout.broken, [], at + ': these labels do not fit on one line')
    assert(layout.together, at + ': Pip and her buttons never fit on the screen together')
    assert(layout.overflow <= 0, at + ': the page scrolls sideways')
    if (beside) assert.deepEqual(layout.covered, {}, at + ': Back to training covers part of the Workshop')
    else assert(Math.abs(layout.bar - layout.page) <= 1, at + ': Back to training covers half a row')
    if (name === 'small-phone') await phonePortrait(page, fallback)
    if (fallback) continue
    assert(layout.stage >= stage - 1, `${at}: Pip has only ${layout.stage} px`)

    // The first and last of those positions are the ones the bar comes closest to.
    for (const [i, [id, label, spoken]] of turns(fr).entries()) {
      const y = layout.together[i % 2]
      await page.evaluate(top => scrollTo({ top, behavior: 'instant' }), y)
      await pressAt(page, 'view-' + id, fr)
      const button = page.getByTestId('view-' + id)
      await button.and(page.locator('[aria-pressed=true]')).waitFor()
      await page.locator('.dw-controls [role=status]').filter({ hasText: spoken }).waitFor()
      assert.equal((await button.innerText()).trim(), label)
      assert.equal(await page.locator('.dw-views [aria-pressed=true]').count(), 1)
      assert.equal(await page.evaluate(() => Math.round(scrollY)), Math.round(y), at + ': choosing a view moved the page')
    }
    await shot(page, run, 'workshop-' + name)
    if (name === 'small-phone') await previewLabel(page, at)
  }
  await resize(page, viewport)
}
