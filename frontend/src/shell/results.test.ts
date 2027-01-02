import { expect, it } from 'vitest'
import { createSSRApp, h, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { share } from '../activity/measurements'
import Activity from '../components/Activity.vue'
import Results from '../components/Results.vue'
import type { Run, Snapshot } from '../types'
import ResultsPanel from './ResultsPanel.vue'

const RouterLink = { props: ['to'], render() { return h('a', {}, this.$slots.default?.()) } } as Component
const render = (page: Component, props: Record<string, unknown>) => renderToString(createSSRApp(page, props).component('RouterLink', RouterLink))
const plain = (html: string) => html.replace(/<!--.*?-->/gs, '').replace(/\s/g, ' ')

function generation(finished: number, population: number): Snapshot {
  return {
    generation: 1, population, evaluated: population, done: false,
    summary: { best: 1, median: 0, completion: finished / (population * 3), progress: .5, meanHp: 1, terms: {} },
  }
}

// French separates the sign, the number and the unit with spaces that never break.
const cases = [
  [0, 256, '0%', '0%', '0 %', '0 %'],
  [1, 256, '<1%', '0.1%', '< 1 %', '0,1 %'],
  [384, 256, '50%', '50%', '50 %', '50 %'],
  [767, 256, '>99%', '99.9%', '> 99 %', '99,9 %'],
  [768, 256, '100%', '100%', '100 %', '100 %'],
  // The largest population needs more than one decimal.
  [1, 1024, '<1%', '<0.1%', '< 1 %', '< 0,1 %'],
  [3071, 1024, '>99%', '>99.9%', '> 99 %', '> 99,9 %'],
] as const

it.each(cases)('never rounds %i finishes with %i pilots to none or all', async (finished, population, dock, results, dockFr, resultsFr) => {
  const trials = population * 3
  const snapshot = generation(finished, population)
  for (const [lang, short, long] of [['en', dock, results], ['fr', dockFr, resultsFr]] as const) {
    expect(plain(share(lang, 0)(finished / trials))).toBe(short)
    expect(plain(share(lang)(finished / trials))).toBe(long)
    const props = { snapshot, history: [snapshot], lang, inherited: false, earlierReplay: false, replayGeneration: 0 }
    const panel = plain(await render(ResultsPanel, props))
    const escaped = long.replace('<', '&lt;').replace('>', '&gt;')
    expect(panel).toMatch(new RegExp(`data-testid="finish-rate"[^>]*>${escaped}</b>`))
    expect(panel).toMatch(new RegExp(`data-testid="finish-count"[^>]*>${finished} / ${trials}</span> ${lang === 'fr' ? 'vols' : 'flights'} `))
    // The full record lists the same rate.
    expect(plain(await render(Activity, { ...props, timeMs: 0, reduced: true }))).toContain(escaped)
  }
})

it.each([
  ['en', 'Unfinished', '99.6%', '>99%', 'Finished', '100%'],
  ['fr', 'Inachevé', '99,6 %', '> 99 %', 'Arrivée', '100 %'],
] as const)('never reads an unfinished flight as complete in %s', async (lang, unfinished, card, legend, finished, whole) => {
  const flight: Run = {
    finished: false, checkpoint: true, passedCheckpoints: 1, checkpointCount: 1, progress: .996, hp: 33, ms: 12000,
    tape: { length: 128, height: 44, gate: 64, finish: 123, checkpoints: [{ x: 64 }], roof: [], floor: [], frames: [] },
  }
  const stats = { trials: 8, completion: 0, progress: .5, meanHp: 33, medianMs: null }
  const comparison = { seed: 1, early: flight, latest: { ...flight, finished: true, progress: 1, ms: 8300 }, earlyStats: stats, latestStats: stats }
  const [, early, latest] = plain(await render(Results, { comparison, generation: 2, lang })).split('<article')
  // Read the value, not the width of the bar above it.
  for (const words of [unfinished, card + '</dd>', '1 / 1</dd>']) expect(early).toContain(words)
  expect(early).not.toContain(whole)
  for (const words of [finished, whole + '</dd>']) expect(latest).toContain(words)
  // The labels under the cave have no decimals.
  expect(plain(share(lang, 0)(flight.progress))).toBe(legend)
  expect(plain(share(lang, 0)(1))).toBe(whole)
})

// The full plan has a slider, and so a name, for every reward except missed gates.
it.each([['en', 'Other rewards', 'Destruction'], ['fr', 'Autres récompenses', 'Destruction']] as const)('adds rewards without a name up in one line in %s', async (lang, other, last) => {
  const old = { finish: 500, progress: 400, checkpoint: 100, health: 20, time: -5, damage: -10, spin: 0, loss: -20 }
  const lines = async (page: Component, terms: Record<string, number>) => {
    const snapshot = generation(384, 256)
    snapshot.summary!.terms = terms
    const html = plain(await render(page, { snapshot, history: [snapshot], lang, inherited: false, earlierReplay: false, replayGeneration: 0, timeMs: 0, reduced: true }))
    const list = html.slice(html.indexOf('<dl class="terms"'))
    const rows = [...list.slice(0, list.indexOf('</dl>')).matchAll(/<dt[^>]*>(.*?)<\/dt>.*?<\/span>(.*?)<\/dd>/g)]
    return { names: rows.map(row => row[1]), sum: rows.reduce((sum, row) => sum + Number(row[2]!.replace('−', '-').replace(',', '.').replace(/[^\d.-]/g, '')), 0), last: rows.at(-1)![2]!.trim(), list }
  }
  for (const page of [ResultsPanel, Activity]) {
    const plainRun = await lines(page, old)
    expect(plainRun.names).toHaveLength(7)
    expect(plainRun.names.at(-1)).toBe(last)
    expect(plainRun.sum).toBe(985)
    const back = await lines(page, { ...old, backtrack: -7.5 })
    expect(back.names).toEqual([...plainRun.names, lang === 'fr' ? 'Retour par une porte franchie' : 'Back through a checkpoint'])
    expect(back.sum).toBe(977.5)
    const cards = await lines(page, { ...old, later: 90, miss: -60 })
    expect(cards.names).toEqual([...plainRun.names, other])
    expect(cards.last).toMatch(/^\+30/)
    expect(cards.sum).toBe(1015)
    // No bar is longer than its box, also if the new rewards together weigh most.
    const heavy = await lines(page, { ...old, miss: 400, later: 600 })
    const ratios = [...heavy.list.matchAll(/--r(?:atio)?: ?([\d.e-]+)/g)].map(found => Math.abs(Number(found[1])))
    expect(Math.max(...ratios)).toBe(1)
  }
})

it('keeps the result of the final exam, also when the comparison is gone after a reload', async () => {
  const exam = { pilots: 16, caves: 16, flown: 16, finishes: 13 }
  for (const [lang, title, luck] of [['en', 'Final exam', 'best of 16 pilots'], ['fr', 'Examen final', 'meilleur de 16 pilotes']] as const) {
    const show = async (changes: Partial<Snapshot>) => {
      const snapshot = { ...generation(384, 256), done: true, ...changes }
      return plain(await render(ResultsPanel, { snapshot, history: [snapshot], lang, inherited: false, earlierReplay: false, replayGeneration: 0 }))
    }
    const panel = await show({ exam })
    expect(panel).toMatch(new RegExp(`<h3[^>]*>${title} <b data-testid="exam-record"[^>]*>13 / 16</b>`))
    expect(panel).toContain(luck)
    // An exam without an end has no result, and neither has a level from before the exams.
    for (const changes of [{}, { exam: { pilots: 16, caves: 16, flown: 3 } }]) expect(await show(changes)).not.toContain(title)
  }
})

it('shows the rate alone when a save doesn’t say how many pilots flew', async () => {
  const old = { ...generation(1, 256), population: 0 }
  const panel = await render(ResultsPanel, { snapshot: old, history: [old], lang: 'en', inherited: false, earlierReplay: false, replayGeneration: 0 })
  expect(panel).toContain('finish-rate')
  expect(panel).not.toContain('finish-count')
})

it('lists the points for how she flies only if they counted, on both pages', async () => {
  const usual = generation(0, 32), cards = generation(0, 32)
  Object.assign(usual.summary!.terms, { finish: 1000, time: -5 })
  Object.assign(cards.summary!.terms, { finish: 1000, time: -5, near: -62.5, dance: 0 })
  for (const [lang, near, dance, idle] of [['en', 'Close to a wall', 'Little hops', 'Standing still'], ['fr', 'Près d’une paroi', 'Petits sauts', 'Sur place']] as const) for (const page of [ResultsPanel, Activity]) {
    const read = async (snapshot: Snapshot) => plain(await render(page, { snapshot, history: [snapshot], lang, inherited: false, earlierReplay: false, replayGeneration: 0, timeMs: 0, reduced: true }))
    const terms = (html: string) => [...html.matchAll(/<dt[^>]*>([^<]*)<\/dt>/g)].map(match => match[1]!.trim())
    expect(terms(await read(usual))).not.toEqual(expect.arrayContaining([near]))
    expect(terms(await read(cards))).toEqual(expect.arrayContaining([near, dance]))
    expect(terms(await read(cards))).not.toContain(idle)
  }
})
