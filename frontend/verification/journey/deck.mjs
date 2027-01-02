import assert from 'node:assert/strict'

// A large screen opens one panel at a time beside the cave. A phone, or any small window, shows one
// calm screen instead. Its details lie over the cave in sheets, and nothing under a sheet can be pressed.
const openers = page => page.locator('.opener[aria-controls="deck-panel"]:visible')
export const compact = page => page.locator('.masthead.compact').isVisible()
/** Changes the window, then waits for the layout that goes with it. */
export async function resize(page, size) {
  await page.setViewportSize(size)
  const small = size.width <= 960 || size.height <= 528
  await page.locator(`.masthead${small ? '.compact' : ':not(.compact)'}`).waitFor()
}
const sheet = page => page.locator('.sheet:visible')
export const asked = page => new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('panel')
// The button that opened each sheet. The bot's is in the menu, so its sheet leads back to the menu's button.
// Between levels, Plan opens the simple choice first. The full plan lies over it and closes back to it.
const doors = { plan: '#open-plan', choose: '#open-plan', results: '#open-results', bot: '#open-menu', menu: '#open-menu', flight: '#open-flight' }

/** The training buttons take no press until they have been in sight for half a second in the place of others. For as long, a
 * new sheet takes no key, no tap close to the one that opened it and none over a button that it covers. So a player's second
 * tap starts and changes nothing. A script can be as quick as that tap, so it waits here first. */
export async function settled(page) {
  // A busy page has the buttons before anyone can see them.
  await page.evaluate(() => new Promise(drawn => requestAnimationFrame(() => requestAnimationFrame(drawn))))
  await new Promise(done => setTimeout(done, 600))
}

/** Presses a button that starts a level, until `done`. On a slow page even a press after that wait can come too early. The
 * button then blinks, and only then this presses again, as a player would. Nobody presses more than three times, or waits
 * longer than ten seconds. Gives the number of extra presses. */
export async function insist(target, press, done) {
  const button = await target.elementHandle(), until = performance.now() + 10_000
  await button.evaluate(el => {
    const { animate } = Element.prototype
    el.blinks = 0
    el.animate = function (...how) { el.blinks++; return animate.apply(el, how) }
  })
  let seen = 0, again = 0
  await press()
  while (!await done()) {
    assert(performance.now() < until, `The button did nothing. It blinked ${seen} times`)
    await new Promise(next => setTimeout(next, 50))
    const blinks = await button.evaluate(el => el.blinks)
    if (blinks === seen) continue
    await settled(target.page())
    // The second tap of a double tap can have started the level all the same.
    if (await done() || !await button.isVisible() || !await button.isEnabled()) continue
    seen = blinks
    assert(++again <= 2, 'The button still took no press the third time')
    await press()
  }
  return again
}

/** Waits until Train or a sheet takes a tap, which can be later than `settled` on a slow page. Then a tap that does nothing
 * is a fault. A mouse button that goes down in the same place asks without pressing anything. */
export async function ripe(target) {
  await target.evaluate(async button => {
    const until = performance.now() + 5000, { left, top, width, height } = button.getBoundingClientRect()
    const place = { bubbles: true, cancelable: true, detail: 1, clientX: left + width / 2, clientY: top + height / 2 }
    while (!button.dispatchEvent(new MouseEvent('mousedown', place))) {
      if (performance.now() > until) throw Error('It took no tap for five seconds')
      await new Promise(next => setTimeout(next, 50))
    }
  })
}

// Runs in the page. What has no box, although neither its own style nor anything around it hides it.
function lostParts() {
  const lost = [], parts = document.querySelectorAll('body :is(a, button, input, select, textarea, summary, label, legend, h1, h2, h3, p, li, dt, dd)')
  let seen = 0
  for (const part of parts) {
    if (part.getClientRects().length) { seen++; continue }
    let hidden = false
    for (let up = part; up && !hidden; up = up.parentElement) hidden = ['none', 'contents'].includes(getComputedStyle(up).display) && (up === part || getComputedStyle(up).display === 'none') ||
      !!up.parentElement?.matches('details:not([open])') && !up.matches('summary')
    if (!hidden) lost.push(part.dataset.testid || part.getAttribute('aria-label') || part.innerText?.trim().slice(0, 40) || part.tagName)
  }
  return { seen, lost }
}

/** Chromium can leave everything inside a CSS container without a size when its styles change. The player sees a gap, while
 * a script still finds the controls and can press them. So this looks for parts that are neither hidden nor there. */
export async function nothingLost(page, run, when) {
  const { seen, lost } = await page.evaluate(lostParts)
  assert.deepEqual(lost, [], 'These have no size: ' + when)
  assert(seen >= 5, 'Too little on the page to check: ' + when)
  const all = run.nothingLost ??= { checks: 0, parts: 0 }
  all.checks++
  all.parts += seen
}

/** Closes every sheet over the cave. Escape works from the first moment. */
export async function inspect(page) {
  if (await page.locator('#open-menu').isVisible()) {
    await page.locator('#open-menu').click()
    await settled(page)
  }
  await page.locator('.masthead nav a[href="#/bot/record"], .menu a[href="#/bot/record"]').press('Enter')
}

export async function deck(page) {
  for (let i = 0; i < 2 && await sheet(page).count(); i++) {
    const name = asked(page)
    await sheet(page).locator('.sheet-close').press('Escape')
    await page.waitForURL(() => asked(page) !== name, { waitUntil: 'commit' })
    if (asked(page) !== 'choose') await sheet(page).waitFor({ state: 'hidden' })
  }
  assert.equal(await sheet(page).count(), 0, 'More than two sheets lie over the cave')
}

/** The two or three questions that a small screen asks between levels. */
export async function choice(page) {
  if (!await page.locator('#open-full-plan').isVisible()) await openSheet(page, 'choose')
  return sheet(page)
}

async function openSheet(page, name) {
  await deck(page)
  await page.locator(doors[name] + ':visible').press('Enter')
  await sheet(page).waitFor()
  const further = name === 'bot' ? page.getByTestId('menu-bot') : name === 'plan' && asked(page) === 'choose' && page.locator('#open-full-plan')
  if (further) {
    await settled(page)
    await further.press('Enter')
    await page.waitForURL(() => asked(page) === name, { waitUntil: 'commit' })
  }
  await sheet(page).waitFor()
  await settled(page)
  // On a slow page the sheet can refuse taps for longer. Opened by a key, it takes all of them from the same moment.
  await ripe(sheet(page))
}

/** What a large screen shows under and in the cave: camera, speed, paths, recordings and visible pilots. */
export async function flightOptions(page) {
  if (await compact(page) && !await page.locator('.sheet [data-view=close]').isVisible()) await openSheet(page, 'flight')
}

/** The number of visible pilots. On a phone it's in the flight options, and in the plan until there is a flight. */
export async function visibleCount(page) {
  const count = page.locator('#visible-count')
  if (!await count.isVisible() && (await compact(page) || !await count.count())) {
    if (await page.locator('#open-flight').isVisible()) await flightOptions(page)
    else await panel(page, 'plan')
  }
  return count
}

export async function panel(page, name) {
  const small = await compact(page), body = page.locator('#panel-' + name)
  if (small) {
    if (!await body.isVisible()) {
      // A phone offers no results before the first flight, but an address can still ask for them.
      if (name === 'results' && !await page.locator(doors.results).isVisible()) {
        await deck(page)
        await page.evaluate(() => { location.hash = '#/?panel=results' })
        await settled(page)
      } else await openSheet(page, name)
    }
    return body.waitFor()
  }
  const tab = page.locator('#tab-' + name)
  if (await tab.isVisible()) {
    if (await tab.getAttribute('aria-selected') !== 'true') await tab.press('Enter')
  } else {
    await openers(page).nth(['bot', 'plan', 'results'].indexOf(name)).press('Enter')
  }
  await tab.and(page.locator('[aria-selected=true]')).waitFor()
  await body.and(page.locator('[role=tabpanel]')).waitFor()
  const tuning = body.locator('.tuning[aria-expanded=false]')
  if (name === 'plan' && await tuning.isVisible()) await tuning.press('Enter')
}

/** The sliders stand in groups that open one by one. The ones that a card or the player moved are open already. */
export async function openPart(panel, group) {
  const part = panel.locator(`details[data-group=${group}]`)
  if (await part.getAttribute('open') === null) await part.locator('summary').press('Enter')
}

export async function closePanel(page, from = page.locator('#deck-panel [role=tab][aria-selected=true], .sheet:visible .sheet-close')) {
  const small = await compact(page), name = asked(page)
  await from.press('Escape')
  await page.locator('#deck-panel').waitFor({ state: 'hidden' })
  if (small && asked(page) === 'choose') {
    // The full plan closes back to the choice, onto the button that opened it. That one closes to the calm screen.
    const back = page.locator('#open-full-plan:focus')
    await back.waitFor()
    await back.press('Escape')
    await sheet(page).waitFor({ state: 'hidden' })
  }
  await (small ? page.locator(doors[name]) : openers(page)).and(page.locator(':focus')).waitFor()
}

export async function revertDraft(page, field, original) {
  assert.notEqual(await field.inputValue(), original)
  await field.press('Escape')
  assert.equal(await field.inputValue(), original)
  assert(await field.and(page.locator(':focus')).isVisible(), 'Reverting a draft closed the panel or lost focus')
  await closePanel(page, field)
  await panel(page, 'plan')
}

// Measure the initial landing before a locator can scroll the cave into view.
export async function landing(page) {
  await page.locator('.scene').waitFor()
  const bounds = await page.evaluate(async () => {
    await document.fonts.ready
    const box = selector => {
      const { left, top, right, bottom } = document.querySelector(selector).getBoundingClientRect()
      return { left, top, right, bottom }
    }
    return {
      width: innerWidth, height: innerHeight, pageWidth: document.documentElement.scrollWidth,
      cave: box('.scene'), dock: box('[data-testid=dock]'), start: box('[data-testid=training-action]'),
    }
  })
  const { width, height, pageWidth, cave, dock, start } = bounds
  assert(pageWidth <= width)
  for (const box of [cave, dock, start]) {
    assert(box.left >= -0.5 && box.right <= width + 0.5 && box.left < box.right, 'Clipped deck')
    assert(box.top >= -0.5 && box.bottom <= height + 0.5 && box.top < box.bottom, 'Deck requires scrolling')
  }
  if (await compact(page)) {
    assert(cave.right - cave.left >= width - 1, 'Initial cave is not full width')
    assert(cave.bottom <= dock.top + 0.5, 'Dock covers the cave')
  } else {
    assert(cave.right <= dock.left + .5 && cave.right >= width * .55, 'Rail covers the cave')
    assert(cave.bottom >= height - 1, 'Cave should fill the window')
  }
  return bounds
}

export const rows = page => page.locator('.activity .history tbody tr')

// Read the same score rows and playback samples the player sees.
// Browser Back restores the Results panel and paused comparison. A phone then shows the cave again.
export async function record(page, read) {
  await panel(page, 'results')
  await page.locator('.results-panel a[href="#/bot/record"]').press('Enter')
  await page.locator('.activity').waitFor()
  const result = await read()
  await page.goBack()
  await page.locator('#panel-results').waitFor()
  await deck(page)
  return result
}

// The active dock title counts the generation in progress. Its data attribute
// counts only completed scores, including restored and interrupted levels.
export async function generation(page) {
  const completed = await page.getByTestId('dock').getAttribute('data-generation')
  assert(/^\d+$/.test(completed), 'Missing generation count: ' + completed)
  return Number(completed)
}

// The desktop journey is in English and the phone's is in French, so together they cover every size in
// both languages. The three short, wide windows are like a laptop at 125% zoom.
const windows = [[1366, 768], [961, 700], [1280, 500], [1180, 510], [1093, 510], [844, 390], [740, 360], [360, 740], [360, 640], [320, 568]]
// Windows where the panel opens beside the cave. At 961 px that leaves the strip at its narrowest.
const besidePanel = windows.slice(0, 2)
// Here the note about a first champion who flies on has just enough room, then too little. By then the first champion is
// the previous one, and her shorter name leaves the note enough room at 1024 px.
const besideComparison = [[1280, 720], [961, 700]]

// Runs in the page. Lists each control that overlaps another, leaves its bar or, in a pinned dock, is off screen.
// With larger text a wide, low window scrolls down to its dock, so that one may start below the screen.
async function crowded() {
  scrollTo({ top: 0, behavior: 'instant' })
  for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
  const inside = (box, edge) => box.left >= edge.left - .5 && box.right <= edge.right + .5
    && box.top >= edge.top - .5 && box.bottom <= edge.bottom + .5
  const find = (bar, selector) => {
    const root = document.querySelector(bar), edge = root.getBoundingClientRect()
    const controls = [...root.querySelectorAll(selector)].map(el => ({
      name: (el.getAttribute('aria-label') || el.innerText || el.className || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 30),
      button: el.matches('button'), box: el.getBoundingClientRect(), shown: el.checkVisibility({ visibilityProperty: true }),
    })).filter(({ box, shown }) => shown && box.width && box.height)
    const problems = controls.flatMap(({ name, box }, i) => [
      ...inside(box, edge) ? [] : [name + ' leaves ' + bar],
      ...controls.slice(i + 1).filter(({ box: other }) => box.left < other.right - .5 && box.right > other.left + .5
        && box.top < other.bottom - .5 && box.bottom > other.top + .5).map(other => name + ' overlaps ' + other.name),
    ])
    return { controls, problems }
  }
  const strip = find('.strip', '.plain > b, .plain > button, .switcher button, .timeline > *, .visible-bots > *, .tools > button, .sound button, .facts > span, .newest > span, .facts button, .sound-note')
  const dock = find('.dock', '.opener, .simplify, .report, .pace-control, .actions button, .beside, .door')
  const top = find('.masthead', '.brand, nav a, button')
  const pinned = !matchMedia('(min-width: 60.01rem) and (min-height: 33.01rem)').matches
  // innerWidth also counts a scrollbar, which could hide an overflow as wide as itself.
  const { clientWidth, scrollWidth, clientHeight, scrollHeight } = document.documentElement
  // Held sideways, a phone has the buttons in a column of their own, which can scroll too.
  const small = document.querySelector('.masthead').matches('.compact'), column = document.querySelector('.run-controls')
  const screen = { left: 0, top: 0, right: clientWidth, bottom: innerHeight }
  return {
    strip: strip.controls.length + document.querySelectorAll('.masthead .sound button').length, dock: dock.controls.length, small,
    problems: [
      ...strip.problems, ...dock.problems, ...top.problems,
      ...dock.controls.filter(({ button, box }) => pinned && button && !inside(box, screen)).map(({ name }) => name + ' is off screen'),
      ...scrollWidth > clientWidth ? ['The page is too wide'] : [],
      ...small && scrollHeight - clientHeight > 2 && !document.querySelector('.goes-on') ? ['The page goes on for ' + (scrollHeight - clientHeight) + ' px, and no arrow says so'] : [],
      ...small && column.scrollHeight - column.clientHeight > 2 && !column.matches('.more') ? ['The buttons go on for ' + (column.scrollHeight - column.clientHeight) + ' px, and no arrow says so'] : [],
    ],
  }
}

// Runs in the page. Under the timeline, a flight names up to three kinds of mark, and before the first flight an empty
// line holds the timeline's place. The buttons must sit equally low with that line, with no marks and with up to three
// kinds, or they would move from one flight to the next.
function buttonTops(words) {
  const strip = document.querySelector('.strip'), timeline = strip.querySelector('.timeline:not(.waits)'), real = timeline.querySelector('.key')
  // The copies need the attribute that scopes each component's styles.
  const make = (tag, className, like, namespace = 'http://www.w3.org/1999/xhtml') => {
    const el = document.createElementNS(namespace, tag)
    el.setAttribute([...like.attributes].find(({ name }) => name.startsWith('data-v-')).name, '')
    if (className) el.className = className
    return el
  }
  // On a small screen the timeline's own buttons and the dock lie right above and below that row, so its height must not change.
  const tools = strip.querySelector('.tools'), row = strip.querySelector('.controls')
  const top = () => (tools ? tools.getBoundingClientRect().top : row.getBoundingClientRect().bottom) - strip.getBoundingClientRect().top
  const line = make('div', 'timeline waits', strip), key = make('ul', 'key', timeline), tops = []
  timeline.before(line)
  timeline.style.display = 'none'
  tops.push(top())
  line.remove()
  timeline.style.display = ''
  if (real) real.style.display = 'none'
  tops.push(top())
  timeline.append(key)
  for (const word of words) {
    const kind = make('li', '', timeline), mark = make('svg', '', timeline, 'http://www.w3.org/2000/svg')
    Object.assign(mark.style, { width: '1em', height: '1em' })
    kind.append(mark, word)
    key.append(kind)
    tops.push(top())
  }
  key.remove()
  if (real) real.style.display = ''
  return tops
}

// Runs in the page. Gives the cave's height without the note about a first champion who flies on, then with it.
function caveHeights(note) {
  const early = document.querySelector('.legend .early'), shown = early.querySelector('small'), place = document.createComment('')
  const height = () => document.querySelector('.cave').getBoundingClientRect().height
  shown?.replaceWith(place)
  const heights = [height()], copy = early.appendChild(document.createElement('small'))
  copy.setAttribute([...document.querySelector('.strip').attributes].find(({ name }) => name.startsWith('data-v-')).name, '')
  copy.textContent = note
  heights.push(height())
  copy.remove()
  place.replaceWith(...shown ? [shown] : [])
  return heights
}

// Runs in the page. A small screen may be too short for both results of a comparison. Then an arrow has to say that the
// page goes on. Gives how many results are out of sight, without the note and with it, and whether the arrow shows.
async function resultsInView(note) {
  const early = document.querySelector('.legend .early'), shown = early.querySelector('small'), place = document.createComment('')
  const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame) }
  const seen = el => {
    const { left, top, width, height } = el.getBoundingClientRect()
    return [top + 2, top + height - 2].every(y => {
      const hit = document.elementFromPoint(left + width / 2, y)
      // Two lines can be so close that the empty edge of one line's letters reaches over the other. That covers nothing.
      return el.contains(hit) || hit?.matches('.legend b') && y < hit.getBoundingClientRect().top
    })
  }
  const look = async () => {
    scrollTo(0, 0)
    await settle()
    return { hidden: [...document.querySelectorAll('.legend b')].filter(el => !seen(el)).length, arrow: !!document.querySelector('.flightdeck.goes-on') }
  }
  shown?.replaceWith(place)
  const found = [await look()], copy = early.appendChild(document.createElement('small'))
  copy.setAttribute([...early.attributes].find(({ name }) => name.startsWith('data-v-')).name, '')
  copy.textContent = note
  found.push(await look())
  copy.remove()
  place.replaceWith(...shown ? [shown] : [])
  return found
}

// Tab goes through the strip as it looks: along each row, then down to the next one.
async function tabOrder(page, least) {
  const stops = [], problems = []
  await deck(page)
  await page.locator('.cave button').last().focus()
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate(() => {
      const el = document.activeElement
      if (!el.closest('.controls')) return
      const { left, top, bottom } = el.getBoundingClientRect()
      return { name: (el.getAttribute('aria-label') || el.innerText || el.tagName).trim(), left, top: scrollY + top, bottom: scrollY + bottom }
    })
    if (!stop && stops.length) break
    if (!stop) continue
    // Controls in one row can sit at different heights, for example above the help for a single pilot.
    const last = stops.at(-1), above = last && stop.bottom <= last.top, below = last && stop.top >= last.bottom
    if (last && (above || !below && stop.left < last.left)) problems.push('Tab goes back from ' + last.name + ' to ' + stop.name)
    stops.push(stop)
  }
  assert(stops.length >= least, 'Too few controls with Tab: ' + JSON.stringify(stops))
  return problems
}

// Runs in the page. Where the focus is, and whether all of it is above the buttons.
async function focusPlace() {
  for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame)
  const el = document.activeElement, box = el.getBoundingClientRect(), bar = document.querySelector('.dock').getBoundingClientRect()
  return {
    name: (el.getAttribute('aria-label') || el.innerText).trim().slice(0, 30), dock: !!el.closest('.dock'),
    seen: box.top >= -.5 && box.bottom <= bar.top + .5, top: box.top, bottom: box.bottom, bar: bar.top, scroll: scrollY,
    margin: getComputedStyle(el).scrollMarginBottom, above: document.querySelector('.cave').getBoundingClientRect().top + scrollY,
    // The browser can scroll a box that only hides what stands out of it. That would push the picture out of the cave.
    pushed: [...document.querySelectorAll('main *')]
      .filter(part => (part.scrollTop || part.scrollLeft) && (part.closest('.cave') || /hidden/.test(getComputedStyle(part).overflow)))
      .map(part => part.className + ' by ' + part.scrollLeft + ', ' + part.scrollTop),
  }
}

// The bar at the bottom of a phone grows with larger text and more buttons. Tab must never stop behind it, and the bar
// must never grow over the focus.
export async function focusInView(page, run) {
  const viewport = page.viewportSize(), hidden = []
  let checked = 0
  const larger = on => page.evaluate(on => document.documentElement.toggleAttribute('data-large', on), on)
  await deck(page)
  try {
    await larger(true)
    for (const [width, height] of [[360, 740], [360, 640], [320, 568], [800, 600]]) {
      await resize(page, { width, height })
      await page.locator('#open-menu').focus()
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press('Tab')
        const stop = await page.evaluate(focusPlace)
        if (stop.dock) break
        checked++
        if (!stop.seen || stop.pushed.length) hidden.push({ width, height, ...stop })
        for (const on of [false, true]) {
          await larger(on)
          const after = await page.evaluate(focusPlace)
          if (!after.seen || after.pushed.length) hidden.push({ width, height, after: on ? 'larger text' : 'normal text', ...after })
        }
      }
    }
  } finally {
    await larger(false)
    await resize(page, viewport)
  }
  run.focusInView = { checked, hidden }
  assert.deepEqual(hidden, [], 'The keyboard focus stops behind the buttons, or moves the picture in the cave')
  assert(checked >= 12, 'Too few stops above the buttons: ' + checked)
}

/** With larger text on the smallest screens, every card of the simple choice and the buttons under it can still be scrolled
 * into view as a whole, and pressed there. */
export async function cardsInView(page, run) {
  const viewport = page.viewportSize(), hidden = []
  const larger = on => page.evaluate(on => document.documentElement.toggleAttribute('data-large', on), on)
  let checked = 0
  try {
    await larger(true)
    for (const [width, height] of [[320, 568], [568, 320], [667, 375]]) {
      await resize(page, { width, height })
      // The sheet measures itself after the page has its new size.
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
      const seen = await sheet(page).evaluate(sheet => [...sheet.querySelectorAll('label:has(input), .card-slots button, .sheet-foot button')].map(card => {
        card.scrollIntoView({ block: 'nearest', behavior: 'instant' })
        const { left, top, right, bottom } = card.getBoundingClientRect(), box = card.closest('.sheet-foot, .sheet-body').getBoundingClientRect(), whole = sheet.getBoundingClientRect()
        const over = [[(left + right) / 2, top + 6], [(left + right) / 2, (top + bottom) / 2], [(left + right) / 2, bottom - 6]].map(place => document.elementFromPoint(...place))
        return { card: card.innerText.trim(), fits: over.every(part => card.contains(part)) && Math.max(box.top, whole.top) <= top + 1 && bottom <= Math.min(box.bottom, whole.bottom, innerHeight) + 1 }
      }))
      checked += seen.length
      hidden.push(...seen.filter(({ fits }) => !fits).map(({ card }) => ({ width, height, card })))
    }
  } finally {
    await larger(false)
    await resize(page, viewport)
  }
  await sheet(page).locator('.sheet-body').evaluate(body => { body.scrollTop = body.parentElement.scrollTop = 0 })
  run.cardsInView = { checked: checked + (run.cardsInView?.checked ?? 0), hidden }
  assert.deepEqual(hidden, [], 'A card of the choice can’t be seen as a whole')
}

// The choice, the full plan, Results and the flight options open right under the finger. The second tap of a double tap must
// press nothing there.
export async function doubleTaps(page, run) {
  const viewport = page.viewportSize(), wait = ms => new Promise(done => setTimeout(done, ms)), taps = run.doubleTaps = []
  const cards = page.locator('.sheet:visible #open-cards'), full = page.locator('#open-full-plan')
  const choices = () => page.locator('.sheet:visible').evaluate(sheet => [...sheet.querySelectorAll('input, select, [aria-pressed], .card-slots button')]
    .map(part => part.getAttribute(part.closest('.card-slots') ? 'aria-label' : 'aria-pressed') ?? (/radio|checkbox/.test(part.type) ? part.checked : part.value)))
  const middle = async (part, across = .5) => {
    const { x, y, width, height } = await part.boundingBox()
    return [x + width * across, y + height / 2]
  }
  const finger = door => middle(page.locator(doors[door]))
  const show = { choose: choice, results: page => panel(page, 'results'), flight: flightOptions }
  // What a press there would reach, once the sheet is open.
  const reached = point => page.evaluate(([x, y]) => {
    const part = document.elementFromPoint(x, y).closest('.sheet-shade, .sheet label:has(input), .sheet :is(button, input, select, a)')
    return part && { cards: part.id === 'open-cards', link: part.localName === 'a', foot: !!part.closest('.sheet-foot'), name: part.className === 'sheet-shade' ? 'outside the sheet' : part.innerText || part.getAttribute('aria-label') || part.type }
  }, point)
  // What a sheet holds depends on the level. This finds the height of the window that puts one of these under the button.
  // The foot of the choice stays at the bottom, so Train or the full plan can lie there at any height. A tap on either does more.
  async function aim(door, [width, height], parts) {
    for (let i = 0; i < 4; i++) {
      await deck(page)
      await resize(page, { width, height })
      const point = await finger(door)
      await show[door](page)
      const target = await reached(point), { y, height: tall } = await parts.first().boundingBox()
      if (target?.cards || target?.link || target?.foot) return { size: [width, height] }
      height = Math.round(height + y + tall / 2 - point[1])
    }
    assert.fail(`Nothing to press under ${door}, up to a height of ${height}`)
  }
  await panel(page, 'plan')
  const original = await choices(), courses = page.locator('.sheet:visible input[name$="-style"]'), sections = page.locator('.sheet:visible [data-testid="route-section"]')
  const course = await courses.evaluateAll(all => all.findIndex(style => style.checked))
  const section = await sections.evaluateAll(all => all.findIndex(part => part.ariaPressed === 'true'))
  // The course that the game starts with. The parts of a custom one push the cards far below the button.
  await page.locator('.sheet:visible input[value="chamber"]').check()
  const results = await aim('results', [430, 932], page.locator('.sheet a:visible'))
  // A second tap on her cards would open a whole page.
  const { size } = await aim('choose', [360, 740], cards)
  await panel(page, 'plan')
  try {
    for (const [door, [width, height]] of [['choose', size], ['flight', [360, 740]], ['results', results.size]]) {
      await resize(page, { width, height })
      await show[door](page)
      const ours = await choices()
      await deck(page)
      const point = await finger(door)
      for (const gap of [120, 200, 300]) {
        await page.touchscreen.tap(...point)
        await wait(gap)
        await page.touchscreen.tap(...point)
        await wait(300)
        taps.push({ door, gap, size: [width, height], ...await page.locator('.sheet:visible').count() ? await reached(point) : { closed: true } })
        const at = JSON.stringify(taps.at(-1))
        assert(taps.at(-1).name, 'The second tap closed the sheet, or had nothing under it: ' + at)
        assert.deepEqual(await choices(), ours, 'The second tap changed something: ' + at)
        assert.equal(new URL(page.url()).hash, '#/?panel=' + door, 'The second tap left the sheet: ' + at)
        await deck(page)
      }
    }
    // Plan, then quickly another button. That tap was meant for the button, not for what has just covered it.
    await resize(page, { width: 360, height: 740 })
    await choice(page)
    const ours = await choices(), brain = await reached(await middle(page.locator('#open-brain')))
    assert(brain && brain.name !== 'outside the sheet', 'Nothing to press lies over Brain, so this proves nothing')
    await deck(page)
    for (const other of ['#open-brain', doors.results, doors.flight]) for (const gap of [150, 250]) {
      const [first, second] = [await finger('choose'), await middle(page.locator(other))]
      await page.touchscreen.tap(...first)
      await wait(gap)
      await page.touchscreen.tap(...second)
      await wait(300)
      taps.push({ door: 'choose', other, gap, ...await reached(second) })
      const at = JSON.stringify(taps.at(-1))
      assert.equal(asked(page), 'choose', 'A quick tap on a covered button left the choice: ' + at)
      assert.deepEqual(await choices(), ours, 'A quick tap on a covered button changed the choice: ' + at)
      await deck(page)
    }
    // From the choice to the full plan and back again, one sheet takes the place of another right under the finger. The second
    // tap comes in the same place, or on Train, which the full plan has just covered.
    for (const [other, button] of [['Full plan', full], ['Train', page.getByTestId('choice-train')]]) {
      let door, home, point, simple, plan, under
      for (const height of [740, 700, 660, 620, 780, 820]) {
        await deck(page)
        await resize(page, { width: 360, height })
        await choice(page)
        // The settings stand in two columns, with a gap in the middle.
        ;[door, point, simple] = [await middle(full, .75), await middle(button, .75), await choices()]
        await panel(page, 'plan')
        ;[home, plan, under] = [await middle(page.locator('.sheet:visible .sheet-close')), await choices(), await reached(point)]
        if (under?.name) break
      }
      assert(under?.name, `No setting of the full plan lies over ${other}, so this proves nothing`)
      const back = async () => {
        await settled(page)
        await page.touchscreen.tap(...home)
        await full.waitFor()
      }
      await back()
      for (const gap of [120, 200, 300]) for (const [first, second, name, ours] of [[door, point, 'plan', plan], [home, home, 'choose', simple]]) {
        await settled(page)
        await page.touchscreen.tap(...first)
        await wait(gap)
        await page.touchscreen.tap(...second)
        await wait(300)
        taps.push({ door: name === 'plan' ? 'full plan' : 'back to the choice', other, gap, ...await reached(second) })
        const at = JSON.stringify(taps.at(-1))
        assert.equal(asked(page), name, 'The second tap left the sheet: ' + at)
        assert.deepEqual(await choices(), ours, 'The second tap changed something: ' + at)
      }
    }
    await deck(page)
    await resize(page, { width: 360, height: 740 })
    // A quick tap in another place is meant, and one on Menu itself doesn't close it again.
    const menu = await finger('menu')
    await page.touchscreen.tap(...menu)
    const { x, y, width, height } = await page.getByTestId('menu-bot').boundingBox()
    await deck(page)
    for (const [second, opens] of [[menu, 'menu'], [[x + width / 2, y + height / 2], 'bot']]) {
      await page.touchscreen.tap(...menu)
      await wait(150)
      await page.touchscreen.tap(...second)
      await wait(300)
      assert.equal(new URL(page.url()).hash, '#/?panel=' + opens, 'Menu and a second tap after 150 ms')
      assert(await page.locator('.sheet:visible').count(), 'The second tap closed ' + opens)
      await deck(page)
    }
  } finally {
    await resize(page, { width: size[0], height: size[1] })
    await panel(page, 'plan')
    await courses.nth(course).check()
    // The planner opens on its first section again.
    if (section >= 0) await sections.nth(section).tap()
    const restored = await choices()
    await deck(page)
    await resize(page, viewport)
    assert.deepEqual(restored, original, 'The plan is not as it was before the double taps')
  }
}

export async function controlsFit(page, run, state, largeText) {
  if (run.fallback) return
  await deck(page)
  const viewport = page.viewportSize(), started = performance.now(), problems = []
  let checked = 0, timelines = 0, panels = 0, results = 0
  async function check([width, height], extra) {
    await resize(page, { width, height })
    // A phone turned into a desktop keeps the simple view. Check it before exposing every control.
    if (await page.locator('.flightdeck.simple:not(.compact)').count()) {
      const simple = await page.evaluate(crowded)
      assert.deepEqual(simple.problems, [], 'Crowded controls in simple view')
      await panel(page, 'plan')
      await closePanel(page)
    }
    const found = await page.evaluate(crowded)
    const place = width + 'x' + height + extra + ': '
    // A small window shows Play, the slider and the options. Everything else is in a sheet.
    assert(found.strip >= (found.small ? 3 : 10) && found.dock >= 2, place + 'too few controls to check, ' + JSON.stringify(found))
    problems.push(...found.problems.map(problem => place + problem))
    if (await page.locator('.timeline:not(.waits)').count()) {
      const tops = await page.evaluate(buttonTops, run.fr ? ['Point franchi', 'Choc', 'Zéro PV'] : ['Checkpoint', 'Impact', 'Out of HP'])
      if (Math.max(...tops) - Math.min(...tops) > .6) problems.push(place + 'the timeline moves the buttons: ' + tops)
      timelines++
    }
    if (found.small && await page.locator('.legend').count()) {
      for (const { hidden, arrow } of await page.evaluate(resultsInView, run.fr ? 'rediffusion plus courte' : 'the replay is shorter')) {
        if (hidden && !arrow) problems.push(place + hidden + ' results are out of sight, and no arrow says so')
        if (hidden && !extra && width >= 360) problems.push(place + hidden + ' results are out of sight at the normal text size')
      }
      results++
    }
    checked++
    return { place, small: found.small }
  }
  try {
    for (const large of [false, true]) {
      const text = large ? ' with larger text' : ''
      if (large) await largeText(page, run.fr, true)
      for (const size of windows) {
        const { place, small } = await check(size, text)
        // In these windows the timeline has its own row. On a small one Tab must reach every control that is on.
        // Play is off while the training waits.
        const least = small ? await page.locator('.controls :is(button, input):enabled:visible').count() : 5
        if (!large && size[0] < 1000) problems.push(...(await tabOrder(page, Math.max(2, least))).map(problem => place + problem))
      }
      await resize(page, viewport)
      // A phone has no button that opens the panel, so only the English journey does this.
      const beside = { 'paused group': besidePanel, comparison: besideComparison }[state]
      if (beside && !await compact(page)) {
        const open = await page.locator('#deck-panel').isVisible()
        if (!open) await panel(page, 'results')
        for (const size of beside) {
          const { place } = await check(size, text + ' beside the panel')
          if (state !== 'comparison') continue
          const [without, noted] = await page.evaluate(caveHeights, 'the replay is shorter')
          if (Math.abs(without - noted) > .6) problems.push(place + 'the note takes ' + (without - noted) + ' px from the cave')
        }
        await resize(page, viewport)
        if (!open) await closePanel(page)
        panels++
      }
    }
  } finally {
    await resize(page, viewport)
    if (await page.locator('html[data-large]').count()) await largeText(page, run.fr, false)
  }
  ;(run.controlsFit ??= {})[state] = { windows: checked, timelines, results, ms: Math.round(performance.now() - started), problems }
  assert.deepEqual(problems, [], 'Crowded controls in the ' + state)
  if (state === 'comparison') {
    assert.equal(timelines, checked, 'A comparison without a timeline to check')
    assert(results >= 10, 'A comparison on a small screen without results to check')
  }
  if (!run.fr && state !== 'stopped level') assert.equal(panels, 2, 'No window with an open panel in the ' + state)
}

// Runs in the page while the erase dialog is open. Its buttons must be on screen before anything scrolls,
// leave room for the text, and never cover the last line.
async function dialogProblems() {
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
  const dialog = document.querySelector('.release-dialog'), choices = dialog.querySelector('.choices')
  const buttons = [...choices.querySelectorAll('button')], lines = dialog.querySelectorAll('p')
  const box = el => el.getBoundingClientRect(), problems = []
  if (dialog.scrollTop) problems.push('it opens scrolled')
  for (const el of [dialog, ...buttons]) {
    const { left, top, right, bottom } = box(el)
    if (left < -.5 || top < -.5 || right > document.documentElement.clientWidth + .5 || bottom > innerHeight + .5) problems.push((el === dialog ? 'the dialog' : el.innerText) + ' is off screen')
  }
  for (const el of buttons) if (box(el).bottom > box(dialog).bottom + .5) problems.push(el.innerText + ' is below the dialog')
  const room = Math.round(box(choices).top - box(dialog).top)
  if (room < 150) problems.push('only ' + room + ' px for the text')
  dialog.scrollTop = dialog.scrollHeight
  if (box(lines[lines.length - 1]).bottom > box(choices).top + .5) problems.push('the buttons cover the last line')
  dialog.scrollTop = 0
  return problems
}

export async function dialogFits(page, run) {
  const viewport = page.viewportSize(), started = performance.now(), problems = []
  // Display settings can't open above the dialog, so this sets the attribute that Larger text sets.
  const largeText = on => page.evaluate(on => { document.documentElement.toggleAttribute('data-large', on) }, on)
  try {
    for (const large of [false, true]) {
      await largeText(large)
      for (const [width, height] of [[1093, 510], [844, 390], [360, 640]]) {
        await resize(page, { width, height })
        const place = width + 'x' + height + (large ? ' with larger text: ' : ': ')
        problems.push(...(await page.evaluate(dialogProblems)).map(problem => place + problem))
      }
    }
  } finally {
    await largeText(false)
    await resize(page, viewport)
  }
  run.dialogFits = { windows: 6, ms: Math.round(performance.now() - started), problems }
  assert.deepEqual(problems, [], 'The erase dialog does not fit')
}
