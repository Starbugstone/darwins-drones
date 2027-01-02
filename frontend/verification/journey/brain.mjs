import assert from 'node:assert/strict'
import { lookRange } from '../../src/sensors.ts'
import { resize } from './deck.mjs'
import { filled, forcedBars } from './graphics.mjs'
import { running } from './workers.mjs'
import { blocks, layout, memoryCells, parameterCount } from '../../src/brain-data/shape.ts'

// Zero-based. Work out each cell from the start of its block, independently of the
// inspector's reported index, so swapping rows/columns or reading W instead of U fails.
const start = (name, part) => blocks.find(block => block.name === name)[part]
const cells = [
  { block: 'encoder', part: 'w', row: 1, col: 2, index: 31 },
  { block: 'update', part: 'u', row: 1, col: 2, index: start('update', 'u') + memoryCells + 2 },
  { block: 'output', part: 'w', row: 1, col: 12, index: start('output', 'b') + 1 },
]
// The bias of encoder unit E2, which reads the first cell's row.
const bias = 697
export const offsets = [...cells.map(cell => cell.index), bias]
const network = (page, part) => page.getByTestId('network-' + part)
const activate = (control, fr) => fr ? control.tap() : control.press('Enter')

export async function emptyBrain(page, fr) {
  const status = network(page, 'status').and(page.locator('[data-state=unavailable]'))
  await status.waitFor()
  assert.equal(await status.locator('strong').innerText(), fr ? 'Aucun champion enregistré' : 'No champion saved yet')
  for (const part of ['identity', 'matrix', 'cell', 'recording', 'now', 'sample']) {
    assert.equal(await network(page, part).count(), 0, 'Stale network ' + part)
  }
  assert.equal(running(page).length, 0)
}

// What a number on screen says, as the Float32 the save holds.
function saved(text, fr) {
  const shown = text.trim().replaceAll('−', '-')
  assert(shown && !shown.includes(fr ? '.' : ','), 'Missing number or wrong decimal separator')
  return Math.fround(Number(shown.replace(',', '.')))
}

async function checkValues(page, fr, index, current, earlier) {
  const expected = { current: current[index] }
  if (earlier) {
    expected.earlier = earlier[index]
    expected.difference = current[index] - earlier[index]
  }
  assert.equal(await network(page, 'cell').locator('data').count(), Object.keys(expected).length)
  for (const [key, value] of Object.entries(expected)) {
    const data = network(page, 'cell-' + key)
    const raw = await data.getAttribute('value')
    assert(raw?.trim() && Number.isFinite(value) && Number(raw) === value, key + ' differs from Wasm at ' + index)
    if (key !== 'difference') {
      assert.equal(saved(await data.innerText(), fr), value, key + ' did not round-trip to the saved Float32 at ' + index)
    }
  }
}

const position = page => network(page, 'cell').evaluate(el =>
  [el.dataset.index, el.dataset.row, el.dataset.col].map(Number))

async function checkCell(page, fr, cell, current, earlier) {
  const { block, part, index, row, col } = cell
  const grid = network(page, 'matrix')
  await activate(network(page, 'block').and(page.locator('[data-block=' + block + ']')), fr)
  if (part === 'u') await activate(network(page, 'part-u'), fr)
  assert.equal(await grid.getAttribute('data-block'), block)
  assert.equal(await grid.getAttribute('data-part'), part)
  await grid.press('PageUp')
  await grid.press('Home')
  await grid.press('ArrowDown')
  if (block === 'output') await grid.press('End')
  else {
    await grid.press('ArrowRight')
    await grid.press('ArrowRight')
  }
  assert.deepEqual(await position(page), [index, row, col], 'Wrong matrix position')
  await checkValues(page, fr, index, current, earlier)
}

// A grid square is about 9 px wide on a phone. The buttons beside the reading
// reach every weight and stay in place when the name beside them changes.
async function checkButtons(page, fr, current, earlier) {
  const names = ['column-previous', 'column-next', 'row-previous', 'row-next']
  const layout = () => network(page, 'cell').evaluate((el, names) => names.map(name => {
    const { width, height, x, y } = el.querySelector(`[data-testid=network-${name}]`).getBoundingClientRect()
    // Allow for rounding in the browser's own layout units.
    return { name, large: Math.min(width, height) > 43.98, x, y: y - el.getBoundingClientRect().top }
  }), names)
  await checkCell(page, fr, cells[0], current, earlier)
  const before = await layout()
  assert(before.every(button => button.large), 'Weight buttons under 44 px: ' + JSON.stringify(before))
  const press = async (name, ...expected) => {
    await activate(network(page, name), fr)
    assert.deepEqual(await position(page), expected, 'Wrong weight after ' + name)
    const after = await layout()
    assert(after.every(({ x, y }, i) => Math.abs(x - before[i].x) < 1 && Math.abs(y - before[i].y) < 1),
      name + ' moved the buttons: ' + JSON.stringify({ before, after }))
  }
  await press('column-next', 32, 1, 3)
  await press('row-next', 61, 2, 3)
  await press('row-previous', 32, 1, 3)
  // The bias is the 30th column, one step back from the first input.
  await network(page, 'matrix').press('Home')
  await press('column-previous', bias, 1, 29)
  await checkValues(page, fr, bias, current, earlier)
  await press('column-next', 29, 1, 0)

  // The same unit's full list shows both winners and the signed difference.
  await activate(network(page, 'cell').getByRole('button', { name: fr ? 'Ouvrir E2' : 'Open E2', exact: true }), fr)
  const list = network(page, 'weights-incoming')
  assert.equal(await list.count(), 0)
  await activate(page.locator('summary').filter({
    hasText: fr ? 'Les 29 poids entrants et le biais' : 'All 29 incoming weights and the bias',
  }), fr)
  await list.waitFor()
  assert.deepEqual(await list.locator('tbody').evaluateAll(rows => rows.map(row => Number(row.dataset.index))),
    [...Array.from({ length: 29 }, (_, i) => 29 + i), bias])
  for (const index of [cells[0].index, bias]) {
    const row = list.locator(`tbody[data-index="${index}"]`)
    const raw = await row.locator('data').getAttribute('value')
    assert(raw?.trim() && Number(raw) === current[index] - earlier[index], 'Wrong listed difference at ' + index)
    const shown = await row.locator('td').allInnerTexts()
    assert.deepEqual(shown.slice(0, 2).map(text => saved(text, fr)), [current[index], earlier[index]])
  }

  // With E2 still open, one press must be enough to show another memory block.
  await activate(page.locator('[data-testid=network-block][data-block=reset]'), fr)
  assert.equal(await network(page, 'matrix').getAttribute('data-block'), 'reset', 'The first press did not show the block')
}

const layers = ['input', 'encoder', 'memory', 'decoder', 'output']
const unit = (page, name) => page.locator('[data-unit=' + name + ']')
const heading = (page, layer) => page.locator('.map .heading[data-layer=' + layer + ']')

// A drawing error in Vue removes the map and only reaches the console, which
// fails the run at the end. Stop here instead, with the step that caused it.
async function drawn(page, expected, step) {
  const map = await page.evaluate(() => {
    const root = document.querySelector('.map')
    if (!root) return null
    const units = [...root.querySelectorAll('[data-unit]')]
    return {
      layers: [...new Set(units.map(el => el.dataset.unit.split('-')[0]))],
      blank: units.some(el => !el.querySelector('.body').getBoundingClientRect().width),
      links: root.querySelectorAll('.edges path[d^=M]').length,
      focused: document.activeElement?.dataset?.unit ?? null,
      tip: root.querySelector('.tip strong')?.textContent.trim() ?? null,
    }
  })
  assert(map && !map.blank, 'The network map disappeared after ' + step)
  assert.deepEqual(map.layers, expected, 'Wrong layers after ' + step)
  assert(map.links > 0, 'The map lost its links after ' + step)
  return { step, ...map }
}

// The stages sit closest together just before the map turns to run down the page. Their names must
// still read as separate words, in both text sizes.
async function checkHeadings(page, height) {
  await resize(page, { width: 860, height })
  await page.locator('.map:not(.tall)').waitFor()
  const seen = {}
  for (const size of ['normal', 'large']) {
    seen[size] = await page.evaluate(async large => {
      document.documentElement.toggleAttribute('data-large', large)
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      const names = Array.from(document.querySelectorAll('.map .heading strong'), el => ({ name: el.textContent, box: el.getBoundingClientRect() }))
      return names.slice(1).map(({ name, box }, i) => ({ after: names[i].name, name, gap: Math.round(box.left - names[i].box.right) }))
    }, size === 'large')
    assert.equal(seen[size].length, layers.length - 1)
    for (const { after, name, gap } of seen[size]) assert(gap >= 6, `${after} and ${name} are ${gap} px apart with ${size} text`)
  }
  await page.evaluate(() => document.documentElement.removeAttribute('data-large'))
  return seen
}

// A narrow map draws the open layer and the one it reads. Units of that other
// layer have links to a third layer that isn't there. Reach them with a real
// mouse and with Tab and the arrow keys, then narrow the window under the mouse.
async function checkMap(page, { fr }) {
  const viewport = page.viewportSize()
  const narrow = { width: fr ? viewport.width : 390, height: viewport.height }
  const next = page.getByRole('button', { name: fr ? 'Couche suivante' : 'Next layer', exact: true })
  const memory = ['encoder', 'memory'], decoder = ['memory', 'decoder'], jets = ['decoder', 'output']
  const seen = []
  async function reach(name, expected, step) {
    // The label over the unit confirms that the map noticed it. A missing map ends the wait too.
    await page.waitForFunction(name => {
      const unit = document.querySelector('.map [data-unit=' + name + ']')
      return !unit || document.querySelector('.map .tip strong')?.textContent.trim() === unit.getAttribute('aria-label')
    }, name)
    const map = await drawn(page, expected, step)
    assert.equal(map.tip, await unit(page, name).getAttribute('aria-label'))
    seen.push(map)
    return map
  }
  async function hover(name, expected, stay = false) {
    await unit(page, name).hover()
    const { tip } = await reach(name, expected, 'pointing at ' + name)
    if (stay) return tip
    await page.mouse.move(1, 1)
    await page.locator('.map .tip').waitFor({ state: 'detached' })
  }
  async function press(key, name, expected, from) {
    if (from) await from.press(key)
    else await page.keyboard.press(key)
    assert.equal((await reach(name, expected, key + ' to ' + name)).focused, name)
  }
  try {
    await resize(page, narrow)
    await page.locator('.map.tall').waitFor()
    await heading(page, 'memory').press('Enter')
    await drawn(page, memory, 'opening Memory')
    await hover('encoder-0', memory)
    await press('Tab', 'encoder-0', memory, heading(page, 'memory'))
    for (const [key, name] of [
      ['ArrowRight', 'encoder-1'], ['ArrowLeft', 'encoder-0'], ['ArrowDown', 'memory-0'], ['ArrowUp', 'encoder-0'],
    ]) await press(key, name, memory)
    await next.press('Enter')
    await hover('memory-0', decoder)
    await next.press('Enter')
    await hover('decoder-0', jets)
    await press('Tab', 'decoder-0', jets, heading(page, 'output'))
    await page.keyboard.press('Enter')
    await unit(page, 'decoder-0').and(page.locator('[aria-pressed=true]')).waitFor()
    seen.push(await drawn(page, decoder, 'opening decoder-0'))
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await unit(page, 'input-0').waitFor({ state: 'attached' })
    seen.push(await drawn(page, layers, 'going back to the whole network'))

    await resize(page, { width: 1440, height: viewport.height })
    await page.locator('.map:not(.tall)').waitFor()
    await heading(page, 'memory').press('Enter')
    const input = await hover('input-0', layers, true)
    await resize(page, narrow)
    await unit(page, 'input-0').waitFor({ state: 'detached' })
    const reflowed = await drawn(page, memory, 'narrowing the window over an input')
    assert.notEqual(reflowed.tip, input, 'The map still names a unit it no longer draws')
    seen.push(reflowed)
    await hover('encoder-0', memory)
    await press('Tab', 'encoder-0', memory, heading(page, 'memory'))
    await page.keyboard.press('Escape')
    await unit(page, 'input-0').waitFor({ state: 'attached' })
    seen.push({ headings: await checkHeadings(page, viewport.height) })
  } finally {
    await resize(page, viewport)
  }
  await page.locator(fr ? '.map.tall' : '.map:not(.tall)').waitFor()
  return seen
}

async function checkSensorBars(page, run) {
  await page.locator('.panel .steps button').first().press('Enter')
  const bars = page.locator('.panel .readings .meter')
  await bars.first().waitFor()
  await forcedBars(page, run, 'sensors', (await bars.all()).map(bar => [bar, filled]))
  await page.locator('.panel .back').press('Enter')
  await page.locator('.panel .steps').waitFor()
}

// The recording skips the encoder, so a phone draws either the sensors or
// the memory onwards. A computer draws everything and needs no switch.
async function checkViews(page, fr) {
  const views = { input: network(page, 'view-input'), memory: network(page, 'view-memory') }
  if (!fr) {
    for (const view of Object.values(views)) assert.equal(await view.count(), 0)
    return
  }
  assert.equal(await views.memory.getAttribute('aria-pressed'), 'true')
  for (const [name, other] of [['input', 'memory'], ['memory', 'input']]) {
    await activate(views[name], fr)
    assert.equal(await views[name].getAttribute('aria-pressed'), 'true')
    assert.equal(await views[other].getAttribute('aria-pressed'), 'false')
    await page.locator(`[data-unit=${name}-0]`).waitFor({ state: 'attached' })
    assert.equal(await page.locator(`[data-unit=${other}-0]`).count(), 0, 'Both recorded views are drawn')
  }
}

// Compare the inspector to the recorded endpoints. No new flight or
// inference can supply the speed or goal missing from the tape.
async function checkSensors(sample, fr, frame) {
  assert.equal(await sample.getAttribute('data-time'), String(frame.t))
  const rows = await sample.getByTestId('network-input').evaluateAll(nodes => nodes.map(row => ({
    index: row.dataset.index, value: row.querySelector('data')?.getAttribute('value'),
    missing: row.querySelector('.missing')?.innerText,
  })))
  assert.deepEqual(rows.map(row => row.index), Array.from({ length: 29 }, (_, i) => String(i)))
  const missing = rows.filter(row => row.value === undefined)
  assert.deepEqual(missing.map(row => row.index), ['22', '23', '24', '25'])
  for (const row of missing) {
    assert.equal(row.missing, fr ? 'Non enregistré' : 'Not recorded')
  }
  assert.equal(frame.rayLengths.length, 22)
  for (const [i, length] of frame.rayLengths.entries()) {
    const raw = rows[i].value
    const range = lookRange(i)
    // Float32 endpoints can round just beyond full range.
    assert(length <= range + 0.0001)
    const expected = Math.min(1, length / range)
    assert(raw?.trim() && Math.abs(Number(raw) - expected) < 1e-6, 'Wrong sensor ' + i + ' at ' + frame.t)
  }
}

async function checkFlight(page, fr, tape, views) {
  await activate(network(page, 'mode-memory'), fr)
  if (views) await checkViews(page, fr)
  const recording = network(page, 'recording')
  assert.equal(await recording.getAttribute('data-seed'), String(tape.seed))
  assert.equal(await recording.getAttribute('data-moments'), String(tape.moments))
  assert.equal(await recording.getAttribute('data-missing'), '0')
  const time = recording.getByRole('slider')
  const last = tape.readings.at(-1).pilots[1]
  assert.equal(await time.getAttribute('max'), String(last.t))
  assert.equal(await time.inputValue(), '0')
  const third = unit(page, 'memory-3')
  await activate(third, fr)
  assert.equal(await third.getAttribute('aria-pressed'), 'true')
  await activate(recording.getByRole('button'), fr)
  await page.waitForFunction(() => document.querySelector('[data-testid=network-recording] input')?.valueAsNumber > 0)
  const sample = network(page, 'sample')
  for (const { ms, pilots } of tape.readings) {
    const position = Math.min(ms, last.t)
    await time.fill(String(position))
    assert.equal(await time.inputValue(), String(position))
    const value = await network(page, 'now').getAttribute('value')
    assert(value?.trim() && Number(value) === pilots[1].memory[3], 'Wrong recorded memory at ' + position)
    assert.equal(await recording.locator('.health strong').innerText(), String(pilots[1].hp))
    if (ms === 0) {
      assert.equal(await network(page, 'input').count(), 0)
      await activate(sample.locator('summary'), fr)
      await network(page, 'input').first().waitFor()
    }
    await checkSensors(sample, fr, pilots[1])
    await checkAxes(page, fr, pilots[1].choices)
  }
}

// The two axes show the raw signed answers from the worker.
async function checkAxes(page, fr, choices) {
  const signed = new Intl.NumberFormat(fr ? 'fr' : 'en', { signDisplay: 'exceptZero', minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const names = ['↔', '↕']
  const labels = page.locator('.map .labels')
  const shown = (await labels.locator('.strong').allTextContents()).map(text => text.trim())
  assert.deepEqual(shown.slice(-2), names, 'Wrong axes')
  assert.deepEqual(await labels.locator('.power').allTextContents(), choices.map(value => signed.format(value).replace('-', '−')), 'Wrong signed answer')
}

// Read only the four requested scalars from the application's own inspection
// worker. The report keeps their locations, never the parameter values.
export async function inspectBrain(page, run, bot, job, reloaded = false) {
  const { fr } = run
  const tape = job.recordings.lastComparison
  assert.equal(tape.generation, job.rounds)
  assert(tape.checkpointBytes > 0)
  const identity = network(page, 'identity')
  await identity.waitFor()
  const winner = await page.evaluate(() => {
    const reply = window.journeyWinner
    delete window.journeyWinner
    return reply
  })
  assert(winner, 'Missing inspection worker reply')
  const { current, earlier, ...source } = winner
  const inherited = job.prior - job.fromGeneration
  const reference = inherited ? 'previous' : job.rounds > 1 ? 'first' : undefined
  assert.deepEqual(source, {
    pending: { state: 'loading', stale: 0 },
    checkpointBytes: tape.checkpointBytes, seed: job.trainingSeed, generation: job.rounds, population: job.pilots,
    routeSeed: job.plan.route.seed, rank: 1, layout, parameters: parameterCount, reference,
  })
  assert.equal(await identity.getAttribute('data-bot'), bot.id)
  assert.equal(await identity.locator('bdi').innerText(), bot.name)
  assert.equal(await identity.getAttribute('data-generation'), String(job.rounds))
  assert.equal(await identity.getAttribute('data-total'), String(inherited + job.rounds))
  assert.equal(await identity.getAttribute('data-storage'), 'browser')
  const learned = network(page, 'mode-learned')
  assert.equal(await learned.getAttribute('aria-pressed'), 'true')
  assert.equal(await learned.locator('strong').innerText(), fr ? 'Poids appris' : 'Learned weights')
  const change = network(page, 'mode-change')
  assert.equal(await change.isEnabled(), !!reference)
  await checkCell(page, fr, cells[0], current)
  if (!run.inspections.length && ['desktop', 'mobile'].includes(run.id)) {
    run.networkMap = await checkMap(page, run)
    await checkSensorBars(page, run)
  }
  const tested = [cells[0].index]
  // Once in each language is enough. The fallback and saved-bot browsers repeat the desktop.
  const buttons = reference && !reloaded && ['desktop', 'mobile'].includes(run.id) &&
    !run.inspections.some(inspection => inspection.offsets.includes(bias))
  if (reference) {
    assert(earlier)
    await activate(change, fr)
    assert.equal(await change.getAttribute('aria-pressed'), 'true')
    for (const cell of cells.slice(1)) {
      await checkCell(page, fr, cell, current, earlier)
      tested.push(cell.index)
    }
    if (buttons) {
      await checkButtons(page, fr, current, earlier)
      tested.push(bias)
    }
  }
  assert.equal(await network(page, 'mode-memory').isEnabled(), !reloaded)
  if (reloaded) {
    assert.equal(await network(page, 'recording').count(), 0)
    assert.equal(await network(page, 'now').count(), 0)
    assert.equal(await network(page, 'sample').count(), 0)
  } else await checkFlight(page, fr, tape, !run.inspections.length)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Brain overflows the page')
  run.inspections.push({ bot: bot.id, ...source, offsets: tested,
    reloaded, recordedCave: reloaded ? null : tape.seed })
}
