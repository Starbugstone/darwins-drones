import { expect, it } from 'vitest'
import { createSSRApp, h, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { share } from '../activity/measurements'
import Activity from '../components/Activity.vue'
import type { Snapshot } from '../types'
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

it('shows the rate alone when a save doesn’t say how many pilots flew', async () => {
  const old = { ...generation(1, 256), population: 0 }
  const panel = await render(ResultsPanel, { snapshot: old, history: [old], lang: 'en', inherited: false, earlierReplay: false, replayGeneration: 0 })
  expect(panel).toContain('finish-rate')
  expect(panel).not.toContain('finish-count')
})
