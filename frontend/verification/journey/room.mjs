import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resize } from './deck.mjs'

// From the smallest phone to a 4K screen. A layout can break above the width where everybody tests.
const widths = [320, 768, 1024, 1440, 1920, 2560, 3840]
const router = readFileSync(new URL('../../src/main.ts', import.meta.url), 'utf8')
const routes = [...router.matchAll(/\bpath: '(\/[\w/]*)'/g)].map(([, path]) => path)

/** Finds text that wraps over several lines in a narrow column with empty room beside it. Text that shares its row with something else may be narrow. */
function measure() {
  const room = el => {
    const { paddingLeft, paddingRight } = getComputedStyle(el)
    return el.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
  }
  const texts = [...document.querySelectorAll('main :is(p, li, dd, figcaption, label, h1, h2, h3)')]
    .filter(el => el.checkVisibility() && el.clientWidth > 1 && el.textContent.trim().length > 40)
  const squeezed = texts.filter(el => {
    const own = room(el), size = parseFloat(getComputedStyle(el).fontSize)
    const { top, bottom, height } = el.getBoundingClientRect()
    const alone = [...el.parentElement.children].every(other => {
      const box = other.getBoundingClientRect()
      return other === el || !box.width || box.bottom <= top + 1 || box.top >= bottom - 1
    })
    return alone && height > 4 * size && own < 24 * size && own < room(el.parentElement) / 2
  })
  return {
    texts: texts.length, wide: document.documentElement.scrollWidth - innerWidth,
    squeezed: squeezed.map(el => `${Math.round(room(el))} px of ${Math.round(room(el.parentElement))} px: ${el.textContent.trim().slice(0, 50)}`),
  }
}

/** Shows the open page at every width, and gives the number of texts it measured. */
export async function roomToRead(page) {
  const size = page.viewportSize()
  let texts = 0
  for (const width of widths) {
    await resize(page, { width, height: 960 })
    await page.evaluate(() => new Promise(drawn => requestAnimationFrame(() => requestAnimationFrame(drawn))))
    const found = await page.evaluate(measure)
    const place = ` in a window of ${width} px at ${await page.evaluate(() => location.hash)}`
    assert.deepEqual(found.squeezed, [], 'Text in a narrow column beside empty room' + place)
    assert(found.wide <= 0, 'The page is wider than its window' + place)
    texts += found.texts
  }
  await resize(page, size)
  return texts
}

/** A new player opens every page of the router in both languages. */
export async function roomOnEveryPage(page) {
  assert(routes.length > 4, 'The router no longer lists its pages in this way')
  const measured = {}
  for (const lang of ['en', 'fr']) {
    await page.evaluate(lang => localStorage.setItem('darwins-drones.display.v1', JSON.stringify({ lang })), lang)
    await page.reload()
    for (const route of routes) {
      await page.evaluate(route => { location.hash = '#' + route }, route)
      if (route === '/learn') await page.locator('.learn[data-status=sample]').waitFor()
      measured[lang + ' ' + route] = await roomToRead(page)
    }
  }
  return measured
}
