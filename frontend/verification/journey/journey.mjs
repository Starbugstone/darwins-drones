import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { memoryCells } from '../../src/brain-data/shape.ts'
import { makeClip } from '../../src/sound/clips.ts'
import { emptyBrain, inspectBrain, offsets } from './brain.mjs'
import { giveCard, rewardCards } from './cards.mjs'
import {
  cardsInView, choice, closePanel, compact, controlsFit, deck, doubleTaps, flightOptions, focusInView, generation, insist, landing, nothingLost, panel as openPanel, record, resize, revertDraft, ripe, rows, settled,
  visibleCount as visible,
} from './deck.mjs'
import {
  captureBot, chooseLegacy, denyBotStorage, failBotOperation, fillBotStorage, fingerprint, legacyLibrary, olderFormat, refuseBotOpen, release,
  stallBotStorage,
} from './guest.mjs'
import {
  artwork, checkBar, checkDisplayPreferences, checkSceneClip, filled, forcedBars, forcedColors, graphicsMenu, observeRenderer,
  observePuffs, observeScenery, sceneClip, surfaceState,
} from './graphics.mjs'
import { backToBrain, learnPage, visitLesson } from './learn.mjs'
import { roomOnEveryPage } from './room.mjs'
import { checkElapsedReward, checkRewardFields, clipboardOptions, elapsedEditor, testRewards } from './rewards.mjs'
import {
  checkChoices, checkFinishCount, checkLength, checkPausedReplay, checkPlan, checkRecordings, chooseLength, countOf, customChoices,
  observePause, observeRoutes, pendingSeed, planSeed, planStaysWhole, rateEvidence, repeatSeed, selectedLength, undoReroll,
} from './routes.mjs'
import { verticalCaves } from './vertical.mjs'
import { observeSaves, onWorker, running, saveWorkers } from './workers.mjs'
import { lockedBody, observePipStage, tryBodies, workshopLayout } from './workshop.mjs'

const [file, out, flag, ...extra] = process.argv.slice(2)
const { PLAYWRIGHT_ROOT, CHROME_BIN, BUILD_REVISION } = process.env
const scenarios = ['desktop', 'mobile', 'fallback', 'vertical', 'cards']
const only = flag?.match(/^--only=(desktop|mobile|fallback|memory|vertical|cards)$/)?.[1]
assert(isAbsolute(file ?? '') && /\.html?$/i.test(file) && isAbsolute(out ?? '') &&
  !extra.length && (flag === undefined || flag === '--memory' || only),
  'Usage: node journey.mjs /absolute/index.html /absolute/new-directory [--memory | --only=desktop|mobile|fallback|memory|vertical|cards]')
assert(isAbsolute(PLAYWRIGHT_ROOT ?? ''), 'Set PLAYWRIGHT_ROOT to the directory containing node_modules')
const require = createRequire(import.meta.url)
const pkg = join(PLAYWRIGHT_ROOT, 'node_modules/playwright')
const { chromium } = require(pkg)
const url = pathToFileURL(file).href
const digest = data => createHash('sha256').update(data).digest('hex')
const report = {
  argv: process.argv, env: { PLAYWRIGHT_ROOT, CHROME_BIN, BUILD_REVISION },
  checkout: spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: new URL('.', import.meta.url), encoding: 'utf8',
  }).stdout?.trim() || null,
  htmlSha256: digest(await readFile(file)), scriptSha256: digest(await readFile(new URL(import.meta.url))),
  brainSha256: digest(await readFile(new URL('./brain.mjs', import.meta.url))),
  cardsSha256: digest(await readFile(new URL('./cards.mjs', import.meta.url))),
  deckSha256: digest(await readFile(new URL('./deck.mjs', import.meta.url))),
  guestSha256: digest(await readFile(new URL('./guest.mjs', import.meta.url))),
  graphicsSha256: digest(await readFile(new URL('./graphics.mjs', import.meta.url))),
  learnSha256: digest(await readFile(new URL('./learn.mjs', import.meta.url))),
  rewardsSha256: digest(await readFile(new URL('./rewards.mjs', import.meta.url))),
  routesSha256: digest(await readFile(new URL('./routes.mjs', import.meta.url))),
  verticalSha256: digest(await readFile(new URL('./vertical.mjs', import.meta.url))),
  workshopSha256: digest(await readFile(new URL('./workshop.mjs', import.meta.url))),
  node: process.version, playwright: require(join(pkg, 'package.json')).version, runs: [], errors: [],
}
await mkdir(out)

const action = page => page.getByTestId('training-action')
const timeline = page => page.locator('.timeline input[type=range]')
const play = page => page.locator('.timeline > button').first()
async function shown(page) {
  const count = await (await visible(page)).inputValue()
  await deck(page)
  return count
}
async function show(page, n) {
  const count = await visible(page)
  await count.fill(String(n))
  assert.equal(await count.inputValue(), String(n))
  await deck(page)
}
const population = page => page.getByRole('spinbutton', { name: /Pilots per generation|Pilotes par génération/, includeHidden: true })
const generations = page => page.getByRole('spinbutton', { name: /Generations|Générations/, includeHidden: true })
const button = (page, name) => page.getByRole('button', { name, exact: true })
const radio = (page, name) => page.getByRole('radio', { name, exact: true, includeHidden: true })
const bot = (page, part) => page.getByTestId('bot-' + part)
const saved = page => page.locator('[data-testid=bot-status][data-state=saved]').waitFor({ state: 'attached' })
const stageImage = page => page.locator('.scene').getByRole('img')
const course = page => page.locator('.setup .options input[name$="-style"]:checked').inputValue()
const elapsed = start => Math.round(performance.now() - start)
const nextLabel = fr => fr ? 'Niveau suivant' : 'Next level'
const resumeLabel = fr => fr ? 'Reprendre ce niveau' : 'Resume this level'
const trainingLabel = (fr, seed) => fr ? `Graine ${seed} (entraînement)` : `Seed ${seed} (training)`

function savedSeed(origin, fr) {
  const label = origin.trim().split(' · ').at(-1)
  const seed = Number(label.match(/\d+/)?.[0])
  assert(Number.isInteger(seed) && seed > 0, origin)
  assert.equal(label, trainingLabel(fr, seed))
  return seed
}

async function selectedBot(page) {
  const current = bot(page, 'current')
  const id = await current.getAttribute('data-id')
  assert(id)
  assert.equal((await current.locator('code').textContent()).trim(), '#' + id.slice(-6))
  const name = (await current.locator('bdi').textContent()).trim()
  assert(name)
  assert.equal(await page.locator(
    '[data-testid=bot-select], [data-testid=bot-new], [data-testid=bot-chooser], [data-testid=bot-list], [data-testid=bot-option]',
  ).count(), 0)
  return { id, name }
}

async function setBudget(page, pilots, rounds) {
  await openPanel(page, 'plan')
  await population(page).fill(String(pilots))
  await generations(page).fill(String(rounds))
  await generations(page).press('Tab')
}

async function typePopulation(page, run) {
  await openPanel(page, 'plan')
  const field = population(page)
  const count = await visible(page)
  const label = run.fr ? 'Vérifier le budget d’entraînement' : 'Review training budget'
  const fix = page.getByTestId('fix-setup').and(button(page, label))
  await field.fill('5')
  assert(await action(page).isDisabled())
  await revertDraft(page, field, '256')
  assert(await action(page).isEnabled())
  await count.fill('64')
  await field.press('ControlOrMeta+a')
  run.populationDraft = []
  for (const draft of ['5', '51', '512']) {
    await page.keyboard.press(draft.at(-1))
    const state = { draft: await field.inputValue(), visible: await count.inputValue() }
    run.populationDraft.push(state)
    assert.deepEqual(state, { draft, visible: '64' }, 'Interim population changed visibility')
    assert(await action(page).isDisabled())
    assert.equal(await fix.getAttribute('data-pending'), 'budget')
  }
  await field.press('Tab')
  assert.equal(await count.inputValue(), '64')
  assert.equal(await count.getAttribute('max'), '512')
  assert.equal(await field.getAttribute('aria-valuenow'), '512')
  assert(await action(page).isEnabled())
  // Restore the factory settings before the first real generation.
  await count.fill('12')
  await field.fill('256')
  await field.press('Enter')
  assert.equal(await count.getAttribute('max'), '256')
  await deck(page)
}

async function start(page, run, pilots, rounds, { resume = false, screens = 2 } = {}) {
  if (resume) await openPanel(page, 'bot')
  else await setBudget(page, pilots, rounds)
  if (run.id !== 'memory') await deck(page)
  let trigger = !resume ? action(page) : run.id === 'memory' ? bot(page, 'resume') : page.getByTestId('dock-resume')
  await trigger.waitFor()
  assert(await trigger.isEnabled())
  const prior = Number(await bot(page, 'total').locator('b').textContent())
  const mode = resume ? 'resume' : prior ? 'continue' : 'new'
  // The first button on a phone says what it does, with the bot's name.
  const first = async () => await compact(page) ? 'Entraînez ' + await bot(page, 'name').inputValue() : run.fr ? 'Démarrer' : 'Start training'
  let label = resume ? resumeLabel(run.fr) : prior ? nextLabel(run.fr) : await first()
  assert(await trigger.and(button(page, label)).isVisible(), 'Expected ' + label)
  const previous = prior ? savedSeed(await bot(page, 'origin').innerText(), run.fr) : null
  const fromGeneration = resume ? await generation(page) : 0
  await settled(page)
  const asks = mode === 'continue' && await compact(page)
  // How often a slow page made a button blink instead.
  let again = 0
  if (asks) {
    // A phone asks where to go next. The button that starts the level is under the answers.
    const next = trigger
    again += await insist(next, () => next.press('Enter'), () => page.locator('#open-full-plan').isVisible())
    await sameChoices(page, run)
    trigger = page.getByTestId('choice-train')
    label = run.fr ? 'Entraîner' : 'Train'
    assert(await trigger.and(button(page, label)).isEnabled(), 'Expected ' + label)
    await settled(page)
    await ripe(trigger)
  }
  const started = performance.now()
  let worker
  page.once('worker', thread => { worker = thread })
  const extra = await insist(trigger, () => asks ? doubleTap(page, trigger) : trigger.press('Enter'), () => worker)
  again += extra
  if (asks) {
    assert.equal(extra, 0, 'The first tap on Train did nothing')
    await page.locator('.sheet:visible').waitFor({ state: 'hidden' })
    assert.equal(new URL(page.url()).hash, '#/', 'Train left a sheet behind')
    // A level of one round can be over by now. A second tap that counted would have paused or stopped it, or opened the
    // comparison that comes up at its end.
    const phase = await page.getByTestId('dock').getAttribute('data-phase')
    assert(phase === 'running' || phase === 'done' && rounds === 1, 'The second tap on Train did something else: ' + phase)
    assert.equal(await page.locator('.strip .legend').count(), 0, 'The second tap on Train opened the comparison')
  }
  const protocol = new URL(worker.url()).protocol
  assert(['blob:', 'data:'].includes(protocol), 'Expected the embedded training worker')
  const job = { pilots, rounds, prior, mode, resume, fromGeneration, protocol, again, launchedMs: elapsed(started) }
  run.jobs.push(job)
  worker.once('close', () => { job.closedMs = elapsed(started) })
  job.style = await course(page)
  const observed = await page.evaluate(() => {
    const { plan, mode, population, trainingSeed, fromGeneration } = window.journeyRoute
    return { plan, mode, population, trainingSeed, fromGeneration }
  })
  assert.equal(observed.mode, mode)
  assert.equal(observed.population, pilots)
  assert.equal(observed.fromGeneration, fromGeneration)
  job.trainingSeed = observed.trainingSeed
  assert(Number.isInteger(job.trainingSeed) && job.trainingSeed > 0)
  if (resume) assert.equal(job.trainingSeed, previous, 'Resume changed the training seed')
  if (mode === 'continue') assert.notEqual(job.trainingSeed, previous, 'Next level reused the previous level')
  job.plan = observed.plan
  checkPlan(job.plan, job.style, screens)
  assert.equal(await planSeed(page), job.plan.route.seed)
  assert.equal(await selectedLength(page), screens)
  return { worker, job }
}

async function doubleTap(page, target) {
  const { x, y, width, height } = await target.boundingBox(), finger = [x + width / 2, y + height / 2]
  await page.touchscreen.tap(...finger)
  await delay(150)
  await page.touchscreen.tap(...finger)
}

// The simple choice and the full plan show one and the same plan, whatever was changed before in either.
async function sameChoices(page, run, cards = !run.choices) {
  const sheet = await choice(page), plan = page.locator('.setup')
  const checked = (root, name) => root.locator(`input[name$="-${name}"]`).evaluateAll(all => all.filter(input => input.checked).map(input => input.value))
  const cardsIn = async root => [await root.locator('.card-slots button').getAttribute('aria-label'), await root.getByTestId('card-count').textContent()]
  const seen = { place: await checked(sheet, 'place'), cards: await cardsIn(sheet), length: await checked(sheet, 'length') }
  const [style, byHand] = [await checked(plan, 'style'), await plan.locator('.scale .origin[data-by=player]').count()]
  // A cave that only the full plan has leaves the question without an answer, and the sheet says so.
  const elsewhere = !['starter', 'chamber', 'gentle', 'random', 'vertical'].includes(style[0])
  // The length of a custom cave is part of its sections, so only the full plan changes it.
  const length = style[0] === 'custom' ? [] : [String(await selectedLength(page))]
  assert.deepEqual(seen, { place: elsewhere ? [] : style, cards: await cardsIn(plan), length }, 'The choice differs from the full plan')
  assert.equal(await sheet.getByTestId('choice-elsewhere').count(), Number(elsewhere))
  // In manual mode the summary counts only the weights that differ from their defaults.
  assert.equal(Number(/(\d+) (?:récompense|reward)/.exec(seen.cards[1])?.[1] ?? 0), byHand)
  // What a card would replace is in sight for as long as any part of that card is.
  seen.unwarned = await sheet.evaluate(sheet => {
    const box = sheet.classList.contains('whole') ? sheet : sheet.querySelector('.sheet-body'), found = []
    const { top } = box.getBoundingClientRect(), bottom = () => Math.min(box.getBoundingClientRect().bottom, box === sheet ? innerHeight : sheet.querySelector('.sheet-foot').getBoundingClientRect().top)
    const text = sheet.querySelector('[data-testid=choice-elsewhere]')
    if (text) {
      for (let y = 0; y <= box.scrollHeight - box.clientHeight; y += 8) {
        box.scrollTop = y
        const at = text.getBoundingClientRect(), over = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2)
        if (at.top >= top - 1 && at.bottom <= bottom() + 1 && text.contains(over)) continue
        const open = [...sheet.querySelectorAll('.place')].map(card => card.getBoundingClientRect()).some(card => Math.min(card.bottom, bottom()) - Math.max(card.top, at.bottom, top) > 2)
        if (open) found.push(y)
      }
    }
    box.scrollTop = 0
    return found
  })
  assert.deepEqual(seen.unwarned, [], 'A card can be tapped while what it replaces is out of sight')
  if (cards) await cardsInView(page, run)
  ;(run.choices ??= []).push(seen)
  return sheet
}

// Results keeps the count of the final exam, also when its panel is closed.
async function examRecord(page) {
  const record = await page.getByTestId('exam-record').textContent()
  assert.match(record, /^\d+ \/ 16$/)
  return record
}

// Seeds have separate roles. Their values can coincide by chance.
async function trainingReport(page, fr, job) {
  const completed = await generation(page)
  if (await compact(page)) {
    // A phone keeps these under Results.
    await openPanel(page, 'results')
    const level = page.locator('.results-panel .level')
    assert.equal(await level.getByRole('heading').innerText(), fr ? 'Ce niveau' : 'This level')
    assert.equal(await level.getByTestId('run-seed').getAttribute('data-seed'), String(job.trainingSeed))
    if (job.examined) job.exam = await examRecord(page)
    assert.deepEqual(await level.locator('dl').evaluate(namedFields), {
      [fr ? 'Générations terminées' : 'Generations complete']: completed + ' / ' + job.rounds,
      [fr ? 'Graine (entraînement)' : 'Seed (training)']: String(job.trainingSeed),
    })
    job.result = await level.innerText()
    return deck(page)
  }
  const line = (fr ? 'générations terminées' : 'generations complete') + ' · ' + trainingLabel(fr, job.trainingSeed)
  const report = page.locator('.run-controls .report')
  const seed = report.getByTestId('run-seed')
  assert(await seed.isVisible())
  assert.equal(await seed.getAttribute('data-seed'), String(job.trainingSeed))
  assert.equal((await report.locator('p').first().innerText()).split('\n')[0], completed + '/' + job.rounds + ' ' + line)
  if (job.examined) {
    job.exam = await report.getByTestId('exam-result').innerText()
    assert.match(job.exam, fr ? /^Examen final\u00a0: \d+ grottes? réussies? sur 16$/ : /^Final exam: \d+ of 16 caves finished$/)
    assert.equal(parseInt(await examRecord(page), 10), Number(job.exam.match(/\d+/)[0]))
  }
  job.result = await report.innerText()
}

// Keep the timeout on stalled progress, not the combined duration of a long level.
async function completedGenerations(page, target) {
  for (let n = await generation(page); n < target; n++) {
    await page.waitForFunction(count =>
      Number(document.querySelector('[data-testid=dock]')?.dataset.generation) > count, n)
  }
}

async function finished(page, run, job, conflict = false) {
  await completedGenerations(page, job.rounds)
  if (conflict) {
    await conflictWarning(page)
    assert.equal(savedSeed(await bot(page, 'origin').innerText(), run.fr), job.trainingSeed)
  } else {
    await page.getByRole('heading', { name: run.fr ? 'Entraînement terminé' : 'Training complete', exact: true }).waitFor()
    job.examined = true
    await trainingReport(page, run.fr, job)
  }
  assert.equal((await history(page)).length, job.rounds)
  assert.equal(await population(page).inputValue(), String(job.pilots))
  assert.equal(await generations(page).inputValue(), String(job.rounds))
  assert.equal(await population(page).isDisabled(), conflict)
  job.recordings = checkRecordings(await page.evaluate(() => window.journeyRoute), await shown(page) !== '0')
}

async function finishTrial(page, run, pilots, rounds, options) {
  const { job } = await start(page, run, pilots, rounds, options)
  await finished(page, run, job)
  await saved(page)
  return job
}

async function replacementNotice(page, fr, complete = true) {
  await deck(page)
  const next = action(page), small = await compact(page)
  assert(await next.and(button(page, nextLabel(fr))).isVisible())
  const warning = complete
    ? fr ? 'La première génération sauvegardée remplace définitivement les pilotes actuels.' : 'The first saved generation replaces the current pilots for good.'
    : fr ? 'Dès la première sauvegarde du nouveau niveau, les pilotes actuels seront perdus.' : 'Once a new level saves, you can’t get the current pilots back.'
  // An unfinished level has the warning in both places on a phone, one of them behind the other.
  const over = page.locator('.run-controls').getByTestId('next-level-notice')
  async function read(trigger, notice) {
    assert(await notice.isVisible(), 'Missing warning before replacing a saved level')
    const id = await notice.getAttribute('id')
    assert(id && (await trigger.getAttribute('aria-describedby'))?.split(/\s+/).includes(id))
    const text = await notice.innerText()
    assert.match(text, fr ? /remplac/i : /replac/i)
    assert.match(text, fr ? /génération/i : /generation/i)
    assert(text.includes(warning))
    assert.equal(await notice.locator('strong').count(), 1, 'The warning is as quiet as the words around it')
    return text
  }
  if (small) {
    // An unfinished level says so on the calm screen too, over the buttons. After a finished one, the only button that
    // replaces it is in the choice, and that's where the warning is.
    if (complete) assert.equal(await over.count(), 0)
    else {
      await read(next, over)
      assert.equal(await over.evaluate(el => !!el.closest('.dock')), false)
    }
    assert.equal(await next.getAttribute('aria-haspopup'), 'dialog')
    await next.tap()
    const sheet = await choice(page), train = sheet.getByTestId('choice-train'), notice = sheet.getByTestId('next-level-notice')
    const text = await read(train, notice)
    const [above, below] = await Promise.all([notice.boundingBox(), train.boundingBox()])
    assert(below.y >= above.y + above.height && below.y - above.y - above.height < 24, 'The warning is away from Train')
    await deck(page)
    await next.and(page.locator(':focus')).waitFor()
    return text
  }
  const text = await read(next, over)
  // What the bot keeps comes first, by name.
  const { name } = await selectedBot(page)
  assert(text.startsWith(name + (fr ? ' garde ses acquis' : '’s pilots keep what they’ve learned.')), text)
  return text
}

async function stoppedChoices(page, fr) {
  const notice = await replacementNotice(page, fr, false)
  await openPanel(page, 'bot')
  assert(await bot(page, 'resume').and(button(page, resumeLabel(fr))).isVisible())
  assert(await page.getByTestId('dock-resume').isVisible())
  const prompt = fr
    ? 'Un nouveau niveau remplacera la sauvegarde après une génération. Vous pouvez aussi reprendre ce niveau.'
    : 'A new level replaces this save after one generation. You can also resume this level.'
  assert(notice.includes(prompt))
}

/** Whether a tap here reaches this control. */
const under = (control, finger) => control.evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x, y)), finger)

async function stopTrial(page, run, worker, job) {
  const controls = page.locator('.run-controls')
  await deck(page)
  if (await compact(page)) {
    // Beside Pause, a thumb could stop the training by mistake. A phone asks for a pause first.
    const stop = page.getByTestId('training-stop')
    assert.equal(await stop.count(), 0)
    // Stop comes where the finger is. The second tap of a double tap must not end the level, nor resume it.
    const { x, y, width, height } = await action(page).boundingBox(), finger = [x + width / 4, y + height / 2]
    await page.touchscreen.tap(...finger)
    await delay(150)
    await page.touchscreen.tap(...finger)
    assert(await under(stop, finger), 'Stop is not under the finger, so this proves nothing')
    await delay(100)
    assert.equal(await page.getByTestId('dock').getAttribute('data-phase'), 'paused', 'A second tap on Pause did something else')
    assert(page.workers().includes(worker))
  }
  await settled(page)
  await Promise.all([worker.waitForEvent('close'), button(controls, run.fr ? 'Arrêter' : 'Stop').click()])
  const heading = controls.getByRole('heading', { name: run.fr ? 'Entraînement arrêté' : 'Training stopped', exact: true })
  await heading.waitFor()
  // The last save can hold the buttons back for a moment. Focus waits on the heading, then moves to Resume.
  // Without a level to resume, it goes to the main action or stays on the heading.
  await saved(page)
  const resume = page.getByTestId('dock-resume')
  const target = await resume.count() ? resume : await action(page).isEnabled() ? action(page) : heading
  await target.and(page.locator(':focus')).waitFor()
  assert(await population(page).isEnabled())
  const state = await checkpoint(page, run.fr)
  assert.equal(state.trainingSeed, job.trainingSeed)
  assert.equal(state.inherited, job.prior - job.fromGeneration)
  await trainingReport(page, run.fr, job)
  await stoppedChoices(page, run.fr)
  return state
}

async function pause(page, run, comparing = false, after = 0) {
  await deck(page)
  await settled(page)
  // On a quick computer a whole generation fits in the wait above, so count them after it.
  await completedGenerations(page, after)
  await action(page).evaluate(observePause)
  await action(page).press('Space')
  await action(page).and(button(page, run.fr ? 'Reprendre' : 'Resume')).waitFor()
  assert.equal(await bot(page, 'resume').count(), 0, 'A paused worker is still active')
  const progress = page.getByRole('progressbar')
  const paused = await progress.evaluate(p => p.value)
  const position = await timeline(page).count() ? await timeline(page).inputValue() : null
  await delay(300) // Longer than the UI's 100 ms progress throttle.
  assert.equal(await progress.evaluate(p => p.value), paused)
  if (position !== null) {
    assert.equal(await timeline(page).inputValue(), position)
    assert.equal(await play(page).isDisabled(), !comparing)
  }
  return { paused, positionMs: position === null ? null : Number(position) }
}

async function shot(target, run, name, options = {}) {
  const image = run.id + '-' + name + '.png'
  const png = await target.screenshot(options)
  if (options.clip) {
    // The PNG header must describe exactly the requested stage, not the page.
    assert.equal(png.readUInt32BE(16), options.clip.width, image + ' width')
    assert.equal(png.readUInt32BE(20), options.clip.height, image + ' height')
  }
  await writeFile(join(out, image), png)
  run.shots[image] = digest(png)
  if (name !== 'failed') await nothingLost(target.page?.() ?? target, run, image)
  return run.shots[image]
}

// The wall bitmap holds two sections, refilling in half-screen steps. A CSS
// translation alone loses the distance already shifted out of the bitmap.
function framing(frame, fr, screens, view) {
  const { description, canvases } = frame
  assert(description.includes((fr ? 'Parcours de ' : 'Course of ') + screens + ' sections.'))
  const gates = screens === 2 ? (fr ? 'point de contrôle 01' : 'checkpoint 01')
    : (screens - 1) + (fr ? ' points de contrôle lumineux dans l’ordre' : ' illuminated checkpoints in order')
  assert(description.includes(gates), description)
  const wall = canvases[1]
  assert.equal(wall.type, '2d')
  if (view === 'full') {
    assert(description.endsWith(fr ? 'Vue d’ensemble fixe.' : 'Fixed full view.'))
    assert.equal(wall.scale, 1, 'Whole cave still uses a scrolling strip')
    assert.equal(wall.left, 0)
    assert.equal(wall.bitmapX, 0)
  } else if (view === 'follow') {
    assert.match(description, fr ? /parcours complet en médaillon/ : /full course shown in the inset/)
    assert(wall.scale > 4, 'Follow did not enlarge the cave')
  } else {
    assert.match(description, fr ? /une section par écran/ : /one section per screen/)
    if (fr) assert(description.includes('Activez Toute la grotte pour une vue fixe.'))
    assert.equal(wall.scale, 2, 'The viewport should show half the two-section wall strip')
    const offset = -2 * wall.bitmapX / wall.width - wall.left / wall.viewportWidth
    assert(offset >= -0.003 && offset <= screens - 1 + 0.003, 'Camera outside the route')
    return { view, screens, offsetScreens: offset }
  }
  return { view, screens }
}

async function scene(page, run, name, view = 'scroll', manual = false) {
  assert.equal(name.endsWith('-full'), view === 'full', 'Only a fixed full-course scene can be labeled full')
  await deck(page)
  const clip = await sceneClip(page)
  const image = stageImage(page)
  const description = await image.getAttribute('aria-label')
  const canvases = await image.locator('canvas:visible').evaluateAll(nodes => nodes.map(c => ({
    ...window.journeyContext(c), width: c.width, height: c.height, viewportWidth: c.parentElement.clientWidth,
    scale: Number((c.getBoundingClientRect().width / c.parentElement.getBoundingClientRect().width).toFixed(3)),
    left: c.getBoundingClientRect().left - c.parentElement.getBoundingClientRect().left,
  })))
  const frame = { description, canvases, clip, positionMs: Number(await timeline(page).inputValue()) }
  run.scenes[name] = frame
  assert(canvases.some(c => c.type === '2d'), 'Missing cave layers at ' + name)
  assert(!canvases.some(c => c.lost), 'Lost canvas context at ' + name)
  if (manual) assert.deepEqual(canvases.map(c => c.type), ['2d', '2d', '2d'])
  else assert.equal(canvases.some(c => c.type === 'webgl2'), !run.fallback, 'Unexpected canvas route at ' + name)
  const screens = await page.evaluate(() => window.journeyRoute.plan.route.screens)
  frame.camera = framing(frame, run.fr, screens, view)
  const hash = await shot(page, run, name, { clip, scale: 'css' })
  await checkSceneClip(page, clip, name)
  return hash
}

async function seek(page, ms) {
  await deck(page)
  await timeline(page).fill(String(ms))
  assert.equal(Number(await timeline(page).inputValue()), ms)
}

// Hide health on Group, keep it hidden on Compare, then restore it there.
async function toggleHealth(page, run, show, kind) {
  const face = page.locator('.flight-portrait')
  const hidden = async () => {
    assert.equal(await face.locator('.hp, .meter').count(), 0)
    assert(await face.locator('canvas').isVisible())
    assert.equal(await face.getAttribute('data-event'), kind)
    assert(await face.locator('.reaction span:not(.sign)').isVisible())
  }
  if (show) await hidden()
  const menu = await graphicsMenu(page, run)
  assert.equal(await menu.health.isChecked(), !show)
  await menu.health.press('Space')
  assert.equal(await menu.health.isChecked(), show)
  await menu.close()
  if (!show) await hidden()
}

// Set the bar to a low and a high HP, then back to the recorded one, so the page keeps its own value.
async function forcedHealth(page, run, hp, name) {
  const face = page.locator('.flight-portrait'), meter = face.locator('.meter'), fill = meter.locator('div')
  assert.equal(await fill.evaluate(el => el.style.width), hp + '%')
  const evidence = (run.forcedHealth ??= {})[name] = []
  await forcedColors(page, async theme => {
    const [panel, track] = await meter.evaluate(el => [el.parentElement, el].map(part => getComputedStyle(part).backgroundColor))
    assert.equal(panel, track, 'The cave shows through the health panel')
    for (const level of [8, 92, hp]) {
      await fill.evaluate((el, width) => { el.style.width = width }, level + '%')
      evidence.push({ theme, level, panel, ...await checkBar(meter, filled) })
      if (level === 8) await shot(face, run, name + '-health-forced-' + theme)
    }
  })
}

// Every reward bar starts at the axis. One that costs points is only outlined.
async function forcedResults(page, run) {
  const panel = page.locator('.results-panel')
  const rewards = (await panel.locator('.terms .bar').all()).map(bar => [bar, el => {
    const width = el.clientWidth / 2 * parseFloat(el.firstElementChild.style.getPropertyValue('--r'))
    return 1 + (el.closest('.minus') ? Math.min(width, 2) : width)
  }])
  const flights = (await panel.locator('.distance').all()).map(bar => [bar, filled])
  assert(rewards.length && flights.length === 2)
  await forcedBars(page, run, 'results', [...rewards, ...flights])
  await forcedColors(page, theme => shot(panel, run, 'results-forced-' + theme))
}

// An icon keeps its author's colour in forced colours, unless that is a system colour.
async function forcedLock(page, run) {
  await forcedColors(page, async theme => {
    const [own, text] = await page.locator('.dw-lock').first().evaluate(el => {
      const own = getComputedStyle(el).color
      el.style.color = 'CanvasText'
      const text = getComputedStyle(el).color
      el.style.color = ''
      return [own, text]
    })
    assert.equal(own, text, 'The lock can fade on a high-contrast theme')
    await shot(page.getByTestId('rewards'), run, 'rewards-forced-' + theme)
  })
}

// Compare the portrait with the lead's own terminal sample. The replay ends
// there, even if another pilot flew longer. Check the paint as well as the
// accessible result.
async function ending(page, run, recording, test) {
  const { event, ms, hp, impact } = recording.ending
  const limit = (test ? recording.latest : recording.course).timeLimitMs
  const kind = !hp ? 'loss' : ms === limit ? 'timeout' : 'finish'
  assert.deepEqual(event, { t: ms, kind })
  assert.equal(typeof impact, 'boolean')
  assert.equal(await timeline(page).getAttribute('max'), String(ms), 'The replay goes on after the followed pilot')
  const marks = await page.locator('.timeline .marks svg').evaluateAll(all => all.map(mark => mark.dataset.mark))
  const named = await page.getByTestId('flight-key').locator('svg').evaluateAll(all => all.map(mark => mark.dataset.mark))
  assert.deepEqual(new Set(named), new Set(marks), 'The key names other marks than the timeline shows')
  assert.deepEqual(marks.filter(mark => mark === 'finish' || mark === 'loss'), kind === 'timeout' ? [] : [kind])
  if (kind === 'loss') assert(impact, 'Zero HP without a final impact')
  const sign = test || kind === 'timeout' ? 0 : kind === 'loss' ? -1 : 1
  const face = page.locator('.flight-portrait')
  const paint = async () => digest(await face.locator('canvas').evaluate(canvas => canvas.toDataURL()))
  // Group left health hidden. Show it again before reading HP around each hit.
  if (test) {
    await seek(page, ms)
    await toggleHealth(page, run, true, kind)
  }
  await seek(page, 0)
  const start = await paint()
  await seek(page, 100)
  assert.equal(await face.getAttribute('data-mood'), 'focus')
  assert.equal(await paint() === start, run.fr, 'Launch motion disagrees with the reduced-motion preference')
  // A scrape can cost HP more than once between two pose samples.
  let prior = 100
  for (const hit of recording.hits) {
    assert(Number.isInteger(hit.hp) && hit.hp >= 0 && hit.hp < prior)
    for (const t of [hit.t - 1, hit.t, Math.min(ms, hit.t + 1), hit.t - 1]) {
      await seek(page, t)
      const expected = t < hit.t ? prior : hit.hp
      assert.equal(await face.locator('.hp').innerText(), String(expected), 'HP at ' + t + ' ms')
      assert((await face.locator('.reaction').getAttribute('aria-label')).endsWith(expected + (run.fr ? ' PV' : ' HP')))
    }
    prior = hit.hp
  }
  await seek(page, ms)
  assert.equal(await face.getAttribute('data-event'), kind)
  assert.equal(await face.getAttribute('data-sign'), String(sign))
  assert.equal(await face.getAttribute('data-mood'), { loss: 'sad', timeout: 'tired', finish: 'proud' }[kind])
  assert(await face.locator('.meter').isVisible())
  assert.equal(await face.locator('.hp').innerText(), String(hp))
  await forcedHealth(page, run, hp, test ? 'compare' : 'group')
  const finish = await paint()
  assert.notEqual(finish, start, 'The terminal expression did not change the portrait')
  await shot(page.locator('.scene'), run, test ? 'compare-ending' : 'group-ending')
  await seek(page, 0)
  assert.equal(await paint(), start, 'A reverse seek kept the previous expression')
  await seek(page, ms)
  assert.equal(await paint(), finish, 'Revisiting the same ending changed the portrait')
  if (!test) await toggleHealth(page, run, false, kind)
}

// A puff leaves on the side away from the push: below Pip for Up, above her for Down. The picture
// has none before the start or after the end, and the same ones each time the player comes back.
// Every working jet has one, however weak, and a resting jet has none. A random brain may rest all
// four for its whole flight, so only a champion has to use one.
async function puffs(page, run, name, { jets }, champion) {
  assert(!champion || jets.sides.includes('works'), 'The champion never used a jet')
  const held = Number(await timeline(page).inputValue())
  const last = Number(await timeline(page).getAttribute('max'))
  const drawn = async ({ ms, sides } = jets) => {
    await seek(page, ms)
    await page.waitForFunction(sides => {
      const { drawn, pip } = window.journeyPuffs
      return pip && sides.every((state, side) => state === 'fades' || (state === 'works') === drawn.some(([x, y, hers]) => {
        const [along, across] = [[y - pip.y, x - pip.x], [pip.y - y, x - pip.x], [x - pip.x, y - pip.y], [pip.x - x, y - pip.y]][side]
        return hers && along > pip.radius && Math.abs(across) < pip.radius
      }))
    }, sides).catch(() => assert.fail(`Puffs at ${ms} ms in ${name} don't match her jets: ${sides}`))
  }
  if (jets.mixed) await drawn(jets.mixed)
  await drawn()
  await shot(page.locator('.scene'), run, name + '-puffs')
  for (const ms of [0, last]) {
    await seek(page, ms)
    await page.waitForFunction(() => window.journeyPuffs.pip && !window.journeyPuffs.drawn.length)
    await drawn()
  }
  await seek(page, held)
  run.puffs = { ...run.puffs, [name]: { ms: jets.ms, powers: jets.powers, sides: jets.sides, mixed: jets.mixed } }
}

// Match the attack of the actual source, including every call and physical effect.
// An unrelated progress chirp must never pass the ending or impact check.
function clipAttacks() {
  const context = { createBuffer(_, length) {
    const data = new Float32Array(length)
    return { getChannelData: () => data }
  } }
  return ['bonk', 'gate', 'happy', 'surprised', 'proud', 'sad', 'tired'].flatMap(name =>
    [0, 1, 2, 3].map(variant => ({
      name, samples: Array.from(makeClip(context, name, variant).getChannelData(0).subarray(0, 256)),
    })))
}

function observeSound(attacks) {
  const audio = window.journeySound = { contexts: 0, starts: 0, active: 0, loops: 0, cues: 0, heard: [] }
  window.AudioContext = class extends AudioContext {
    constructor(...args) {
      super(...args)
      audio.contexts++
    }
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (!this.loop) {
      const actual = this.buffer.getChannelData(0)
      const clip = attacks.find(({ samples }) => samples.every((sample, i) => Math.abs(sample - actual[i]) < 1e-5))
      audio.heard.push(clip?.name ?? 'unknown')
    }
    start.apply(this, args)
    audio.starts++
    audio.active++
    if (this.loop) audio.loops++
    else audio.cues++
    this.addEventListener('ended', () => {
      audio.active--
      if (this.loop) audio.loops--
    }, { once: true })
  }
}

const soundLog = page => page.evaluate(() => window.journeySound)
const silence = page => page.waitForFunction(() => window.journeySound.active === 0)
// A phone has one Sound button for every page, in the top bar.
const flightSound = (page, run) => page.locator(run.fr ? '.masthead' : '.strip').getByRole('button', { name: run.fr ? 'Son' : 'Sound', exact: true })
// A button that waits for the first gesture already looks on.
async function soundShows(control, state) {
  await control.and(control.page().locator(`[data-speaker=${state}]`)).waitFor()
  assert.equal(await control.getAttribute('aria-pressed'), String(state !== 'off'))
}

// Every click on a Sound button, before the game hears of it. The list survives a reload, so it can
// tell a press from a choice that was never saved. sessionStorage belongs to this tab and the game never reads it.
function observeSpeakers() {
  if (location.protocol !== 'file:' || window !== window.top) return
  addEventListener('click', event => {
    const speaker = event.target.closest?.('[data-speaker]')
    if (!speaker) return
    const presses = JSON.parse(sessionStorage.getItem('journey-speakers') ?? '[]')
    presses.push({
      at: new Date().toISOString(), page: location.hash, was: speaker.dataset.speaker,
      real: event.isTrusted, by: event.pointerType || 'keyboard', x: event.clientX, y: event.clientY,
    })
    sessionStorage.setItem('journey-speakers', JSON.stringify(presses))
  }, true)
}

// The player turned the sound off beside the first flight. Until soundRemembered, nothing may bring it back.
// If `muted` is false in the storage, something pressed the button or the last write was lost.
// If the key is missing, the browser never got the choice. Look for a script that touched localStorage too early.
async function soundStaysOff(page, run, when, control = flightSound(page, run)) {
  const state = await control.getAttribute('data-speaker')
  if (state === 'off') return
  run.soundTrace = await page.evaluate(() => ({
    at: new Date().toISOString(), storage: { ...localStorage },
    presses: JSON.parse(sessionStorage.getItem('journey-speakers') ?? '[]'),
  }))
  assert.fail('Sound is ' + state + ' ' + when + ': ' + JSON.stringify(run.soundTrace))
}

// Browsers hold sound back until the player does something. Until then it is on, and no trouble to report.
async function firstSound(page, control, gesture) {
  await soundShows(control, 'waiting')
  assert.deepEqual(await soundLog(page), { contexts: 0, starts: 0, active: 0, loops: 0, cues: 0, heard: [] })
  assert.equal(await page.getByRole('status').filter({ hasText: /^(Sound|Son) / }).count(), 0, 'A page that waits for a gesture reported a sound problem')
  await gesture()
  await soundShows(control, 'on')
  const { contexts, starts } = await soundLog(page)
  assert.deepEqual({ contexts, starts }, { contexts: 1, starts: 0 })
}

// One switch for the whole game. It keeps the player's choice through a reload of either page.
async function soundRemembered(page, run) {
  const flight = flightSound(page, run), workshop = page.getByTestId('workshop-sound')
  const press = control => run.fr ? control.tap() : control.press('Space')
  const gesture = () => run.fr ? page.locator('.hub h1, .dock h1').first().tap() : page.keyboard.press('Tab')
  // Turned off beside the flight, before the reload that brought the page here.
  await page.locator('.hub nav a[href="#/workshop"]').press('Enter')
  await workshop.waitFor()
  await soundStaysOff(page, run, 'in the Workshop', workshop)
  await soundShows(workshop, 'off')
  assert.equal((await soundLog(page)).contexts, 0, 'Sound that is off opened an audio device')
  await press(workshop)
  await soundShows(workshop, 'on')
  await page.waitForFunction(() => window.journeySound.starts === 1)

  await page.reload()
  await workshop.waitFor()
  await firstSound(page, workshop, gesture)
  await trainingPage(page)
  await soundShows(flight, 'on')
  assert.equal((await soundLog(page)).contexts, 1, 'Each page opened its own audio device')
  await silence(page)
  await press(flight)
  await soundShows(flight, 'off')

  await page.reload()
  await action(page).waitFor()
  await soundShows(flight, 'off')
  await gesture()
  await soundShows(flight, 'off')
  assert.equal((await soundLog(page)).contexts, 0, 'Sound that is off opened an audio device')
  await press(flight)
  await soundShows(flight, 'on')
  await page.reload()
  await action(page).waitFor()
  await firstSound(page, flight, gesture)
}

async function playbackSpeed(page, rate) {
  if (!await compact(page)) return page.locator('.timeline select').selectOption(rate)
  await flightOptions(page)
  const choice = page.locator(`.sheet [data-speed="${rate}"]`)
  await choice.tap()
  assert.equal(await choice.getAttribute('aria-pressed'), 'true')
  await deck(page)
}

const following = page => page.evaluate(() => /Close-up|rapprochée/.test(document.querySelector('.dd-stage [role=img]').getAttribute('aria-label')))

/** Follows the pilot, or shows one section per screen again. A large screen has a switch in the cave. */
async function follow(page, on, key = 'Enter') {
  assert.equal(await following(page), !on)
  if (await compact(page)) {
    await flightOptions(page)
    const view = page.locator(`.sheet [data-view=${on ? 'close' : 'screen'}]`)
    await view.tap()
    assert.equal(await view.getAttribute('aria-pressed'), 'true')
    await deck(page)
  } else {
    const { name } = await selectedBot(page)
    const toggle = page.locator('.camera').getByRole('button', { name: new RegExp('^(Follow|Suivre) ' + name + '$') })
    await toggle.press(key)
    assert.equal(await toggle.getAttribute('aria-pressed'), String(on))
  }
  assert.equal(await following(page), on)
}

async function showGroup(page, run) {
  await flightOptions(page)
  await button(page, run.fr ? 'Groupe' : 'Group').click()
  await deck(page)
}

async function soundControls(page, run, recording) {
  const { event, ms: endingMs } = recording.ending
  const speaker = flightSound(page, run)
  const mixer = button(page, run.fr ? 'Menu' : 'Sound settings')
  const sound = () => soundLog(page)
  const silent = () => silence(page)
  const press = () => run.fr ? speaker.tap() : speaker.press('Space')
  await soundShows(speaker, 'on')
  await seek(page, 0)
  await silent()
  await playbackSpeed(page, '0.25')
  await press()
  await soundShows(speaker, 'off')
  const { starts } = await sound()
  await playFromTimeline(page, run)
  await page.waitForFunction(() => document.querySelector('.timeline input').valueAsNumber > 100)
  await seek(page, 0)
  assert.equal((await sound()).starts, starts, 'A flight played its sound although sound was off')
  await press()
  await soundShows(speaker, 'on')
  await follow(page, true)
  assert.equal((await sound()).starts, starts, 'Enabling sound while paused started a recording')
  await playFromTimeline(page, run)
  await page.waitForFunction(() => window.journeySound.loops === 2)
  run.sound = { following: await sound() }
  if (run.fr) await mixer.tap()
  else await mixer.press('Enter')
  const panel = page.locator(run.fr ? '.sheet:visible' : '.preferences:has(.volume)')
  await panel.waitFor()
  if (run.fr) await settled(page)
  await silent()
  const paused = await sound()
  const controls = panel.getByRole('slider')
  assert.equal(await controls.count(), 5)
  await controls.first().press('ArrowLeft')
  assert.equal(await controls.first().inputValue(), '74')
  assert(await controls.first().evaluate(input => {
    const css = getComputedStyle(input)
    const top = input.getBoundingClientRect().top - parseFloat(css.outlineOffset) - parseFloat(css.outlineWidth)
    return [...input.parentElement.querySelectorAll('span')].every(label => label.getBoundingClientRect().bottom <= top)
  }), 'Focus outline overlaps the slider label')
  await shot(panel, run, 'sound-settings')
  assert.deepEqual(await sound(), paused, 'Audio leaked behind sound settings')
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  if (run.id === 'desktop') {
    // A tablet turned upright takes the settings away without closing them. The flight must be heard again.
    const viewport = page.viewportSize(), heard = () => page.waitForFunction(() => window.journeySound.loops === 2)
    await seek(page, 0)
    await playFromTimeline(page, run)
    await heard()
    for (const settings of [mixer, button(page, 'Display settings')]) {
      await settings.press('Enter')
      await silent()
      await resize(page, { width: 800, height: 1000 })
      await heard()
      await resize(page, viewport)
      await heard()
      assert.equal(await page.locator('.preferences:visible').count(), 0)
    }
  }
  async function approach(ms) {
    await seek(page, Math.max(0, ms - 300))
    await silent()
    const { cues } = await sound()
    await playFromTimeline(page, run)
    await page.waitForFunction(() => window.journeySound.loops === 2)
    await page.waitForFunction(t => document.querySelector('.timeline input').valueAsNumber >= t, ms)
    return cues
  }
  const hit = recording.hits[0]
  if (hit && hit.t !== endingMs) {
    // The range input rounds fractional playback time to the nearest
    // millisecond. Its displayed value can reach the hit one frame early.
    const from = await approach(hit.t + 1)
    const contact = (await sound()).heard.slice(from)
    assert(contact.includes('bonk') && contact.includes('surprised'), 'Missing collision or gasp')
  }
  // The replay stops with the lead. Wait for the outcome itself, even
  // when a simultaneous hit plays a gasp first.
  const voice = { finish: 'proud', loss: 'sad', timeout: 'tired' }[event.kind]
  // The expression is short. Watch from inside the page, so a slow machine doesn't look too late.
  const watched = page.locator('.flight-portrait canvas').evaluate(async (canvas, voice) => {
    const { heard } = window.journeySound, start = heard.length
    while (!heard.slice(start).includes(voice)) await new Promise(requestAnimationFrame)
    const poses = new Set()
    for (let i = 0; i < 6; i++) {
      poses.add(canvas.toDataURL())
      await new Promise(resolve => setTimeout(resolve, 65))
    }
    return poses.size
  }, voice)
  // Report a failure on the way there first.
  watched.catch(() => {})
  const from = await approach(endingMs)
  const portraits = await watched
  assert.equal(portraits > 1, !run.fr, 'Ending motion disagrees with reduced motion')
  run.sound.endingPoses = portraits
  await silent()
  run.sound.ending = await sound()
  const heard = run.sound.ending.heard.slice(from)
  assert.equal(heard.filter(name => name === voice).length, 1)
  if (event.kind === 'finish') assert(heard.includes('gate'))
  if (recording.ending.impact) {
    assert(heard.includes('bonk') && heard.includes('surprised') && heard.indexOf('surprised') < heard.indexOf(voice))
  }
  await seek(page, 0)
  await silent()
  await speaker.press('Space')
  await soundShows(speaker, 'off')
  await follow(page, false)
  await playbackSpeed(page, '1')
  run.sound.muted = await sound()
  assert.equal(run.sound.muted.contexts, 1, 'Sound opened a second audio device')
}

async function playFromTimeline(page, run) {
  await deck(page)
  if (run.fr) await play(page).tap()
  else await play(page).press('Enter')
  assert(await page.locator('.scene').evaluate(el => {
    const box = el.getBoundingClientRect()
    return box.bottom > 0 && box.top < innerHeight
  }), 'Play left the cave off screen')
}

// Taps twice, 150 ms apart. The page freezes as soon as the first tap has changed the buttons, so the second one has to wait.
async function tapIntoFreeze(page, [x, y], freeze) {
  const client = await page.context().newCDPSession(page)
  await page.evaluate(freeze => {
    const clicks = [], actions = document.querySelector('.actions'), heard = new AbortController()
    window.frozen = { clicks, heard }
    addEventListener('click', event => {
      clicks.push({ late: Math.round(performance.now() - event.timeStamp), on: event.target.closest('button')?.innerText })
    }, { capture: true, signal: heard.signal })
    const observer = new MutationObserver(() => {
      observer.disconnect()
      const from = performance.now()
      while (performance.now() - from < freeze);
    })
    observer.observe(actions, { childList: true })
  }, freeze)
  for (const wait of [0, 150]) {
    await delay(wait)
    // Without waiting for the page, which can't answer.
    for (const type of ['touchStart', 'touchEnd']) client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }).catch(() => {})
  }
  await page.waitForFunction(() => window.frozen.clicks.length === 2)
  await client.detach()
  return page.evaluate(() => {
    const { clicks, heard } = window.frozen
    heard.abort()
    delete window.frozen
    return clicks[1]
  })
}

// Do this before visiting Record or seeking. Playwright can scroll a tap
// target into view, so check the controls before either touch as well.
async function phonePlayback(page, run) {
  const compare = button(page, 'Comparer les vols')
  const before = await page.evaluate(() => scrollY)
  assert(await compare.evaluate(el => {
    const box = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
  }), 'Compare is out of reach')
  await soundStaysOff(page, run, 'before Compare')
  // Next level takes the place of the button that was tapped. A second tap or key must not start it.
  const dock = page.getByTestId('dock'), phase = await dock.getAttribute('data-phase'), started = run.workerStarts
  const finger = await compare.evaluate(el => {
    const { x, y, width, height } = el.getBoundingClientRect()
    return [x + width / 2, y + height / 2]
  })
  await settled(page)
  await page.touchscreen.tap(...finger)
  await delay(150)
  await page.touchscreen.tap(...finger)
  await page.locator('.strip .legend').waitFor()
  assert.equal(await compare.count(), 0)
  assert(await under(action(page), finger) && await action(page).isEnabled(), 'Next level is not under the finger, so this proves nothing')
  await settled(page)
  const calm = async at => {
    assert.equal(await page.locator('.sheet:visible').count(), 0, at + ' opened the choice for the next level')
    assert.equal(new URL(page.url()).hash, '#/', at)
  }
  await calm('The second tap on Compare')
  assert.equal(await dock.getAttribute('data-phase'), phase, 'The second tap on Compare started a level')
  assert.equal(run.workerStarts, started)
  await showGroup(page, run)
  await deck(page)
  await settled(page)
  run.frozenTap = await tapIntoFreeze(page, finger, 2600)
  await page.locator('.strip .legend').waitFor()
  assert(run.frozenTap.late > 2000 && run.frozenTap.on === await action(page).innerText(), 'The second tap did not wait for Next level: ' + JSON.stringify(run.frozenTap))
  await settled(page)
  await calm('A tap that waited behind a freeze')
  assert.equal(await dock.getAttribute('data-phase'), phase, 'A tap that waited behind a freeze started a level')
  assert.equal(run.workerStarts, started)
  await play(page).and(page.locator(':focus')).waitFor()
  await soundStaysOff(page, run, 'with Compare')
  assert.equal(await timeline(page).inputValue(), '0', 'Reduced motion started the comparison')
  const controls = async () => page.evaluate(() => {
    const buttons = [...document.querySelectorAll('.masthead button, .camera button, .timeline > button, .actions button, .door')]
    return {
      scroll: scrollY,
      buttons: buttons.map(button => {
        const { left, right, top, bottom } = button.getBoundingClientRect()
        const at = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
        const visible = left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight && button.contains(at)
        return { label: button.getAttribute('aria-label') ?? button.textContent.trim(), visible }
      }),
    }
  })
  const ready = await controls()
  await playFromTimeline(page, run)
  await page.waitForFunction(() => document.querySelector('.timeline input')?.valueAsNumber > 0)
  await soundStaysOff(page, run, 'with Play')
  const playing = await controls()
  run.phonePlayback = { before, ready, playing }
  for (const state of [ready, playing]) {
    assert.equal(state.scroll, before, 'Compare or Play scrolled the page')
    assert.equal(state.buttons.length, 9, 'Expected sound, menu, map, play, options, Next level and three doors')
    assert(state.buttons.every(item => item.visible), 'Covered flight controls: ' + JSON.stringify(state.buttons))
  }
  await timeline(page).press('Home')
}

// The phone in the player's hand. All it takes to watch, train and go on is on one screen, in both
// languages. The menu changes the language, so this also proves that the choice reaches every page part.
async function oneScreen(page, run, state) {
  if (!run.fr) return
  await deck(page)
  const viewport = page.viewportSize(), seen = (run.oneScreen ??= {})[state] = {}
  const speak = async language => {
    await page.locator('#open-menu').tap()
    await settled(page)
    await button(page.locator('.sheet:visible'), language).tap()
    await deck(page)
  }
  try {
    await resize(page, { width: 360, height: 740 })
    for (const [lang, language] of [['fr', 'Français'], ['en', 'English']]) {
      if (lang === 'en') await speak(language)
      seen[lang] = await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
        const { scrollWidth, scrollHeight } = document.documentElement
        const hidden = [...document.querySelectorAll('.masthead :is(a, button), .camera button, .timeline > button, .dock :is(a, button)')].filter(el => {
          const { left, right, top, bottom } = el.getBoundingClientRect()
          return left < 0 || right > innerWidth || top < 0 || bottom > innerHeight ||
            !el.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))
        }).map(el => el.getAttribute('aria-label') ?? el.innerText)
        return { lang: document.documentElement.lang, width: scrollWidth, height: scrollHeight, cave: Math.round(document.querySelector('.cave').offsetHeight), hidden }
      })
      await shot(page, run, 'phone-' + state + '-' + lang)
    }
    await speak('Français')
  } finally {
    await resize(page, viewport)
  }
  for (const [lang, screen] of Object.entries(seen)) {
    const at = state + ' in ' + lang + ': ' + JSON.stringify(screen)
    assert.equal(screen.lang, lang, at)
    assert(screen.width <= 360 && screen.height <= 740, 'The phone screen scrolls, ' + at)
    assert(screen.cave >= 270, 'Too little cave, ' + at)
    assert.deepEqual(screen.hidden, [], at)
  }
}

// Details lie over the cave. Behind them the training and the flight go on, and every way out of
// a sheet, also the phone's Back button, leads to the same screen and the same button.
async function phoneSheets(page, run) {
  if (!run.fr) return
  run.sheets = []
  await deck(page)
  const place = () => page.evaluate(() => ({ hash: location.hash, back: history.state?.back ?? null, scroll: scrollY }))
  const ways = {
    back: () => page.goBack(), escape: () => page.keyboard.press('Escape'),
    cross: sheet => button(sheet, /^Fermer/).tap(), shade: () => page.locator('.sheet-shade').tap({ position: { x: 180, y: 4 } }),
  }
  for (const [door, title, way] of [
    ['plan', 'Plan', 'back'], ['plan', 'Plan', 'shade'], ['results', 'Résultats', 'cross'], ['flight', 'Options du vol', 'shade'], ['menu', 'Menu', 'escape'],
  ]) {
    const trigger = page.locator('#open-' + door), before = await place(), completed = await generation(page)
    await trigger.tap()
    const sheet = page.getByRole('dialog', { name: title, exact: true })
    await sheet.getByRole('heading', { name: title, exact: true, level: 2 }).and(page.locator(':focus')).waitFor()
    assert.equal((await place()).hash, '#/?panel=' + door)
    assert.deepEqual(await page.locator('.cave, .strip, .run-controls > *').evaluateAll(parts => parts.filter(part => !part.closest('[inert]')).length), 0,
      'Something under the sheet can still be pressed')
    await completedGenerations(page, completed + 1)
    await settled(page)
    await ways[way](sheet)
    await sheet.waitFor({ state: 'hidden' })
    await trigger.and(page.locator(':focus')).waitFor()
    assert.deepEqual(await place(), before, 'Closing ' + title + ' left something behind')
    run.sheets.push({ door, way, completed, after: await generation(page) })
  }
  await impatientTaps(page, run, place)
  // The flight goes on too, so the player sees at once what an option does.
  await seek(page, 0)
  await playbackSpeed(page, '0.25')
  await playFromTimeline(page, run)
  await flightOptions(page)
  const from = Number(await timeline(page).inputValue())
  await page.waitForFunction(ms => document.querySelector('.timeline input').valueAsNumber > ms, from)
  await playbackSpeed(page, '1')
}

// A slow phone needs a moment to close a sheet. Another tap in that moment must not go back again: that would leave
// the game and end the training. The finger keeps its own time here, whatever the page is busy with.
async function impatientTaps(page, run, place) {
  const [worker] = running(page), client = await page.context().newCDPSession(page)
  const tap = ([x, y]) => {
    for (const type of ['touchStart', 'touchEnd']) {
      client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }).catch(() => {})
    }
  }
  run.impatientTaps = []
  try {
    await client.send('Emulation.setCPUThrottlingRate', { rate: 6 })
    for (const [door, target] of [['plan', '.sheet:visible .sheet-close'], ['flight', '.sheet-shade']]) {
      for (const gap of [30, 60, 120, 180]) {
        const before = await place()
        await page.locator('#open-' + door).tap()
        await page.locator('.sheet:visible').waitFor()
        await settled(page)
        const { x, y, width, height } = await page.locator(target).boundingBox()
        // The sheet lies over the lower part of the shade.
        const finger = [x + width / 2, target === '.sheet-shade' ? y + 4 : y + height / 2]
        tap(finger)
        await delay(gap)
        tap(finger)
        await page.locator('.sheet:visible').waitFor({ state: 'hidden' })
        // Long enough for a step too many.
        await delay(400)
        const at = door + ', closed twice within ' + gap + ' ms'
        assert(page.url().startsWith(url), at + ' left the game')
        assert.deepEqual(await place(), before, at)
        assert(page.workers().includes(worker), at + ' ended the training')
        run.impatientTaps.push(at)
      }
    }
  } finally {
    await client.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await client.detach()
  }
}

// The words under the timeline explain its marks. A tap on a mark goes there and lights up its word.
async function phoneMarks(page, run) {
  if (!run.fr || run.mark) return
  await deck(page)
  assert.equal(await page.locator('.timeline .face').count(), 1, 'Pip is not on the timeline')
  const marks = page.locator('.timeline .marks svg'), slider = timeline(page), key = page.getByTestId('flight-key')
  // The first flight can run out of time with nothing to mark. A later one is checked then.
  if (!await marks.count()) return
  await seek(page, 0)
  assert.equal(await key.locator('.now').count(), 0)
  const box = await slider.boundingBox(), mark = await marks.last().boundingBox()
  await page.touchscreen.tap(mark.x + mark.width / 2, box.y + box.height / 2)
  await key.locator('.now').waitFor()
  // Without the number in the icon of a checkpoint.
  const word = await key.locator('.now').evaluate(el => [...el.childNodes].filter(part => part.nodeType === 3).map(part => part.data).join('').trim())
  run.mark = { word, ms: Number(await slider.inputValue()), spoken: await slider.getAttribute('aria-valuetext') }
  assert(word && run.mark.ms > 0 && run.mark.spoken.includes(', ' + word), JSON.stringify(run.mark))
  await seek(page, 0)
}

// Reuse a paused group and a scrubbed comparison. No extra training or timer.
async function compactLabels(page, run, replay) {
  if (run.fallback) return
  const viewport = page.viewportSize()
  const clipped = selectors => page.evaluate(selectors => selectors.filter(selector => {
    const nodes = [...document.querySelectorAll(selector)]
    return !nodes.length || nodes.some(el => {
      const box = el.getBoundingClientRect()
      const stage = el.closest('.scene')?.getBoundingClientRect()
      return !box.width || !box.height || box.left < 0 || box.right > 320 ||
        el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 ||
        (stage && (box.left < stage.left || box.right > stage.right || box.top < stage.top || box.bottom > stage.bottom))
    })
  }), selectors)
  const found = {}
  try {
    await resize(page, { width: 320, height: viewport.height })
    await page.locator('.masthead.compact').waitFor()
    await deck(page)
    await sceneClip(page)
    found.cave = await clipped([
      '.masthead .bot-link > :last-child', '.scene-label', '.camera button', '.run-controls .actions button', '.report', '.door',
      // A flight without marks has no words under it.
      ...await page.getByTestId('flight-key').count() ? ['.strip .key li:not(.visually-hidden)'] : [],
      ...replay ? ['.strip .legend > span'] : [],
    ])
    await shot(page, run, replay ? 'compact-comparison' : 'compact-training')
    const sheets = replay ? { results: ['#deck-panel .sheet-head h2', '[data-testid=results] h2', '[data-testid=results] h3'] }
      : { plan: ['#deck-panel .sheet-head h2', '[data-testid=route-current]'], flight: ['.sheet.low .sheet-head h2', 'label[for=visible-count]', '[data-testid=group-count]', '[data-testid=group-origins]', '.options .choice button'] }
    for (const [name, selectors] of Object.entries(sheets)) {
      if (name === 'flight') await flightOptions(page)
      else await openPanel(page, name)
      found[name] = await clipped(selectors)
      await shot(page, run, 'compact-' + name)
    }
    await deck(page)
    assert.deepEqual(Object.values(found).flat(), [], 'Missing or clipped labels at 320 CSS pixels')
  } finally {
    await resize(page, viewport)
  }
}

async function frameIntervals() {
  const frames = []
  do {
    frames.push(await new Promise(resolve => requestAnimationFrame(resolve)))
  } while (frames.length < 21 && frames.at(-1) - frames[0] < 1500)
  return frames.slice(1).map((t, i) => Math.round((t - frames[i]) * 10) / 10)
}

function fullyRandom(page, fr) {
  return radio(page, fr ? 'Tout aléatoire' : 'Fully random')
}

async function checkCourses(page, run) {
  await openPanel(page, 'bot')
  await bot(page, 'total').waitFor()
  run.initialProfile = {
    ...await page.evaluate(() => window.journeyProfile),
    status: await bot(page, 'status').getAttribute('data-state'),
    bots: await bot(page, 'current').count(), generations: (await history(page)).length,
  }
  assert.deepEqual(run.initialProfile, {
    protocol: 'file:', online: false, local: 0, session: 0, databases: 0,
    status: 'local', bots: 0, generations: 0,
  })
  assert.equal(await page.evaluate(() => localStorage.length), 0, 'First view saved unchosen defaults')
  assert.equal(await bot(page, 'name').inputValue(), 'Pip')
  assert.equal(await page.getByTestId('account-invite').count(), 0)
  assert.equal(await page.getByTestId('account-line').count(), 0)
  await openPanel(page, 'plan')
  run.defaultStyle = await course(page)
  assert.equal(run.defaultStyle, 'chamber')
  assert(await radio(page, run.fr ? 'Salle ouverte' : 'Open chamber').isChecked())
  assert.equal(await radio(page, run.fr ? 'Premier vol' : 'First flight').inputValue(), 'starter')
  assert.equal(await radio(page, run.fr ? 'Virage large' : 'Wide bend').inputValue(), 'breeze')
  const tabs = page.locator('#deck-panel [role=tab]')
  if (run.fr) {
    // A phone opens one sheet at a time, with its own title and no tabs.
    assert.equal(await tabs.count(), 0)
    assert(await page.getByRole('dialog', { name: 'Plan complet', exact: true }).isVisible())
  } else {
    assert.deepEqual(await tabs.allTextContents(), ['Plan', 'Results', 'Bot'])
    await page.locator('#tab-plan').press('ArrowRight')
    await page.locator('#tab-results[aria-selected=true]:focus-visible').waitFor()
    await page.locator('#tab-results').press('ArrowLeft')
    await page.locator('#tab-plan[aria-selected=true]:focus-visible').waitFor()
  }
  await closePanel(page)
  await openPanel(page, 'plan')
  const label = run.fr ? 'Pilotes visibles' : 'Visible pilots'
  const count = await visible(page)
  assert(await count.and(page.getByRole('spinbutton', { name: label, exact: true })).isVisible())
  assert.equal(await page.locator('label[for="visible-count"]').innerText(), label)
  assert.equal(await page.locator('.visible-bots input[type=range]').getAttribute('aria-label'), label)
  assert.equal(await count.inputValue(), '12')
  assert.equal(await population(page).inputValue(), '256')
  if (run.fr) {
    // Before the first flight there is one thing to do. The rest waits until there is something to show.
    assert.equal(await page.locator('.dock button').count(), 2)
    assert.equal(await page.locator('.strip button, .door').count(), 0)
  } else assert(await page.getByTestId('compare').isDisabled())
  await checkLength(page, 0, 2)
}

const shortEdits = [
  { shape: 'drop', difficulty: 'hard', hazard: 'thorns' },
  { shape: 'chimney', difficulty: 'hard', hazard: 'magma' },
]

async function customCave(page, run) {
  await openPanel(page, 'plan')
  await radio(page, run.fr ? 'Sur mesure' : 'Custom').check()
  await checkLength(page, 0, 2)
  const seed = page.getByTestId('route-seed')
  const label = run.fr ? 'Graine du plan' : 'Plan seed'
  assert(await seed.and(page.getByRole('textbox', { name: label, exact: true })).isVisible())
  const hint = await seed.evaluate(el => document.getElementById(el.getAttribute('aria-describedby'))?.innerText)
  assert(hint?.startsWith(run.fr
    ? 'Cette graine influence le relief dans tous les modes et détermine les cinq suggestions du mode Sur mesure. Chaque grotte enregistrée a sa propre graine.'
    : 'This seed shapes the terrain in every mode and sets the five Custom suggestions. Each recorded cave has its own seed.'))
  run.seedCheck = await repeatSeed(page, run.fr)
  run.custom = await customChoices(page, [4, 1], shortEdits)
  await undoReroll(page, run.custom)
  await shot(page.locator('.planner'), run, 'custom')
}

async function graphicsOff(page, run) {
  await page.locator('.dark-view').getByText(run.fr ? 'Affichage du groupe désactivé' : 'Group graphics off', { exact: true }).waitFor()
  assert.equal(await page.locator('.scene').count(), 0)
  if (await compact(page)) {
    // The words beside it must not squeeze a button that a thumb has to find.
    await deck(page)
    const { width, height } = await page.locator('#open-flight').boundingBox()
    assert(width >= 43.5 && height >= 43.5, 'The flight options button is only ' + width + ' x ' + height)
  }
  assert.equal(await (await visible(page)).inputValue(), '0')
  await noGroup(page)
}

async function noGroup(page) {
  await flightOptions(page)
  assert.equal(await page.getByTestId('group-count').count(), 0)
  assert.equal(await page.getByTestId('group-origins').count(), 0)
  await deck(page)
}

function originCaption(fr, generation, origins) {
  const parts = [(fr ? 'Gén. ' : 'Gen ') + generation]
  for (const [kind, singular, plural] of [
    ['unchanged', 'inchangé', 'inchangés'], ['mutated', 'muté', 'mutés'], ['fresh', 'nouveau', 'nouveaux'],
  ]) {
    const n = origins.filter(value => value === kind).length
    if (n) parts.push(n + ' ' + (fr ? (n === 1 ? singular : plural) : kind))
  }
  if (generation === 1) {
    const first = fr ? 'Inclut le tout premier pilote de ce bot' : 'Includes this bot’s first-ever pilot'
    const inherited = fr ? 'Premier pilote hérité du niveau précédent' : 'First pilot inherited from the previous level'
    parts.push(origins[0] === 'fresh' ? first : inherited)
  }
  return parts.join(' · ')
}

function groupDescription(fr, generation, n) {
  return fr
    ? `Entraînement, génération ${generation}. ${n} ${n === 1 ? 'pilote visible' : 'pilotes visibles'}.`
    : `Training, generation ${generation}. Showing ${n} ${n === 1 ? 'pilot' : 'pilots'}.`
}

// Inspect the displayed recording, even if training has already moved on.
async function groupEvidence(page, run, name, n) {
  const { fr } = run
  const job = run.jobs.at(-1)
  const label = page.getByTestId('group-origins')
  const group = page.getByTestId('group-count')
  await flightOptions(page)
  await label.waitFor()
  await group.waitFor()
  const generation = Number(await label.getAttribute('data-generation'))
  const sample = await page.evaluate(gen => window.journeyRoute.groups.find(g => g.generation === gen), generation)
  assert(sample && n <= sample.trackCount, 'Unknown group recording')
  const shown = Array.from({ length: n }, (_, i) =>
    sample.pilots[n === 1 ? 0 : Math.floor(i * (sample.trackCount - 1) / (n - 1))])
  const origins = shown.map(pilot => pilot.origin)
  const fresh = generation === 1 && job.mode === 'new'
  if (fresh) assert(origins.every(origin => origin === 'fresh'))
  else {
    assert.equal(origins[0], 'unchanged')
    if (n > 1) assert.equal(origins.at(-1), 'fresh')
    if (n > 2) assert(origins.includes('mutated'))
  }
  const count = await group.innerText()
  const caption = await label.innerText()
  const hidden = job.pilots - n
  assert.equal(count, fr
    ? `${n} visibles sur ${job.pilots} · ${hidden} hors écran`
    : `${n} shown of ${job.pilots} · ${hidden} off screen`)
  assert.equal(caption, originCaption(fr, generation, origins))
  assert.equal((await page.locator('.scene-label').innerText()).trim(),
    (fr ? 'Vol enregistré · Gén. ' : 'Recorded flight · Gen ') + generation)
  const description = await stageImage(page).getAttribute('aria-label')
  assert(description.startsWith(groupDescription(fr, generation, n)), description)
  job.groups ??= {}
  job.groups[name] = { generation, count, caption, shown }
  await deck(page)
  return generation
}

async function fullCourse(page, run, prefix) {
  await deck(page)
  const map = button(page.locator('.camera'), run.fr ? 'Toute la grotte' : 'Whole cave')
  const original = await stageImage(page).getAttribute('aria-label')
  const position = await timeline(page).inputValue()
  assert.equal(await map.getAttribute('aria-pressed'), 'false')
  if (run.fr) await map.tap()
  else await map.press('Enter')
  assert.equal(await map.getAttribute('aria-pressed'), 'true')
  await scene(page, run, prefix + '-full', 'full')
  assert.equal(run.scenes[prefix + '-full'].positionMs, Number(position))
  await map.press('Space')
  assert.equal(await map.getAttribute('aria-pressed'), 'false')
  assert.equal(await stageImage(page).getAttribute('aria-label'), original)
  assert.equal(await timeline(page).inputValue(), position)
}

async function camera(page, run, prefix, scroll) {
  const { fr } = run
  const effects = button(page, fr ? 'Effets animés' : 'Animated effects')
  assert.match(scroll.description, fr ? /^Entraînement, génération / : /^Training, generation /)
  if (fr) {
    await flightOptions(page)
    assert.equal(await page.getByRole('checkbox', { name: 'Effets animés' }).count(), 0, 'Animated effects exposed with reduced motion')
    assert.equal(await page.locator('.sheet [data-view][aria-pressed=true]').getAttribute('data-view'), 'screen')
  } else {
    assert.equal(await effects.getAttribute('aria-pressed'), 'true')
    await effects.press('Space')
    assert.equal(await effects.getAttribute('aria-pressed'), 'false')
    await effects.press('Space')
    assert.equal(await effects.getAttribute('aria-pressed'), 'true')
  }
  // The actual scenery must zoom and return, even if a button also changes pixels.
  await follow(page, true)
  await scene(page, run, prefix + '-follow', 'follow')
  const close = run.scenes[prefix + '-follow']
  assert.equal(close.positionMs, scroll.positionMs)
  const scales = frame => frame.canvases.map(c => c.scale)
  assert(close.canvases[1].scale > scroll.canvases[1].scale)
  await follow(page, false, 'Space')
  await scene(page, run, prefix + '-restored')
  const restored = run.scenes[prefix + '-restored']
  assert.equal(restored.positionMs, scroll.positionMs)
  assert.equal(restored.description, scroll.description)
  assert.deepEqual(scales(restored), scales(scroll))
  assert(Math.abs(restored.camera.offsetScreens - scroll.camera.offsetScreens) < 0.003)
}

async function startup(page, run, style) {
  assert.equal(await course(page), style)
  await seek(page, Math.min(350, Math.round(Number(await timeline(page).getAttribute('max')) / 2)))
  await fullCourse(page, run, style)
  await scene(page, run, style + '-scroll')
  const scroll = run.scenes[style + '-scroll']
  assert.match(scroll.description, run.fr ? /12 pilotes visibles/ : /Showing 12 pilots/)
  if (style === 'starter') assert.match(scroll.description, run.fr ? /du sol au plafond/ : /full height of the cave/)
  else assert.match(scroll.description, run.fr ? /hors de la lumière.*ne compte pas/ : /outside the light.*does not count/)
  await camera(page, run, style, scroll)
}

// Only no finish at all reads 0%, and only a full score reads 100%.
function checkRate(text, successes, attempts, digits = 1) {
  const [, bound, number] = text.replace(/\s/g, '').replace(',', '.').match(/^([<>]?)(\d+(?:\.\d+)?)%$/) ?? []
  assert(number, 'Not a percentage: ' + text)
  const shown = Number(number)
  const rate = successes * 100 / attempts
  const words = text + ' disagrees with ' + successes + ' finishes in ' + attempts + ' attempts'
  if (bound === '<') assert(rate > 0 && rate < shown, words)
  else if (bound === '>') assert(rate < 100 && rate > shown, words)
  else {
    assert(Math.abs(shown - rate) <= 0.51 / 10 ** digits, words)
    assert.equal(shown === 0, successes === 0, words)
    assert.equal(shown === 100, successes === attempts, words)
  }
}

// Read the dock, tab, panel and worker in one turn. The generation printed
// beside the count must agree even when two generations have the same rate.
async function finishRates(page, fr) {
  const read = await page.evaluate(() => {
    const text = selector => document.querySelector(selector)?.textContent.trim()
    const { population, lastSummary, atPause } = window.journeyRoute
    const { phase, generation } = document.querySelector('[data-testid=dock]').dataset
    return {
      phase, completed: Number(generation), atPause, tally: text('.results-panel .tally'),
      population, lastSummary, count: text('[data-testid=finish-count]'), rate: text('[data-testid=finish-rate]'),
      tab: text('#tab-results em'), dock: text('#open-results .rate b'), dockCount: text('#open-results small'),
    }
  })
  const { finishes, attempts } = checkFinishCount(read, fr)
  checkRate(read.rate, finishes, attempts)
  // A phone's calm screen has no numbers. Its Results sheet has the rate with its attempts.
  if (await compact(page)) return rateEvidence(read)
  assert(read.dockCount.endsWith(' · ' + read.count), 'The dock hides the flights behind its rate: ' + read.dockCount)
  checkRate(read.tab, finishes, attempts, 0)
  assert.equal(read.dock, read.tab)
  return rateEvidence(read)
}

async function trainingEvidence(page, fr, pilots, options) {
  return record(page, () => inspectTraining(page, fr, pilots, options))
}

async function inspectTraining(page, fr, pilots, { inherited = false, run } = {}) {
  const start = page.locator('.activity .start')
  await start.getByRole('heading', { name: fr ? 'Entraînement de la génération 1' : 'Generation 1 training' }).waitFor()
  const text = await start.innerText()
  assert(text.includes(fr ? 'Arrivées / essais' : 'Finishes / attempts'))
  const population = text.match(fr ? /(\d+) pilotes × 3 grottes d’entraînement/ : /(\d+) pilots × 3 training caves/)
  assert.equal(Number(population?.[1]), pilots, text)
  assert.match(text, fr ? /premier champion.*meilleur score/i : /first champion.*highest training score/i)
  const origin = start.locator('details.origin')
  const toggle = origin.locator('summary')
  const title = await toggle.innerText()
  const fresh = fr ? 'Premier niveau · 0 génération héritée' : 'Fresh start · 0 prior generations'
  const continued = fr ? 'Population héritée du niveau précédent' : 'Continued from this bot’s trained population'
  assert.equal(title, inherited ? continued : fresh)
  await toggle.press('Enter')
  const paragraphs = origin.locator('p')
  await paragraphs.last().waitFor()
  const [source, shared, resume] = await paragraphs.allInnerTexts()
  if (inherited) assert.match(source, fr
    ? /pilotes déjà entraînés.*variantes.*nouveaux pilotes créés au hasard/
    : /pilots from the previous level.*variants.*new random pilots/)
  else assert.match(source, fr ? /poids aléatoires.*Aucun modèle préentraîné/ : /random weights.*No pretrained model/)
  assert.match(shared, fr
    ? /partagent 3 nouvelles grottes.*un essai par grotte.*remise à zéro avant chaque vol/
    : /shares 3 new caves.*one attempt per cave.*resets before every flight/)
  assert.match(resume, fr ? /même plan.*dernière génération sauvegardée/ : /same plan.*last saved generation/)
  if (run) await shot(start, run, inherited ? 'inherited-start' : 'fresh-start')
  await toggle.press('Enter')
  if (run && !inherited) await shot(page.locator('.activity'), run, 'large-evidence')
  const attempts = pilots * 3
  const finishes = countOf(await start.locator('strong').innerText(), attempts)
  if (run) {
    const job = run.jobs.at(-1)
    assert.equal(job.mode, inherited ? 'continue' : 'new')
    assert.equal(job.prior > 0, inherited)
    assert.equal(Math.round(job.recordings.firstSummary.completion * attempts), finishes)
  }
  checkRate(await start.locator('span').innerText(), finishes, attempts)
  checkRate(await rows(page).first().locator('td').nth(2).textContent(), finishes, attempts)
  await page.getByRole('heading', { name: fr ? 'Scores d’entraînement' : 'Training scores', exact: true }).waitFor()
  assert(await page.locator('.overview .legend .best strong').isVisible())
  assert(await page.locator('.overview .legend .median strong').isVisible())
  return { pilots, attempts, finishes, text, origin: { title, source, shared, resume } }
}

async function validationEvidence(page, fr, pilots, completed) {
  const panel = page.locator('.activity .validation')
  const generation = completed - completed % 10
  const title = fr ? 'Dernière validation · Génération ' : 'Latest validation · Generation '
  await panel.getByRole('heading', { name: title + generation, exact: true }).waitFor()
  const text = await panel.innerText()
  assert.match(text, fr ? /trois mêmes nouvelles grottes hors entraînement/ : /same 3 new caves outside training/)
  for (const [group, attempts] of [['initial', pilots * 3], ['early', 3], ['latest', 3]]) {
    const values = panel.locator('.groups > .' + group + ' dd')
    const finishes = countOf(await values.first().innerText(), attempts)
    assert.equal(Number(await values.nth(1).innerText()), attempts - finishes)
  }
  return text
}

// Inspect each champion's own clause. A dash or HP value belonging to the
// other track must never satisfy the check, even when both pilots overlap.
function checkTracks(details, fr, titles, health) {
  const words = text => ' ' + text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' '
  const text = words(details)
  const [first, second] = titles.map(words)
  const left = text.indexOf(first)
  const right = text.indexOf(second)
  assert(left >= 0 && right > left, 'Missing or misplaced champion titles in ' + details)
  const tracks = [text.slice(left + first.length, right), text.slice(right + second.length)]
  const lines = fr ? [/pointillés?|tirets/iu, /\b(?:plein|continu)e?\b/i] : [/\bdash(?:ed)?\b/i, /\bsolid\b/i]
  assert.equal(health.length, 2, 'Expected one final HP value per result card')
  for (const [i, track] of tracks.entries()) {
    const readings = [...track.matchAll(/\b(?:(\d+) (HP|PV)|(HP|PV) (\d+))\b/g)]
    const values = readings.map(([, n, unit, label, value]) => [n ?? value, unit ?? label])
    assert.deepEqual(values, [[health[i].trim(), fr ? 'PV' : 'HP']], titles[i] + ' final HP')
    assert.match(track.slice(0, readings[0].index), lines[i], titles[i] + ' line style')
    assert.doesNotMatch(track, lines[1 - i], titles[i] + ' has the other line style')
  }
}

function resultHealth(page, fr) {
  return page.getByTestId('results').locator('article dl > div')
    .filter({ has: page.getByText(fr ? 'PV' : 'HP', { exact: true }) }).locator('dd').allTextContents()
}

async function recordingDescription(page, fr, seed, titles) {
  const { name } = await selectedBot(page)
  const prefix = fr ? 'Vols enregistrés de ' + name + ', grotte ' : 'Recorded flights of ' + name + ' in cave '
  const description = await stageImage(page).getAttribute('aria-label')
  const intro = prefix + seed + '.'
  assert(description?.startsWith(intro), 'Wrong bot or cave in comparison: ' + description)
  checkTracks(description.slice(intro.length), fr, titles, await resultHealth(page, fr))
  return description
}

// The legend and result cards name the champions. Activity uses short column
// headings and prints the recorded generation separately above the table.
function expectedChampions(fr, inherited, earlier, recorded) {
  const labels = fr ? {
    first: ['Premier champion · Gén. 1', 'Premier'],
    previous: ['Champion précédent', 'Précédent'],
    current: ['Dernier champion', 'Dernier'],
    recorded: ['Dernier vol enregistré', 'Archivé'],
  } : {
    first: ['First champion · Gen 1', 'First'],
    previous: ['Previous champion', 'Previous'],
    current: ['Latest champion', 'Latest'],
    recorded: ['Last recorded champion', 'Recorded'],
  }
  const [baseline, left] = inherited ? labels.previous : labels.first
  const [champion, right] = earlier ? labels.recorded : labels.current
  return {
    titles: [baseline, champion + (fr ? ' · Gén. ' : ' · Gen ') + recorded],
    columns: [left, right],
  }
}

async function openReplay(page, run, options = {}) {
  const small = await compact(page)
  await (options.prompt || !small ? deck : flightOptions)(page)
  const compare = page.getByTestId('compare')
  const trigger = options.prompt ? button(page, run.fr ? 'Comparer les vols' : 'Compare flights') : compare
  // The button in the dock comes when the level ends, and takes no press for the first half second.
  if (options.prompt) await settled(page)
  await trigger.press('Enter')
  await page.locator('.strip .legend').waitFor()
  if (!options.prompt || !small) assert.equal(await compare.getAttribute('aria-pressed'), 'true')
  if (options.prompt) {
    const target = small ? play(page) : compare
    await target.and(page.locator(':focus-visible')).waitFor()
    assert(await target.evaluate(el => {
      const box = el.getBoundingClientRect()
      return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth &&
        parseFloat(getComputedStyle(el).outlineWidth) > 0 && document.documentElement.scrollWidth <= innerWidth
    }), 'Large text clipped the keyboard focus or overflowed the page')
    await shot(page, run, 'large-focus')
  }
  return inspectReplay(page, run, options)
}

async function inspectReplay(page, { fr }, { inherited = false, earlier = false, pinned = false } = {}) {
  await noGroup(page)
  await page.getByText(fr ? 'Grotte inédite' : 'Unseen cave', { exact: true }).waitFor()
  await openPanel(page, 'results')
  const results = page.getByTestId('results')
  await results.waitFor()
  const rates = await finishRates(page, fr)
  const comparison = await results.innerText()
  assert.equal(await results.locator('dd').count(), 8)
  const legend = page.locator('.strip .legend')
  const completed = await generation(page)
  const [baseline, recent] = await legend.locator('.early, .latest').evaluateAll(labels =>
    // A small screen may show a shorter name. The full one is still there for screen readers.
    labels.map(label => label.querySelector('.name')?.textContent
      ?? [...label.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.data).join('').trim()))
  const recorded = Number(recent.match(/(\d+)$/)?.[1])
  assert(recorded > 0 && (earlier ? recorded < completed : recorded === completed), recent + ' vs ' + completed)
  // The last generation has a second recording if the final exam changed its champion.
  const tape = await page.evaluate(generation =>
    window.journeyRoute.comparisons.findLast(record => record.generation === generation), recorded)
  assert(tape, 'Missing worker recording for generation ' + recorded)
  const cave = fr ? 'Même grotte inédite #' + tape.seed + ' (graine de la grotte)'
    : 'Same unseen cave #' + tape.seed + ' (cave seed)'
  assert.equal(await results.getByRole('heading', { level: 2 }).innerText(), cave)
  const duration = Number(await timeline(page).getAttribute('max'))
  assert(duration > 0 && duration <= tape.latest.timeLimitMs)
  const expected = expectedChampions(fr, inherited, earlier, recorded)
  if (pinned) expected.titles[1] = (fr ? 'Champion enregistré · Gén. ' : 'Recorded champion · Gen ') + recorded
  const language = fr ? 'fr' : 'en'
  const outcomes = tape.outcomes.map(({ finished, hp, ms, progress }) => {
    if (finished) return (fr ? 'Arrivé en ' : 'Finished in ') +
      (ms / 1000).toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' s'
    const status = hp <= 0 ? (fr ? 'À court de PV,' : 'Out of HP,') : (fr ? 'Inachevé,' : 'Unfinished,')
    const percent = value => value.toLocaleString(language, { style: 'percent', maximumFractionDigits: 0 })
    const gap = fr ? '\u00a0' : ''
    if (progress > 0 && progress < .005) return status + ' <' + gap + percent(.01)
    // Only a finish reads 100%.
    const rounded = percent(progress)
    return status + ' ' + (rounded === percent(1) ? '>' + gap + percent(.99) : rounded)
  })
  assert.deepEqual(await legend.locator('b').allTextContents(), outcomes)
  // The replay ends with the latest champion. Say so beside a first one who flies on.
  const [first, last] = tape.outcomes
  assert.deepEqual(await legend.locator('small').allTextContents(), first.ms > last.ms
    ? [fr ? 'rediffusion plus courte' : 'the replay is shorter'] : [])
  const tests = page.locator('.results-panel .versus')
  for (const [i, side] of ['early', 'latest'].entries()) {
    const stats = tests.locator('.' + side)
    const { trials, completion } = tape.tests[i]
    const finishes = countOf(await stats.locator('span').last().innerText(), trials)
    assert.equal(finishes / trials, completion)
    checkRate(await stats.locator('strong').innerText(), finishes, trials)
  }
  assert.deepEqual([baseline, recent], expected.titles, 'Replay legend')
  const titles = await results.getByRole('heading', { level: 3 }).allTextContents()
  assert.deepEqual(titles.map(s => s.trim()), expected.titles, 'Replay result cards')
  const description = await recordingDescription(page, fr, tape.seed, titles)
  const explanation = await results.locator('.explanation').innerText()
  assert.match(explanation, fr ? /meilleur score d’entraînement.*réservée à la rediffusion/ : /top training score.*only for the replay/)
  if (inherited) assert.match(explanation, fr ? /champion du niveau précédent/ : /previous level’s champion/)
  else if (recorded === 1) assert.match(explanation, fr ? /même champion de la génération 1/ : /same generation 1 champion/)

  const { champions, scores } = await record(page, () => championTable(page, fr, inherited, earlier, recorded, expected, tape))
  assert(!/NaN|undefined/.test(comparison + champions))
  return { completed, recorded, rates, comparison, champions, testScores: scores, titles, description, tape }
}

async function championTable(page, fr, inherited, earlier, recorded, expected, tape) {
  const table = page.getByRole('table', { name: fr ? 'Comparatif des champions' : 'Champion comparison' })
  await table.waitFor()
  const panel = page.locator('.overview section').filter({ has: table })
  const stamp = await panel.locator('.stamp span').allTextContents()
  const generation = (fr ? 'Génération ' : 'Generation ') + recorded
  assert.deepEqual(stamp, earlier ? [fr ? 'Enregistrement antérieur' : 'Earlier recording', generation] : [generation])
  assert.deepEqual(await table.locator('thead .key').allTextContents(), expected.columns, 'Activity champion columns')
  const notes = await panel.innerText()
  assert.match(notes, fr ? /8 grottes de test.*hors entraînement et validation/ : /8 test caves.*kept out of training and validation/)
  assert.match(notes, fr ? /rediffusion montre une autre grotte/ : /replay shows one separate cave/)
  if (inherited) assert.match(notes, fr ? /champion précédent vient/ : /previous champion comes/)
  if (!inherited && recorded === 1) {
    assert.match(notes, fr ? /deux colonnes présentent/ : /Both columns show/)
    for (const row of await table.locator('tbody tr').all()) {
      const [a, b] = await row.locator('td').allTextContents()
      assert.equal(a, b, 'The same first champion has different results')
    }
  }
  const rates = table.locator('tbody tr.rate td')
  const failures = table.locator('tbody tr').nth(1).locator('td')
  for (const index of [0, 1]) {
    const { trials, completion } = tape.tests[index]
    assert.equal(trials, 8)
    const failed = countOf(await failures.nth(index).innerText(), 8)
    assert.equal((trials - failed) / trials, completion, expected.titles[index] + ' test finishes')
    checkRate(await rates.nth(index).innerText(), 8 - failed, 8)
  }
  return { champions: await table.innerText(), scores: await table.locator('tbody').innerText() }
}

// The comparison belongs to the last run, even while editing the next one.
async function shorterDraft(page, tape, screens) {
  assert.equal(await selectedLength(page), screens)
  assert.equal(tape.latest.length, screens * 64)
  await seek(page, 0)
  await openPanel(page, 'results')
  const display = () => Promise.all([
    stageImage(page).getAttribute('aria-label'), page.locator('.scene-label').innerText(),
    timeline(page).getAttribute('max'), page.getByTestId('results').innerText(),
  ])
  const recorded = await display()
  await chooseLength(page, 2)
  await openPanel(page, 'results')
  assert.deepEqual(await display(), recorded, 'Draft length changed the recorded replay')
}

// The camera tracks the latest champion at 36% of the screen with a soft
// stop at either end. Check position even if a beginner never starts a pan.
function checkScroll(frame, x, screenWidth) {
  const { camera } = frame
  const target = Math.min(camera.screens - 1, Math.max(0, x / screenWidth - 0.36))
  camera.championX = x
  camera.targetScreens = target
  assert(Math.abs(camera.offsetScreens - target) < 0.04,
    `Camera at ${camera.offsetScreens} screens, expected near ${target} at ${frame.positionMs} ms`)
}

async function scrollReplay(page, run, prefix, tape) {
  const { farthest, latest } = tape
  await seek(page, 0)
  if (prefix === 'inherited') {
    await compactLabels(page, run, true)
    await controlsFit(page, run, 'comparison', largeText)
  }
  if (prefix !== 'first') await fullCourse(page, run, prefix)
  await scene(page, run, prefix + '-comparison')
  const start = run.scenes[prefix + '-comparison']
  assert.equal(start.positionMs, 0)
  checkScroll(start, tape.startX, latest.screenWidth)
  if (!farthest.ms) return
  await seek(page, farthest.ms)
  await scene(page, run, prefix + '-farthest')
  const end = run.scenes[prefix + '-farthest']
  assert.equal(end.positionMs, farthest.ms)
  checkScroll(end, farthest.x, latest.screenWidth)
  end.camera.travelScreens = end.camera.offsetScreens - start.camera.offsetScreens
  if (end.camera.targetScreens > start.camera.targetScreens) assert(end.camera.travelScreens > 0)
}

async function largeText(page, fr, enabled) {
  const { large, close } = await graphicsMenu(page, { fr })
  await large.press('Space')
  assert.equal(await large.isChecked(), enabled)
  assert.equal(await page.locator('html[data-large]').count(), Number(enabled))
  await close()
}

// Exercise the preference on the preview before any training worker exists.
async function previewGraphics(page, run) {
  const viewport = page.viewportSize()
  try {
    if (run.fr) {
      await resize(page, { width: 320, height: viewport.height })
      await largeText(page, true, true)
    }
    const menu = await graphicsMenu(page, run)
    const initial = await menu.read(false)
    await surfaceState(page, run, false)
    await menu.tabToChoice()
    const manual = await menu.switchTo(true)
    await surfaceState(page, run, true)
    // The preview has no tracks or labels. Its overlay contains just the 2D bot.
    const previewColours = await page.locator('.dd-stage canvas:visible').evaluateAll(artwork)
    assert(previewColours[2] > 1, 'Missing 2D bot in preview')
    const layout = await menu.panel.evaluate(el => {
      const box = el.getBoundingClientRect()
      return { width: innerWidth, left: box.left, right: box.right, overflow: el.scrollWidth - el.clientWidth }
    })
    run.graphicsPreview = { initial, manual, layout, previewColours }
    await shot(menu.panel, run, 'graphics-settings')
    assert(layout.left >= 0 && layout.right <= layout.width && layout.overflow <= 1, 'Clipped graphics settings')
    assert.deepEqual(await menu.switchTo(false), initial)
    await surfaceState(page, run, false)
    await menu.close()
    if (run.fr) await largeText(page, true, false)
    assert.equal(run.workerStarts, 0)
  } finally {
    if (run.fr) await resize(page, viewport)
  }
}

// Narrow screens drop the words beside the mark. It's their only link to Training, so it says that too.
async function logo(page, run) {
  const viewport = page.viewportSize()
  const brand = page.locator('.masthead .brand')
  const named = page.getByRole('link', { name: 'Darwin’s Drones · ' + (run.fr ? 'Entraînement' : 'Training'), exact: true })
  run.logo = []
  try {
    for (const large of [false, true]) {
      if (large) await largeText(page, run.fr, true)
      for (const width of [320, 390, 430]) {
        await resize(page, { width, height: viewport.height })
        await page.locator('.masthead.compact').waitFor()
        run.logo.push({ width, large, visible: await brand.isVisible() })
        assert(await named.and(brand).isVisible(), 'The logo link has no name at ' + width + ' px')
        assert(await brand.locator('> span').isHidden(), 'Expected the mark alone at ' + width + ' px')
      }
    }
    await named.press('Enter')
    await action(page).waitFor()
  } finally {
    if (await page.locator('html[data-large]').count()) await largeText(page, run.fr, false)
    await resize(page, viewport)
  }
}

// Read the definition list as shown. A missing measurement must not turn into zero.
function namedFields(list) {
  return Object.fromEntries([...list.querySelectorAll('dt')].map(term =>
    [term.textContent.trim(), term.nextElementSibling.textContent.trim()]))
}

function meterLabels(fr) {
  return fr ? {
    details: 'Détails de l’essai', pilots: 'Pilotes évalués', completed: 'Générations terminées',
    game: 'Secondes de jeu / s', fps: 'Images / s en lecture (est.)', waiting: 'À l’arrêt ou en attente',
    workers: 'Workers d’entraînement', group: 'Dernier groupe / limite visible', off: 'Désactivé',
  } : {
    details: 'Run details', pilots: 'Pilots evaluated', completed: 'Completed generations',
    game: 'Game seconds / s', fps: 'Playback frames / s (est.)', waiting: 'Inactive or waiting',
    workers: 'Training workers', group: 'Latest group / visible limit', off: 'Off',
  }
}

function positiveRate(display, fr) {
  const format = new Intl.NumberFormat(fr ? 'fr' : 'en', { maximumFractionDigits: 1 })
  assert.equal(typeof display, 'string', 'Missing rate')
  if (display === '< ' + format.format(0.1)) return
  const rate = Number(fr ? display.replace(/\s/g, '').replace(',', '.') : display.replaceAll(',', ''))
  assert(Number.isFinite(rate) && rate > 0, 'Expected a measured rate, got ' + display)
  assert.equal(display, format.format(rate))
}

async function runDetails(page, run, { pilots, completed, workers, group }, capture) {
  const labels = meterLabels(run.fr)
  await openPanel(page, 'results')
  const panel = page.getByTestId('training-performance')
  const toggle = button(panel, labels.details)
  await toggle.press('Enter')
  const list = panel.locator('.details dl')
  await list.waitFor()
  const fields = await list.evaluate(namedFields)
  if (capture) await shot(panel, run, capture)
  const counts = new Intl.NumberFormat(run.fr ? 'fr' : 'en')
  assert.equal(fields[labels.pilots], counts.format(pilots))
  assert.equal(fields[labels.completed], counts.format(completed))
  assert.equal(fields[labels.workers], String(workers))
  assert.equal(fields[labels.group], group ?? labels.off)
  // The save spans the whole level. Throughput excludes restored generations.
  const completedGeneration = await generation(page)
  const save = list.getByTestId('run-save')
  assert(await save.isVisible())
  assert.equal(await save.getAttribute('data-generation'), String(completedGeneration))
  const size = await page.evaluate(gen => window.journeyRoute.saveSizes[gen], completedGeneration)
  assert(Number.isInteger(size) && size > 0)
  const title = (run.fr ? 'Sauvegarde · gén. ' : 'Save · gen ') + completedGeneration
  assert.equal(fields[title], counts.format(size) + (run.fr ? ' octets' : ' bytes'))
  positiveRate(fields[labels.game], run.fr)
  assert.equal(fields[labels.fps], labels.waiting)
  await toggle.press('Enter')
  return fields
}

async function rewardTrial(page, run, text, method, first = false) {
  const editor = await elapsedEditor(page, run)
  // Begin every attempt at 1 so an ignored edit cannot pass on the last value.
  if (!first) await editor.restore()
  await editor.apply(text, method)
  if (first) await shot(editor.panel, run, 'signed-reward')
  if (method === 'paste' && text === '-0,5') await shot(editor.panel, run, 'pasted-reward')
  await editor.close()
  const job = await finishTrial(page, run, 16, 1)
  job.rewardInput = run.rewardEdits.at(-1).action
  return job
}

async function chamber(page, run) {
  // Keep the factory population and display count. Limit this first run to
  // one generation so both columns must show the same first champion.
  const initial = await finishTrial(page, run, 256, 1)
  // A new player hears the first flight without touching Sound. Reduced motion leaves it paused.
  if (!run.fr) await page.waitForFunction(() => window.journeySound.starts > 0)
  run.firstScenery = await page.evaluate(() => window.journeyScenery)
  assert.equal(run.firstScenery.length, 2)
  assert.deepEqual(run.firstScenery[1], run.firstScenery[0], 'The first flight painted its cave at two sizes')
  run.completedNotice = await replacementNotice(page, run.fr)
  await oneScreen(page, run, 'finished')
  await phoneMarks(page, run)
  assert.equal(initial.recordings.firstGroup.generation, 1)
  assert.equal(initial.recordings.firstGroup.trackCount, 12)
  run.initialBot = await selectedBot(page)
  assert.equal(run.initialBot.name, 'Pip')
  assert.equal(await groupEvidence(page, run, 'fresh', 12), 1)
  await shot(page.locator('.strip'), run, 'fresh-group')
  await startup(page, run, 'chamber')
  await ending(page, run, initial.recordings.firstGroup, false)
  await puffs(page, run, 'group', initial.recordings.firstGroup)
  await soundControls(page, run, initial.recordings.firstGroup)
  await largeText(page, run.fr, true)
  run.initial = await trainingEvidence(page, run.fr, 256, { run })
  run.initial.runDetails = await runDetails(page, run, {
    pilots: 256, completed: 1, workers: 0, group: '12 / 12',
  }, 'run-details')
  run.firstReplay = await openReplay(page, run, { prompt: true })
  await largeText(page, run.fr, false)
  await scrollReplay(page, run, 'first', run.firstReplay.tape)
  await ending(page, run, run.firstReplay.tape, true)
  await puffs(page, run, 'compare', run.firstReplay.tape, true)
  if (!run.fallback) {
    await brainPage(page, run, run.initialBot.name)
    await inspectBrain(page, run, run.initialBot, initial)
    // One brain so far. The visit after the next levels compares two.
    await visitLesson(page, run, 1)
    await trainingPage(page)
  }

  // The first continuation also checks the historical keyboard regression
  // with the locale's usual decimal separator.
  const continued = testRewards(run)
    ? await rewardTrial(page, run, run.fr ? '-0,5' : '-0.5', 'type', true)
    : await finishTrial(page, run, 16, 1)
  assert.equal(continued.mode, 'continue')
  assert.deepEqual(await selectedBot(page), run.initialBot)
  await seek(page, 0)
  assert.equal(await groupEvidence(page, run, 'inherited', 12), 1)
  await shot(page.locator('.strip'), run, 'inherited-group')
  for (const n of [3, 2, 1, 12]) {
    await show(page, n)
    assert.equal(await groupEvidence(page, run, 'subset-' + n, n), 1)
  }

  if (testRewards(run)) {
    // Collect all four worker plans before checking them. Both the keyboard
    // and paste regressions should be visible in a failing build's report.
    const trials = [
      continued,
      await rewardTrial(page, run, run.fr ? '-0.5' : '-0,5', 'type'),
      await rewardTrial(page, run, '-0.5', 'paste'),
      await rewardTrial(page, run, '-0,5', 'paste'),
    ]
    for (const job of trials) checkElapsedReward(job, -0.5)
    checkRewardFields(run)
    const editor = await elapsedEditor(page, run)
    await editor.restore()
    await editor.invalidNextLevel()
    await editor.courseWarning()
    for (const value of ['-1.5', '-0.7', '-.5']) await editor.apply(value)
    await editor.steps()
    await editor.keypad()
    await editor.invalid('10,1')
    await editor.restore()
    await editor.invalid('--0.5', 'type')
    await editor.close()
    checkRewardFields(run)
  }

  if (!run.fallback) {
    await brainPage(page, run, run.initialBot.name)
    await page.getByTestId('network-identity').waitFor()
    run.lessonWorkers++
    await visitLesson(page, run, 2)
    await trainingPage(page)
  }

  // Start the editable course with an independent identity and a clean history.
  await release(page, run, run.initialBot, run.id === 'desktop' ? 'dock' : 'panel')
  await fixName(page, run)
  await bot(page, 'name').fill('Kite')
  // Fix the bot’s name just opened a sheet. Let it accept the next press.
  await settled(page)
  const chooseBody = page.getByTestId('choose-body')
  if (run.fr) await chooseBody.tap()
  else await chooseBody.press('Enter')
  await tryBodies(page, run, 'Kite', shot)
  await trainingPage(page)
  if (!run.fallback) {
    await brainPage(page, run, 'Kite')
    await emptyBrain(page, run.fr)
    await trainingPage(page)
  }
  assert.equal((await history(page)).length, 0)
  assert(await action(page).isEnabled(), 'A new bot inherited a blocked draft')
}

// Compare the same paused position in both renderers while a newer pair is
// waiting. The training session and the recorded pilot must survive both swaps.
async function switchGraphics(page, run, worker, pinned, latest) {
  const { fr } = run
  await saved(page)
  const selected = await selectedBot(page)
  const effects = button(page, fr ? 'Effets animés' : 'Animated effects')
  const small = await compact(page)
  await follow(page, true)
  if (!fr) await effects.press('Space')
  const scores = await history(page)
  const job = run.jobs.at(-1)
  assert.equal(scores.length, latest)
  const position = pinned.tape.readings[1].ms
  run.graphics = { selected, latest, replay: pinned.recorded, position, stages: [] }

  for (const phase of ['auto', 'manual', 'restored']) {
    const manual = phase === 'manual'
    const menu = await graphicsMenu(page, run)
    const settings = phase === 'auto' ? await menu.read(false) : await menu.switchTo(manual)
    await menu.close()
    const surface = await surfaceState(page, run, manual)
    const name = 'graphics-' + phase
    await scene(page, run, name, 'follow', manual)
    const frame = run.scenes[name]
    const layers = stageImage(page).locator('canvas:visible')
    const colours = await layers.evaluateAll(artwork)
    const checkpoint = await page.evaluate(gen => {
      const { trainingSeed, population, saveSizes } = window.journeyRoute
      return { trainingSeed, population, bytes: saveSizes[gen] }
    }, latest)
    const state = {
      checkpoint, workerStarts: run.workerStarts, progress: await page.getByRole('progressbar').evaluate(el => el.value),
      pace: await page.locator('.pace-control select').inputValue(), speed: small ? undefined : await page.locator('.timeline select').inputValue(),
      camera: await layers.nth(1).evaluate(el => el.style.transform), description: frame.description,
    }
    run.graphics.stages.push({ phase, settings, surface, colours, state })
    assert(colours.length === 3 && colours.every(n => n > 1), 'Unpainted background, walls or replay overlay')
    assert.deepEqual(state, run.graphics.stages[0].state, 'Renderer switch changed the scene or run')
    assert.equal(checkpoint.trainingSeed, job.trainingSeed)
    assert.equal(checkpoint.population, job.pilots)
    assert(checkpoint.bytes > 0)
    assert.equal(frame.positionMs, position)
    assert(await following(page))
    if (fr) assert.equal(await effects.count(), 0)
    else assert.equal(await effects.getAttribute('aria-pressed'), 'false')
    await openPanel(page, 'results')
    assert.equal(await page.getByTestId('results').innerText(), pinned.comparison)
    await flightOptions(page)
    if (small) assert.equal(await page.locator('.sheet [data-speed][aria-pressed=true]').getAttribute('data-speed'), '1')
    assert.equal(await page.getByTestId('load-latest-replay').getAttribute('data-generation'), String(latest))
    await deck(page)
    assert.equal(await population(page).inputValue(), String(job.pilots))
    assert.equal(await bot(page, 'total').locator('b').textContent(), String(latest))
    assert.equal(await bot(page, 'status').getAttribute('data-state'), 'saved')
    assert.deepEqual(await selectedBot(page), selected)
    assert.deepEqual(await history(page), scores)
    assert(await action(page).and(button(page, fr ? 'Reprendre' : 'Resume')).isVisible())
    assert(running(page).length === 1 && running(page)[0] === worker, 'Paused training worker was replaced')
  }
  await follow(page, false)
  if (!fr) await effects.press('Space')
}

// Enter and leave with training paused. Only the real worker can provide a
// newer pair, and pausing it again makes the latest generation unambiguous.
async function pinReplay(page, run, worker) {
  const { fr } = run
  const before = await openReplay(page, run)
  run.pause.rates = before.rates
  const position = before.tape.readings[1].ms
  assert(position > 0 && position < before.tape.readings.at(-1).ms)
  await seek(page, position)
  const cards = page.getByTestId('results').locator('dd')
  const values = await cards.allTextContents()
  // The keyboard target can stay mounted after loading, without a generation.
  const load = page.locator('[data-testid="load-latest-replay"][data-generation]')
  await flightOptions(page)
  assert.equal(await load.count(), 0)
  await deck(page)
  await settled(page)
  await action(page).press('Enter')
  await flightOptions(page)
  await load.waitFor()
  const paused = await pause(page, run, true)
  await flightOptions(page)
  const offered = await load.getAttribute('data-generation')
  const label = (fr ? 'Charger la dernière rediffusion · Gén. ' : 'Load latest replay · Gen ') + offered
  assert(await load.and(button(page, label)).isVisible())
  const pinned = await inspectReplay(page, run, { earlier: true, pinned: true })
  const latest = checkPausedReplay(pinned, { pinned: before.recorded, offered })
  assert.equal(await timeline(page).inputValue(), String(position))
  assert.deepEqual(await cards.allTextContents(), values)
  assert.equal(pinned.testScores, before.testScores, 'A paused recording changed its test results')
  const readings = await replayReadings(page, run, pinned.tape, position)
  await shot(page.locator('.strip'), run, 'pinned')
  await switchGraphics(page, run, worker, pinned, latest)
  await flightOptions(page)
  if (fr) await load.tap()
  else await load.press('Enter')
  assert.equal(await timeline(page).inputValue(), '0')
  assert.equal(await load.count(), 0)
  if (!fr) {
    const focused = button(page, 'Latest replay loaded').and(page.locator(':focus'))
    assert(await focused.isVisible() && await focused.isDisabled())
  }
  const updated = await inspectReplay(page, run)
  assert.equal(updated.recorded, latest)
  run.pinned = { position, recorded: pinned.recorded, title: pinned.titles[1], readings, latest, label, rates: pinned.rates }
  await showGroup(page, run)
  assert.equal(await shown(page), '12')
  return paused
}

// Record shares the Brain's return bar. Measure the actual words because the
// bar hides overflow, so a clipped generation never widens the page.
async function pausedPhoneBar(page, run, completed) {
  const viewport = page.viewportSize()
  await largeText(page, true, true)
  try {
    await resize(page, { width: 320, height: 640 })
    const layout = await page.getByTestId('back-to-training').evaluate(async bar => {
      await document.fonts.ready
      const bounds = bar.getBoundingClientRect()
      const back = bar.querySelector('b').getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(bar.querySelector('span'))
      const text = range.getBoundingClientRect()
      return {
        viewport: [innerWidth, innerHeight], generation: range.toString(),
        fits: text.width > 0 && text.height > 0 && back.width > 0
          && text.left >= Math.max(0, bounds.left) && text.right <= Math.min(innerWidth, bounds.right)
          && text.top >= Math.max(0, bounds.top) && text.bottom <= Math.min(innerHeight, bounds.bottom),
        overlap: text.left < back.right && text.right > back.left && text.top < back.bottom && text.bottom > back.top,
      }
    })
    assert.deepEqual(layout, {
      viewport: [320, 640], generation: 'En pause · Génération ' + (completed + 1) + '/100', fits: true, overlap: false,
    })
    const progress = page.getByTestId('back-to-training').locator('i')
    assert(await progress.evaluate(el => el.offsetWidth) > 5, 'Too little progress to check')
    await forcedBars(page, run, 'back', [[progress, el => el.parentElement.clientWidth * parseFloat(el.style.width) / 100]])
  } finally {
    await resize(page, viewport)
    await largeText(page, true, false)
  }
}

async function earlierReplay(page, run, pilots) {
  // Cross a validation boundary, then freeze training while inspecting the
  // cached pair. No group has been rendered for at least one full generation.
  await completedGenerations(page, 10)
  const { paused } = await pause(page, run)
  await graphicsOff(page, run)
  const menu = await graphicsMenu(page, run)
  run.graphics.off = await menu.read(false, true)
  await menu.close()
  run.pausedDetails = await runDetails(page, run, {
    pilots: Math.round(paused * pilots), completed: await generation(page), workers: 1,
  })
  run.customStart = await trainingEvidence(page, run.fr, pilots)
  run.earlier = await openReplay(page, run, { earlier: true })
  checkPausedReplay(run.earlier)
  const deferred = run.fr ? 'Sans affichage en direct, la prochaine comparaison peut attendre la fin du niveau.'
    : 'With live graphics off, the next comparison may wait until the level ends.'
  await flightOptions(page)
  assert(await page.locator('.strip .legend, .sheet .about').getByText(deferred, { exact: true }).isVisible())
  await record(page, async () => {
    run.validation = await validationEvidence(page, run.fr, pilots, run.earlier.completed)
    await shot(page.locator('.activity .validation'), run, 'validation')
    assert.equal(await rows(page).count(), run.earlier.completed)
    if (run.fr) await pausedPhoneBar(page, run, run.earlier.completed)
  })
  const { farthest, latest } = run.earlier.tape
  await seek(page, farthest.ms)
  await scene(page, run, 'last-recorded-scene')
  checkScroll(run.scenes['last-recorded-scene'], farthest.x, latest.screenWidth)
  await openPanel(page, 'results')
  await shot(page.getByTestId('results'), run, 'last-recorded')
  await showGroup(page, run)
  await graphicsOff(page, run)
  await settled(page)
  await action(page).press('Enter')
}

// Enter leaves focus on the disabled button until another group is ready.
// Both changes can happen before Playwright gets back from the key press.
function observeGroupLayout(button) {
  const layout = window.journeyGroupLayout = {}
  const measure = () => ({
    generation: Number(document.querySelector('[data-testid=group-origins]').dataset.generation),
    label: button.innerText.trim(),
    next: button.getAttribute('data-generation'),
    cave: document.querySelector('.scene').getBoundingClientRect().toJSON(),
    play: document.querySelector('.timeline > button').getBoundingClientRect().toJSON(),
  })
  const observer = new MutationObserver(() => {
    if (button.ariaDisabled === 'true') layout.loaded = measure()
    else if (layout.loaded && button.ariaDisabled === 'false') {
      layout.offered = measure()
      observer.disconnect()
    }
  })
  observer.observe(button, { attributeFilter: ['aria-disabled'] })
}

async function train(page, run) {
  const progress = page.getByRole('progressbar')
  const slider = timeline(page)
  const group = page.getByTestId('group-count')
  const status = page.locator('.scene-label')
  const pilots = 128
  assert.equal(await shown(page), '12')
  assert.equal(await population(page).inputValue(), '256')
  await oneScreen(page, run, 'first')
  if (!run.fr) assert(await page.getByTestId('compare').isDisabled())
  await customCave(page, run)
  const multiplier = run.fr ? -0.5 : -0.7
  if (testRewards(run)) {
    const editor = await elapsedEditor(page, run)
    await editor.invalid('-0.76', 'type', 'Enter')
    await editor.apply(run.fr ? '-0,5' : '-0.7', run.fr ? 'paste' : 'type', 'Enter')
    await editor.close()
  }
  await show(page, 0)
  const { worker, job } = await start(page, run, pilots, 100)
  checkChoices(job.plan, run.custom)
  await page.waitForFunction(() => document.querySelector('progress')?.value > 0)
  const change = async n => {
    await show(page, n)
    assert.equal(await population(page).inputValue(), String(pilots))
    assert(await population(page).isDisabled())
    if (n) {
      const words = run.fr ? 'visibles sur' : 'shown of'
      await flightOptions(page)
      await group.filter({ hasText: new RegExp('^' + n + ' ' + words + ' ' + pilots + ' ') }).waitFor()
      await deck(page)
      await status.filter({ hasText: run.fr ? /Vol enregistré/ : /Recorded flight/ }).waitFor()
      await page.locator('.dd-stage canvas:visible').first().waitFor()
    } else await graphicsOff(page, run)
    const before = await generation(page)
    // The visibility request can land part-way through a generation. Allow another
    // complete generation with graphics off, including its real result row.
    await completedGenerations(page, before + (n ? 1 : 2))
    if (!n) await graphicsOff(page, run)
    const after = await generation(page)
    run.visibility.push({ visible: n, before, after, report: await page.locator('.report').innerText() })
    assert(page.workers().includes(worker), 'Worker changed during training')
  }

  await change(12)
  if (run.fr) assert.equal(await slider.inputValue(), '0', 'Reduced motion must wait for Play')
  await seek(page, 0)
  const prior = await groupEvidence(page, run, 'live', 12)
  assert(prior > 1, 'The first generation started with graphics off')
  await flightOptions(page)
  const latest = page.locator('.strip, .sheet').getByRole('button', {
    name: run.fr ? /Voir le dernier groupe/ : /Show latest group/,
  })
  if (run.id === 'desktop') await latest.evaluate(observeGroupLayout)
  await latest.press('Enter')
  const selected = await groupEvidence(page, run, 'latest', 12)
  assert(selected > prior)
  assert.equal(await slider.inputValue(), '0')
  // Hold the chosen group at the start while the worker offers another.
  // On desktop the strip reserves room for the longer button label.
  await flightOptions(page)
  await latest.waitFor()
  if (run.id === 'desktop') {
    run.groupLayout = await page.evaluate(() => window.journeyGroupLayout)
    const { loaded, offered } = run.groupLayout
    assert(loaded && offered, 'Expected Latest group shown followed by Show latest group')
    assert.equal(loaded.label, 'Latest group shown')
    assert.equal(loaded.generation, selected)
    assert.equal(loaded.next, null)
    assert.equal(offered.label, 'Show latest group · Gen ' + offered.next)
    assert.equal(offered.generation, selected)
    assert(Number(offered.next) > selected, 'Expected a newer group than ' + selected)
    assert.deepEqual(offered.cave, loaded.cave, 'A newer group resized or moved the cave')
    assert.deepEqual(offered.play, loaded.play, 'A newer group resized or moved Play')
  }
  assert.equal(await page.getByTestId('group-origins').getAttribute('data-generation'), String(selected))
  await deck(page)
  assert.equal(await slider.inputValue(), '0')
  const duration = Number(await slider.getAttribute('max'))
  // Natural playback can switch recordings at the finish. Check the stage
  // before the screenshot and the displayed generation again afterwards.
  const groupScene = async name => {
    const hash = await scene(page, run, name)
    const frame = run.scenes[name]
    const expected = groupDescription(run.fr, selected, 12)
    assert(frame.description.startsWith(expected), `${name} expected "${expected}" but saw "${frame.description}"`)
    // The label in the cave names the same recording on every screen.
    frame.generation = Number((await status.innerText()).match(/(\d+)\s*$/)?.[1])
    assert.equal(frame.generation, selected, `${name} switched from generation ${selected} to ${frame.generation} during capture`)
    return hash
  }
  const first = await groupScene('group-early')
  await playFromTimeline(page, run)
  await page.waitForFunction(() => document.querySelector('.timeline input')?.valueAsNumber >= 200)
  run.frameIntervalsMs = await page.evaluate(frameIntervals)
  assert.notEqual(await groupScene('group-playing'), first, 'Playing group did not move')
  assert.deepEqual(run.scenes['group-playing'].clip, run.scenes['group-early'].clip)
  await seek(page, Math.min(1150, Math.round(duration * 0.5)))
  assert.notEqual(await groupScene('group-later'), first, 'Group scene did not move')
  assert.deepEqual(run.scenes['group-later'].clip, run.scenes['group-early'].clip)
  await camera(page, run, 'group', run.scenes['group-later'])
  assert(await progress.isVisible())
  await page.getByRole('banner').scrollIntoViewIfNeeded()
  await shot(page, run, 'training')
  await oneScreen(page, run, 'training')
  await phoneSheets(page, run)
  await slider.press('Home')
  await play(page).press('Space')
  await page.waitForFunction(() => document.querySelector('.timeline input')?.valueAsNumber > 0)

  run.pause = await pause(page, run)
  assert.notEqual(run.pause.positionMs, null)
  await forcedBars(page, run, 'dock', [[progress, el => el.clientWidth * el.value / el.max + 2]])
  await oneScreen(page, run, 'paused')
  await compactLabels(page, run, false)
  await controlsFit(page, run, 'paused group', largeText)
  const previous = await pinReplay(page, run, worker)
  await settled(page)
  await action(page).press('Enter')
  await page.waitForFunction(value => document.querySelector('progress')?.value > value, previous.paused)
  run.pause.resumed = await progress.evaluate(p => p.value)
  await change(0)
  await shot(page, run, 'graphics-off')
  await earlierReplay(page, run, pilots)
  await change(1)
  await seek(page, Math.min(350, Math.round(Number(await slider.getAttribute('max')) / 2)))
  await groupEvidence(page, run, 'single', 1)
  const count = await visible(page)
  assert(await page.locator('#single-pilot').isVisible())
  assert.equal(await count.getAttribute('aria-describedby'), 'single-pilot')
  await scene(page, run, 'single')
  const stopped = await stopTrial(page, run, worker, job)
  // The note about one pilot is still there, and the dock has the most buttons it can.
  await controlsFit(page, run, 'stopped level', largeText)
  if (run.fr) {
    await focusInView(page, run)
    await doubleTaps(page, run)
  }
  // Opening Record during live playback would take the cave off screen.
  // Check each observed generation against its actual score row once stopped.
  for (const change of run.visibility) {
    const result = stopped.scores[change.after - 1]
    assert.equal(Number(result[0]), change.after)
    assert.equal(result.length, 6)
    change.result = result
  }
  job.recordings = checkRecordings(await page.evaluate(() => window.journeyRoute), true)
  if (testRewards(run)) checkElapsedReward(job, multiplier)
  run.customBot = { id: stopped.id, name: stopped.name }
  assert.equal(run.customBot.name, 'Kite')
  assert.notEqual(run.customBot.id, run.initialBot.id)
  const { total } = stopped
  assert(total >= 10)
  await checkLength(page, total, 2, true)

  // Rebuild every choice from the saved plan in a fresh document. Resume
  // briefly to check the actual seed and picks, then stop via the UI.
  if (run.fr) await openPanel(page, 'plan')
  await page.reload()
  if (run.fr) {
    // The address holds the open sheet. Closing it stays in the game.
    await page.getByRole('dialog', { name: 'Plan complet', exact: true }).waitFor()
    await deck(page)
    assert.equal(new URL(page.url()).hash, '#/')
    await oneScreen(page, run, 'unfinished')
  }
  assert.deepEqual(await checkpoint(page, run.fr), stopped, 'Reload changed a stopped level')
  await stoppedChoices(page, run.fr)
  await soundStaysOff(page, run, 'after a reload')
  await checkLength(page, total, 2)
  const restored = await customChoices(page, run.custom.picks, shortEdits, true)
  assert.deepEqual(restored, run.custom, 'Saved choices changed on reload')
  if (testRewards(run)) {
    const editor = await elapsedEditor(page, run)
    await editor.record('Reload', multiplier)
    await editor.restore() // Resume must use the save even with a different draft.
    await editor.invalid('-0.5.2')
    assert(await bot(page, 'resume').isEnabled(), 'An invalid draft blocked the saved level')
    await editor.close()
    const pending = run.fr ? '0' : run.custom.seed === 17 ? '18' : '17'
    run.resumeSeed = await pendingSeed(page, pending, run.fr)
    assert(await bot(page, 'resume').isEnabled(), 'A pending seed blocked the saved level')
  }
  const recovery = await start(page, run, pilots, 100, { resume: true })
  assert.deepEqual(recovery.job.plan, job.plan, 'Custom route or rewards changed on recovery')
  if (testRewards(run)) {
    await completedGenerations(page, recovery.job.fromGeneration + 1)
    recovery.job.recordings = checkRecordings(await page.evaluate(() => window.journeyRoute), true)
    checkElapsedReward(recovery.job, multiplier)
  }
  run.stopped = await stopTrial(page, run, recovery.worker, recovery.job)
  assert.equal(run.stopped.id, stopped.id)
  assert.equal(run.stopped.planSeed, stopped.planSeed)
  assert.deepEqual(run.stopped.scores.slice(0, stopped.scores.length), stopped.scores)
  if (testRewards(run)) {
    const editor = await elapsedEditor(page, run)
    await editor.record('Resume this level', multiplier)
    await editor.restore()
    await editor.close()
  }
}

// Each jet stands on the side it pushes towards, and no reading covers another.
function crossOf(row) {
  const boxes = [...row.children].map(cell => ({ name: cell.className, ...cell.getBoundingClientRect().toJSON() }))
  const sorted = (names, edge) => boxes.filter(({ name }) => names.includes(name)).sort((a, b) => a[edge] - b[edge]).map(({ name }) => name)
  return {
    across: sorted(['left', 'up', 'right'], 'left'), down: sorted(['up', 'left', 'down'], 'top'),
    overlap: boxes.some((a, i) => boxes.slice(i + 1).some(b => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)),
  }
}

function checkReadings(fields, fr, ms, frame) {
  const jets = fr ? ['Haut', 'Bas', 'Gauche', 'Droite'] : ['Up', 'Down', 'Left', 'Right']
  const percent = new Intl.NumberFormat(fr ? 'fr' : 'en', { style: 'percent', maximumFractionDigits: 1 })
  assert(frame.t >= 0 && frame.t <= ms, 'Missing worker frame at ' + ms)
  assert.equal(frame.jets?.length, 4, 'Expected four recorded jets')
  for (const [index, jet] of jets.entries()) {
    const text = fields[jet]
    assert.match(text, fr ? /^\d+(,\d)?\s%$/ : /^\d+(\.\d)?%$/, jet + ' jet')
    const value = parseFloat(text.replace(',', '.'))
    assert(value <= 100, jet + ' jet out of range')
    if (!ms) assert.equal(value, 0, jet + ' must start idle')
    assert.equal(text, percent.format(frame.jets[index]), jet + ' at worker frame ' + frame.t)
  }
  const hp = fields[fr ? 'PV' : 'HP']
  assert.match(hp, /^\d+$/)
  assert(Number(hp) <= 100)
  assert.equal(Number(hp), frame.hp, 'HP at worker frame ' + frame.t)
  return hp
}

// Check the four jets, HP and every recorded memory unit at the same
// positions. A shorter flight holds its final readings. A longer one is
// still flying when the replay ends.
async function replayReadings(page, run, tape, pinnedAt) {
  const { fr } = run
  const signed = new Intl.NumberFormat(fr ? 'fr' : 'en', { signDisplay: 'exceptZero', maximumFractionDigits: 2 })
  const caption = (fr ? 'Mémoire en rediffusion · Gén. ' : 'Replay memory · Gen ') + tape.generation
  const results = await resultHealth(page, fr)
  const duration = Number(await timeline(page).getAttribute('max'))
  const byTime = {}
  assert.deepEqual(tape.readings.map(entry => entry.ms), [0, Math.round(duration * 0.55), duration])
  for (const { ms, pilots: frames } of tape.readings) {
    if (pinnedAt !== undefined && ms !== pinnedAt) continue
    if (pinnedAt === undefined) await seek(page, ms)
    else assert.equal(await timeline(page).inputValue(), String(ms))
    byTime[ms] = await record(page, async () => {
      const panel = page.locator('.activity details').filter({ has: page.getByText(caption, { exact: true }) })
      const toggle = panel.locator('summary')
      await toggle.press('Enter')
      const samples = panel.locator('.sample')
      await samples.nth(1).waitFor()
      const columns = await page.locator('table.comparison thead .key').allTextContents()
      assert.deepEqual(await samples.locator('h3 .key').allTextContents(), columns)
      const pilots = await samples.all()
      assert.equal(pilots.length, 2)
      const readings = {}
      for (const [i, pilot] of pilots.entries()) {
        const row = pilot.locator('.readings')
        assert.equal(await row.getAttribute('aria-label'), fr ? 'Propulseurs et santé' : 'Jets and health')
        const heading = await pilot.locator('h3').textContent()
        const fields = await row.evaluate(namedFields)
        assert.deepEqual(await row.evaluate(crossOf), { across: ['left', 'up', 'right'], down: ['up', 'left', 'down'], overlap: false }, 'The jets on Record form no cross')
        const hp = checkReadings(fields, fr, ms, frames[i])
        assert.equal(frames[i].memory.length, memoryCells)
        const units = await pilot.locator('.units dd').allInnerTexts()
        assert.deepEqual(units.map(text => text.trim()), frames[i].memory.map(signed.format),
          columns[i] + ' memory at worker frame ' + frames[i].t)
        if (ms === duration) {
          assert.notEqual(heading, byTime[0][columns[i]].heading, 'Replay sample time did not advance')
          if (tape.outcomes[i].ms <= duration) assert.equal(hp, results[i], columns[i] + ' final HP differs from result card')
        }
        readings[columns[i]] = { heading, ...fields }
      }
      if (ms > 0 && ms < duration && pinnedAt === undefined) await shot(panel, run, 'replay-readings')
      await toggle.press('Enter')
      return readings
    })
    assert.equal(await timeline(page).inputValue(), String(ms), 'Record changed the replay position')
  }
  return byTime
}

async function replayRate(page, run, duration) {
  const labels = meterLabels(run.fr)
  await openPanel(page, 'results')
  const panel = page.getByTestId('training-performance')
  const toggle = button(panel, labels.details)
  await toggle.press('Enter')
  const fps = panel.locator('.details dl > div')
    .filter({ has: page.getByText(labels.fps, { exact: true }) }).locator('dd')
  assert.equal(await fps.innerText(), labels.waiting)
  await playbackSpeed(page, '0.25')
  await deck(page)
  await button(page, run.fr ? 'Revoir le vol' : 'Replay flight').press('Enter')
  await openPanel(page, 'results')
  await page.waitForFunction(end => {
    const t = document.querySelector('.timeline input').valueAsNumber
    return t > 0 && t < end
  }, duration)
  // Allow two 500 ms sampling windows at quarter speed before requiring a rate.
  if (duration * 4 >= 1000) {
    await fps.filter({ hasText: /\d/ }).waitFor()
    run.playbackFps = await fps.innerText()
    positiveRate(run.playbackFps, run.fr)
  }
  await toggle.press('Enter')
}

async function compare(page, run) {
  const { fr } = run
  const slider = timeline(page)
  assert.deepEqual(await selectedBot(page), run.customBot)
  run.randomStart = await trainingEvidence(page, fr, 32, { inherited: true, run })
  if (fr) await phonePlayback(page, run)
  const current = await (fr ? inspectReplay : openReplay)(page, run, { inherited: true })
  assert.equal(current.recorded, 3)
  const results = page.getByTestId('results')
  run.results = current.comparison
  run.champions = current.champions
  run.titles = current.titles
  const duration = Number(await slider.getAttribute('max'))
  assert(duration > 100)
  if (fr) assert.equal(await slider.inputValue(), '0')
  await seek(page, 0)
  await playFromTimeline(page, run)
  await page.waitForFunction(() => document.querySelector('.timeline input')?.valueAsNumber > 0)
  await slider.press('End')
  await slider.press('Home')
  assert.equal(await slider.inputValue(), '0')
  await shorterDraft(page, current.tape, 4)
  run.randomReplay = current.tape
  await scrollReplay(page, run, 'inherited', current.tape)
  await slider.press('Home')
  await slider.press('ArrowRight')
  assert.equal(await slider.inputValue(), '100')
  const first = await scene(page, run, 'compare-start')
  await seek(page, Math.round(duration * 0.55))
  const later = await scene(page, run, 'compare-middle')
  assert.notEqual(first, later, 'Comparison scene did not move')
  // A switch beside the timeline, or a tick in the flight options.
  const toggle = async (name, on) => {
    await flightOptions(page)
    const control = fr ? page.getByRole('checkbox', { name, exact: true }) : button(page, name)
    if (fr) await control.tap()
    else await control.click()
    assert.equal(fr ? await control.isChecked() : await control.getAttribute('aria-pressed') === 'true', on)
    await deck(page)
  }
  const trails = fr ? 'Tracés' : 'Trails'
  await toggle(trails, false)
  assert.notEqual(await scene(page, run, 'compare-no-trails'), later, 'Trails had no visible effect')
  await toggle(trails, true)
  await toggle(fr ? 'Capteurs' : 'Sensors', true)
  assert.notEqual(await scene(page, run, 'compare-sensors'), later, 'Sensors had no visible effect')
  await shot(page, run, 'comparison')
  await phoneMarks(page, run)
  assert(!run.fr || run.mark, 'No flight had a mark to tap')
  await oneScreen(page, run, 'comparison')
  await openPanel(page, 'results')
  await shot(results, run, 'results')
  await forcedResults(page, run)
  await deck(page)
  await slider.press('End')
  assert.equal(Number(await slider.inputValue()), duration)
  run.readings = await replayReadings(page, run, current.tape)
  await replayRate(page, run, duration)
  await openPanel(page, 'results')
  assert.equal(await results.innerText(), run.results)
  await showGroup(page, run)
  await graphicsOff(page, run)
}

async function trainingPage(page) {
  const back = page.getByTestId('back-to-training')
  if (await back.isVisible()) await back.press('Enter')
  else if (await compact(page)) {
    await deck(page)
    await page.locator('.masthead .brand').press('Enter')
  } else await page.locator('.masthead nav a:is([href="#/"], [href^="#/?panel="])').press('Enter')
  await action(page).waitFor()
}

async function brainPage(page, run, name) {
  const link = page.locator('.masthead nav a[href="#/workshop"]')
  assert((await link.innerText()).includes(name))
  await deck(page)
  // Beside the cave a phone has a door to the Brain. Everywhere else Pip's name leads to the Workshop, one tab away.
  const door = page.locator('#open-brain')
  if (await door.count()) await door.tap()
  else {
    if (run.fr) await link.tap()
    else await link.press('Enter')
    await page.locator('.hub nav a[href="#/bot"]').press('Enter')
  }
  await page.getByTestId('network-status').waitFor({ state: 'attached' })
  assert.equal(await page.locator('.hub h1').innerText(), name)
  assert.deepEqual(await page.locator('.hub nav a').allTextContents(), run.fr
    ? ['Cerveau', 'Bilan', 'Atelier'] : ['Brain', 'Record', 'Workshop'])
}

async function editors(page, run) {
  const selected = await selectedBot(page)
  const job = run.jobs.at(-1)
  await brainPage(page, run, selected.name)
  await inspectBrain(page, run, selected, job)
  await page.locator('.hub nav a[href="#/workshop"]').press('Enter')
  await workshopLayout(page, run, shot)
  // Display settings must name what draws Pip here, not the cave that just closed.
  const menu = await graphicsMenu(page, run)
  run.workshopGraphics = await menu.read(false)
  await menu.close()
  await forcedLock(page, run)
  await lockedBody(page, run, selected, shot)
  await page.locator('input[name=name]').fill('Nova')
  const paint = run.fr ? 'cherry' : 'lagoon'
  const scarf = run.fr ? 'bubble' : 'sky'
  await page.locator(`input[name=palette][value=${paint}]`).check()
  await page.locator(`input[name=scarf][value=${scarf}]`).check()
  const save = page.locator('[data-action=save-look]')
  if (page.viewportSize().width >= 960) {
    const [bar, button] = await Promise.all([page.getByTestId('back-to-training').boundingBox(), save.boundingBox()])
    assert(bar.x + bar.width <= button.x, 'Back to training can cover the button that applies a look')
  }
  await stillAfterSave(page, run, save)
  assert.equal(await page.getByTestId('preview-name').innerText(), 'Nova')
  // Saving a look doesn't dress the bot. The page says so and brings the button that does on screen.
  await page.locator('.dw-feedback').filter({ hasText: selected.name + (run.fr ? ' ne le porte pas encore.' : ' isn’t wearing it yet.') }).waitFor()
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-testid=wear-look]')
    const { left, top, width, height } = button.getBoundingClientRect()
    return [2, height - 2].every(y => button.contains(document.elementFromPoint(left + width / 2, top + y)))
  })
  await shot(page, run, 'workshop-saved')
  if (await compact(page)) {
    await page.locator('#open-menu').tap()
    await settled(page)
  }
  await page.locator('nav a[href="#/profile"], .sheet a[href="#/profile"]').press('Enter')
  await page.getByRole('heading', { name: 'Nova', exact: true }).waitFor()
  await page.locator('input[name=alias]').fill('Orion')
  await page.locator('[data-action=save-profile]').click()
  await page.getByRole('heading', { name: 'Orion', exact: true }).waitFor()
  await trainingPage(page)
  assert.equal((await history(page)).length, 3)
  await openPanel(page, 'bot')
  await bot(page, 'look').click()
  await saved(page)
  assert.deepEqual(await selectedBot(page), selected)
  const palette = run.fr ? 'Cerise' : 'Lagoon'
  const art = bot(page, 'current').getByRole('img', { name: selected.name + ', ' + palette + ',' })
  assert(await art.locator('svg').isVisible())
  assert((await art.getAttribute('aria-label')).includes(run.fr ? 'écharpe bulle' : 'sky scarf'))
  const { handle } = await captureBot(page, selected.id)
  try {
    assert.deepEqual(await handle.evaluate(({ meta }) => [meta.look.palette, meta.look.scarf]), [paint, scarf])
  } finally {
    await handle.dispose()
  }
  // The dock beside a large cave shows the same portrait.
  if (!run.fr) assert.equal(await art.getAttribute('aria-label'), await bot(page, 'portrait').getAttribute('aria-label'))
  await flightOptions(page)
  const compare = page.getByTestId('compare')
  await compare.click()
  assert.equal(await compare.getAttribute('aria-pressed'), 'true')
  await openPanel(page, 'results')
  assert.equal(await page.getByTestId('results').innerText(), run.results)
  run.look = await recordingDescription(page, run.fr, run.randomReplay.seed, run.titles)
}

async function invitation(page, run) {
  const { fr } = run
  const checkOffer = text => {
    assert.match(text, fr ? /comptes ne sont pas encore ouverts/i : /accounts aren’t open yet/i)
    assert.match(text, fr ? /compte gratuit/i : /free account/i)
    assert.doesNotMatch(text, /reward|récompense|(?:several|plusieurs|more|five|cinq|5) bots|open it on|le retrouver sur/i)
  }
  const line = page.getByTestId('account-line')
  for (const [view, place] of [['bot', 'bots'], ['results', 'results']]) {
    await openPanel(page, view)
    const invite = page.getByTestId('account-invite').and(page.locator('[data-place=' + place + ']'))
    assert(await invite.isVisible())
    const text = await invite.innerText()
    checkOffer(text)
    assert.match(text, fr ? /À venir · Sauvegardes privées sur plusieurs appareils/i : /Planned · Private saves across devices/i)
    assert.match(text, fr ? /À venir · Défis mensuels avec une adresse e-mail vérifiée/i : /Planned · Monthly challenges with a verified email/i)
    assert.equal(await invite.locator('a[href="#/profile"]').count(), 1)
    assert.equal(await invite.locator('input, form, a:not([href="#/profile"])').count(), 0)
  }
  await openPanel(page, 'bot')
  if (await compact(page)) {
    // The calm screen leaves this to the two sheets. Their link closes the sheet on the way.
    assert.equal(await line.count(), 0)
    await page.locator('[data-testid=account-invite][data-place=bots] a[href="#/profile"]').tap()
    await page.locator('.sheet:visible').waitFor({ state: 'detached' })
  } else {
    assert(await line.isVisible())
    checkOffer(await line.innerText())
    assert.equal(await line.locator('input, form, a:not([href="#/profile"])').count(), 0)
    await line.locator('a[href="#/profile"]').press('Enter')
  }
  const benefits = page.getByTestId('account-benefits')
  await benefits.waitFor()
  assert.equal(await benefits.locator('form, input, a[href^="http"], a[href^="mailto:"]').count(), 0)
  assert.equal(await page.locator('input[type=email], input[type=password], a[href^="mailto:"]').count(), 0)
  run.invitation = await benefits.innerText()
  checkOffer(run.invitation)
  assert.equal(await benefits.locator('article h3').filter({ hasText: fr ? /Prévu/ : /Planned/ }).count(), 2)
  assert.match(run.invitation, fr ? /sauvegardes restent dans ce navigateur/i : /saves stay in this browser/i)
  assert.match(run.invitation, fr ? /jeu reste gratuit/i : /game stays free/i)
  assert.match(run.invitation, fr ? /sauvegardes privées sur plusieurs appareils/i : /private saves across devices/i)
  assert.match(run.invitation, fr ? /e-mail à vérifier/i : /verified email/i)
  assert.match(run.invitation, fr ? /défi chaque mois/i : /challenge every month/i)
  await shot(benefits, run, 'account-benefits')
}

// Measure the drawn outline against the text before and after the focused summary.
// Other summaries count by their words, since the outline may cross their empty padding.
async function creditsFocus(page, run, state, summary, expected) {
  const focused = summary.and(page.locator(':focus-visible'))
  assert(await focused.isVisible(), 'Missing keyboard focus: ' + state)
  const ring = await focused.evaluate(async el => {
    // Opening an entry can request another font. Paint it, then wait for the font.
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
    await frame()
    await frame()
    await document.fonts.ready
    await frame()
    const style = getComputedStyle(el)
    const outline = style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineWidth)
    const reach = outline + parseFloat(style.outlineOffset)
    const box = el.getBoundingClientRect()
    const texts = [...el.closest('footer').querySelectorAll('summary, h2, p, pre')].filter(node => node.checkVisibility())
    const at = texts.indexOf(el)
    const near = [texts[at - 1], texts[at + 1]].filter(Boolean).map(node => {
      const words = document.createRange()
      words.selectNodeContents(node)
      const { top, bottom, width, height } = (node.matches('summary') ? words : node).getBoundingClientRect()
      return { tag: node.localName, width, height, clear: Math.max(box.top - reach - bottom, top - box.bottom - reach) }
    })
    return {
      focused: el.matches(':focus-visible') && el.checkVisibility(), outline, reach, near,
      left: box.left - reach, right: box.right + reach,
      width: document.documentElement.clientWidth, pageWidth: document.documentElement.scrollWidth,
    }
  })
  run.creditsFocus.push({ state, ...ring })
  assert(ring.focused && ring.outline > 0, 'Missing focus outline: ' + state)
  assert.equal(ring.width, 320)
  assert.deepEqual(ring.near.map(text => text.tag), expected, 'Unexpected text beside the focus: ' + state)
  assert(ring.near.every(text => text.width > 0 && text.height > 0), 'Empty text beside the focus: ' + state)
}

// The flight fills Training, which has no footer. Display settings leads from there to the open credits.
async function creditsLink(page, run) {
  const title = run.fr ? 'Crédits et licences' : 'Credits and licenses'
  const footer = page.getByTestId('notices')
  await trainingPage(page)
  assert.equal(await footer.count(), 0)
  const toggle = footer.getByText(title, { exact: true })
  const first = footer.locator('section summary').first()
  // The second time the address stays the same, so nothing but the link itself can open the credits.
  for (const from of ['Training', 'the credits']) {
    const menu = await graphicsMenu(page, run)
    const link = menu.panel.getByRole('link', { name: title, exact: true })
    if (run.fr) await link.tap()
    else await link.press('Enter')
    await toggle.and(page.locator(':focus')).waitFor()
    await menu.panel.waitFor({ state: 'hidden' })
    assert(await toggle.and(page.locator(':focus')).isVisible(), 'Closing the settings took the focus from the credits, coming from ' + from)
    assert(await first.isVisible(), 'The link left the credits closed, coming from ' + from)
    const { y, height } = await toggle.boundingBox()
    assert(y >= 0 && y + height <= page.viewportSize().height, 'The credits opened off the screen, coming from ' + from)
    await toggle.press('Enter')
    assert(await first.isHidden())
  }
}

async function credits(page, run) {
  const viewport = page.viewportSize()
  const footer = page.getByTestId('notices')
  const title = run.fr ? 'Crédits et licences' : 'Credits and licenses'
  const toggle = footer.getByText(title, { exact: true })
  const first = footer.locator('section summary').first()
  const second = footer.locator('section summary').nth(1)
  const text = footer.locator('pre').first()
  run.creditsFocus = []
  try {
    await resize(page, { width: 320, height: viewport.height })
    await largeText(page, run.fr, true)
    assert(await first.isHidden())
    await toggle.press('Enter')
    assert.deepEqual(await footer.locator('h2').allTextContents(), run.fr
      ? ['Interface et graphismes', 'Moteur de vol', 'Polices']
      : ['Interface and graphics', 'Flight engine', 'Fonts'])
    await creditsFocus(page, run, 'credits open', toggle, ['p'])
    await page.keyboard.press('Tab')
    await creditsFocus(page, run, 'first entry closed', first, ['h2', 'summary'])
    await page.keyboard.press('Space')
    assert(await text.isVisible())
    await creditsFocus(page, run, 'first entry open', first, ['h2', 'pre'])
    assert.equal(await text.getAttribute('lang'), 'en')
    run.notices = await text.evaluate(el => ({
      width: innerWidth, pageWidth: document.documentElement.scrollWidth,
      overflow: el.scrollWidth - el.clientWidth, characters: el.innerText.trim().length,
    }))
    assert(run.notices.characters > 0 && run.notices.overflow <= 1)
    assert(run.notices.pageWidth <= run.notices.width)
    await first.press('Space')
    assert(await text.isHidden())
    await page.keyboard.press('Tab')
    await creditsFocus(page, run, 'second entry closed', second, ['summary', 'summary'])
    await toggle.press('Enter')
    assert(await first.isHidden())
    // Allow half a pixel for rounding. Report every bad state together.
    const bad = run.creditsFocus.filter(ring => ring.near.some(text => text.clear < -0.5) ||
      ring.left < -0.5 || ring.right > ring.width + 0.5 || ring.pageWidth > ring.width)
    assert(!bad.length, 'Credits focus outline touched text or left the page: ' + JSON.stringify(bad))
  } finally {
    // Record a failed reset without replacing the error that led here.
    if (await page.locator('html[data-large]').count()) {
      await largeText(page, run.fr, false).catch(error => report.errors.push(run.id + ' ' + error.stack))
    }
    await resize(page, viewport)
  }
}

async function history(page) {
  if (await generation(page) === 0) {
    await openPanel(page, 'results')
    assert(await page.locator('.results-panel .empty').isVisible())
    assert.equal(await page.locator('.results-panel :is(a.more, .versus, .chart)').count(), 0)
    return []
  }
  return record(page, () => rows(page).evaluateAll(list => list.map(row => [...row.cells].map(cell => cell.textContent))))
}

// Compare only what a player can inspect. Wait for the transaction to commit
// before switching identities or reloading, even when the worker is done.
async function checkpoint(page, fr = false) {
  await saved(page)
  const { id, name } = await selectedBot(page)
  const total = Number(await bot(page, 'total').locator('b').textContent())
  const scores = await history(page)
  const inherited = total - scores.length
  const origin = (await bot(page, 'origin').innerText()).trim()
  const trainingSeed = savedSeed(origin, fr)
  const label = inherited ? (fr ? 'Acquis au départ · ' : 'Generations inherited · ') + inherited
    : fr ? 'Premier niveau' : 'First level'
  assert.equal(origin, label + ' · ' + trainingLabel(fr, trainingSeed))
  return {
    id, name, total, inherited, trainingSeed, scores,
    style: await course(page), screens: await selectedLength(page), planSeed: await planSeed(page),
    pilots: Number(await population(page).inputValue()), rounds: Number(await generations(page).inputValue()),
    visible: Number(await shown(page)),
  }
}

async function finalOutcomes(page, run) {
  const replay = await openReplay(page, run, { inherited: true })
  // The replay is already playing. Leave out the section it has reached, or two tabs would differ by chance.
  return { scores: await history(page), ...replay, description: replay.description.replace(/ Screen \d\/\d\.$/, '') }
}

// The recordings of the last generation: its champion, then the winner of the final exam if she is another pilot.
const lastRecordings = (page, generation) => page.evaluate(generation =>
  window.journeyRoute.comparisons.filter(record => record.generation === generation), generation)

async function loadedBot(page, expected) {
  assert.deepEqual(await checkpoint(page), expected)
  await replacementNotice(page, false, expected.scores.length === expected.rounds)
  await checkLength(page, expected.total, expected.screens)
  // Saved scores survive a reload or selection. Replay tapes are session-only.
  assert(await page.getByTestId('compare').isDisabled())
  assert.equal(await page.getByTestId('training-performance').count(), 0)
  // The result of the final exam comes from the save. An unfinished level has none.
  if (expected.scores.length === expected.rounds) await examRecord(page)
  else assert.equal(await page.getByTestId('exam-record').count(), 0)
  await record(page, async () => {
    assert.equal(await page.locator('table.comparison').count(), 0)
    assert.equal(await page.locator('.activity .readings').count(), 0)
    await inspectTraining(page, false, expected.pilots, { inherited: expected.inherited > 0 })
  })
}

async function conflictWarning(page) {
  await page.getByRole('heading', { name: 'Changed in another tab' }).waitFor()
  assert.match(await page.getByTestId('dock').innerText(), /unsaved progress will be lost/)
  await openPanel(page, 'bot')
  const warning = bot(page, 'status').and(page.getByRole('alert'))
  assert.equal(await warning.getAttribute('data-state'), 'tab')
  assert.match(await warning.innerText(), /Another tab changed or erased this bot.*unsaved progress will be lost/)
  assert(await page.getByTestId('guest-reload').isVisible())
  assert.equal(await page.getByTestId('guest-retry').count(), 0)
  assert(await page.getByTestId('start-over-panel').isDisabled())
  assert.equal(await bot(page, 'retry-save').count(), 0, 'Conflicts cannot overwrite another tab')
  assert.equal(await action(page).count(), 0)
}

async function recover(page, run, first) {
  // Keep the original worker alive as a control. A fresh tab in this same
  // profile must restore the committed boundary without any in-memory state.
  const pilots = 64, rounds = 8
  await openPanel(page, 'plan')
  await radio(page, 'Gentle turns').check()
  await chooseLength(page, 3)
  await page.locator('.setup input[value=cards]').check()
  await giveCard(page, 'aim')
  const editor = await elapsedEditor(page, run)
  await editor.apply('-0.5')
  await editor.close()
  await show(page, 0)
  // The stale guest worker must stop on its first conflict. Pause just
  // before the final generation so it can still produce its own final tape.
  await page.locator('.pace-control select').selectOption('eco')
  const { job } = await start(page, run, pilots, rounds, { screens: 3 })
  await pause(page, run, false, rounds - 1)
  await graphicsOff(page, run)
  const partial = await checkpoint(page)
  run.partial = partial
  assert.equal(partial.id, first.id)
  assert.equal(partial.name, first.name)
  assert.equal(partial.inherited, first.total)
  assert.equal(partial.scores.length, rounds - 1)
  assert.equal(partial.style, 'gentle')
  assert.equal(partial.screens, 3)

  const restored = await page.context().newPage()
  try {
    await restored.goto(url)
    await loadedBot(restored, partial)
    await restored.reload()
    await loadedBot(restored, partial)
    await openPanel(restored, 'bot')
    await bot(restored, 'resume').waitFor()
    await shot(bot(restored, 'memory'), run, 'interrupted')

    // Recovery must discard the draft budget and course but keep visibility.
    await openPanel(restored, 'plan')
    assert(await restored.locator('.setup input[value=manual]').isChecked())
    assert.equal(job.plan.extras, undefined)
    assert.equal(job.plan.weights.checkpoint, 1)
    assert.equal(await restored.locator('.setup #plan-cards').isVisible(), false)
    await fullyRandom(restored, false).check()
    await chooseLength(restored, 2)
    await setBudget(restored, 16, 1)
    const savedRewards = await elapsedEditor(restored, run)
    await savedRewards.record('Reload', -0.5)
    await savedRewards.restore()
    await savedRewards.close()
    await show(restored, 1)
    const resumed = await finishTrial(restored, run, pilots, rounds, { resume: true, screens: job.plan.route.screens })
    assert.deepEqual(resumed.plan, job.plan, 'Recovery used the draft instead of the interrupted route')
    checkElapsedReward(resumed, -0.5)
    checkRewardFields(run)
    run.resumed = await checkpoint(restored)
    await checkLength(restored, first.total + rounds, 3, true)
    const { scores: priorScores, ...plan } = partial
    const { scores, ...restoredPlan } = run.resumed
    assert.deepEqual(restoredPlan, { ...plan, visible: 1, total: first.total + rounds })
    assert.deepEqual(scores.slice(0, priorScores.length), priorScores)
    assert.equal(await bot(restored, 'resume').count(), 0)
    run.recoveredOutcomes = await finalOutcomes(restored, run)
    run.recoveredRecordings = await lastRecordings(restored, rounds)
    assert([1, 2].includes(run.recoveredRecordings.length))
    await timeline(restored).press('End')
    const completed = rounds - priorScores.length
    run.resumedDetails = await runDetails(restored, run, {
      pilots: completed * pilots, completed, workers: 0, group: '1 / 1',
    })
  } catch (error) {
    // The scenario-level failure capture sees only the paused control tab.
    if (!restored.isClosed()) await shot(restored, run, 'recovery-failed').catch(e => report.errors.push(e.message))
    throw error
  } finally {
    await restored.close()
  }

  // This now-stale tab must finish without overwriting the recovered save. Its level must still wait here. Its worker may
  // be gone: one that was flying the last pilots at the pause has sent their results, which the tab holds, and closed.
  await page.bringToFront()
  assert.equal(await page.getByTestId('dock').getAttribute('data-phase'), 'paused')
  assert.equal(await generation(page), rounds - 1)
  await settled(page)
  await action(page).press('Enter')
  await finished(page, run, job, true)
  await graphicsOff(page, run)
  run.controlOutcomes = await finalOutcomes(page, run)
  // This tab can't save the last generation, so it stops before the final exam. Up to there both tabs must agree in full.
  const [champion, ...examined] = run.recoveredRecordings
  assert.deepEqual(await lastRecordings(page, rounds), [champion])
  assert.deepEqual(run.controlOutcomes.scores, run.recoveredOutcomes.scores)
  // The recovered tab shows another pilot only if she won the exam.
  if (!examined.length) assert.deepEqual(run.controlOutcomes, run.recoveredOutcomes)
  // Only discard the stale test copy after comparing it with the saved one.
  const leave = dialog => {
    if (dialog.type() === 'beforeunload') return dialog.accept()
    report.errors.push('Unexpected dialog on stale tab: ' + dialog.type())
    return dialog.dismiss()
  }
  page.once('dialog', leave)
  try { await page.reload() } finally { page.off('dialog', leave) }
  await loadedBot(page, run.resumed)
  assert.equal(await bot(page, 'resume').count(), 0)
}

async function longerCourses(page, run) {
  // The recovered bot now has 13 completed generations. Reach the next two
  // thresholds with the minimum population and keep the other bot untouched.
  for (const [screens, rounds, total] of [[4, 2, 15], [5, 5, 20]]) {
    await chooseLength(page, screens)
    await finishTrial(page, run, 16, rounds, { screens })
    await checkLength(page, total, screens, true)
  }
  await radio(page, 'Custom').check()
  await chooseLength(page, 6)
  const picks = [1, 3, 2, 4, 0, 2]
  const edits = [
    { shape: 'rise', difficulty: 'hard', hazard: 'ice' },
    { shape: 'random', difficulty: 'random', hazard: 'random' },
    { shape: 'straight', difficulty: 'medium', hazard: 'none' },
  ]
  run.longCustom = await customChoices(page, picks, edits)
  await shot(page.locator('.planner'), run, 'six-sections')
  const job = await finishTrial(page, run, 16, 1, { screens: 6 })
  checkChoices(job.plan, run.longCustom)
  run.longest = await checkpoint(page)
  assert.equal(run.longest.total, 21)
  assert.equal(run.longest.screens, 6)
  await checkLength(page, run.longest.total, 6)
  const replay = await openReplay(page, run, { inherited: true })
  assert.equal(replay.tape.latest.checkpoints.length, 5)
  await shorterDraft(page, replay.tape, 6)
  await scrollReplay(page, run, 'six', replay.tape)
  await page.reload()
  await loadedBot(page, run.longest)
  await openPanel(page, 'plan')
  assert.deepEqual(await customChoices(page, picks, edits, true), run.longCustom)
}

async function retryList(page, run, first) {
  const reader = await page.context().newPage()
  try {
    await reader.addInitScript(failBotOperation, 'readonly')
    await reader.goto(url)
    const retry = reader.getByTestId('guest-retry')
    await retry.waitFor()
    run.listFault = await reader.evaluate(() => window.journeyStorageFault)
    assert.equal(run.listFault.error, 'InvalidStateError')
    assert(await retry.isEnabled() && await reader.getByTestId('dock-retry').isVisible())
    assert.equal(await action(reader).count(), 0, 'Unknown guest slot permitted training')
    assert.equal(running(reader).length, 0)
    await retry.press('Enter')
    await saved(reader)
    assert.equal(await retry.count(), 0)
    // The failed fifth-generation write must have left generation four intact.
    await loadedBot(reader, first)
  } catch (error) {
    await shot(reader, run, 'list-failed').catch(e => report.errors.push(e.message))
    throw error
  } finally {
    await reader.close()
    await page.bringToFront()
  }
}

async function retryCheckpoint(page, run, first) {
  await page.evaluate(failBotOperation, 'full')
  const { job } = await start(page, run, 16, 1)
  await finished(page, run, job)
  // The level saves before its final exam and after it. Neither save finds room, so the warning has to stay.
  await page.waitForFunction(() => window.journeyStorageFault?.refused.includes('after the exam'))
  const notice = page.getByTestId('save-notice')
  await notice.and(page.locator('[data-reason=quota]')).waitFor()
  assert.match(await notice.getByRole('alert').innerText(), /Storage full.*close or reload.*lose it/)
  await button(notice, 'Open Bot').press('Enter')
  await notice.waitFor({ state: 'hidden' })
  await bot(page, 'status').and(page.locator(':focus')).waitFor()
  const retry = bot(page, 'retry-save').and(button(page, 'Retry save'))
  await retry.waitFor()
  run.saveFault = await page.evaluate(() => window.journeyStorageFault)
  assert.equal(run.saveFault.error, 'QuotaExceededError')
  assert.deepEqual([...new Set(run.saveFault.refused)], ['before the exam', 'after the exam'])
  assert(await retry.isEnabled() && await bot(page, 'unsaved').isVisible())
  assert.equal(await bot(page, 'unsaved').getAttribute('role'), 'alert')
  assert.equal(await bot(page, 'status').getAttribute('data-state'), 'tab')
  assert.match(await bot(page, 'status').innerText(), /Storage full/)
  assert.equal((await selectedBot(page)).id, first.id)
  const scores = await history(page)
  await openPanel(page, 'bot')
  await shot(bot(page, 'memory'), run, 'unsaved')
  await retryList(page, run, first)
  await page.evaluate(() => { window.journeyRoom = true })
  await retry.press('Enter')
  const restored = await checkpoint(page)
  assert.equal(await retry.count(), 0)
  assert.equal(await bot(page, 'unsaved').count(), 0)
  assert.equal(await notice.count(), 0)
  assert.equal(restored.trainingSeed, job.trainingSeed)
  assert.deepEqual(restored.scores, scores)
  assert(await page.getByTestId('compare').isEnabled(), 'Retry dropped the replay')
  return restored
}

// A stale, still-running worker must actually stop on conflict. Releasing
// its identity in another tab cannot let it recreate that bot or replace B.
async function releaseWhileTraining(page, run, first, second, archive) {
  const stale = await page.context().newPage()
  try {
    await stale.goto(url)
    await saved(stale)
    await openPanel(stale, 'plan')
    await radio(stale, 'First flight').check()
    await chooseLength(stale, 2)
    await show(stale, 0)
    await stale.locator('.pace-control select').selectOption('eco')
    const { worker, job } = await start(stale, run, 64, 8)
    await completedGenerations(stale, 1)
    await pause(stale, run)
    await saved(stale)
    const before = await generation(stale)
    assert(before > 0 && before + 1 < job.rounds)
    await page.bringToFront()
    await page.reload()
    await saved(page)
    assert.equal((await selectedBot(page)).id, first.id)
    await release(page, run, first)
    assert(run.releases.at(-1).levels > 0)
    await page.reload()
    await bot(page, 'name').waitFor({ state: 'attached' })
    assert.equal(await bot(page, 'current').count(), 0, 'Recovered an inactive bot without asking')
    await chooseLegacy(page, [second], second)
    await loadedBot(page, second)

    await stale.bringToFront()
    assert(stale.workers().includes(worker))
    await Promise.all([worker.waitForEvent('close'), action(stale).press('Enter')])
    await conflictWarning(stale)
    const after = await generation(stale)
    assert.equal(after, before + 1, 'Stale worker continued after its first rejected save')
    assert.equal(await fingerprint(page, first.id), null)
    assert.deepEqual(await fingerprint(page, second.id), archive)
    run.conflict = { before, after, released: first.id, retained: second.id }
  } finally {
    await stale.close()
    await page.bringToFront()
  }
}

// Without a name nothing can start. The dock says so and opens the field, even from another panel.
async function fixName(page, run) {
  const field = bot(page, 'name')
  await field.fill(' ')
  await openPanel(page, 'plan')
  assert(await action(page).isDisabled(), 'A bot without a name can train')
  const title = await page.getByTestId('dock').locator('h1').innerText()
  assert(!title.includes('Pip'), 'The dock names a bot that has no name')
  const fix = page.getByTestId('fix-name').and(button(page, run.fr ? 'Corriger le nom du bot' : 'Fix the bot’s name'))
  await deck(page)
  if (run.fr) await fix.tap()
  else await fix.press('Enter')
  await field.and(page.locator(':focus')).waitFor()
  assert.equal(await field.getAttribute('aria-invalid'), 'true')
}

async function savedBots(page, run) {
  assert.equal(await bot(page, 'name').inputValue(), 'Pip')
  await radio(page, 'First flight').check()
  const starter = await finishTrial(page, run, 16, 4)
  const pip = await checkpoint(page)
  assert.equal(await page.getByTestId('preview-body').count(), 0)
  assert.equal(pip.name, 'Pip')
  assert.equal(pip.total, 4)
  assert.equal(pip.style, 'starter')
  await startup(page, run, 'starter')
  run.starter = await trainingEvidence(page, false, pip.pilots)
  await openPanel(page, 'bot')
  await bot(page, 'rename').click()
  await bot(page, 'name').fill('Aurora')
  await bot(page, 'apply').click()
  const first = { ...pip, name: 'Aurora' }
  run.first = first
  assert.deepEqual(await checkpoint(page), first)
  await brainPage(page, run, first.name)
  await inspectBrain(page, run, first, starter)
  await trainingPage(page)

  const original = await fingerprint(page, first.id)
  await legacyLibrary(page)
  await page.reload()
  await loadedBot(page, first)
  assert.deepEqual(await fingerprint(page, first.id), original, 'Single legacy save was rewritten')

  const { handle } = await captureBot(page, first.id)
  let breeze
  try {
    await release(page, run, first, 'brain')
    await bot(page, 'name').fill('Mistral')
    await closePanel(page)
    await page.getByTestId('preview-body').press('Enter')
    await page.getByTestId('body-racer').press('Enter')
    await trainingPage(page)
    assert.equal((await history(page)).length, 0)
    await openPanel(page, 'plan')
    await radio(page, 'Wide bend').check()
    breeze = await finishTrial(page, run, 16, 3)
    assert.equal(breeze.plan.chassis, 'racer')
    run.second = await checkpoint(page)
    await openPanel(page, 'bot')
    assert.equal(await page.getByTestId('choose-body').count(), 0)
    await page.getByTestId('edit-look').press('Enter')
    await lockedBody(page, run, run.second, shot, 'racer')
    await trainingPage(page)
    await legacyLibrary(page, handle)
  } finally {
    await handle.dispose()
  }
  const second = run.second
  assert.notEqual(first.id, second.id)
  assert.equal(second.name, 'Mistral')
  assert.equal(second.total, 3)
  assert.equal(second.style, 'breeze')
  run.breeze = await trainingEvidence(page, false, second.pilots)
  const archive = await fingerprint(page, second.id)
  await page.goto(url)
  await page.reload()
  await bot(page, 'chooser').waitFor()
  await shot(bot(page, 'chooser'), run, 'two-bots')
  assert.deepEqual(await fingerprint(page, first.id), original)
  assert.deepEqual(await fingerprint(page, second.id), archive)
  await chooseLegacy(page, [first, second], first)
  await loadedBot(page, first)
  await page.reload()
  await loadedBot(page, first)
  assert.deepEqual(await fingerprint(page, first.id), original)
  assert.deepEqual(await fingerprint(page, second.id), archive)
  await leaveWorkshop(page, run, first)
  const unlocked = await retryCheckpoint(page, run, first)
  assert.equal(unlocked.id, first.id)
  assert.equal(unlocked.total, 5)
  await checkLength(page, unlocked.total, 2, true)
  await openPanel(page, 'bot')
  await shot(bot(page, 'memory'), run, 'unlocked')
  await page.reload()
  await loadedBot(page, unlocked)
  await recover(page, run, unlocked)
  await longerCourses(page, run)
  assert.deepEqual(await fingerprint(page, second.id), archive, 'Training changed an inactive legacy bot')
  await releaseWhileTraining(page, run, first, second, archive)
  await page.reload()
  await loadedBot(page, second)
  await brainPage(page, run, second.name)
  await inspectBrain(page, run, second, breeze, true)
  await trainingPage(page)
  await smallerMemory(page, run, second)
}

// A bot with a smaller memory can't fly any more. The player gets a fresh one with the same
// name, look and plan, however often they reload, and the old save stays as it was.
async function smallerMemory(page, run, old) {
  await olderFormat(page, old.id)
  const kept = await fingerprint(page, old.id)
  const note = page.getByTestId('bot-reset')
  for (const visit of ['first', 'reload']) {
    await page.reload()
    await note.waitFor()
    assert.equal(await note.innerText(),
      old.name + ' flies without gravity now and is more fragile, so her training starts from zero. Her name and look are the same. The old bot stays on this device, unchanged.', visit)
    assert.equal(await page.getByRole('alert').count(), 0, 'An old bot reads like an error')
    assert.equal(running(page).length, 0)
    await openPanel(page, 'bot')
    assert.equal(await bot(page, 'memory').getAttribute('data-slot'), 'empty')
    assert.equal(await bot(page, 'current').or(bot(page, 'chooser')).count(), 0)
    assert.equal(await bot(page, 'name').inputValue(), old.name)
    assert.equal(await bot(page, 'total').locator('b').textContent(), '0')
    assert.equal(await page.getByTestId('bots-archived').innerText(),
      'One older bot stays on this device, unchanged. Bots that learned to fly with gravity can’t fly any more.')
    assert.deepEqual(await history(page), [])
    assert(await action(page).and(button(page, 'Start training')).isEnabled())
    assert.equal(await course(page), old.style)
    assert.equal(await population(page).inputValue(), String(old.pilots))
    assert.deepEqual(await fingerprint(page, old.id), kept, 'Opening the game changed an old save')
  }
  await shot(page, run, 'smaller-memory')
  await fullStorage(page, run, old, kept)
  await finishTrial(page, run, 16, 1)
  assert.equal(await note.count(), 0, 'The note outlived the new save')
  const fresh = await checkpoint(page)
  assert.equal(fresh.name, old.name)
  assert.notEqual(fresh.id, old.id)
  assert.equal(fresh.total, 1)
  await page.reload()
  await loadedBot(page, fresh)
  assert.equal(await note.count(), 0)
  assert.deepEqual(await fingerprint(page, old.id), kept, 'Training changed an old save')
  run.smallerMemory = { old: old.id, fresh: fresh.id }
}

// A new bot needs a small write before it trains. Without room for it, the player hears why, can try
// again without losing the name just typed, and can still play in this tab.
async function fullStorage(page, run, old, kept) {
  const tab = await page.context().newPage()
  const local = run.fullStorage = { jobs: [], workerStarts: 0 }
  onWorker(tab, () => { local.workerStarts++ })
  try {
    await tab.addInitScript(fillBotStorage)
    await tab.goto(url)
    await tab.getByTestId('bot-reset').waitFor()
    await openPanel(tab, 'bot')
    const name = bot(tab, 'name'), play = tab.getByTestId('dock-tab-only')
    await name.fill('Brume')
    const refused = async () => {
      await settled(tab)
      await action(tab).press('Enter')
      await play.waitFor()
      const text = await tab.getByTestId('dock').innerText()
      assert.match(text, /Storage full.*No save was changed.*Free some space.*lose that bot if you close or reload this tab/s)
      assert.match(await bot(tab, 'status').innerText(), /^Storage full\. There’s no room left to save a bot/)
      assert.equal(await action(tab).count(), 0, 'Full storage permitted training')
      return text
    }
    const ready = async () => {
      await action(tab).and(tab.locator(':focus')).waitFor()
      assert.equal(await name.inputValue(), 'Brume', 'Full storage lost the name of the new bot')
      assert(await tab.getByTestId('bot-reset').isVisible())
    }
    local.offer = await refused()
    await shot(tab, run, 'storage-full')
    await tab.getByTestId('dock-retry').press('Enter')
    await ready()
    assert.equal(await refused(), local.offer)
    assert.equal(local.workerStarts, 0)
    const refusals = await tab.evaluate(() => window.journeyRefusals)
    assert.equal(refusals, 2)
    await settled(tab)
    await play.press('Enter')
    await ready()
    local.status = await bot(tab, 'status').innerText()
    assert.match(local.status, /because storage is full/)
    await show(tab, 0)
    const { job } = await start(tab, local, 16, 1)
    await finished(tab, local, job)
    await openPanel(tab, 'bot')
    const selected = await selectedBot(tab)
    assert.equal(selected.name, 'Brume')
    assert.equal(await bot(tab, 'status').getAttribute('data-state'), 'tab')
    assert.equal(await bot(tab, 'retry-save').count(), 0)
    assert.equal(local.workerStarts, 1)
    assert.equal(await tab.evaluate(() => window.journeyRefusals), refusals, 'A bot that stays in this tab reached the database')
    assert.equal(await fingerprint(page, selected.id), null)
  } catch (error) {
    await shot(tab, run, 'storage-full-failed').catch(e => report.errors.push(e.message))
    throw error
  } finally {
    await tab.close()
    await page.bringToFront()
  }
  assert.deepEqual(await fingerprint(page, old.id), kept, 'Playing without room changed an old save')
}

// Exercise the tab-only fallback without denying access to the primary
// phone page or its completed, persisted training run.
async function deniedStorage(page, run, savedBot) {
  const before = await fingerprint(page, savedBot.id)
  assert(before)
  const tab = await page.context().newPage()
  const local = run.tabOnly = { fr: true, jobs: [], workerStarts: 0 }
  onWorker(tab, () => { local.workerStarts++ })
  try {
    await tab.addInitScript(denyBotStorage)
    await tab.goto(url)
    const notice = tab.getByTestId('save-notice')
    await notice.waitFor()
    assert.equal(await notice.getAttribute('data-reason'), 'memoryOnly')
    local.warning = await notice.getByRole('alert').innerText()
    assert.match(local.warning, /ne permet pas la sauvegarde.*cet onglet uniquement.*fermez ou actualisez.*perdrez/)
    assert((await tab.evaluate(() => window.journeyDenied)) > 0)
    await button(notice, 'Ouvrir Bot').tap()
    const status = bot(tab, 'status')
    await status.and(tab.locator(':focus')).waitFor()
    assert(await notice.isVisible())
    assert.equal(await status.getAttribute('data-state'), 'tab')
    assert.equal(await bot(tab, 'current').count(), 0)
    await bot(tab, 'name').fill('Brume')
    await show(tab, 0)
    const { job } = await start(tab, local, 16, 1)
    await finished(tab, local, job)
    await openPanel(tab, 'bot')
    const selected = await selectedBot(tab)
    assert.equal(selected.name, 'Brume')
    assert.notEqual(selected.id, savedBot.id)
    assert.equal(await bot(tab, 'total').locator('b').textContent(), '1')
    assert.equal(await bot(tab, 'memory').getAttribute('data-slot'), 'occupied')
    assert.equal(await status.getAttribute('data-state'), 'tab')
    assert.equal(await bot(tab, 'retry-save').count(), 0)
    assert(await bot(tab, 'unsaved').isVisible())
    assert.equal(await tab.getByTestId('account-line').count(), 0)
    assert(await action(tab).and(button(tab, nextLabel(true))).isEnabled())
    const continued = await start(tab, local, 16, 1)
    assert.equal(continued.job.mode, 'continue')
    await finished(tab, local, continued.job)
    assert.deepEqual(await selectedBot(tab), selected)
    assert.equal(await bot(tab, 'total').locator('b').textContent(), '2')
    assert.equal(await status.getAttribute('data-state'), 'tab')
    assert.equal(local.workerStarts, 2)
    assert.equal(await notice.getByRole('alert').innerText(), local.warning)
    assert.equal(await fingerprint(page, selected.id), null)
    await shot(tab, run, 'storage-denied')
    // The menu covers that warning, so it gives the same one and the same way out.
    await deck(tab)
    await tab.locator('#open-menu').tap()
    const covering = tab.getByTestId('menu-save-notice')
    assert.equal(await covering.getByRole('alert').innerText(), local.warning)
    await shot(tab, run, 'menu-warning')
    await settled(tab)
    await button(covering, 'Ouvrir Bot').tap()
    await status.waitFor()
    // Nobody may wait for a training that has crashed under a sheet.
    for (const door of ['flight', 'menu']) {
      await start(tab, local, 16, 100)
      await tab.locator('#open-' + door).tap()
      await tab.locator('.sheet:visible').waitFor()
      await tab.evaluate(() => window.journeyTrainer.dispatchEvent(new ErrorEvent('error', { message: 'Stopped by this test', cancelable: true })))
      await tab.locator('.sheet:visible').waitFor({ state: 'hidden' })
      assert(await tab.getByRole('alert').filter({ hasText: 'Stopped by this test' }).isVisible(), 'A sheet hid a crash')
    }
  } catch (error) {
    await shot(tab, run, 'storage-denied-failed').catch(e => report.errors.push(e.message))
    throw error
  } finally {
    await tab.close()
    await page.bringToFront()
  }
  assert.deepEqual(await fingerprint(page, savedBot.id), before, 'Tab-only training changed the saved bot')
}

// Some browsers expose indexedDB and refuse to open it. SecurityError always
// means that storage is off. UnknownError can also hide a real save, so only the
// player may go on without it, and Retry must still bring it back.
async function refusedStorage(page, run, savedBot) {
  const { fr } = run
  const before = await fingerprint(page, savedBot.id)
  assert(before)
  const press = control => fr ? control.tap() : control.press('Enter')
  run.refused = []
  for (const [by, error, reason] of [['throw', 'SecurityError', 'memoryOnly'], ['event', 'UnknownError', 'tabOnly']]) {
    const tab = await page.context().newPage()
    const local = { fr, by, error, jobs: [], workerStarts: 0 }
    run.refused.push(local)
    onWorker(tab, () => { local.workerStarts++ })
    try {
      await tab.addInitScript(refuseBotOpen, { by, error })
      await tab.goto(url)
      const notice = tab.getByTestId('save-notice')
      if (by === 'event') {
        const play = tab.getByTestId('dock-tab-only')
        const retry = tab.getByTestId('dock-retry')
        const offered = async () => {
          await play.waitFor()
          assert(await retry.isEnabled())
          await openPanel(tab, 'bot')
          assert(await tab.getByTestId('guest-retry').isVisible() && await tab.getByTestId('guest-tab-only').isVisible())
          assert.equal(await action(tab).count(), 0, 'An unread save permitted training')
          assert.equal(await notice.count(), 0)
          const text = await tab.getByTestId('dock').innerText()
          assert.match(text, fr ? /Aucune sauvegarde n’a changé.*perdrez ce bot si vous fermez ou actualisez cet onglet/s
            : /No save was changed.*lose that bot if you close or reload this tab/s)
          await deck(tab)
          return text
        }
        local.offer = await offered()
        await shot(tab, run, 'storage-refused')
        const opens = await tab.evaluate(() => window.journeyOpens)
        await press(retry)
        await tab.waitForFunction(count => window.journeyOpens > count, opens)
        assert.equal(await offered(), local.offer)
        await tab.evaluate(() => { window.journeyAllowed = true })
        await press(retry)
        await saved(tab)
        assert.deepEqual(await selectedBot(tab), { id: savedBot.id, name: savedBot.name })
        assert.equal(await play.count(), 0)
        await tab.reload()
        await offered()
        await settled(tab)
        await press(play)
        await action(tab).and(tab.locator(':focus')).waitFor()
      }
      await notice.waitFor()
      assert.equal(await notice.getAttribute('data-reason'), reason)
      local.warning = await notice.getByRole('alert').innerText()
      assert.match(local.warning, fr ? /cet onglet uniquement.*fermez ou actualisez.*perdrez/ : /this tab only.*close or reload.*lose it/)
      assert.equal(await tab.getByTestId('dock-retry').count(), 0)
      // Storage that comes back must not turn this bot into a second save.
      const opens = await tab.evaluate(() => {
        window.journeyAllowed = true
        return window.journeyOpens
      })
      assert(opens > 0)
      await show(tab, 0)
      const { job } = await start(tab, local, 16, 1)
      await finished(tab, local, job)
      await openPanel(tab, 'bot')
      const selected = await selectedBot(tab)
      assert.notEqual(selected.id, savedBot.id)
      assert.equal(await bot(tab, 'status').getAttribute('data-state'), 'tab')
      assert.equal(await bot(tab, 'retry-save').count(), 0)
      assert(await bot(tab, 'unsaved').isVisible())
      // The panel beside a large cave gives the same warning. Under a phone's sheet the dock keeps its own.
      if (fr) assert.equal(await notice.getAttribute('data-reason'), reason)
      else assert.equal(await notice.count(), 0)
      assert.equal(local.workerStarts, 1)
      assert.equal(await tab.evaluate(() => window.journeyOpens), opens, 'A bot that stays in this tab reached the database')
      assert.equal(await fingerprint(page, selected.id), null)
    } catch (error) {
      await shot(tab, run, 'storage-refused-failed').catch(e => report.errors.push(e.message))
      throw error
    } finally {
      await tab.close()
      await page.bringToFront()
    }
  }
  assert.deepEqual(await fingerprint(page, savedBot.id), before, 'Playing without storage changed the saved bot')
}

// A save brings the button that dresses the bot on screen. If the page still moved after that, the button would leave a
// quick press, and the click would be lost. The window on a computer is low enough here that the page has to scroll.
async function stillAfterSave(page, run, save) {
  const size = page.viewportSize()
  if (!run.fr) await page.setViewportSize({ width: 1280, height: 720 })
  const places = page.evaluate(() => new Promise(done => {
    document.querySelector('[data-action=save-look]').addEventListener('click', () => {
      const places = [scrollY], note = () => places.push(scrollY)
      setTimeout(() => { note(); setTimeout(() => { note(); done(places) }, 1000) })
    }, { capture: true, once: true })
  }))
  await save.click()
  const [before, saved, later] = run.scrollAfterSave = await places
  if (!run.fr) assert(saved !== before || later !== saved, 'This window no longer scrolls after a save, so it checks nothing')
  assert.equal(later, saved, 'The page still moves after a save, away from a quick press')
  await page.setViewportSize(size)
}

// Asks to close the tab the way a player would. Only a page at risk answers.
async function leave(tab, really) {
  const [dialog] = await Promise.all([tab.waitForEvent('dialog'), tab.close({ runBeforeUnload: true })])
  assert.equal(dialog.type(), 'beforeunload')
  if (!really) return dialog.dismiss()
  await Promise.all([tab.waitForEvent('close'), dialog.accept()])
}

// Runs in the page, which then draws as it does in a browser without WebGL.
function refuseWebGL() {
  const { getContext } = HTMLCanvasElement.prototype
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    return kind === 'webgl2' ? null : getContext.call(this, kind, ...rest)
  }
}

// The Workshop has its own address and can put a look on the bot. Its tab must
// warn about a write that is waiting or failed, without a visit to Training.
async function leaveWorkshop(page, run, savedBot) {
  const before = await fingerprint(page, savedBot.id)
  run.workshopExit = []
  for (const [fault, prepare, words, palette, button] of [
    ['waiting', stallBotStorage, 'Saving…', 'lagoon', 'hub-look'], ['failed', failBotOperation, 'This tab only', 'mint', 'wear-look'],
  ]) {
    const tab = await page.context().newPage()
    try {
      // This is about the warning, so Pip stays flat. Without a graphics chip her 3D stage blocks a tab for seconds, then
      // for most of every frame, and a click can wait longer than its limit. The desktop and phone journeys show her in 3D.
      await tab.addInitScript(refuseWebGL)
      await tab.goto(url + '#/workshop')
      // A reload drops the look: the player hasn't chosen to keep a profile here.
      const wear = tab.getByTestId(button).and(tab.locator(':enabled'))
      const pick = async () => {
        await tab.locator('input[name=palette][value=' + palette + ']').check()
        await tab.locator('[data-action=save-look]').click()
        await wear.waitFor()
        // A press this soon in the same place would be the second half of a double tap on "Save look".
        await tab.waitForTimeout(500)
      }
      await pick()
      assert.equal(await tab.getByTestId('dock').count(), 0, 'Training was opened first')
      // The page has had a real click, so a warning could show here. Nothing is at risk yet.
      const early = dialog => {
        report.errors.push('Unexpected ' + dialog.type() + ' before the look changed')
        return dialog.accept()
      }
      tab.on('dialog', early)
      await tab.reload()
      tab.off('dialog', early)
      assert.equal(await tab.evaluate(() => location.hash), '#/workshop')
      await pick()
      await tab.evaluate(prepare, 'readwrite')
      await wear.click()
      const status = tab.locator('.hub header p').filter({ hasText: words })
      await status.waitFor()
      await leave(tab, false)
      assert(await status.isVisible(), 'The tab closed or lost its bot')
      assert.equal(await tab.getByTestId('dock').count(), 0)
      await leave(tab, true)
      run.workshopExit.push({ fault, words })
    } finally {
      if (!tab.isClosed()) await tab.close()
      await page.bringToFront()
    }
  }
  assert.deepEqual(await fingerprint(page, savedBot.id), before)
}

async function journey(page, run) {
  if (run.id !== 'memory') {
    run.workerStarts = 0
    onWorker(page, () => { run.workerStarts++ })
  }
  await page.goto(url)
  await action(page).waitFor()
  run.landing = await landing(page)
  const choice = page.getByTestId('preview-body')
  assert.match(await choice.innerText(), run.fr ? /Fixé dès l’entraînement/ : /Training locks this choice/)
  assert.equal(await choice.getAttribute('href'), '#/workshop')
  if (run.id === 'desktop' || run.fr) await shot(page, run, 'landing')
  assert.equal(await page.locator('html').getAttribute('lang'), run.fr ? 'fr' : 'en')
  assert.equal(await page.locator('html[data-reduced]').count(), Number(run.fr))
  assert.equal(running(page).length, 0)
  await firstSound(page, flightSound(page, run), () => page.keyboard.press('Tab'))
  assert(await page.locator('.skip:focus-visible').isVisible())
  await page.keyboard.press('Enter')
  assert(await page.locator('main:focus').isVisible())
  await checkCourses(page, run)
  if (run.id === 'memory') return savedBots(page, run)

  await previewGraphics(page, run)
  if (!run.fallback) await logo(page, run)
  if (!run.fallback) await typePopulation(page, run)
  await chamber(page, run)
  await train(page, run)
  await planStaysWhole(page, run, 4)
  if (run.fr) {
    // The line about this cave takes the most room from the cards that would replace it.
    await deck(page)
    await sameChoices(page, run, true)
    assert.deepEqual(run.choices.at(-1).place, [])
  }
  await openPanel(page, 'plan')
  await fullyRandom(page, run.fr).check()
  assert.equal(await page.locator('.planner').count(), 0)
  assert.equal(await page.getByTestId('route-choice').count(), 0)
  await show(page, 0)
  await chooseLength(page, 4)
  // A step is 20 px or more. The outlines of the empty ones add a few columns.
  await forcedBars(page, run, 'plan', [[page.getByTestId('route-length').locator('.meter'),
    el => [...el.querySelectorAll('.used')].reduce((sum, step) => sum + step.offsetWidth, 0), 10]])
  const random = await finishTrial(page, run, 32, 3, { screens: 4 })
  if (testRewards(run)) {
    checkElapsedReward(random, 1)
    checkRewardFields(run)
  }
  const next = await checkpoint(page, run.fr)
  assert.equal(next.id, run.stopped.id)
  assert.equal(next.inherited, run.stopped.total)
  assert.equal(next.trainingSeed, random.trainingSeed)
  assert.equal(await bot(page, 'resume').count(), 0)
  await graphicsOff(page, run)
  assert(await fullyRandom(page, run.fr).isChecked())
  assert.equal(random.plan.style, 'random')
  await compare(page, run)
  await editors(page, run)
  await invitation(page, run)
  if (!run.fallback) {
    await creditsLink(page, run)
    await credits(page, run)
  }
  await brainPage(page, run, next.name)
  await inspectBrain(page, run, next, random)
  await page.reload()
  await inspectBrain(page, run, next, random, true)
  await learnPage(page, run, next, random, 'first')
  await shot(page, run, 'how-pip-learns')
  await backToBrain(page, run)
  if (run.fr) await deniedStorage(page, run, next)
  if (!run.fallback) await refusedStorage(page, run, next)
  await soundRemembered(page, run)
  assert.equal(run.workerStarts, run.jobs.length + run.inspections.length + run.lessonWorkers, 'Unexpected worker launch')
  // A page that had to save by itself starts no more save workers, so this also proves that they work here.
  run.saveWorkers = saveWorkers(page.context())
  assert(run.saveWorkers >= run.jobs.length, 'The game saves on the page instead of in a worker')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow')
}

async function scenario(id, fr, fallback) {
  const started = performance.now()
  const viewport = fr ? { width: 360, height: 800 } : { width: 1440, height: 960 }
  const launchMode = fallback ? 'fallback' : 'chromium-default'
  const args = fallback ? ['--disable-webgl'] : []
  const ignoreDefaultArgs = fallback ? ['--enable-unsafe-swiftshader'] : []
  const run = { id, fr, fallback, viewport, launchMode, args, ignoreDefaultArgs, jobs: [], inspections: [], visibility: [], scenes: {}, shots: {} }
  run.remoteAttempts = { http: 0, https: 0, ws: 0, wss: 0 }
  report.runs.push(run)
  const fail = message => report.errors.push(id + ' ' + message)
  function blocked(target) {
    const scheme = new URL(target).protocol.slice(0, -1)
    if (Object.hasOwn(run.remoteAttempts, scheme)) run.remoteAttempts[scheme]++
    fail('Blocked ' + scheme + ' request')
  }
  let browser, context, page
  async function openProfile() {
    context = await browser.newContext({
      viewport, locale: fr ? 'fr-FR' : 'en-US', reducedMotion: fr ? 'reduce' : 'no-preference',
      hasTouch: fr, isMobile: fr, offline: true, serviceWorkers: 'block', acceptDownloads: false,
    })
    context.setDefaultTimeout(20_000)
    const { cookies, origins } = await context.storageState({ indexedDB: true })
    const storage = { cookies: cookies.length, origins: origins.length }
    assert.deepEqual(storage, { cookies: 0, origins: 0 })
    context.on('weberror', err => fail(err.error()))
    context.on('console', message => { if (message.type() === 'error') fail(message.text()) })
    context.on('requestfailed', req => fail(req.failure()?.errorText + ' ' + req.url().slice(0, 160)))
    await context.routeWebSocket('**/*', socket => {
      blocked(socket.url())
      return socket.close()
    })
    await context.route('**/*', route => {
      const target = route.request().url()
      if (target.split('#')[0] === url || /^(blob|data):/.test(target)) return route.continue()
      blocked(target)
      return route.abort()
    })
    await observeSaves(context)
    await context.addInitScript(observeRenderer)
    await context.addInitScript(observeScenery)
    await context.addInitScript(observePuffs)
    await context.addInitScript(observeRoutes, offsets)
    await context.addInitScript(observeSound, clipAttacks())
    await context.addInitScript(observeSpeakers)
    await context.addInitScript(observePipStage)
    page = await context.newPage()
    return storage
  }
  try {
    browser = await chromium.launch({
      executablePath: CHROME_BIN || undefined, args, ignoreDefaultArgs, ...clipboardOptions(run),
    })
    run.chromium = browser.version()
    run.initialStorage = await openProfile()
    // Ask for the databases before the app can create its empty one. Read the storage only after the answer.
    // Chromium can refuse a page that touches localStorage while it is still opening. That page sees its
    // own writes, but the browser never gets them, and no error says so.
    await page.addInitScript(() => {
      if (location.protocol !== 'file:' || window !== window.top) return
      window.journeyProfile = indexedDB.databases().then(dbs => ({
        protocol: location.protocol, online: navigator.onLine,
        local: localStorage.length, session: sessionStorage.length, databases: dbs.length,
      }))
    })
    if (id === 'vertical') {
      await page.goto(url)
      await verticalCaves(page, run, name => shot(page, run, name))
    } else if (id.startsWith('cards')) {
      await page.goto(url)
      await rewardCards(page, run, name => shot(page, run, name))
    } else await journey(page, run)
    if (id === 'desktop') {
      await context.close()
      run.preferences = { initialStorage: await openProfile() }
      await checkDisplayPreferences(page, url, run.preferences)
      run.room = await roomOnEveryPage(page)
    }
    assert.deepEqual(run.remoteAttempts, { http: 0, https: 0, ws: 0, wss: 0 })
    run.finished = true
  } catch (error) {
    fail(error.stack)
    if (page && !page.isClosed()) await shot(page, run, 'failed').catch(e => fail(e.message))
  } finally {
    if (context) await context.close().catch(e => fail(e.message))
    if (browser) {
      await browser.close().catch(e => fail(e.message))
      run.closed = !browser.isConnected() && browser.contexts().length === 0
      if (!run.closed) fail('Browser teardown unconfirmed')
    }
    run.elapsedMs = elapsed(started)
    await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n')
    console.log(id, run.elapsedMs + ' ms', 'browser closed:', run.closed ?? 'never launched')
  }
}

if (flag === '--memory') scenarios.push('memory')
for (const id of only ? [only] : scenarios) {
  await scenario(id, id === 'mobile', id === 'fallback')
  // Again with a finger, in French and with reduced motion.
  if (id === 'cards') await scenario('cards-touch', true, false)
}
console.log(join(out, 'report.json'))
for (const error of report.errors) console.error(error)
if (report.errors.length) process.exitCode = 1
