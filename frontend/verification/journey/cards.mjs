import assert from 'node:assert/strict'
import { asked, choice, compact, deck, nothingLost, panel, resize, settled } from './deck.mjs'
import { running } from './workers.mjs'
import { stageOpens } from './workshop.mjs'

const wait = ms => new Promise(done => setTimeout(done, ms))
const table = page => page.locator('.card-page')
const slots = page => table(page).locator('[data-slot]').evaluateAll(all => all.map(slot => slot.dataset.ref || null))
const door = small => small ? '#open-cards' : '#plan-cards'
const focused = (page, selector) => page.locator(selector).and(page.locator(':focus')).waitFor()
const middle = async part => {
  const { x, y, width, height } = await part.boundingBox()
  return [x + width / 2, y + height / 2]
}

/** Runs in the page. What is wider than its window, and words that end before their last letter. */
function cut() {
  const page = document.querySelector('.card-page'), found = []
  if (document.documentElement.scrollWidth > innerWidth || page.scrollWidth > page.clientWidth) found.push('the page')
  for (const part of page.querySelectorAll('h1, h2, h3, p, b, em, button')) {
    // Words for screen readers only lie in a box of one pixel.
    if (part.clientWidth < 2) continue
    if (getComputedStyle(part).overflowX !== 'visible' && part.scrollWidth > part.clientWidth + 1) found.push(part.innerText)
  }
  return found
}

async function open(page, small) {
  await (small ? choice(page) : panel(page, 'plan'))
  await settled(page)
  const button = page.locator(door(small))
  await (small ? button.tap() : button.press('Enter'))
  await table(page).waitFor()
  assert.equal(asked(page), 'cards')
  await focused(page, '#card-page-title')
  await settled(page)
}

async function leave(page, small) {
  const back = table(page).locator('.sheet-close').first()
  await (small ? back.tap() : back.press('Enter'))
  await table(page).waitFor({ state: 'hidden' })
  await focused(page, door(small))
}

/** Drags as a hand does, in steps. A finger needs the protocol, because Playwright's touchscreen only taps.
 * With `held`, the finger first rests until the card lifts, then starts along the hand, where it would scroll otherwise. */
async function drag(page, small, from, to, held = false) {
  await from.scrollIntoViewIfNeeded()
  const [start, end] = [await middle(from), await middle(to)]
  const first = held ? [start[0] + (start[0] > 180 ? -70 : 70), start[1]] : start
  const line = (a, b) => Array.from({ length: 8 }, (_, i) => a.map((at, axis) => at + (b[axis] - at) * (i + 1) / 8))
  const steps = held ? [...line(start, first), ...line(first, end)] : line(start, end)
  if (small) {
    const client = await page.context().newCDPSession(page)
    const finger = (type, place) => client.send('Input.dispatchTouchEvent', { type, touchPoints: place ? [{ x: place[0], y: place[1] }] : [] })
    await finger('touchStart', start)
    if (held) await page.locator('.card-page > .ghost').waitFor()
    for (const place of steps) await finger('touchMove', place)
    await finger('touchEnd')
    await client.detach()
  } else {
    await page.mouse.move(...start)
    await page.mouse.down()
    for (const place of steps) await page.mouse.move(...place)
    await page.mouse.up()
  }
}

// Her cards open under the finger that asked for them. The second tap of a double tap must take none.
async function secondTap(page, run) {
  await choice(page)
  await settled(page)
  // A small screen has to scroll to her cards.
  await page.locator(door(true)).scrollIntoViewIfNeeded()
  const place = await middle(page.locator(door(true)))
  await page.touchscreen.tap(...place)
  await wait(200)
  await page.touchscreen.tap(...place)
  await wait(300)
  run.cardTaps = [asked(page), await slots(page), await table(page).locator('[aria-pressed=true].face, .picked, .sheet').count()]
  assert.deepEqual(run.cardTaps, ['cards', ['far', null], 0], 'The second tap took a card')
  await settled(page)
  await leave(page, true)
}

/** Puts two cards in the slots for the next level, with a mouse and the keyboard on a large screen and with a finger on a
 * phone. The next training must get exactly these. */
async function chooseCards(page, run, picture) {
  const { fr } = run, small = await compact(page), root = table(page), viewport = page.viewportSize()
  const card = id => root.locator(`[data-card=${id}] .face`), slot = i => root.locator(`[data-slot="${i}"]`)
  const face = i => slot(i).locator(':scope > button').first()
  const hold = async expected => {
    await page.waitForFunction(all => JSON.stringify([...document.querySelectorAll('.card-page [data-slot]')].map(slot => slot.dataset.ref || null)) === all, JSON.stringify(expected))
  }
  if (small) await secondTap(page, run)
  await open(page, small)
  await page.getByRole('dialog', { name: fr ? 'Les cartes de Pip' : 'Pip’s cards', exact: true }).waitFor()
  run.pipStageUse = { cards: await stageOpens(page) }
  assert.deepEqual(await slots(page), ['far', null])
  await root.getByTestId('clear-cards').press('Enter')
  await hold([null, null])
  assert.equal(await root.locator('[data-card]').count(), 19)
  assert.equal(await root.locator('[data-card] :disabled').count(), 0, 'Every card is open from the start')

  await drag(page, small, card('aim'), slot(1))
  await hold([null, 'aim'])
  if (small) {
    await card('far').tap()
    await face(0).tap()
  } else {
    // Enter picks a card up and shows the slots. The next one lays it down.
    await card('far').press('Enter')
    await focused(page, '.card-page [data-slot="0"] > button')
    await page.keyboard.press('Enter')
  }
  await hold(['far', 'aim'])
  await drag(page, small, card('distance'), slot(1), small)
  await hold(['far', 'distance'])
  const out = slot(1).locator('.cut')
  await (small ? out.tap() : out.press('Enter'))
  await hold(['far', null])
  await card('aim').press('Enter')
  await page.keyboard.press('Enter')
  await hold(['far', 'aim'])
  await face(1).press('ArrowRight')
  await focused(page, '.card-page [data-slot="0"] > button')
  await page.keyboard.press('ArrowLeft')
  await focused(page, '.card-page [data-slot="1"] > button')

  // What a card does lies over the page. Escape closes only that, back onto its "?".
  await settled(page)
  const question = small ? '[data-card=aim] .ask' : '[data-slot="1"] .ask'
  await root.locator(question).press('Enter')
  const help = page.locator('.sheet:visible')
  await help.getByRole('heading', { name: fr ? 'Dans le mille' : 'Bullseye', exact: true }).waitFor()
  assert(await help.evaluate(sheet => sheet.contains(document.activeElement)), 'The keyboard stayed under the help')
  await settled(page)
  await help.locator('summary').press('Enter')
  assert.match(await help.locator('table').innerText(), /0[\s\S]*×1/)
  await page.keyboard.press('Escape')
  await help.waitFor({ state: 'hidden' })
  await focused(page, '.card-page ' + question)

  await nothingLost(page, run, 'her cards')
  if (run.fr) assert.equal(await root.evaluate(el => el.getAnimations({ subtree: true }).length), 0, 'Something moves although motion is reduced')
  await picture('cards')
  const sizes = small ? [[320, 568], [568, 320]] : [[1024, 640]]
  for (const [width, height] of sizes) {
    await resize(page, { width, height })
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
    assert.deepEqual(await page.evaluate(cut), [], `Cut on her cards at ${width} × ${height}`)
  }
  await resize(page, viewport)
  await leave(page, small)
  const names = await page.getByTestId('card-count').filter({ visible: true }).innerText()
  assert.equal(names.split(' · ').length, 2)
  await panel(page, 'plan')
  const setup = page.locator('.setup')
  assert.equal(await setup.locator('details.tune, .multiplier input').count(), 0)
  assert.equal(await setup.locator('input[value=manual]').count(), 0)

}

/** Gives her one card with the keyboard, on a large screen. */
export async function giveCard(page, id) {
  await open(page, false)
  await table(page).locator(`[data-card=${id}] .face`).press('Enter')
  await focused(page, '.card-page [data-slot] > button')
  await page.keyboard.press('Enter')
  await table(page).locator(`[data-ref^=${id}]`).waitFor()
  await leave(page, false)
}

/** The worker gets the cards as multipliers only. */
function checkCards({ plan }) {
  assert.deepEqual(plan.extras, { centre: 1 })
  assert.deepEqual(plan.weights, { progress: .3, finish: 0, checkpoint: 0, health: 0, loss: 0, damage: 0, time: 0, spin: 0 })
}

/** After the level the player sees what changed, measured in 16 new caves. Every number on the page belongs to this bot. */
async function whatChanged(page, run, picture) {
  const { fr } = run, small = await compact(page), root = table(page)
  await deck(page)
  await settled(page)
  const guide = page.getByTestId('first-training')
  await guide.and(page.locator('[data-step="5"]')).waitFor()
  await picture('guide-test')
  const button = small ? guide.locator('.test button') : page.locator('#open-changed'), result = root.getByTestId('changed')
  await (small ? button.tap() : button.press('Enter'))
  await page.getByRole('dialog', { name: fr ? 'Ce qui a changé' : 'What changed', exact: true }).waitFor()
  // One worker flies the caves, then it is gone.
  run.lessonWorkers = (run.lessonWorkers ?? 0) + 1
  await result.and(page.locator('[data-state=ready]')).waitFor({ timeout: 60_000 })
  assert.equal(running(page).length, 0)
  const told = run.whatChanged = await result.evaluate(el => ({
    finished: [...el.querySelectorAll('.main .dots')].map(dots => dots.querySelectorAll('.on').length),
    counts: [...el.querySelectorAll('.main .dots + b')].map(count => count.innerText),
    cards: [...el.querySelectorAll('[data-told]')].map(({ dataset, innerText }) => ({ card: dataset.told, clear: dataset.clear === 'true', text: innerText })),
    text: el.innerText,
  }))
  assert.equal(await result.getByTestId('distance-pairs').locator('i').count(), 16)
  assert.equal(await guide.count(), 0)
  assert.deepEqual(told.counts, told.finished.map(count => fr ? count + ' sur 16' : count + ' of 16'))
  assert.deepEqual(told.cards.map(({ card }) => card), ['far', 'aim'])
  assert.doesNotMatch(told.text, /NaN|undefined|Infinity|because|parce que|grâce/i)
  // Minimum wins for the exact two-sided sign test at 8%, indexed by number of eligible caves.
  const needed = [Infinity, Infinity, Infinity, Infinity, Infinity, 5, 6, 7, 7, 8, 9, 9, 10, 11, 11, 12, 12]
  for (const { card, clear, text } of told.cards) {
    if (card === 'flag') {
      const counts = text.match(/(?:Gained|Gagné) (\d+) · (?:Lost|Perdu) (\d+) · (?:Unchanged|Identique) (\d+)/)
      assert(counts, text)
      const [gained, lost, same] = counts.slice(1).map(Number)
      assert.equal(gained + lost + same, 16)
      assert.equal(gained - lost, told.finished[1] - told.finished[0])
      assert.equal(clear, Math.max(gained, lost) >= needed[gained + lost])
      continue
    }
    if (card === 'far' && text.includes('100') && /Already at|Déjà à/.test(text)) {
      if (clear) {
        const [agreed, remaining] = text.match(/(\d+) (?:of the other|des) (\d+)/).slice(1).map(Number)
        assert(agreed >= needed[remaining], text)
      }
      continue
    }
    const agreed = Number(/(\d+) (?:of|grottes sur) 16/.exec(text)?.[1] ?? 0)
    if (clear) assert(agreed >= 12, 'Called clear without 12 of 16 caves: ' + text)
    else assert.match(text, fr ? /Aucun changement|Pas de changement net|Rien à (?:mesurer|comparer)/ : /No (?:clear )?change|nothing here|Nothing to compare/, text)
  }
  await nothingLost(page, run, 'what changed')
  await picture('what-changed')
  assert.deepEqual(await page.evaluate(cut), [])
  // Escape leads back to the cave, onto the button.
  await settled(page)
  await page.keyboard.press('Escape')
  await root.waitFor({ state: 'hidden' })
  await focused(page, '#open-changed')
}

/** A new bot gets two cards, trains for three short generations with them, and sees what changed. */
export async function rewardCards(page, run, picture) {
  const { fr } = run, small = await compact(page)
  const guide = page.getByTestId('first-training')
  await guide.waitFor()
  assert.equal(await guide.getAttribute('data-step'), '1')
  assert(await page.getByTestId('preview-body').isVisible())
  await picture('guide-start')
  const skip = guide.getByRole('button', { name: fr ? 'Passer' : 'Skip guide', exact: true })
  await (small ? skip.tap() : skip.click())
  await guide.waitFor({ state: 'hidden' })
  await page.reload()
  await page.locator('[data-testid=bot-memory][data-slot=empty]').waitFor({ state: 'attached' })
  assert.equal(await guide.count(), 0)
  await panel(page, 'plan')
  await page.locator('.replay-guide').click()
  await guide.waitFor()
  await settled(page)
  await panel(page, 'plan')
  for (const [name, value] of fr ? [['Pilotes par génération', '32'], ['Générations', '3']] : [['Pilots per generation', '32'], ['Generations', '3']]) {
    await page.getByRole('spinbutton', { name, exact: true }).fill(value)
  }
  await page.keyboard.press('Tab')
  await chooseCards(page, run, picture)
  await trainLevel(page, small)
  checkCards(await page.evaluate(() => window.journeyRoute))
  await whatChanged(page, run, picture)

  await page.reload()
  await page.locator('[data-testid=dock][data-generation="3"]').waitFor({ state: 'attached' })
  assert.equal(await guide.count(), 0)
  await open(page, small)
  assert.deepEqual(await slots(page), ['far', 'aim'])
  await leave(page, small)

  // A returning player changes course and goals. The bot keeps its pilots.
  await panel(page, 'plan')
  await page.locator('.setup input[name$="-style"][value=gentle]').check()
  await open(page, small)
  const root = table(page)
  const press = button => small ? button.tap() : button.press('Enter')
  assert.match(await root.locator('#card-level').innerText(), fr ? /Virages doux/ : /Gentle turns/)
  assert.match(await root.getByTestId('pip-says').innerText(), fr ? /Doigts de fée/ : /Gentle Hands/)
  await press(root.getByTestId('clear-cards'))
  const next = ['safe', 'turn']
  for (const [i, id] of next.slice(0, 2).entries()) {
    await press(root.locator(`[data-card=${id}] .face`))
    await press(root.locator(`[data-slot="${i}"] > button`).first())
  }
  assert.deepEqual(await slots(page), next)
  const turn = root.locator('[data-slot="1"] .face')
  const goal = turn.locator('.side[aria-hidden=false] small')
  assert.equal(await goal.innerText(), fr ? 'Tourner en douceur' : 'Make gentle turns')
  await turn.evaluate(el => {
    el.addEventListener('transitionrun', event => {
      if (event.propertyName === 'transform') el.dataset.turned = 'yes'
    })
  })
  await press(turn)
  await press(root.getByTestId('flip'))
  await settled(page)
  assert.equal(await turn.getAttribute('data-turned'), fr ? null : 'yes')
  assert.equal(await goal.innerText(), fr ? 'Tourner brusquement' : 'Make sharp turns')
  const border = await turn.locator('.side[aria-hidden=false]').evaluate(el => getComputedStyle(el).borderTopColor)
  const [red, green, blue] = border.match(/\d+/g).map(Number)
  assert(red > green * 1.5 && red > blue * 1.5, 'The reversed card needs a red border')
  await root.getByRole('slider').press('ArrowLeft')
  next[1] = 'turn:flip:2'
  assert.deepEqual(await slots(page), next)
  await settled(page)
  await picture('next-goals')
  await leave(page, small)
  const memory = i => page.locator(`[data-testid="memory-${i}"]:visible`)
  const memories = page.locator('[data-testid=training-memories]:visible')
  const expand = async () => {
    if (small) await press(memories.getByTestId('expand-memories'))
  }
  await expand()
  const pick = async (slot, total) => {
    await press(memory(slot))
    await press(memories.locator('[data-plan="' + total + '"]'))
    assert.match(await memory(slot).innerText(), new RegExp('G[eé]n[.] ' + total))
  }
  assert.equal(await memories.locator('.revisit').count(), 0)
  await press(memory(0))
  await memories.locator('[data-plan="3"]:focus').waitFor()
  await page.keyboard.press('Escape')
  await memories.locator('[data-testid="memory-0"]:focus').waitFor()
  assert.equal(await memories.locator('[data-plan]').count(), 0)
  assert.equal(await memories.locator('.revisit').count(), 0)
  await pick(0, 3)
  assert.equal(await memories.locator('.revisit').count(), 1)
  assert.equal(await memory(1).isDisabled(), true)
  await trainLevel(page, small)
  const level = run.nextGoals = await page.evaluate(() => {
    const { mode, plan } = window.journeyRoute
    return { mode, plan }
  })
  assert.equal(level.mode, 'continue')
  assert.equal(level.plan.style, 'gentle')
  assert.deepEqual(level.plan.extras, { turn: -.5 })
  assert.deepEqual(level.plan.weights, { progress: 0, finish: 0, checkpoint: 0, health: 0, loss: 0, damage: 3, time: 0, spin: 0 })
  await page.reload()
  await page.locator('[data-testid=dock][data-generation="3"]').waitFor({ state: 'attached' })
  await open(page, small)
  assert.deepEqual(await slots(page), next)
  await leave(page, small)
  await expand()
  assert.match(await memory(0).innerText(), /G[eé]n[.] 3/)
  const firstCourse = await memories.locator('.revisit b').innerText()
  await pick(1, 6)
  await press(memories.locator('.alternate button').last())
  assert.notEqual(await memories.locator('.revisit b').innerText(), firstCourse)
  await press(memories.locator('.alternate button').first())
  assert.equal(await memories.locator('.revisit b').innerText(), firstCourse)
  await memory(1).scrollIntoViewIfNeeded()
  await picture('two-memories')
  await trainLevel(page, small)
  const plans = await page.evaluate(() => window.journeyRoute.memories)
  assert.equal(plans.length, 2)
  assert.equal(plans[0].extras.centre, 1)
  assert.equal(plans[1].extras.turn, -.5)
  await deck(page)
  await settled(page)
  await press(page.locator('#open-changed'))
  const results = page.getByTestId('memory-result')
  await results.nth(1).waitFor()
  assert.equal(await results.count(), 2)
  assert.equal(await results.locator('[data-progress]').count(), 4)
  await results.first().scrollIntoViewIfNeeded()
  await picture('memory-results')
  await settled(page)
  await page.keyboard.press('Escape')
  await root.waitFor({ state: 'hidden' })
  await page.reload()
  await page.locator('[data-testid=dock][data-generation="3"]').waitFor({ state: 'attached' })
  await (small ? choice(page) : panel(page, 'plan'))
  await expand()
  assert.match(await memory(0).innerText(), /G[eé]n[.] 3/)
  assert.match(await memory(1).innerText(), /G[eé]n[.] 6/)
  await press(memories.getByTestId('remove-memory-0'))
  assert.match(await memories.locator('.revisit b').innerText(), fr ? /Virages doux/ : /Gentle turns/)
  await press(memories.getByTestId('remove-memory-1'))
  assert.equal(await memories.locator('.revisit').count(), 0)
}

async function trainLevel(page, small) {
  if (small) {
    await choice(page)
    await settled(page)
    await page.getByTestId('choice-train').tap()
  } else {
    await deck(page)
    await page.getByTestId('training-action').press('Enter')
  }
  await page.locator('[data-testid=dock][data-phase=done][data-generation="3"]').waitFor({ timeout: 60_000 })
  await page.locator('[data-testid=bot-status][data-state=saved]').waitFor({ state: 'attached' })
}
