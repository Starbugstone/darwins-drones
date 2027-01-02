import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, createSSRApp, h, KeepAlive, nextTick, ref, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import drawn from '../../../engine/experiment/src/game/rooms/drawn.json'
import type { Champion } from '../brain-data/champion'
import { parseReplay, type Replay } from '../brain-data/replay'
import type { InspectionResult } from '../brain-data/source'
import { useSession } from '../session'
import { defaultConfig, type LevelView, type Run, type Sample, type Snapshot } from '../types'
import { flightOfThought, powers } from './brain'
import { copy } from './copy'
import data from './sample.json'
import { makeLesson } from './lesson'
import { sample } from './sample'
import Brains from './Brains.vue'
import Evolution from './Evolution.vue'
import Learn from './Learn.vue'
import Rich from './Rich'
import { useLesson } from './useLesson'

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

it.each(['en', 'fr'] as const)('tells in %s how the final exam went, and never makes one up', async lang => {
  const { exam: words } = copy[lang].evolution
  const show = async (generations: number, exam?: object, own = true) => {
    const last = { ...history[1]!, ...(exam && { exam: { pilots: 16, caves: 16, ...exam } }) } as Snapshot
    const lesson = own ? makeLesson({ ...champion('first'), generations }, replay(), [history[0]!, last]) : sample
    const html = await renderToString(h(Evolution, { lang, lesson, own, sample }))
    return html.split('data-testid="learn-exam"')[1]!.split('</p>')[0]!.replaceAll('<b>', '**').replaceAll('</b>', '**')
  }
  const passed = await show(4, { flown: 16, finishes: 13 })
  expect(passed).toContain(words.mine(13, 16))
  expect(passed.match(/✓/g)).toHaveLength(13)
  expect(await show(4, { flown: 16, finishes: 1 })).toContain(lang === 'fr' ? '**1 grotte sur 16**' : '**1 of 16**')
  // Generation 4 was the last one. The level stopped before the exam or inside it, or it comes from an older game.
  for (const exam of [undefined, { flown: 3 }]) expect(await show(4, exam)).toContain(words.none)
  expect(await show(10)).toContain(words.ahead(10))
  expect(await show(10, undefined, false)).toContain(words.theirs(data.exam.finishes, data.exam.caves))
})

it('thinks as the engine does, with the notes carried through the whole flight', () => {
  const thoughts = flightOfThought(sample.weights, sample.inputs)
  // The engine recorded this answer after the last decision of the flight. The sample rounds the inputs.
  thoughts.at(-1)!.answers.forEach((answer, i) => expect(answer).toBeCloseTo(data.lastAnswers[i]!, 3))
  // One decision takes 1/30 of a second.
  expect(Math.ceil(sample.flight.ms * 30 / 1000)).toBe(thoughts.length)
})

it('maps each signed choice to one jet after the dead zone', () => {
  expect(powers([-.05, .05])).toEqual([0, 0, 0, 0])
  expect(powers([-1, .525])).toEqual([expect.closeTo(.5), 0, 1, 0])
  expect(powers([.525, -1])).toEqual([0, 1, 0, expect.closeTo(.5)])
})

const run = (changes: Partial<Run> = {}): Run => ({
  finished: true, checkpoint: true, progress: 1, hp: 100, ms: 3258, ...changes,
  tape: {
    length: 128, height: 44, gate: 64, finish: 120, finishWindow: [10, 20], checkpoints: [{ x: 64, window: [10, 20] }], timeLimitMs: 18_000,
    roof: [[0, 40], [128, 40]], floor: [[0, 4], [128, 4]],
    frames: [0, changes.ms ?? 3258].map(t => ({
      t, x: t / 40, y: 20, a: 0, hp: changes.hp ?? 100, memory: new Array(32).fill(0), choices: [0, 0], jets: [0, 0, 0, 0],
      rays: new Array(22).fill([1, 1]),
    })),
  },
})
const stats = (completion: number) => ({ trials: 8, completion, progress: .9, meanHp: 80, medianMs: completion ? 3000 : null })
function replay(changes: Partial<Replay> = {}): Replay {
  const { frames: _, ...course } = run().tape
  const crowd = (generation: number) => ({ ...course, generation, tracks: [[[0, 1, 9, 0, 100], [4000, 120, 15, 0, 60]], [[0, 1, 9, 0, 100], [18_000, 40, 15, 0, 60]], [[0, 1, 9, 0, 100], [900, 40, 15, 0, 0]]] })
  return {
    generation: 4, inputs: sample.inputs, first: crowd(1), current: crowd(4), ...changes,
    comparison: { seed: 1, early: run({ finished: false, progress: .996, ms: 18_000 }), latest: run(), earlyStats: stats(1), latestStats: stats(.75) },
  }
}
const champion = (kind?: 'first' | 'previous', earlier = sample.weights) => ({
  generation: 4, generations: 10, population: 16, continued: kind === 'previous', weights: sample.weights,
  reference: kind && { kind, weights: earlier, sigma: .1 },
}) as unknown as Champion
const history = [{ generation: 1, summary: { completion: 3 / 48 } }, { generation: 2, summary: { completion: 6 / 48 } }] as Snapshot[]

// A later level that still has the bot's very first champion, with a flight and results of her own.
const firstWeights = Array.from(sample.weights, (value, i) => i < 700 ? value : value + 1)
const veteran = { ...champion('previous'), first: { weights: firstWeights, sigma: .1 } } as Champion
const firstChampion = { run: run({ finished: false, progress: .31, hp: 0, ms: 1200 }), stats: stats(.125) }

describe('a saved bot', () => {
  it('counts a live pilot at her own deadline as a timeout even when the course maximum is later', () => {
    const data = replay()
    data.current = { ...data.current, timeLimitMs: 30000, trackDeadlinesMs: [18000, 18000, 15000] }
    const lesson = makeLesson(champion('first'), data, [])
    expect(lesson.current.tracks.map(track => track.finished)).toEqual([true, false, false])
  })

  it('accepts only a replay of the same champion', () => {
    const read = (changes: object, of = champion('first')) => parseReplay(JSON.stringify({ ...replay(), ...changes }), of)
    expect(read({})).toBeDefined()
    expect(read({ generation: 5 })).toBeUndefined()
    expect(read({ inputs: [[1, 2]] })).toBeUndefined()
    expect(read({ current: undefined })).toBeUndefined()
    expect(read({ current: { ...replay().current, trackDeadlinesMs: [15000] } })).toBeUndefined()
    // A new bot has its first pilots. A later level doesn't.
    expect(read({ first: undefined })).toBeUndefined()
    expect(read({}, champion('previous'))).toBeUndefined()
    expect(read({ first: undefined }, champion('previous'))).toBeDefined()
    // The first champion's numbers and her flight come together or not at all.
    expect(read({ first: undefined, firstChampion }, veteran)).toBeDefined()
    expect(read({ first: undefined }, veteran)).toBeUndefined()
    expect(read({ first: undefined, firstChampion: null }, veteran)).toBeUndefined()
    expect(read({ first: undefined, firstChampion: { ...firstChampion, stats: undefined } }, veteran)).toBeUndefined()
    expect(read({ first: undefined, firstChampion }, champion('previous'))).toBeUndefined()
    expect(read({ firstChampion })).toBeUndefined()
  })

  it('accepts a replay in a cave made of rooms, up to the time that cave allows', () => {
    const level = drawn[2]!
    const inRooms = (ms: number, extra: object = {}) => {
      const { comparison, first, current, ...rest } = replay()
      const fly = (each: Run) => ({ ...each, finished: false, ms, tape: { level: { ...level, ...extra }, frames: each.tape.frames.map(frame => ({ ...frame, t: Math.min(frame.t, 1) * ms })) } })
      const crowd = ({ tracks, generation }: Sample) => ({ level: { ...level, ...extra }, tracks, generation })
      return parseReplay(JSON.stringify({
        ...rest, first: crowd(first!), current: crowd(current), comparison: { ...comparison, early: fly(comparison.early), latest: fly(comparison.latest) },
      }), champion('first'))
    }
    expect(inRooms(level.timeLimitMs)).toBeDefined()
    expect(inRooms(level.timeLimitMs + 1)).toBeUndefined()
    expect(inRooms(5000, { gates: [] })).toBeUndefined()
    expect(inRooms(5000, { gateLimitsMs: [] })).toBeUndefined()
    expect(inRooms(5000, { gateLimitsMs: [...level.gateLimitsMs].reverse() })).toBeUndefined()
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
  const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/[ \n]+/g, ' ')

  it('never calls the champion of the previous level her first brain', async () => {
    const lesson = makeLesson(champion('previous'), replay({ first: undefined }), history)
    const html = plain(await show(Brains, { lesson }))
    expect(html).toContain('Champion of the previous level')
    expect(html).not.toMatch(/first (brain|champion)/i)
    const training = plain(await show(Evolution, { lesson, own: true, sample }))
    expect(training).toContain('this picture shows Sample Pip’s')
  })

  it.each(['en', 'fr'] as const)('compares today with the very first brain after later levels (%s)', async lang => {
    const lesson = makeLesson(veteran, replay({ first: undefined, firstChampion }), history)
    expect(lesson.earlier).toMatchObject({ kind: 'first', tests: 1, flight: { finished: false, progress: .31, ms: 1200 } })
    expect(lesson.earlier!.weights).toBe(firstWeights)
    const text = copy[lang].brains
    const html = plain(await show(Brains, { lesson, lang }))
    for (const shown of [text.firstLevel, text.todayLater(4), text.family.first, text.shared.first('700')]) expect(html).toContain(shown)
    // Generation 1 here would read as generation 1 of this level.
    for (const hidden of [text.before.first, text.before.previous, text.shared.previous('700')]) expect(html).not.toContain(hidden)
  })

  it('explains a flight that went past a checkpoint or the finish', async () => {
    const past = (passedCheckpoints: number, x: number) => {
      const early = run({ finished: false, checkpoint: passedCheckpoints === 1, passedCheckpoints, progress: .46, ms: 18_000 })
      early.tape.frames.at(-1)!.x = x
      return ends(early)
    }
    const ends = async (early: Run) => {
      const flown = replay()
      return plain(await show(Brains, { lesson: makeLesson(champion('first'), { ...flown, comparison: { ...flown.comparison, early } }, history) }))
    }
    expect(await past(0, 126)).toContain('She flew past checkpoint 1 without going through it. The game counts 46% of the way.')
    expect(await past(1, 126)).toContain('She flew past the finish without going through it.')
    expect(await past(0, 60)).toContain('She ran out of time after 46% of the way.')
  })

  it('says when today’s brain did worse, and never rounds a miss up to the finish', async () => {
    const flown = replay()
    flown.comparison.early.tape.frames.at(-1)!.x = 119
    const html = plain(await show(Brains, { lesson: makeLesson(champion('first'), flown, history) }))
    expect(html).toContain('She ran out of time after 99% of the way.')
    expect(html).toContain('A later brain isn’t always better.')
  })

  // A brain that shares its first `count` numbers with the earlier champion.
  const sharing = (count: number) => Array.from(sample.weights, (value, i) => i < count ? value : value + .25)
  async function compare(kind: 'first' | 'previous', count: number, lang = 'en') {
    const lesson = makeLesson(champion(kind, sharing(count)), replay(kind === 'first' ? {} : { first: undefined }), history)
    return plain(await show(Brains, { lesson, lang }))
  }

  it.each(['first', 'previous'] as const)('invents no change when the %s champion won again', async kind => {
    const html = await compare(kind, sample.weights.length)
    expect(html).toContain('100% the same')
    expect(html).toContain(copy.en.brains.twin[kind])
    for (const text of [copy.en.brains.one, copy.en.brains.less, copy.en.brains.careful, copy.en.brains.family[kind]]) expect(html).not.toContain(text)
  })

  it('names one family however few numbers are left, and never rounds to all or none', async () => {
    for (const [count, share] of [[6613, '99%'], [3836, '58%'], [49, '0.7%'], [3, '0.05%']] as const) {
      const html = await compare('first', count)
      expect(html).toContain(share + ' the same')
      expect(html).toContain(copy.en.brains.family.first)
      expect(html).not.toContain(copy.en.brains.other)
    }
    for (const count of [0, 1]) {
      const html = await compare('first', count)
      expect(html).toContain(copy.en.brains.other)
      expect(html).not.toContain(copy.en.brains.family.first)
    }
    expect(await compare('first', 49, 'fr')).toContain('0,7\u00a0% identiques')
  })

  it('counts one Pip and one flight in the singular', () => {
    const { evolution } = copy.en
    expect([evolution.keep[0]('1'), evolution.add[0]('1'), evolution.bar(1, '1')]).toEqual(['The best Pip stays', 'A new Pip joins', 'Generation 1: 1 flight'])
    expect([copy.fr.evolution.keep[0]('1'), copy.fr.evolution.bar(1, '0')]).toEqual(['La meilleure reste', 'Génération 1\u00a0: 0 vol'])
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

  it('stacks the eight Eiffel Towers in one vertical column beside the paper stack', async () => {
    const { html } = await page('en')
    const svg = html.match(/<svg class="paper"[\s\S]*?<\/svg>/)?.[0] ?? ''
    const towers = [...svg.matchAll(/transform="translate\((\d+) (\d+)\)"/g)].map(([, x, y]) => [Number(x), Number(y)] as const)
    expect(towers).toHaveLength(8)
    expect(new Set(towers.map(([x]) => x)).size).toBe(1)
    expect(new Set(towers.map(([, y]) => y)).size).toBe(8)
  })

  it.each(['en', 'fr'] as const)('separates flight notes, training memories and the exam in %s', async lang => {
    const { html } = await page(lang)
    const chapter = (n: number) => html.split(`id="learn-${n}"`)[1]!.split('</section>')[0]!.replace(/<[^>]+>/g, '')
    const fr = lang === 'fr'
    expect(chapter(4)).toContain(fr ? 'mémoire à court terme' : 'short-term memory')
    const training = chapter(5)
    expect(training).toContain(fr ? 'trois vols sur Virages doux' : 'three flights in Gentle turns')
    expect(training).toContain(copy[lang].evolution.practice.outcome[0])
    expect(training).toContain(copy[lang].evolution.practice.choices[1][0])
    expect(training).toContain(fr ? 'ils alternent à chaque génération' : 'they take turns each generation')
    expect(training).toContain(fr ? 'uniquement le parcours actuel et ses cartes' : 'only the current course and its cards')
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
  it.each(['en', 'fr'] as const)('says why it can’t draw a level in vertical caves yet, in %s', async lang => {
    const flown = replay()
    const { status, html } = await page(lang, save({
      status: 'ready', champion: champion('first'),
      replay: { ...flown, current: { generation: 4, level: drawn[0] as unknown as LevelView, tracks: flown.current.tracks } },
    }))
    expect(status).toBe('sample')
    expect(html).toContain(copy[lang].sample.rooms)
  })
  it.each(['incompatible', 'error', 'changed'] as const)('still teaches when the save is %s', async result => {
    const { status, html } = await page('en', save({ status: result }))
    expect(status).toBe('sample')
    expect(html).toContain(copy.en.sample.unread)
  })
})

describe('during a visit', () => {
  type Meta = NonNullable<ReturnType<typeof useSession>['memory']['selected']>
  const bot = (id: string) => ({ id, name: id, seed: 8, total: 4, revision: 1, updated: 1, done: false, config: defaultConfig(), generation: 4, history, size: 1 }) as Meta
  const renderer = createRenderer<object, object>({
    createElement: () => ({}), createText: () => ({}), createComment: () => ({}), insert() {}, remove() {}, patchProp() {},
    setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null,
  })
  /** Opens the page, with a save that the test can replace. */
  function visit(first?: string) {
    const pinia = createPinia()
    setActivePinia(pinia)
    const session = useSession(), away = ref(false), key = ref(Symbol())
    let state!: ReturnType<typeof useLesson>
    const reads: ((result: InspectionResult) => void)[] = []
    Object.defineProperty(session, 'brainCheckpoint', { get: () => session.memory.selected && key.value })
    session.inspectChampion = (_, receive) => { reads.push(receive) }
    const save = (id: string) => {
      key.value = Symbol()
      session.memory = { selected: bot(id), id, bots: [bot(id)], status: 'saved', unsaved: [] }
      return nextTick()
    }
    if (first) void save(first)
    const pageOf = { setup() { state = useLesson(); return () => h('div') } }
    const app = renderer.createApp(() => h(KeepAlive, null, { default: () => away.value ? h('aside') : h(pageOf) }))
    app.use(pinia).mount({})
    const go = (out: boolean) => { away.value = out; return nextTick() }
    const ready = () => reads.at(-1)!({ status: 'ready', champion: champion('first'), replay: replay() })
    const status = (status: 'loading' | 'saved') => { session.memory = { ...session.memory, status }; return nextTick() }
    // The save stays the same, so its key does too.
    const examined = () => {
      const passed = { ...bot('a'), history: [history[0]!, { ...history[1]!, exam: { pilots: 16, caves: 16, flown: 16, finishes: 13 } }] }
      session.memory = { ...session.memory, selected: passed, bots: [passed] }
      return nextTick()
    }
    return { state, reads, save, ready, examined, loading: () => status('loading'), settle: () => status('saved'), leaveAndReturn: async () => { await go(true); await go(false) } }
  }

  it('keeps the same examples while training saves, and shows the newest champion on the next visit', async () => {
    const page = visit('a')
    page.ready()
    const { value } = page.state
    expect(value.status).toBe('own')
    await page.save('a')
    expect([page.state.value, page.reads.length]).toEqual([value, 1])
    await page.leaveAndReturn()
    expect(page.reads.length).toBe(2)
    expect(page.state.value).toBe(value)
    page.ready()
    expect(page.state.value).not.toBe(value)
  })

  it('shows the result of an exam that the same champion won, on the next visit', async () => {
    const page = visit('a')
    page.ready()
    expect(page.state.value).not.toHaveProperty('lesson.exam')
    await page.examined()
    expect(page.reads.length).toBe(1)
    await page.leaveAndReturn()
    page.ready()
    expect(page.state.value).toHaveProperty('lesson.exam', { finishes: 13, caves: 16 })
    await page.leaveAndReturn()
    expect(page.reads.length).toBe(2)
  })

  it('leaves Sample Pip in place when a new player’s first save arrives', async () => {
    const page = visit()
    const { value } = page.state
    expect(value).toMatchObject({ status: 'sample', reason: 'new' })
    await page.save('a')
    expect(page.state.value).toBe(value)
    await page.leaveAndReturn()
    page.ready()
    expect(page.state.value.status).toBe('own')
  })

  it('opens the bot after a storage check failed twice', async () => {
    const page = visit('a')
    page.ready()
    await page.loading()
    expect(page.state.value.status).toBe('own')
    await page.leaveAndReturn()
    expect(page.state.value.status).toBe('loading')
    await page.settle()
    page.ready()
    expect(page.state.value.status).toBe('own')
  })

  it('follows a change to another bot at once', async () => {
    const page = visit('a')
    page.ready()
    await page.save('b')
    expect(page.state.value.status).toBe('loading')
    page.ready()
    expect(page.state.value.status).toBe('own')
  })
})

it('draws bold words without reading HTML', async () => {
  expect(await renderToString(h(Rich, { text: '<i>a</i> **b** c' }))).toContain('&lt;i&gt;a&lt;/i&gt; <b>b</b> c')
})
