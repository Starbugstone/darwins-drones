import { expect, it } from 'vitest'
import { h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { generationMix } from '../bot-ui/generation'
import { place, scoringHint } from '../cards/plan'
import ChampionTest from './ChampionTest.vue'
import GenerationMix from './GenerationMix.vue'

const words = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()

it('counts all pilots even when only a few are visible', async () => {
  expect(generationMix(256, false)).toEqual({ kept: 0, variants: 0, fresh: 256 })
  expect(generationMix(256, true)).toEqual({ kept: 13, variants: 230, fresh: 13 })
  expect(generationMix(1024, true)).toEqual({ kept: 51, variants: 922, fresh: 51 })
  const render = async (parents: boolean) => words(await renderToString(h(GenerationMix, { lang: 'en', population: 16, cards: '+ Distance', parents })))
  expect(await render(false)).toContain('Pilots start with random brains 16 fresh')
  expect(await render(true)).toContain('16 pilots · 3 flights each + Distance Top scorers pass on variations 1 kept 14 variations 1 fresh')
})

it('flips the score cue with the card', () => {
  expect(scoringHint(place('far')!, 'en')).toBe('+ Distance')
  expect(scoringHint(place('far:flip')!, 'fr')).toBe('− Distance')
  expect(scoringHint(place('safe')!, 'fr')).toBe('− Dégâts')
  expect(scoringHint(place('safe:flip')!, 'en')).toBe('+ Damage')
})

const stats = (finished: number, trials = 8) => ({ trials, completion: finished / trials, progress: .9, meanHp: 80, medianMs: 3000 })
async function compare(first: number, last: number, generation = 10, inherited = false, earlier = false, trials = 8) {
  const pair = { earlyStats: stats(first), latestStats: stats(last, trials) }
  return words(await renderToString(h(ChampionTest, { lang: 'en', pair, generation, inherited, earlier })))
}

it('compares the two recorded champions with their denominators', async () => {
  expect(await compare(3, 5)).toBe('More finishes Both champions tried the same 8 new caves. First · Gen 1 3 / 8 Latest · Gen 10 5 / 8')
  expect(await compare(6, 3, 4, true, true)).toContain('Previous 6 / 8 Recorded · Gen 4 3 / 8')
  expect(await compare(6, 3, 1, true)).toMatch(/^Fewer finishes/)
  expect(await compare(0, 0)).toMatch(/^Tied on finishes/)
  expect(await compare(8, 8, 1)).toMatch(/^Same champion/)
  expect(await compare(3, 5, 10, false, false, 16)).toBe('')
})
