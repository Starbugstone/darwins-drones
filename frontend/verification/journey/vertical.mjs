import assert from 'node:assert/strict'
import { choice, compact, deck, generation, panel, resize, settled } from './deck.mjs'
import { selectedLength } from './routes.mjs'

const card = root => root.getByRole('radio', { name: 'Vertical caves', includeHidden: true })
const recorded = page => page.evaluate(() => window.journeyRoute)

/** Every group and comparison of the last level flew the rooms that this length brings. */
function checkRooms({ plan, groups, comparisons }, kinds) {
  assert.equal(plan.style, 'random')
  assert.deepEqual(Object.keys(plan.route).sort(), ['rooms', 'seed', 'version'])
  assert.deepEqual([plan.route.version, plan.route.rooms], [5, kinds.length])
  assert.equal(plan.sections, undefined)
  assert(groups.length && comparisons.length, 'The level showed no flights')
  for (const course of [...groups.map(group => group.course), ...comparisons.flatMap(({ early, latest }) => [early, latest])]) {
    assert.deepEqual(course.rooms, kinds)
    assert.equal(course.screenWidth, undefined)
  }
  return { rounds: comparisons.at(-1).generation, outcomes: comparisons.at(-1).outcomes }
}

const saved = page => page.locator('[data-testid=bot-status][data-state=saved]').waitFor({ state: 'attached' })

async function trained(page, rooms, rounds) {
  await page.waitForFunction(({ rooms, rounds }) => {
    const { plan, comparisons } = window.journeyRoute ?? {}, dock = document.querySelector('[data-testid=dock]')
    return plan?.route.rooms === rooms && comparisons.at(-1)?.generation === rounds &&
      dock?.dataset.phase === 'done' && dock.dataset.generation === String(rounds)
  }, { rooms, rounds }, { timeout: 60_000 })
  await saved(page)
  // The final exam flies through rooms too, and Results keeps its count.
  assert.match(await page.getByTestId('exam-record').textContent(), /^\d+ \/ 16$/)
}

const describes = (page, text) => page.waitForFunction(text =>
  document.querySelector('.scene [role=img]')?.getAttribute('aria-label').includes(text), text)

/** Two rooms from the full plan on a large screen. Then three, from the simple choice on a phone. */
export async function verticalCaves(page, run, shot) {
  await panel(page, 'plan')
  await card(page.locator('.setup')).check()
  assert.equal(await selectedLength(page), 2)
  await page.getByRole('spinbutton', { name: 'Pilots per generation' }).fill('16')
  await page.getByRole('spinbutton', { name: 'Generations' }).fill('5')
  await page.keyboard.press('Tab')
  await shot('plan')
  await deck(page)
  await page.getByTestId('training-action').press('Enter')
  await trained(page, 2, 5)
  run.levels = [checkRooms(await recorded(page), ['shaft-up', 'passage'])]

  await describes(page, 'Course of 2 rooms.')
  await shot('group')
  const whole = page.getByRole('button', { name: 'Whole cave', exact: true })
  await whole.click()
  await whole.and(page.locator('[aria-pressed=true]')).waitFor()
  await shot('whole-cave')
  await whole.click()
  if (!await page.locator('.strip .legend').count()) await page.getByTestId('compare').click()
  await page.locator('.strip .legend').waitFor()
  await describes(page, 'Course of 2 rooms.')
  await shot('compare')

  // Five generations unlock the third room, and with it the U-turn.
  await resize(page, { width: 360, height: 800 })
  assert(await compact(page))
  const sheet = await choice(page)
  assert(await card(sheet).isChecked(), 'The phone forgot the course')
  await sheet.locator('input[name$="-length"][value="3"]').check()
  await shot('choice')
  await settled(page)
  await sheet.getByTestId('choice-train').press('Enter')
  await trained(page, 3, 5)
  run.levels.push(checkRooms(await recorded(page), ['hook-up', 'shaft-up', 'passage']))
  await deck(page)
  await describes(page, 'Course of 3 rooms.')
  await shot('phone')

  // The save brings the plan back, and Brain reads the champion of these rooms.
  await page.reload()
  await saved(page)
  assert.equal(await generation(page), 5)
  const again = await choice(page)
  assert(await card(again).isChecked())
  assert(await again.locator('input[name$="-length"][value="3"]').isChecked())
  await deck(page)
  await page.locator('#open-brain').click()
  await page.getByTestId('network-identity').waitFor()
  await page.getByRole('main').getByText(/3 rooms/).first().waitFor({ state: 'attached' })
  await shot('brain')
}
