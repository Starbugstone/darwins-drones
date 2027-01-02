import assert from 'node:assert/strict'
import { roomToRead } from './room.mjs'

const part = (page, id) => page.getByTestId(id)
const activate = (control, fr) => fr ? control.tap() : control.press('Enter')

// Every picture must be drawn. A canvas that misses its size stays empty.
async function painted(page, flights) {
  await page.waitForFunction(flights => {
    const all = [...document.querySelectorAll('.learn canvas')]
    return document.querySelectorAll('#learn-6 figure canvas:not(.map)').length === flights && all.every(canvas => {
      const { width, height } = canvas
      return width && height && canvas.getContext('2d').getImageData(0, 0, width, height).data.some(Boolean)
    })
  }, flights).catch(() => assert.fail(`How Pip learns has an empty picture, or not ${flights} flights to compare`))
}

// A short visit. The page stays alive between two of them, so the second one must bring its pictures up to date.
export async function visitLesson(page, run, flights) {
  await activate(part(page, 'open-learn'), run.fr)
  await page.locator('.learn[data-status=own]').waitFor()
  await painted(page, flights)
  await backToBrain(page, run)
}

// A player opens How Pip learns from the Brain page and uses each of its controls once.
// `kind` says which earlier champion the save holds. The page must name that one correctly.
export async function learnPage(page, run, bot, job, kind) {
  const { fr } = run
  await activate(part(page, 'open-learn'), fr)
  const lesson = page.locator('.learn[data-status=own]')
  await lesson.waitFor()
  assert.equal(await part(page, 'learn-who').locator('bdi').innerText(), bot.name)
  assert.equal(await page.evaluate(() => location.hash), '#/learn')
  await painted(page, 2)

  // The first button leads to the first chapter, for the eye and for the keyboard.
  await activate(lesson.locator('header button'), fr)
  assert.equal(await page.evaluate(() => document.activeElement.id), 'learn-title-1')

  const time = part(page, 'learn-time'), now = part(page, 'learn-now')
  await time.press('Home')
  const picture = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() =>
    done(document.querySelector('#learn-2 figure canvas').toDataURL())))))
  const start = await picture()
  await time.press('End')
  assert.notEqual(await picture(), start, 'The flight looks the same from start to end')
  assert(await now.innerText())
  const play = lesson.locator('.player button')
  await activate(play, fr)
  await page.waitForFunction(() => Number(document.querySelector('[data-testid=learn-time]').value) > 3)
  await activate(play, fr)
  const told = new Set()
  for (const row of await lesson.locator('.net button').all()) {
    await activate(row, fr)
    told.add(await part(page, 'learn-told').innerText())
  }
  assert.equal(told.size, 5, 'Two rows of the network tell the same')

  const neuron = part(page, 'neuron-status')
  assert.equal(await neuron.getAttribute('data-won'), 'false')
  // By name, as a screen reader finds them.
  const knob = name => lesson.getByRole('slider', { name, exact: true })
  await knob(fr ? 'Roche proche en dessous' : 'Rock close below').fill('2.5')
  await knob(fr ? 'Roche proche au-dessus' : 'Rock close above').fill('-2.5')
  assert.equal(await neuron.getAttribute('data-won'), 'true')

  // The moments are spread over her flight, whatever her notes do there. Where the answers stay the
  // same to the percent, the page has to say that her notes hardly matter. Then the next one counts.
  const answers = part(page, 'notes-jets'), wiped = part(page, 'notes-wiped'), change = lesson.locator('#learn-4 .ghost')
  let moments = 1
  for (;; moments++) {
    const kept = await answers.innerText()
    await activate(wiped, fr)
    if (await answers.innerText() !== kept) break
    assert.match(await part(page, 'notes-said').innerText(), fr ? /ne changent presque rien/ : /hardly matter/, 'Her notes change nothing, and nobody says so')
    if (moments === 4) break
    await activate(change, fr)
    await activate(lesson.locator('#learn-4 .seg button').first(), fr)
  }

  const demo = part(page, 'practice-demo')
  assert.equal(await demo.locator('.ahead b').innerText(), 'Pip A')
  await activate(demo.locator('button').last(), fr)
  assert.equal(await demo.locator('.ahead b').innerText(), 'Pip B')
  assert.match(await demo.innerText(), fr ? /deux vols sur Virages doux et un dans une nouvelle Salle ouverte/ : /two flights in Gentle turns and one in a fresh Open chamber/)
  await activate(demo.locator('button').first(), fr)
  assert.equal(await demo.locator('.ahead b').innerText(), 'Pip A')

  // Five steps lead to the next generation. After the last one the round starts again.
  const round = part(page, 'learn-round'), first = await round.innerText()
  for (let i = 0; i < 5; i++) await activate(part(page, 'learn-next'), fr)
  assert.equal(await round.innerText() === first, job.rounds === 1)

  // The game showed this count when the level ended.
  const exam = part(page, 'learn-exam'), [finishes] = job.exam.match(/\d+/)
  assert.equal((await exam.locator('b').innerText()).match(/\d+/)[0], finishes, 'Another result of the final exam than in the game')
  assert.equal(await exam.locator('.done').count(), Number(finishes))

  const brains = lesson.locator('#learn-6')
  const words = { first: fr ? 'Premier cerveau' : 'First brain', previous: fr ? 'Championne du niveau précédent' : 'Champion of the previous level' }
  const named = await brains.innerText()
  for (const [name, text] of Object.entries(words)) assert.equal(named.includes(text), name === kind, 'Wrong earlier brain: ' + text)
  const race = part(page, 'learn-race')
  assert.equal(await race.count(), fr ? 0 : 1, 'Only Reduced motion hides the race')
  if (!fr) await activate(race, fr)
  for (const view of await brains.locator('.seg button').all()) {
    await activate(view, fr)
    assert.equal(await view.getAttribute('aria-pressed'), 'true')
  }

  const questions = await lesson.locator('#learn-8 li').all()
  for (const question of questions) {
    await activate(question.locator('button').first(), fr)
    assert(await question.getByRole('status').innerText())
  }
  assert.equal(questions.length, 6)
  for (const details of await lesson.locator('summary').all()) await activate(details, fr)

  const fit = await page.evaluate(() => ({
    wide: document.documentElement.scrollWidth - innerWidth,
    small: [...document.querySelectorAll('.learn :is(button, a, summary, input)')]
      .filter(el => el.offsetParent && el.getBoundingClientRect().height < 43.98).map(el => el.textContent || el.dataset.testid),
  }))
  assert(fit.wide <= 0, 'How Pip learns overflows the page')
  assert.deepEqual(fit.small, [], 'Controls under 44 px')
  if (!fr) await roomToRead(page)
}

// The player follows the page's own link back. Brain then reads the save again.
export async function backToBrain(page, run) {
  await activate(page.locator('.learn header a[href="#/bot"]'), run.fr)
  await part(page, 'network-identity').waitFor()
  // The page and Brain each read the save in a worker. Those replies are not for the next Brain check.
  await page.evaluate(() => { delete window.journeyWinner })
  run.lessonWorkers = (run.lessonWorkers ?? 0) + 2
}
