import assert from 'node:assert/strict'

// The phone has persistent tabs. The desktop dock opens one panel at a time.
const openers = page => page.locator('.opener[aria-controls="deck-panel"]:visible')
export async function panel(page, name) {
  const tab = page.locator('#tab-' + name)
  if (await tab.isVisible()) {
    if (await tab.getAttribute('aria-selected') !== 'true') await tab.press('Enter')
  } else {
    await openers(page).nth(['bot', 'plan', 'results'].indexOf(name)).press('Enter')
  }
  await tab.and(page.locator('[aria-selected=true]')).waitFor()
  await page.locator('#panel-' + name + '[role=tabpanel]').waitFor()
}

export async function closePanel(page, from = page.locator('#deck-panel [role=tab][aria-selected=true]')) {
  if (!await openers(page).count()) return
  await from.press('Escape')
  await page.locator('#deck-panel').waitFor({ state: 'hidden' })
  await openers(page).and(page.locator(':focus')).waitFor()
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
  assert(cave.right - cave.left >= width - 1, 'Initial cave is not full width')
  assert(cave.bottom <= dock.top + 0.5, 'Dock covers the cave')
  return bounds
}

export const rows = page => page.locator('.activity .history tbody tr')

// Read the same score rows and playback samples the player sees.
// Browser Back restores the Results panel and paused comparison.
export async function record(page, read) {
  await panel(page, 'results')
  await page.locator('.results-panel a[href="#/bot/record"]').press('Enter')
  await page.locator('.activity').waitFor()
  const result = await read()
  await page.goBack()
  await page.locator('#panel-results').waitFor()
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
const windows = [[1366, 768], [961, 700], [1280, 500], [1180, 510], [1093, 510], [844, 390], [360, 640], [320, 568]]
// Windows where the panel opens beside the cave. At 961 px that leaves the strip at its narrowest.
const besidePanel = windows.slice(0, 2)
// Here the note about a first champion who flies on has just enough room, then too little.
const besideComparison = [[1280, 720], [1024, 768]]

// Runs in the page. Lists each control that overlaps another, leaves its bar or, in a pinned dock, is off screen.
// With larger text a wide, low window scrolls down to its dock, so that one may start below the screen.
async function crowded() {
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
  scrollTo({ top: 0, behavior: 'instant' })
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
  const strip = find('.strip', '.switcher button, .timeline > *, .visible-bots > *, .tools > button, .sound button, .facts > span, .newest > span, .facts button, .sound-note')
  const dock = find('.dock', '.opener, .report, .pace-control, .actions button')
  const pinned = !matchMedia('(min-width: 60.01rem) and (min-height: 33.01rem)').matches
  // innerWidth also counts a scrollbar, which could hide an overflow as wide as itself.
  const { clientWidth, scrollWidth } = document.documentElement
  const screen = { left: 0, top: 0, right: clientWidth, bottom: innerHeight }
  return {
    strip: strip.controls.length, dock: dock.controls.length,
    problems: [
      ...strip.problems, ...dock.problems,
      ...dock.controls.filter(({ button, box }) => pinned && button && !inside(box, screen)).map(({ name }) => name + ' is off screen'),
      ...scrollWidth > clientWidth ? ['The page is too wide'] : [],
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
  const top = () => strip.querySelector('.tools').getBoundingClientRect().top - strip.getBoundingClientRect().top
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

// Tab goes through the strip as it looks: along each row, then down to the next one.
async function tabOrder(page) {
  const stops = [], problems = []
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
  assert(stops.length >= 5, 'Too few controls with Tab: ' + JSON.stringify(stops))
  return problems
}

export async function controlsFit(page, run, state, largeText) {
  if (run.fallback) return
  const viewport = page.viewportSize(), started = performance.now(), problems = []
  let checked = 0, timelines = 0, panels = 0
  async function check([width, height], extra) {
    await page.setViewportSize({ width, height })
    const found = await page.evaluate(crowded)
    const place = width + 'x' + height + extra + ': '
    assert(found.strip >= 10 && found.dock >= 2, place + 'too few controls to check, ' + JSON.stringify(found))
    problems.push(...found.problems.map(problem => place + problem))
    if (await page.locator('.timeline:not(.waits)').count()) {
      const tops = await page.evaluate(buttonTops, run.fr ? ['Point franchi', 'Choc', 'Zéro PV'] : ['Checkpoint', 'Impact', 'Out of HP'])
      if (Math.max(...tops) - Math.min(...tops) > .6) problems.push(place + 'the timeline moves the buttons: ' + tops)
      timelines++
    }
    checked++
    return place
  }
  try {
    for (const large of [false, true]) {
      const text = large ? ' with larger text' : ''
      if (large) await largeText(page, run.fr, true)
      for (const size of windows) {
        const place = await check(size, text)
        // In these windows the timeline has its own row.
        if (!large && size[0] < 1000) problems.push(...(await tabOrder(page)).map(problem => place + problem))
      }
      await page.setViewportSize(viewport)
      // A phone has no button that opens the panel, so only the English journey does this.
      const beside = { 'paused group': besidePanel, comparison: besideComparison }[state]
      if (beside && await openers(page).count()) {
        const open = await page.locator('#deck-panel').isVisible()
        if (!open) await panel(page, 'results')
        for (const size of beside) {
          const place = await check(size, text + ' beside the panel')
          if (state !== 'comparison') continue
          const [without, noted] = await page.evaluate(caveHeights, 'still flying at the end')
          if (Math.abs(without - noted) > .6) problems.push(place + 'the note takes ' + (without - noted) + ' px from the cave')
        }
        await page.setViewportSize(viewport)
        if (!open) await closePanel(page)
        panels++
      }
    }
  } finally {
    await page.setViewportSize(viewport)
    if (await page.locator('html[data-large]').count()) await largeText(page, run.fr, false)
  }
  ;(run.controlsFit ??= {})[state] = { windows: checked, timelines, ms: Math.round(performance.now() - started), problems }
  assert.deepEqual(problems, [], 'Crowded controls in the ' + state)
  if (state === 'comparison') assert.equal(timelines, checked, 'A comparison without a timeline to check')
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
        await page.setViewportSize({ width, height })
        const place = width + 'x' + height + (large ? ' with larger text: ' : ': ')
        problems.push(...(await page.evaluate(dialogProblems)).map(problem => place + problem))
      }
    }
  } finally {
    await largeText(false)
    await page.setViewportSize(viewport)
  }
  run.dialogFits = { windows: 6, ms: Math.round(performance.now() - started), problems }
  assert.deepEqual(problems, [], 'The erase dialog does not fit')
}
