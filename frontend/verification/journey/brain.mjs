import assert from 'node:assert/strict'

// Layout 1, zero-based. Choose the cells independently of the inspector's
// reported index so swapping rows/columns or reading W instead of U fails.
const cells = [
  { block: 'encoder', part: 'w', row: 1, col: 2, index: 34 },
  { block: 'update', part: 'u', row: 1, col: 2, index: 1176 + 16 + 2 },
  { block: 'output', part: 'w', row: 1, col: 12, index: 2989 },
]
// The bias of encoder unit E2, which reads the first cell's row.
const bias = 769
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
  assert.equal(page.workers().length, 0)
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
  await press('column-next', 35, 1, 3)
  await press('row-next', 67, 2, 3)
  await press('row-previous', 35, 1, 3)
  // The bias is the 33rd column, one step back from the first input.
  await network(page, 'matrix').press('Home')
  await press('column-previous', bias, 1, 32)
  await checkValues(page, fr, bias, current, earlier)
  await press('column-next', 32, 1, 0)

  // The same unit's full list shows both winners and the signed difference.
  await activate(network(page, 'cell').getByRole('button', { name: fr ? 'Ouvrir E2' : 'Open E2', exact: true }), fr)
  const list = network(page, 'weights-incoming')
  assert.equal(await list.count(), 0)
  await activate(page.locator('summary').filter({
    hasText: fr ? 'Les 32 poids entrants et le biais' : 'All 32 incoming weights and the bias',
  }), fr)
  await list.waitFor()
  assert.deepEqual(await list.locator('tbody').evaluateAll(rows => rows.map(row => Number(row.dataset.index))),
    [...Array.from({ length: 32 }, (_, i) => 32 + i), bias])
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
// inference can supply the speed, turn rate or goal missing from the tape.
async function checkSensors(sample, fr, frame) {
  assert.equal(await sample.getAttribute('data-time'), String(frame.t))
  const rows = await sample.getByTestId('network-input').evaluateAll(nodes => nodes.map(row => ({
    index: row.dataset.index, value: row.querySelector('data')?.getAttribute('value'),
    missing: row.querySelector('.missing')?.innerText,
  })))
  assert.deepEqual(rows.map(row => row.index), Array.from({ length: 32 }, (_, i) => String(i)))
  const missing = rows.filter(row => row.value === undefined)
  assert.deepEqual(missing.map(row => row.index), ['22', '23', '26', '27', '28'])
  for (const row of missing) {
    assert.equal(row.missing, fr ? 'Non enregistré' : 'Not recorded')
  }
  assert.equal(frame.rayLengths.length, 22)
  for (const [i, length] of frame.rayLengths.entries()) {
    const raw = rows[i].value
    const range = i < 16 ? 20 : 60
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
  const unit = page.locator('[data-unit=memory-3]')
  await activate(unit, fr)
  assert.equal(await unit.getAttribute('aria-pressed'), 'true')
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
  }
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
    routeSeed: job.plan.route.seed, rank: 1, layout: 1, parameters: 2990, reference,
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
