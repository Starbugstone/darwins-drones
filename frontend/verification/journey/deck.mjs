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
