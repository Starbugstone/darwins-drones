import assert from 'node:assert/strict'
import { screenMs } from '../parity/route.mjs'
import { deck, nothingLost, panel, revertDraft, settled } from './deck.mjs'

// Observe the UI's own workers. Sample the inspector's Wasm reply separately
// so it can never replace the training job or end up in the saved report.
// Never send requests, inspect save contents or retain flight tapes.
export function observeRoutes(offsets) {
  const post = Worker.prototype.postMessage
  const firstHits = events => events?.filter(event => event.kind === 'impact').slice(0, 2)
  // The final collision can come long after the two hits we scrub.
  const ending = (events, ms, hp) => ({
    event: events?.at(-1), ms, hp,
    impact: events?.some(event => event.kind === 'impact' && event.t === ms),
  })
  // Keep only the readings at the three positions the player inspects.
  // The replay ends with the latest champion. An earlier tape that stopped
  // before that holds its last frame. A longer one is still flying.
  function readings(early, latest) {
    const end = latest.ms
    return [0, Math.round(end * 0.55), end].map(ms => ({
      ms,
      pilots: [early, latest].map(({ tape }, index) => {
        const frame = tape.frames.findLast(frame => frame.t <= ms)
        // Only the latest champion's recording appears in Brain.
        const rayLengths = index === 1 ? frame?.rays.map(([x, y]) => Math.hypot(x - frame.x, y - frame.y)) : undefined
        return { t: frame?.t, hp: frame?.hp, jets: frame?.jets, choices: frame?.choices, memory: frame?.memory, rayLengths }
      }),
    }))
  }
  // The moment when the watched pilot's jets were strongest, and the strongest one when a jet worked
  // while another rested. Her last sample has no puffs. A puff takes 0.3 s to clear, so a jet rests
  // once it has been off for half a second. Until then it fades, and the picture may show either.
  function jets(samples) {
    const total = ({ powers }) => powers.reduce((sum, power) => sum + power, 0)
    const flying = samples.slice(0, -1).map(({ ms, powers }) => ({ ms, powers, sides: powers.map((power, jet) =>
      power >= 0.01 ? 'works'
        : samples.every(other => other.ms > ms || other.ms < ms - 500 || other.powers[jet] < 0.004) ? 'rests' : 'fades') }))
    const strongest = moments => moments.reduce((best, next) => total(next) > total(best) ? next : best, moments[0])
    return {
      ...strongest(flying), mixed: strongest(flying.filter(({ sides }) => sides.includes('works') && sides.includes('rests'))),
      idle: !total(samples[0]),
      complete: samples.every(({ powers }) => powers.length === 4 && powers.every(power => power >= 0 && power <= 1)),
    }
  }
  const course = ({ length, height, screenWidth, timeLimitMs, gateLimitsMs, gate, gateWindow, checkpoints, finish, finishWindow, hazards, level }) =>
    ({ length, height, screenWidth, timeLimitMs, gateLimitsMs, gate, gateWindow, checkpoints, finish, finishWindow, hazards,
      ...level && {
        rooms: level.rooms.map(room => room.kind),
        cards: level.rooms.map(({ kind, difficulty, hazard }) => [kind, difficulty, hazard]),
        spikes: level.hazards.map(({ room, kind }) => [room, kind]),
        gates: level.gates.length, size: level.size, timeLimitMs: level.timeLimitMs, gateLimitsMs: level.gateLimitsMs,
      } })
  Worker.prototype.postMessage = function (request, ...rest) {
    if (request?.inspect instanceof Uint8Array) {
      const checkpointBytes = request.inspect.byteLength
      window.journeyWinner = undefined
      // Vue can paint the ready state between message listeners. Observe
      // the loading render itself, starting before postMessage returns.
      const pending = { state: undefined, stale: 0 }
      const loading = new MutationObserver(() => {
        const status = document.querySelector('[data-testid=network-status]')
        if (status?.dataset.state !== 'loading') return
        pending.state = status.dataset.state
        pending.stale = Math.max(pending.stale, document.querySelectorAll(
          '[data-testid=network-identity], [data-testid=network-matrix], [data-testid=network-cell], ' +
          '[data-testid=network-recording], [data-testid=network-now], [data-testid=network-sample]').length)
      })
      loading.observe(document, { childList: true, subtree: true, attributeFilter: ['data-state'] })
      this.addEventListener('message', ({ data }) => {
        loading.disconnect()
        if (typeof data.champion !== 'string') return
        const { seed, generation, population, routeSeed, rank, layout, weights, reference } = JSON.parse(data.champion)
        const sample = values => Object.fromEntries(offsets.map(i => [i, values[i]]))
        window.journeyWinner = {
          pending,
          checkpointBytes, seed, generation, population, routeSeed, rank, layout, parameters: weights.length,
          reference: reference?.kind, current: sample(weights), earlier: reference && sample(reference.weights),
        }
      }, { capture: true, once: true })
    }
    if (typeof request?.configJson === 'string') {
      const { style, route, sections, population, preset, weights, extras, chassis } = JSON.parse(request.configJson)
      const recording = {
        plan: { style, route, sections, preset, weights, extras, chassis }, trainingSeed: request.seed, population,
        memories: request.memories?.map(plan => JSON.parse(plan)),
        mode: request.memory?.mode, fromGeneration: request.memory?.generation ?? 0,
        groups: [], comparisons: [], saveSizes: {},
      }
      window.journeyRoute = recording
      this.addEventListener('message', ({ data }) => {
        const { generation, sample, comparison, summary } = data.snapshot ?? {}
        if (data.checkpoint) recording.saveSizes[generation] = data.checkpoint.byteLength
        if (summary) recording.lastSummary = { generation, completion: summary.completion }
        if (summary && !recording.firstSummary) {
          recording.firstSummary = {
            generation, completion: summary.completion, best: summary.best, median: summary.median,
            timePoints: summary.terms?.time,
          }
        }
        if (sample) {
          const last = sample.tracks[0].at(-1)
          recording.groups.push({
            generation: sample.generation, course: course(sample), pilots: sample.pilots, trackCount: sample.tracks.length,
            withSummary: !!summary && generation === sample.generation,
            deadlineMs: sample.trackDeadlinesMs?.[0],
            ending: ending(sample.leadEvents, last[0], last[4]),
            hits: firstHits(sample.leadEvents),
            jets: jets(sample.tracks[0].map(point => ({ ms: point[0], powers: point.slice(5).map(power => power / 100) }))),
          })
        }
        if (comparison) {
          const { seed, early, latest, earlyStats, latestStats } = comparison
          const { frames } = latest.tape
          const farthest = frames.reduce((best, frame) => frame.x > best.x ? frame : best)
          recording.comparisons.push({
            generation, seed, early: course(early.tape), latest: course(latest.tape),
            checkpointBytes: data.checkpoint?.byteLength, moments: frames.length,
            outcomes: [early, latest].map(({ finished, hp, ms, progress }) => ({ finished, hp, ms, progress })),
            tests: [earlyStats, latestStats],
            deadlineMs: latest.deadlineMs,
            ending: ending(latest.tape.leadEvents, latest.ms, latest.hp),
            hits: firstHits(latest.tape.leadEvents),
            jets: jets(frames.map(frame => ({ ms: frame.t, powers: frame.jets ?? [] }))),
            readings: readings(early, latest),
            startX: frames[0].x, farthest: { x: farthest.x, ms: farthest.t },
          })
        }
      }, { capture: true })
    }
    return post.call(this, request, ...rest)
  }
}

// A reply can arrive between Playwright's key press and the actual click.
// Freeze the worker evidence on that click, before the game's Pause handler.
// The runtime holds one outstanding reply until Resume, but our message
// listener continues to see it, including any new comparison.
export function observePause(button) {
  const route = window.journeyRoute
  route.atPause = undefined
  button.addEventListener('click', () => {
    route.atPause = { summary: route.lastSummary, comparison: route.comparisons.at(-1)?.generation }
  }, { capture: true, once: true })
}

export function countOf(text, attempts) {
  const pair = text.trim().match(/^(\d+)\s*\/\s*(\d+)$/)
  assert(pair, 'Expected a count and denominator, got ' + text)
  assert.equal(Number(pair[2]), attempts)
  const count = Number(pair[1])
  assert(count <= attempts)
  return count
}

export function checkFinishCount(read, fr) {
  const { phase, atPause, lastSummary } = read
  const expected = phase === 'paused' ? atPause?.summary : lastSummary
  assert(expected, 'Missing worker summary while ' + phase)
  const ahead = lastSummary.generation - expected.generation
  assert(ahead === 0 || ahead === 1, 'Unexpected worker generation change during Pause: ' + ahead)
  assert.equal(read.completed, expected.generation, 'Dock and worker disagree on the completed generation')
  assert.equal(read.tally, read.count + (fr ? ' vols · Gén. ' : ' flights · Gen ') + expected.generation)
  const attempts = read.population * 3
  const finishes = countOf(read.count, attempts)
  assert.equal(finishes, Math.round(expected.completion * attempts), 'Wrong count for generation ' + expected.generation)
  return { finishes, attempts }
}

// Opening Compare loads the last pair available at Pause. If the player
// already had a pair open, only the Load latest button gets the new number.
export function checkPausedReplay({ rates, recorded }, { pinned, offered } = {}) {
  assert.equal(rates.phase, 'paused')
  const latest = rates.atPause?.comparison
  assert(Number.isInteger(latest) && latest > 0 && latest <= rates.completed, 'Missing or invalid comparison at Pause')
  if (pinned === undefined) {
    assert.equal(recorded, latest, 'Compare did not open the latest recording available at Pause')
  } else {
    assert.equal(recorded, pinned, 'The pinned recording changed')
    assert(latest > pinned, 'No new comparison arrived while inspecting the replay')
    assert.equal(offered, String(latest), 'Load latest offered the wrong generation')
  }
  return latest
}

// A finished level must report the same results whether it ran straight
// through, resumed in place or loaded a checkpoint in another tab.
export function rateEvidence({ atPause, ...rates }) {
  if (rates.phase === 'paused') rates.atPause = atPause
  return rates
}

export function unlockedScreens(total) {
  return Math.min(6, 2 + Math.floor(total / 5))
}

// The displayed limits belong to this bot, independently of the current draft.
const control = (page, part) => page.getByTestId('route-' + part)
export const selectedLength = async page => parseInt(await control(page, 'length').locator('strong').innerText(), 10)
export const planSeed = async page => Number(await control(page, 'seed').inputValue())

export async function checkLength(page, total, selected, unlocked = false) {
  await panel(page, 'plan')
  const limit = unlockedScreens(total)
  const bot = page.getByTestId('bot-total')
  assert.equal(Number(await bot.locator('b').textContent()), total)
  assert.equal(await bot.getAttribute('data-max-screens'), String(limit))
  const status = await control(page, 'limit').innerText()
  assert.deepEqual(status.match(/\d+/g).map(Number), limit === 6 ? [6, 6] : [limit, 6, (limit - 1) * 5])
  assert.equal(await selectedLength(page), selected)
  assert.equal(await control(page, 'add').isDisabled(), selected === limit)
  assert.equal(await control(page, 'remove').isDisabled(), selected === 2)
  const notice = page.getByTestId('bot-unlock')
  if (unlocked) {
    await panel(page, 'bot')
    await notice.waitFor()
    assert.deepEqual((await notice.innerText()).match(/\d+/g), [String(limit)])
    await panel(page, 'plan')
  } else assert.equal(await notice.count(), 0)
}

/** Changing course keeps the two-card plan accessible. Ends on the custom cave. */
export async function planStaysWhole(page, run, screens) {
  await panel(page, 'plan')
  const plan = page.locator('.setup'), style = async name => {
    await plan.getByRole('radio', { name, exact: true }).check()
    await nothingLost(page, run, 'the plan after ' + name)
  }
  const [custom, chamber, gentle] = run.fr ? ['Sur mesure', 'Salle ouverte', 'Virages doux'] : ['Custom', 'Open chamber', 'Gentle turns']
  await style(custom)
  await chooseLength(page, screens)
  await style(chamber)
  await chooseLength(page, 2)
  await style(custom)
  assert.equal(await selectedLength(page), screens, 'The custom cave came back shorter')
  assert.equal(await plan.locator('details.tune, input[value=manual]').count(), 0)
  for (const name of [chamber, custom, gentle, custom, chamber, custom]) await style(name)
  assert(await plan.locator('#plan-cards').isVisible())
}

const descriptions = locator => locator.evaluateAll(nodes => nodes.map(el => el.getAttribute('aria-label')))

export async function chooseLength(page, screens) {
  await panel(page, 'plan')
  const initial = await selectedLength(page)
  const seed = await planSeed(page)
  const delta = Math.sign(screens - initial)
  const button = control(page, delta > 0 ? 'add' : 'remove')
  const steps = control(page, 'section')
  for (let i = 1; i <= Math.abs(screens - initial); i++) {
    const before = await descriptions(steps)
    assert(await button.isEnabled(), 'Cannot change length to ' + screens)
    await button.click()
    assert.equal(await selectedLength(page), initial + delta * i)
    assert.equal(await planSeed(page), seed)
    if (before.length && delta > 0) {
      assert.deepEqual((await descriptions(steps)).slice(0, -1), before, 'Adding a screen changed earlier sections')
      assert.equal(await steps.last().getAttribute('aria-pressed'), 'true')
    }
  }
  assert.equal(await selectedLength(page), screens)
}

async function offers(page) {
  const cards = control(page, 'choice')
  assert.equal(await cards.count(), 5)
  assert.equal(await page.locator('[data-testid="route-choice"] > svg:visible').count(), 5)
  const shapes = await cards.locator('.caption > b').allTextContents()
  assert.equal(new Set(shapes).size, 5, 'Duplicate section silhouettes')
  return descriptions(cards)
}

// A draft must survive blur, without changing the course or letting the player
// start with a different value. Resume can still restore the saved plan.
export async function pendingSeed(page, text, fr) {
  const field = control(page, 'seed')
  const applied = await field.inputValue()
  assert.notEqual(text, applied)
  await field.press('ControlOrMeta+a')
  await field.pressSequentially(text)
  await field.press('Tab')
  assert.equal(await field.inputValue(), text)
  assert.equal(await control(page, 'apply').isDisabled(), text === '0')
  if (text === '0') assert.equal(await field.getAttribute('aria-invalid'), 'true')
  const hint = await field.evaluate(el => document.getElementById(el.getAttribute('aria-describedby'))?.innerText)
  assert(hint?.includes((fr ? 'Graine actuelle ' : 'Current seed ') + applied + '.'))
  assert(await page.getByTestId('training-action').isDisabled())
  const fix = page.getByTestId('fix-setup')
  const name = fr ? 'Vérifier la graine du plan' : 'Review plan seed'
  assert(await fix.and(page.getByRole('button', { name, exact: true })).isVisible())
  assert.equal(await fix.getAttribute('data-pending'), 'seed')
  assert(await control(page, 'revert').isEnabled())
  return { applied, draft: text, hint }
}

export async function repeatSeed(page, fr) {
  const input = control(page, 'seed')
  const apply = control(page, 'apply')
  const action = page.getByTestId('training-action')
  const seed = await input.inputValue()
  await control(page, 'section').nth(0).click()
  const first = await offers(page)
  const invalid = await pendingSeed(page, '0', fr)
  await deck(page)
  await page.getByTestId('fix-setup').press('Enter')
  await input.and(page.locator(':focus')).waitFor()
  await settled(page)
  await revertDraft(page, input, seed)
  assert(await action.isEnabled())
  const revert = control(page, 'revert')
  await pendingSeed(page, seed === '17' ? '18' : '17', fr)
  if (fr) await revert.tap()
  else await revert.press('Enter')
  assert.equal(await input.inputValue(), seed)
  assert.deepEqual(await offers(page), first)
  await control(page, 'reroll').click()
  const rerolled = await input.inputValue()
  assert.notEqual(rerolled, seed)
  const previous = await offers(page)
  const pending = await pendingSeed(page, seed, fr)
  assert.deepEqual(await offers(page), previous, 'Typing a seed replaced the current choices')
  if (fr) await apply.tap()
  else await input.press('Enter')
  assert(await apply.isDisabled())
  assert(await action.isEnabled())
  assert.equal(await input.inputValue(), seed)
  assert.deepEqual(await offers(page), first, 'Reapplying the seed did not reproduce the cards')
  return { seed, rerolled, invalid, pending }
}

export async function undoReroll(page, draft) {
  const selected = control(page, 'section').and(page.locator('[aria-pressed=true]'))
  const before = await selected.getAttribute('aria-label')
  await control(page, 'reroll').click()
  assert.notEqual(await planSeed(page), draft.seed)
  assert.equal(await control(page, 'choice').first().getAttribute('aria-pressed'), 'true')
  await control(page, 'undo').press('Enter')
  assert.equal(await control(page, 'undo').count(), 0)
  assert.equal(await selected.getAttribute('aria-label'), before, 'Undo changed the active section')
  assert.deepEqual(await customChoices(page, draft.picks, draft.sections, true), draft, 'Undo lost an edit')
}

export async function customChoices(page, picks, edits, restore = false) {
  const fr = await page.locator('html').getAttribute('lang') === 'fr'
  const current = control(page, 'current')
  const steps = control(page, 'section')
  const cards = control(page, 'choice')
  const shape = page.getByRole('combobox', { name: /^(Shape|Forme)$/ })
  const difficulty = page.getByRole('combobox', { name: /^(Difficulty|Difficulté)$/ })
  const hazards = page.locator('.planner .hazards')
  const hazard = hazards.locator('input:checked')
  const seed = await planSeed(page)
  assert.equal(await steps.count(), picks.length)
  const choices = [], sections = []
  for (const [i, pick] of picks.entries()) {
    const step = steps.nth(i)
    if (i === 0) await step.click()
    else await control(page, 'next').press('Enter')
    assert.equal(await step.getAttribute('aria-pressed'), 'true')
    assert.equal(await control(page, 'previous').isDisabled(), i === 0)
    assert.equal(await control(page, 'next').isDisabled(), i === picks.length - 1)
    const labels = await offers(page)
    choices.push(labels)
    const preset = labels[pick].split(', ').slice(1)
    if (!restore) {
      await cards.nth(pick).click()
      assert.equal(await cards.nth(pick).getAttribute('aria-pressed'), 'true')
      assert.deepEqual((await step.getAttribute('aria-label')).split(', ').slice(1), preset)
      if (edits[i]) {
        await shape.selectOption(edits[i].shape)
        await difficulty.selectOption(edits[i].difficulty)
        await hazards.locator('input[value="' + edits[i].hazard + '"]').check()
      }
    }
    const section = {
      shape: await shape.inputValue(), difficulty: await difficulty.inputValue(), hazard: await hazard.inputValue(),
    }
    if (edits[i]) assert.deepEqual(section, edits[i])
    const description = await step.getAttribute('aria-label')
    const values = []
    for (const field of [shape, difficulty, hazard]) {
      const text = await field.evaluate(el => (el.selectedOptions?.[0] ?? el.labels[0]).textContent.trim())
      assert(text && description.includes(text), 'Missing ' + text + ' in ' + description)
      values.push(text)
    }
    // A changed preset retains its pick in the plan but loses its highlight.
    const unchanged = description.split(', ').slice(1).join() === preset.join()
    assert.equal(await cards.nth(pick).getAttribute('aria-pressed'), String(unchanged))
    const origin = unchanged ? (fr ? ['Sélectionnée', 'Tracé'] : ['Selected', 'Path'])
      : (fr ? ['Modifiée', 'Choix initial'] : ['Edited', 'Original pick'])
    assert(await current.isVisible())
    const summary = await current.locator('.origin > *, .caption > b, .marks > span').allInnerTexts()
    assert.deepEqual(summary.map(text => text.trim()), [origin[0], origin[1] + ' ' + (pick + 1), ...values])
    sections.push(section)
  }
  return { seed, picks, choices, sections }
}

export function checkChoices(plan, { seed, picks, sections }) {
  assert.equal(plan.route.seed, seed)
  assert.deepEqual(plan.route.picks, picks, 'Worker picks differ from selected cards')
  assert.deepEqual(plan.sections.map(section => ({ hazard: 'none', ...section })),
    sections, 'Worker sections differ from the edited plan')
}

export function checkPlan(plan, style, screens) {
  assert.equal(plan.style, style)
  const { route, sections } = plan
  assert.equal(route?.version, 4, 'New levels must use scrolling courses')
  assert(Number.isInteger(route.seed) && route.seed > 0 && route.seed <= 0xffffffff, 'Invalid route seed')
  assert(Number.isInteger(route.screens) && route.screens >= 2 && route.screens <= 6)
  assert.equal(route.screens, screens, 'The worker received a different length')
  if (style === 'custom') {
    assert.equal(sections?.length, screens)
    assert.equal(route.picks?.length, screens)
    for (const pick of route.picks) assert(Number.isInteger(pick) && pick >= 0 && pick < 5)
  } else {
    assert.equal(sections, undefined, 'Custom sections leaked into ' + style)
    assert.equal(route.picks, undefined, 'Custom picks leaked into ' + style)
  }
}

function checkCourse(course, { route: { screens }, style, sections }) {
  assert.equal(course.screenWidth, 64)
  assert.equal(course.length, screens * 64, 'One screen per section')
  assert.equal(course.height, 44)
  assert.equal(course.finish, course.length - 5)
  assert.equal(course.timeLimitMs, screens * screenMs)
  assert.deepEqual(course.gateLimitsMs, Array(screens).fill(screenMs))
  assert.equal(course.checkpoints?.length, screens - 1, 'Expected one checkpoint between sections')
  assert.equal(course.gate, course.checkpoints[0].x)
  assert.deepEqual(course.gateWindow, course.checkpoints[0].window)
  for (const [i, checkpoint] of course.checkpoints.entries()) {
    assert.equal(checkpoint.x, (i + 1) * 64, 'Checkpoint ' + (i + 1))
  }
  for (const window of [...course.checkpoints.map(c => c.window), course.finishWindow]) {
    if (style === 'starter') assert.equal(window, undefined)
    else assert(window?.length === 2 && window[0] <= window[1], 'Invalid gate opening')
  }
  const markers = new Map()
  for (const { tip, kind, side } of course.hazards ?? []) {
    const screen = Math.floor(tip / 64)
    assert(screen >= 0 && screen < screens && !markers.has(screen), 'Invalid marker position')
    assert(['ice', 'magma', 'thorns'].includes(kind))
    if (kind === 'ice') assert.equal(side, 'roof')
    if (kind === 'magma') assert.equal(side, 'floor')
    markers.set(screen, kind)
  }
  if (sections) {
    for (const [i, { hazard = 'none' }] of sections.entries()) {
      if (hazard === 'random') assert(markers.has(i))
      else assert.equal(markers.get(i) ?? 'none', hazard, 'Wrong hazard on screen ' + (i + 1))
    }
  } else if (style === 'random') {
    const alternate = Array.from({ length: screens }, (_, i) => i)
    assert([0, 1].some(offset => alternate.every(i => i % 2 !== offset || markers.has(i))),
      'Fully random course lost an alternating hazard')
  }
}

function checkGroup({ generation, pilots, trackCount: tracks, withSummary }, mode, population) {
  assert(tracks > 0 && tracks <= population)
  assert.equal(pilots?.length, tracks, 'Each track needs a pilot origin')
  if (tracks > 1) assert(withSummary, 'Group arrived before the last pilot')
  const fresh = mode === 'new' && generation === 1
  for (const [i, pilot] of pilots.entries()) {
    const slot = tracks === 1 ? 0 : Math.floor(i * (population - 1) / (tracks - 1))
    assert.equal(pilot.slot, slot, 'Group does not span the population')
    if (fresh) assert.equal(pilot.origin, 'fresh')
    else if (tracks === 1 || tracks === 12) {
      assert.equal(pilot.origin, i === 0 ? 'unchanged' : i === 11 ? 'fresh' : 'mutated')
    } else assert(['unchanged', 'mutated', 'fresh'].includes(pilot.origin))
  }
}

export function checkRecordings({ plan, mode, population, firstSummary, groups, comparisons }, expectGroup) {
  assert(firstSummary && Number.isFinite(firstSummary.best) && Number.isFinite(firstSummary.median))
  if (mode !== 'resume') assert.equal(firstSummary.generation, 1)
  assert.equal(groups.length > 0, expectGroup, 'Unexpected group recording state')
  assert(comparisons.length, 'No unseen recording')
  for (const { jets } of [...groups, ...comparisons]) {
    assert(jets.complete && jets.idle, 'A recording lacks the power of the four jets, or starts with one on')
  }
  for (const group of groups) {
    checkCourse(group.course, plan)
    checkGroup(group, mode, population)
  }
  for (const { early, latest } of comparisons) {
    checkCourse(latest, plan)
    assert.deepEqual(early, latest, 'Champions were given different course lengths or gates')
  }
  return {
    firstSummary, groups: groups.length, comparisons: comparisons.length,
    firstGroup: groups[0], lastGroup: groups.length > 1 ? groups.at(-1) : undefined, lastComparison: comparisons.at(-1),
  }
}
