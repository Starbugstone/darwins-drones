import { expect, it } from 'vitest'
import { h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import ReplayTimeline from './components/ReplayTimeline.vue'
import { fitMarks, flightMarks, markSize, type FlightMark } from './flightMarks'
import type { FlightEvent } from './types'

const list = (...events: [FlightEvent['kind'], number][]) => events.map(([kind, t]): FlightEvent => ({ kind, t }))
const brief = (marks: FlightMark[]) => marks.map(({ kind, t, number }) => [kind, t, ...number ? [number] : []])

it('numbers the checkpoints, joins a scrape into one hit and skips what needs no mark', () => {
  expect(flightMarks()).toEqual([])
  expect(brief(flightMarks(list(
    ['progress', 100], ['impact', 300], ['checkpoint', 700], ['impact', 750], ['impact', 1100], ['impact', 1599],
    ['checkpoint', 1700], ['impact', 2099], ['finish', 3000],
  )))).toEqual([['impact', 300], ['checkpoint', 700, 1], ['checkpoint', 1700, 2], ['impact', 2099], ['finish', 3000]])
  expect(flightMarks(list(['progress', 100], ['timeout', 9000]))).toEqual([])
  // The hit that takes the last HP is the end of the flight. An earlier scrape keeps its own mark.
  expect(brief(flightMarks(list(['impact', 900], ['loss', 900])))).toEqual([['loss', 900]])
  expect(brief(flightMarks(list(['impact', 600], ['impact', 900], ['loss', 900])))).toEqual([['impact', 600], ['loss', 900]])
})

it.each([1.5, 3, 6, 20])('never lets two marks touch on a slider %s times as long as it is high', room => {
  for (const last of ['finish', 'loss'] as const) {
    const events = list(...Array.from({ length: 40 }, (_, i): [FlightEvent['kind'], number] =>
      [i % 7 === 6 ? 'checkpoint' : 'impact', 250 * i + (i * 37) % 90]), [last, 10_000])
    const all = flightMarks(events)
    const shown = fitMarks(all, 10_000, room)
    // The ending is always there, at the very end.
    expect(shown.at(-1)).toMatchObject({ kind: last, at: 100 })
    const lanes = {
      course: shown.filter(mark => mark.kind === 'checkpoint' || mark.kind === 'finish'),
      health: shown.filter(mark => mark.kind === 'impact' || mark.kind === 'loss'),
    }
    for (const lane of ['course', 'health'] as const) {
      const places = lanes[lane].map(mark => room * mark.at / 100)
      places.slice(1).forEach((x, i) => expect(x - places[i]!).toBeGreaterThanOrEqual(markSize[lane] - 1e-9))
    }
    // A number always names its own checkpoint, also when others are left out.
    for (const mark of shown) expect(all).toContainEqual({ kind: mark.kind, t: mark.t, ...mark.number && { number: mark.number } })
  }
})

it('keeps every mark when there is room', () => {
  const marks = flightMarks(list(['checkpoint', 2000], ['impact', 2100], ['checkpoint', 6000], ['impact', 8000], ['loss', 9000]))
  expect(fitMarks(marks, 9000, 8)).toHaveLength(5)
})

const events = list(['progress', 90], ['impact', 1240], ['checkpoint', 2340], ['impact', 4000], ['checkpoint', 5100], ['finish', 6070])
const show = (lang: 'en' | 'fr', recorded?: FlightEvent[]) => renderToString(h(ReplayTimeline, {
  lang, time: 0, duration: 6070, playing: true, frozen: false, speed: 1, events: recorded,
  format: (ms: number) => (ms / 1000).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
}))

it.each([
  ['en', 'Marks in this flight', ['Checkpoint: 1 at 2.3 s, 2 at 5.1 s', 'Finish: 6.1 s', 'Impact: 1.2 s, 4.0 s'], 'Out of HP: 3.0 s'],
  ['fr', 'Repères de ce vol', ['Point franchi : 1 à 2,3 s, 2 à 5,1 s', 'Arrivée : 6,1 s', 'Choc : 1,2 s, 4,0 s'], 'Zéro PV : 3,0 s'],
] as const)('explains only the marks of this flight, in words and with their times, in %s', async (lang, label, words, lost) => {
  const html = (await show(lang, events)).replace(/<!--.*?-->/g, '')
  const key = html.match(/<ul class="key" aria-label="([^"]+)".*?<\/ul>/s)!
  expect(key[1]).toBe(label)
  // The slider reads out the lines themselves. The list's own label would replace them.
  const ids = [...key[0].matchAll(/<li id="([^"]+)"/g)].map(([, id]) => id)
  expect(ids).toHaveLength(words.length)
  expect(html).toContain(`aria-describedby="${ids.join(' ')}"`)
  const items = (list: string) => [...list.matchAll(/<li.*?<\/li>/gs)].map(([item]) => item.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]*>/g, '').trim())
  expect(items(key[0])).toEqual(words)
  // A shape or a number tells the marks apart, never colour alone.
  const marks = html.match(/class="marks".*?<\/span>/s)![0]
  expect([...marks.matchAll(/data-mark="(\w+)"/g)].map(([, kind]) => kind)).toEqual(['impact', 'checkpoint', 'impact', 'checkpoint', 'finish'])
  expect([...marks.matchAll(/<text[^>]*>(\d)<\/text>/g)].map(([, n]) => n)).toEqual(['1', '2'])
  expect(items((await show(lang, list(['loss', 3000]))).replace(/<!--.*?-->/g, ''))).toEqual([lost])
  // On a narrow slider the flag pushes the last checkpoint out. Its line stays, without a symbol.
  const late = (await show(lang, list(['checkpoint', 6000], ['finish', 6070]))).replace(/<!--.*?-->/g, '')
  expect([...late.match(/<ul.*<\/ul>/s)![0].matchAll(/<li.*?<\/li>/gs)].map(([item]) => [/^<li[^>]*visually-hidden/.test(item), item.includes('<svg')]))
    .toEqual([[true, false], [false, true]])
  // Older recordings and a flight without events show no key and no empty list.
  for (const none of [undefined, [], list(['timeout', 6070])]) {
    const bare = await show(lang, none)
    expect(bare).not.toMatch(/<ul|aria-describedby|data-mark/)
  }
})
