import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, h, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import type { Champion } from '../brain-data/champion'
import { parseReplay, type Replay } from '../brain-data/replay'
import type { InspectionResult } from '../brain-data/source'
import { useSession } from '../session'
import { defaultConfig, type Run, type Snapshot } from '../types'
import { flightOfThought, powers } from './brain'
import { copy } from './copy'
import data from './sample.json'
import { makeLesson } from './lesson'
import { sample } from './sample'
import Brains from './Brains.vue'
import Evolution from './Evolution.vue'
import Learn from './Learn.vue'
import Rich from './Rich'

vi.mock('../runtime', () => ({ startTraining: vi.fn() }))
vi.mock('../bot-store', () => ({ listBots: vi.fn(), loadBot: vi.fn(), saveBot: vi.fn() }))
beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}) })

const words = (value: unknown): string[] => typeof value === 'string' ? [value]
  : typeof value === 'function' ? words(value(...value.length === 1 && /hp|share/.test(String(value)) ? [{ finished: true, hp: 80, seconds: '3', share: '92%' }] : [2, 3, 4, 5]))
    : value && typeof value === 'object' ? Object.values(value).flatMap(words) : []
const shape = (value: unknown): unknown => Array.isArray(value) ? value.map(shape)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shape(item)])) : typeof value

describe('text', () => {
  it('says the same things in both languages', () => expect(shape(copy.fr)).toEqual(shape(copy.en)))

  it.each(['en', 'fr'] as const)('keeps every %s sentence short and plain', lang => {
    const sentences = words(copy[lang]).flatMap(text => text.split(/(?<=[.!?])\s+/))
    expect(sentences.filter(sentence => sentence.split(/[ \u00a0]+/).length > 27)).toEqual([])
    expect(sentences.filter(sentence => /[—→]| - /.test(sentence))).toEqual([])
  })

  it('never breaks a line inside a multiplication', () => expect(words(copy).filter(text => / ×|× /.test(text))).toEqual([]))

  it('never breaks a French line before a mark or inside a number', () => {
    expect(words(copy.fr).filter(text => / [!?;:»%]|« |\d \d{3}\b/.test(text))).toEqual([])
  })
})

it('thinks as the engine does, with the notes carried through the whole flight', () => {
  const thoughts = flightOfThought(sample.weights, sample.inputs)
  // The engine recorded this answer after the last of the 98 decisions. The sample rounds the inputs.
  thoughts.at(-1)!.answers.forEach((answer, i) => expect(answer).toBeCloseTo(data.lastAnswers[i]!, 3))
  // One decision takes 1/30 of a second.
  expect(Math.ceil(sample.flight.ms * 30 / 1000)).toBe(thoughts.length)
})

it('asks the up jet for its answer and starts the other jets above one half', () => {
  expect(powers([.3, .5, .75, .2])).toEqual([.3, 0, .5, 0])
})

const run = (changes: Partial<Run> = {}): Run => ({
  finished: true, checkpoint: true, progress: 1, hp: 100, ms: 3258, ...changes,
  tape: {
    length: 128, height: 44, gate: 64, finish: 120, finishWindow: [10, 20], checkpoints: [{ x: 64, window: [10, 20] }], timeLimitMs: 12_000,
    roof: [[0, 40], [128, 40]], floor: [[0, 4], [128, 4]],
    frames: [0, changes.ms ?? 3258].map(t => ({
      t, x: t / 40, y: 20, a: 0, hp: changes.hp ?? 100, memory: new Array(32).fill(0), choices: [0, 0, 0, 0], jets: [0, 0, 0, 0],
      rays: new Array(22).fill([1, 1]),
    })),
  },
})
const stats = (completion: number) => ({ trials: 8, completion, progress: .9, meanHp: 80, medianMs: completion ? 3000 : null })
function replay(changes: Partial<Replay> = {}): Replay {
  const { frames: _, ...course } = run().tape
  const crowd = (generation: number) => ({ ...course, generation, tracks: [[[0, 1, 9, 0, 100], [4000, 120, 15, 0, 60]], [[0, 1, 9, 0, 100], [12_000, 40, 15, 0, 60]], [[0, 1, 9, 0, 100], [900, 40, 15, 0, 0]]] })
  return {
    generation: 4, inputs: sample.inputs, first: crowd(1), current: crowd(4), ...changes,
    comparison: { seed: 1, early: run({ finished: false, progress: .996, ms: 12_000 }), latest: run(), earlyStats: stats(1), latestStats: stats(.75) },
  }
}
const champion = (kind?: 'first' | 'previous', earlier = sample.weights) => ({
  generation: 4, generations: 10, population: 16, continued: kind === 'previous', weights: sample.weights,
  reference: kind && { kind, weights: earlier, sigma: .1 },
}) as unknown as Champion
const history = [{ generation: 1, summary: { completion: 3 / 48 } }, { generation: 2, summary: { completion: 6 / 48 } }] as Snapshot[]

describe('a saved bot', () => {
  it('accepts only a replay of the same champion', () => {
    const read = (changes: object, of = champion('first')) => parseReplay(JSON.stringify({ ...replay(), ...changes }), of)
    expect(read({})).toBeDefined()
    expect(read({ generation: 5 })).toBeUndefined()
    expect(read({ inputs: [[1, 2]] })).toBeUndefined()
    expect(read({ current: undefined })).toBeUndefined()
    // A new bot has its first pilots. A later level doesn't.
    expect(read({ first: undefined })).toBeUndefined()
    expect(read({}, champion('previous'))).toBeUndefined()
    expect(read({ first: undefined }, champion('previous'))).toBeDefined()
  })

  it('counts only flights that ended at the finish', () => {
    const lesson = makeLesson(champion('first'), replay(), history)
    expect(lesson.current.tracks.map(track => track.finished)).toEqual([true, false, false])
    expect(lesson.rounds).toEqual([{ generation: 1, finished: 3 }, { generation: 2, finished: 6 }])
    expect([lesson.earlier!.tests, lesson.tests]).toEqual([8, 6])
  })

  const show = (component: Component, props: object) => {
    const app = createSSRApp({ render: () => h(component, { lang: 'en', reduced: false, ...props }) })
    app.use(createPinia())
    return renderToString(app)
  }
  const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')

  it('never calls the champion of the last level her first brain', async () => {
    const lesson = makeLesson(champion('previous'), replay({ first: undefined }), history)
    const html = plain(await show(Brains, { lesson }))
    expect(html).toContain('Champion of the last level')
    expect(html).not.toMatch(/first (brain|champion)/i)
    const training = plain(await show(Evolution, { lesson, own: true, sample }))
    expect(training).toContain('this picture shows Sample Pip’s')
  })

  it('says when today’s brain did worse, and never rounds a miss up to the finish', async () => {
    const html = plain(await show(Brains, { lesson: makeLesson(champion('first'), replay(), history) }))
    expect(html).toContain('She ran out of time after 99% of the way.')
    expect(html).toContain('A later brain isn’t always better.')
    expect(html).toContain('100% the same')
  })

  it('has nothing to compare after the first generation of a new bot', async () => {
    const html = plain(await show(Brains, { lesson: makeLesson(champion(), replay(), history) }))
    expect(html).toContain('there is no other brain to compare yet')
    expect(html).not.toContain('the same')
  })
})

const RouterLink = { props: ['to'], render() { return h('a', this.$slots.default?.()) } } as Component
async function page(lang: 'en' | 'fr', prepare: (session: ReturnType<typeof useSession>) => void = () => {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  prepare(useSession())
  const html = await renderToString(createSSRApp({ render: () => h(Learn, { lang, reduced: false }) }).use(pinia).component('RouterLink', RouterLink))
  return { status: html.match(/data-status="(\w+)"/)?.[1], html }
}

describe('the page', () => {
  it.each(['en', 'fr'] as const)('teaches a new player with Sample Pip in %s', async lang => {
    const { status, html } = await page(lang)
    expect(status).toBe('sample')
    expect(html).toContain(copy[lang].sample.new)
    expect(html).toContain(copy[lang].brains.none)
    for (const name of copy[lang].names) expect(html).toContain(name)
  })

  const bot = { id: 'a', name: 'Nova', seed: 8, total: 4, revision: 1, updated: 1, done: false, config: defaultConfig(), generation: 4, history, size: 1 }
  function save(result: InspectionResult) {
    return (session: ReturnType<typeof useSession>) => {
      session.memory = { selected: bot, id: bot.id, bots: [bot], status: 'saved', unsaved: [] }
      Object.defineProperty(session, 'brainCheckpoint', { value: Symbol() })
      session.inspectChampion = (_, receive) => receive(result)
    }
  }
  it('explains the player’s own bot', async () => {
    const { status, html } = await page('en', save({ status: 'ready', champion: champion('first'), replay: replay() }))
    expect(status).toBe('own')
    expect(html).toContain('Nova')
    expect(html).toContain(copy.en.brains.say.first)
  })
  it.each(['incompatible', 'error', 'changed'] as const)('still teaches when the save is %s', async result => {
    const { status, html } = await page('en', save({ status: result }))
    expect(status).toBe('sample')
    expect(html).toContain(copy.en.sample.unread)
  })
})

it('draws bold words without reading HTML', async () => {
  expect(await renderToString(h(Rich, { text: '<i>a</i> **b** c' }))).toContain('&lt;i&gt;a&lt;/i&gt; <b>b</b> c')
})
