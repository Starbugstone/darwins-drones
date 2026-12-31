import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resize } from './deck.mjs'

// From the smallest phone to a 4K screen. A layout can break above the width where everybody tests.
const widths = [320, 768, 1024, 1440, 1920, 2560, 3840]
const router = readFileSync(new URL('../../src/main.ts', import.meta.url), 'utf8')
const paths = [...router.matchAll(/\bpath\s*:\s*(['"`])(.*?)\1/g)].map(([, , path]) => path)
const routes = paths.filter(path => !path.includes(':'))

/** Finds text that wraps over several lines in a narrow column with empty room beside it. The narrow box can be the text or
 * any box around it. Something else on the same row, at any of those levels, ends the search: the text may then be narrow. */
function measure() {
  const room = el => {
    const { paddingLeft, paddingRight } = getComputedStyle(el)
    return el.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
  }
  const alone = el => {
    const { top, bottom } = el.getBoundingClientRect()
    return [...el.parentElement.children].every(other => {
      const box = other.getBoundingClientRect()
      return other === el || !box.width || box.bottom <= top + 1 || box.top >= bottom - 1
    })
  }
  const available = el => {
    let most = room(el)
    for (let box = el; box !== document.documentElement && alone(box); box = box.parentElement) most = Math.max(most, room(box.parentElement))
    return most
  }
  const texts = [...document.querySelectorAll('main :is(p, li, dd, figcaption, label, h1, h2, h3)')]
    .filter(el => el.checkVisibility() && el.clientWidth > 1 && el.textContent.trim().length > 40)
  const squeezed = texts.filter(el => {
    const own = room(el), size = parseFloat(getComputedStyle(el).fontSize)
    return el.offsetHeight > 4 * size && own < 24 * size && own < available(el) / 2
  })
  return {
    texts: texts.length, wide: document.documentElement.scrollWidth - innerWidth,
    squeezed: squeezed.map(el => `${Math.round(room(el))} px of ${Math.round(available(el))} px: ${el.textContent.trim().slice(0, 50)}`),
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
  assert.equal(paths.length, router.match(/\bpath\s*:/g)?.length, 'Write each path of the router as plain text, so this check can open its page')
  assert.deepEqual(paths.filter(path => path.includes(':')), ['/:pathMatch(.*)*'], 'Give this check an example of each path with a parameter')
  const measured = {}
  for (const lang of ['en', 'fr']) {
    await page.evaluate(lang => localStorage.setItem('darwins-drones.display.v1', JSON.stringify({ lang })), lang)
    await page.reload()
    for (const route of routes) {
      await page.evaluate(route => { location.hash = '#' + route }, route)
      if (route === '/learn') await page.locator('.learn[data-status=sample]').waitFor()
      measured[lang + ' ' + route] = await roomToRead(page)
      assert.equal(await page.evaluate(() => location.hash), '#' + route, 'This address shows another page, so its own was never measured')
    }
  }
  return measured
}
