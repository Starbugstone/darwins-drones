import { readFileSync } from 'node:fs'
import { createPinia, setActivePinia } from 'pinia'
import { h, shallowRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { beforeEach, expect, it, vi } from 'vitest'
import { defaultConfig, type Comparison, type Frame, type Lang, type Run } from '../types'
import type { InspectionState } from '../brain-data'
import { useSession } from '../session'
import { gateRay, travelRay } from '../sensors'
import { copy, formats, inputReading, lookName } from './copy'
import { curve, mapGeometry, narrow, outward, traceLayout, traces } from './geometry'
import { layout } from '../brain-data/shape'
import { blockRange, blocks, dimensions, inputAt, layers, lookAngle, lookCount, lookRange, matrix, parameterCount, sizes, startRange, type BlockName, type Layer } from './layout'
import { compare, exact, histogram, links, markScale } from './network'
import { closest, neighbour, readFlight } from './recording'
import { championTests } from './results'
import DetailPanel from './DetailPanel.vue'
import FlightMemory from './FlightMemory.vue'
import NetworkInspector from './NetworkInspector.vue'
import NetworkMap from './NetworkMap.vue'
import SampleReadings from './SampleReadings.vue'
import WeightsBand from './WeightsBand.vue'

const inspection = vi.hoisted(() => ({ state: undefined as unknown }))
vi.mock('../brain-data', () => ({
  useBrainInspection: () => ({ state: shallowRef(inspection.state), refresh: () => {} }),
}))
beforeEach(() => setActivePinia(createPinia()))

const rust = (path: string) => readFileSync(new URL('../../../engine/' + path, import.meta.url), 'utf8')

/** The generator in engine/neural/tests/reference/arrays.rs. */
function sequence(seed: number, length: number, divisor: number) {
  let x = seed
  return Array.from({ length }, () => {
    x = (Math.imul(x, 1_664_525) + 1_013_904_223) >>> 0
    return ((x >>> 25) * 2 - 127) / divisor
  })
}

it('names every weight as the engine uses it', () => {
  const parameters = sequence(1, parameterCount, 256)
  const inputs = sequence(2, sizes.input, 128)
  const totals = (name: BlockName, x: number[], h: number[] = []) => {
    const { b, rows } = blocks.find(block => block.name === name)!
    const sums = parameters.slice(b, b + rows)
    for (const { row, col, value } of links(parameters, matrix(name))) sums[row]! += value * x[col]!
    if (h.length) for (const { row, col, value } of links(parameters, matrix(name, 'u'))) sums[row]! += value * h[col]!
    return sums
  }
  const sigmoid = (n: number) => 1 / (1 + Math.exp(-n))
  const encoded = totals('encoder', inputs).map(Math.tanh)
  // The first step starts from an empty memory, so a second step is needed to reach `u` and the reset gate.
  const step = (x: number[], old: number[]) => {
    const update = totals('update', x, old).map(sigmoid)
    const reset = totals('reset', x, old).map(sigmoid)
    const candidate = totals('candidate', x, old.map((value, i) => value * reset[i]!)).map(Math.tanh)
    return old.map((value, i) => update[i]! * value + (1 - update[i]!) * candidate[i]!)
  }
  const first = step(encoded, new Array(sizes.memory).fill(0))
  const later = sequence(2, 2 * sizes.input, 128).slice(sizes.input)
  const second = step(totals('encoder', later).map(Math.tanh), first)
  const outputs = [first, second].map(memory => totals('output', totals('decoder', memory).map(Math.tanh)).map(x => Math.tanh(x / 2)))

  const trace = rust('neural/tests/reference/known_answers.rs').split('TRACE')[1]!.split('= [')[1]!
    .match(/-?\d+\.\d+/g)!.map(Number)
  const size = sizes.memory + sizes.output
  const found = [...first, ...outputs[0]!, ...second, ...outputs[1]!]
  expect(found).toHaveLength(2 * size)
  found.forEach((value, i) => expect(Math.abs(value - trace[i]!), `value ${i}`).toBeLessThan(1e-5))
})

it('covers every stored number once', () => {
  expect(blocks.map(blockRange).flat()).toEqual([0, 720, 720, 2544, 2544, 4368, 4368, 6192, 6192, 6588, 6588, 6614])
  expect(parameterCount).toBe(6614)
  expect(copy.en.indexNote).toContain('from 0 to 6,613.')
  expect(copy.fr.indexNote.replace(/\s/g, ' ')).toContain('de 0 à 6 613.')
})

it('quotes the starting range and mutation rate the engine uses', () => {
  const evolution = rust('experiment/src/evolution.rs')
  expect(Number(evolution.match(/\(random\.unit\(\) - 0\.5\) \* ([\d.]+)/)![1]) / 2).toBe(startRange)
  const rate = Number(evolution.match(/if random\.unit\(\) < ([\d.]+) \{\s+\*weight \+=/)![1]) * 100
  expect(copy.en.terms.find(([term]) => term === 'Mutation')![1]).toContain(`${rate}%`)
  expect(copy.fr.terms.find(([term]) => term === 'Mutation')![1]).toContain(`${rate} %`)
})

it('takes full size from the largest difference when almost every value is shared', () => {
  const difference = new Float64Array(parameterCount)
  difference[7] = -0.5
  expect(markScale(difference)).toBe(0.5)
})

it('keeps every unit inside the map and at least 24 pixels from its neighbours', () => {
  const views: (readonly Layer[])[] = [layers, layers.slice(2), ...layers.slice(1).map((_, i) => layers.slice(i, i + 2))]
  for (const width of [240, 272, 299, 300, 358, 560, narrow - 1, narrow, 830, 1200]) {
    for (const shown of width < narrow ? views : [layers]) {
      const { units, height } = mapGeometry(width, shown)
      const points = shown.flatMap(layer => units[layer])
      expect(points).toHaveLength(shown.reduce<number>((sum, layer) => sum + sizes[layer], 0))
      points.forEach((a, i) => {
        expect(a.x >= 10 && a.x <= width - 10 && a.y >= 10 && a.y <= height - 10, `${width} ${shown} ${i}`).toBe(true)
        for (const b of points.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(24)
      })
    }
  }
})

it('keeps the name of every memory cell on the map and apart from the next one', () => {
  for (const width of [240, 272, 288, 299, 328, 358, 560, narrow, 1200]) {
    const { units, ring } = mapGeometry(width)
    const names = units.memory.map(cell => {
      const out = outward(ring, cell)
      expect(Math.hypot(out.x, out.y)).toBeCloseTo(1, 9)
      return { x: cell.x + out.x * 23, y: cell.y + out.y * 22 }
    })
    expect(new Set(names.map(({ x, y }) => `${x.toFixed()} ${y.toFixed()}`)).size).toBe(sizes.memory)
    names.forEach((name, i) => {
      // "M32" is 24 pixels wide and 12 high.
      expect(name.x >= 12 && name.x <= width - 12, `${width} M${i + 1}`).toBe(true)
      const next = names[(i + 1) % names.length]!
      expect(Math.abs(name.x - next.x) >= 25 || Math.abs(name.y - next.y) >= 13, `${width} M${i + 1}`).toBe(true)
    })
    // The first cell is on top and the numbers run clockwise.
    expect(units.memory[0]!.x).toBeCloseTo(ring.x, 9)
    expect(units.memory[0]!.y).toBe(Math.min(...units.memory.map(({ y }) => y)))
    expect(units.memory[1]!.x).toBeGreaterThan(ring.x)
  }
})

it('draws a link only between two units on the map', () => {
  const link = (shown: readonly Layer[], from: Layer, to: Layer) =>
    curve(mapGeometry(320, shown), { layer: from, index: 0 }, { layer: to, index: 0 })
  expect(link(['encoder', 'memory'], 'encoder', 'memory')).toMatch(/^M[\d.]+ [\d.]+C/)
  expect(link(['encoder', 'memory'], 'input', 'encoder')).toBeUndefined()
  expect(link(['encoder', 'memory'], 'memory', 'decoder')).toBeUndefined()
})

it('writes the shortest decimal that restores each Float32', () => {
  for (const value of [0.1, -0.35, 1 / 3, 1e-8, 123456.789, 0.823268].map(Math.fround)) expect(Math.fround(Number(exact(value)))).toBe(value)
  expect(exact(Math.fround(0.1))).toBe('0.1')
  expect(exact(-0)).toBe('-0')
})

it('summarises blocks without losing values', () => {
  expect(histogram([-1, -0.5, 0, 0.99, 1], 1, 4)).toEqual([1, 1, 1, 2])
  expect(compare(Float32Array.of(9, 1, 2, 4), Float32Array.of(0, 1, 3, 2), [1, 4])).toEqual({ changed: 2, mean: 1 })
  expect(markScale(new Float32Array(10))).toBe(1)
})

const frame = (t: number, extra: Partial<Frame> = {}) =>
  ({ t, hp: 90, memory: new Array(sizes.memory).fill(0.25), choices: [0.4, -0.9], jets: [0, 0.75, 0, 0], ...extra }) as Frame
const run = (frames: Frame[]) => ({ finished: true, hp: 90, ms: 4200, tape: { frames } }) as unknown as Run

it('shows a recording only from samples with every reading', () => {
  const flight = readFlight(run([frame(0), frame(100, { memory: undefined }), frame(200, { choices: [0.5, -1.01] }), frame(250, { jets: undefined }), frame(300)]))!
  expect(flight.moments.map(({ t }) => t)).toEqual([0, 300])
  expect(flight).toMatchObject({ end: 300, missing: 3 })
  expect(readFlight(run([frame(0), frame(100, { memory: [Number.NaN] })]))).toBeUndefined()
  expect(readFlight()).toBeUndefined()
})

/** A sample as the engine stores it: where each look line ended, not how much of it was clear. */
// Pip only leans for show, so the lines ignore `a`.
const pose = { x: 30, y: 20, a: 0.3 }
const sensing = (t: number, share: (index: number) => number, extra: Partial<Frame> = {}) => frame(t, {
  ...pose, ...extra,
  rays: Array.from({ length: lookCount }, (_, index) => {
    const angle = (lookAngle(index) ?? 0) * Math.PI / 180
    const length = share(index) * lookRange(index)!
    return [pose.x + Math.cos(angle) * length, pose.y + Math.sin(angle) * length]
  }),
})
const shares = (index: number) => index === 9 ? 0.16 : index === 18 ? 0.375 : 1
const unrecorded = [22, 23, 24, 25]

it('reads only the inputs a sample holds', () => {
  const { moments, sensed } = readFlight(run([sensing(0, shares), sensing(67, shares)]))!
  const { inputs } = moments[1]!
  expect(sensed).toBe(2)
  for (let index = 0; index < lookCount; index++) expect(inputs[index]).toBeCloseTo(shares(index), 9)
  expect(inputs.slice(26)).toEqual([0.4, -0.9, 0.9])
  // Speed and the marker could only be guessed from other samples.
  expect(inputs.flatMap((value, index) => value === undefined ? [index] : [])).toEqual(unrecorded)
  expect(closest(inputs, 0, 16)).toMatchObject({ index: 9, clear: false })
  expect(closest(inputs, 16, lookCount)).toMatchObject({ index: 18, clear: false })
})

it('leaves missing and impossible sensor lines blank without losing the memory', () => {
  const flight = readFlight(run([
    sensing(0, () => 1), frame(67, pose), sensing(133, index => index === 4 ? 1.2 : 1), sensing(200, () => 1, { x: Number.NaN }),
  ]))!
  expect(flight).toMatchObject({ missing: 0, sensed: 1 })
  expect(closest(flight.moments[0]!.inputs, 0, 16)!.clear).toBe(true)
  expect(closest(flight.moments[1]!.inputs, 0, lookCount)).toBeUndefined()
  expect(flight.moments[2]!.inputs[4]).toBeUndefined()
  expect(flight.moments[2]!.inputs[5]).toBeCloseTo(1, 9)
  expect(closest(flight.moments[3]!.inputs, 0, lookCount)).toBeUndefined()
  expect(flight.moments[1]!.memory).toHaveLength(sizes.memory)
})

it('describes samples the way the engine takes them', () => {
  const game = rust('experiment/src/game.rs')
  // Two decisions per sample, taken before the decision at the same tick.
  expect(game).toContain('const DECISION_TICKS: u32 = TICKS_PER_SECOND / 30;')
  expect(game).toContain('const FRAME_TICKS: u32 = TICKS_PER_SECOND / 15;')
  const loop = game.slice(game.indexOf('for tick in 0..=timeout'))
  expect(loop.indexOf('capture(&pip')).toBeGreaterThan(0)
  expect(loop.indexOf('network.step(')).toBeGreaterThan(loop.indexOf('capture(&pip'))
  // Recorded line ends and the network's own readings come from the same lines.
  expect(game).toContain(`const NEAR_RANGE: f32 = ${lookRange(0)}.0`)
  expect(game).toContain(`const FAR_RANGE: f32 = ${lookRange(16)}.0`)
  expect(game).toContain(`${travelRay - 16} => (vx * FAR_RANGE, vy * FAR_RANGE)`)
  expect(game).toContain(`${gateRay - 16} if distance > 0.0 =>`)
  expect(game).toContain('self.y + dy * fraction')
  const size = 2 * Number(rust('experiment/src/game/cave.rs').match(/const RADIUS: f32 = ([\d.]+)/)![1])
  expect(copy.en.readingsNote).toContain(`${size} units wide`)
  expect(copy.fr.readingsNote).toContain(`${String(size).replace('.', ',')} unités de large`)
})

it('keeps the two axes clear of Pip’s picture', () => {
  for (const width of [240, 320, narrow - 1, narrow, 1200]) {
    const { units: { output }, jets } = mapGeometry(width)
    expect(output).toHaveLength(2)
    for (const { x, y } of output) expect(Math.hypot(x - jets.x, y - jets.y)).toBeGreaterThan(14 + 17)
  }
})

for (const lang of ['en', 'fr'] as const) it(`writes each axis and signed answer beside it in ${lang}`, async () => {
  const [moment] = readFlight(run([frame(0), frame(100)]))!.moments
  const html = await renderToString(h(NetworkMap, { parameters: new Float32Array(parameterCount), gate: 'candidate', scale: 1, lang, moment }))
  const labels = html.match(/<g class="labels"[\s\S]*?<\/svg>/)![0]
  const words = [...labels.matchAll(/<text[^>]*>\s*([^<]*?)\s*<\/text>/g)].map(([, word]) => word)
  for (const name of ['↔', '↕']) expect(words).toContain(name)
  expect(words.slice(-2)).toEqual([0.4, -0.9].map(formats(lang).signed))
})

it.each([['en', 'Answer now', '0.40', 'Left 0% · Right 0%'], ['fr', 'Réponse actuelle', '0,40', 'Gauche 0 % · Droite 0 %']] as const)(
  'tells Pip’s answer apart from the power of the jet in %s', async (lang, label, answer, power) => {
    const { moments } = readFlight(run([frame(0), frame(100)]))!
    const target = { layer: 'output', index: 0 } as const
    const html = await renderToString(h(DetailPanel, { parameters: new Float32Array(parameterCount), gate: 'candidate', scale: 1, lang, target, moment: moments[1] }))
    const now = html.match(/<p class="now"[\s\S]*?<\/p>/)![0].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ')
    // A screen reader needs the space between the two numbers.
    expect(now.trim()).toBe(`${label} +${answer} ${power}`.replace(/\s+/g, ' '))
    // Her next decision reads the answer again, never the power.
    expect(inputReading(moments[1]!.inputs, inputAt.jets, copy[lang], formats(lang))).toEqual({ value: 0.4, text: answer, measured: copy[lang].ownAnswer })
  })

it('steps through every sample from the keyboard', () => {
  const { moments } = readFlight(run([0, 67, 133, 200].map(t => frame(t))))!
  expect([0, 67, 133, 200].map(time => neighbour(moments, time, 1))).toEqual([67, 133, 200, 200])
  expect([200, 133, 67, 0].map(time => neighbour(moments, time, -1))).toEqual([133, 67, 0, 0])
  expect([neighbour(moments, 100, -1), neighbour(moments, 100, 1)]).toEqual([67, 133])
})

it('keeps the flight chart compact and its rows apart', () => {
  const { short, long, memory, jets, height } = traceLayout(true, true)
  const plain = traceLayout(false, false)
  expect(plain).toMatchObject({ own: undefined, short: undefined, long: undefined })
  expect(long! - short!).toBeGreaterThanOrEqual(16 * 6)
  expect(memory - long!).toBeGreaterThanOrEqual(6 * 6)
  expect(jets - memory).toBeGreaterThanOrEqual(sizes.memory * traces.memory)
  // A 12-pixel name fits in each row.
  expect(traces.memory).toBeGreaterThanOrEqual(14)
  expect(height - jets).toBeGreaterThanOrEqual(4 * 24)
  expect(traceLayout(true, false).height - plain.height).toBeLessThan(200)
})

const weights = sequence(5, parameterCount, 256)
function ready(extra: { reference?: 'first' | 'previous', comparison?: Comparison, newer?: 'waiting' | 'loading' | 'failed' } = {}) {
  const generation = extra.reference === 'first' ? 4 : 1
  return {
    status: 'ready', storage: extra.newer ? 'replaced' : 'browser', comparison: extra.comparison,
    newer: extra.newer && { generation: 5, total: 5, state: extra.newer },
    bot: {
      id: 'bot-abc123', name: '<Pip>', revision: 4, updated: 0, seed: 9, total: extra.reference === 'previous' ? 5 : generation, generation, done: false,
      size: 1, config: defaultConfig(), history: [],
    },
    champion: {
      seed: 9, generation, generations: 8, continued: extra.reference === 'previous', population: 128, rank: 1, generator: 4, routeSeed: 3, screens: 2,
      layout, inputOrder: 5, dimensions, parameters: parameterCount, sigma: 0.12, blocks, weights,
      reference: extra.reference && { kind: extra.reference, weights: weights.map(value => value / 2), sigma: 0.12 },
    },
  } as unknown as InspectionState
}
const stats = (completion: number) => ({ trials: 8, completion, progress: 1, meanHp: 90, medianMs: 4200 })
const comparison = {
  seed: 77, early: run([frame(0)]), latest: run([frame(0), frame(100)]), earlyStats: stats(0.25), latestStats: stats(1),
} as unknown as Comparison

async function render(state: InspectionState, lang: Lang) {
  inspection.state = state
  const html = await renderToString(h(NetworkInspector, { lang, reduced: false, open: true }))
  expect(html).not.toMatch(/undefined|NaN|\[object/)
  return html
}
const disabled = (html: string) => (html.match(/<div class="modes"[\s\S]*?<\/div>/)![0].match(/<button[^>]*>/g) ?? [])
  .map(tag => / disabled/.test(tag))

for (const lang of ['en', 'fr'] as const) {
  const text = copy[lang]

  it(`explains each state without a champion in ${lang}`, async () => {
    let session = useSession()
    const seen = async (status: Exclude<InspectionState['status'], 'ready'>) => {
      const html = await render({ status }, lang)
      expect(html).not.toContain('data-testid="network-identity"')
      return html
    }
    expect(await seen('unavailable')).toContain(text.emptyIdle)
    // A library without a guest limit. The next test covers guests.
    setActivePinia(createPinia())
    session = useSession()
    session.memory = { ...session.memory, guest: undefined, bots: [{ id: 'a' }] as typeof session.memory.bots }
    expect(await seen('unavailable')).toContain(text.choose)
    session.memory = { ...session.memory, status: 'failed' }
    expect(await seen('unavailable')).toContain(text.unopenedLibrary)
    session.memory = { ...session.memory, status: 'loading' }
    expect(await seen('unavailable')).toContain(text.loading)
    expect(await seen('loading')).toContain(text.loading)
    expect(await seen('incompatible')).toContain(text.incompatible)
    expect(await seen('error')).toContain(text.retry)
    expect(await seen('changed')).toContain(text.read)
  })

  it(`never sends a guest whose place is taken to another bot in ${lang}`, async () => {
    const another = lang === 'fr' ? /autre bot|l’un de vos bots/ : /another bot|one of your saved bots/
    const seen = async (slot: 'empty' | 'choose' | 'occupied' | 'blocked', status: 'saved' | 'failed' | 'local' | 'tab', saves = 0) => {
      // Rendering on the server stops the guest view's watcher, so each case needs a new store.
      setActivePinia(createPinia())
      const session = useSession()
      const bots = (slot === 'occupied' ? [{ id: 'a' }] : []) as typeof session.memory.bots
      session.memory = {
        ...session.memory, status, bots, selected: bots[0], id: bots[0]?.id ?? '',
        guest: { status: slot, choices: [], archived: saves, memoryOnly: false },
      }
      return render({ status: 'unavailable' }, lang)
    }
    // The older saves stay out of reach, whatever stopped this one from opening.
    for (const html of [
      await seen('blocked', 'failed'), await seen('blocked', 'failed', 2), await seen('blocked', 'tab', 2),
    ]) {
      expect(html).toContain(text.unopened)
      expect(html).not.toMatch(another)
      expect(html).not.toContain(text.emptyIdle)
    }
    const taken = await seen('occupied', 'saved', 2)
    expect(taken).toContain(text.loading)
    expect(taken).not.toMatch(another)
    // With a free place there is nothing to switch from.
    const fresh = await seen('empty', 'local', 1)
    expect(fresh).toContain(text.emptyIdle)
    expect(fresh).not.toMatch(another)
    expect(await seen('choose', 'local', 2)).toContain(text.choose)
    // Only a library without a guest limit offers a switch.
    expect(text.unopenedLibrary).toMatch(another)
  })

  it(`offers only the views this champion has data for in ${lang}`, async () => {
    const fresh = await render(ready(), lang)
    expect(fresh).toContain('&lt;Pip&gt;')
    expect(disabled(fresh)).toEqual([false, true, true])
    expect(fresh).toContain(text.noChange)
    expect(fresh).toContain(text.noRecording)
    // Every level clears the recording, not only a reload.
    for (const end of lang === 'fr' ? ['rechargez la page', 'commencez ou reprenez un niveau']
      : ['reload the page', 'start or resume a level']) expect(text.noRecording).toContain(end)
    expect(fresh).not.toMatch(lang === 'fr' ? /chang\S+ de bot|autre bot/ : /(?:change|switch) bots|another bot/)
    expect(fresh).toContain(text.noResults)

    for (const reference of ['first', 'previous'] as const) {
      const html = await render(ready({ reference, comparison }), lang)
      expect(disabled(html)).toEqual([false, false, false])
      expect(html).toContain(text.changeCount[reference])
      expect(html).toContain(text.pilots[reference])
      // A finish count always comes with its attempts and the earlier champion's.
      expect(html).toContain(text.tests(8))
      expect(html).toMatch(/8 \/ 8[\s\S]*2 \/ 8/)
    }
  })

  it(`says that changing bots clears a recording only without a guest limit in ${lang}`, async () => {
    const session = useSession()
    session.memory = { ...session.memory, guest: undefined }
    expect(await render(ready(), lang)).toContain(text.noRecordingLibrary)
    expect(text.noRecordingLibrary).toContain(lang === 'fr' ? 'changez de bot' : 'change bots')
  })

  it(`leads with the finishes on unseen caves, then the training score in ${lang}`, async () => {
    const headline = (html: string) => html.match(/data-testid="network-headline"[\s\S]*?<\/dl>/)?.[0]
    expect(headline(await render(ready(), lang))).toBeUndefined()
    const html = headline(await render(ready({ reference: 'first', comparison }), lang))!
    expect(html).toContain('8 / 8')
    expect(html).toContain(text.versus(text.pilots.first, '2', '8'))
  })

  // After Next level, validation flies this level's first champion but the weights are compared with the last level's.
  it(`tells the two earlier champions of a continued bot apart in ${lang}`, async () => {
    const state = ready({ reference: 'previous' }) as Extract<InspectionState, { status: 'ready' }>
    const at = { ...state.champion, generation: 10, generations: 10 }
    const validation = { seeds: [1, 2, 3], initial: { ...stats(0.125), trials: 384 },
      champions: [{ generation: 1, stats: { ...stats(1 / 3), trials: 3 } }, { generation: 10, stats: { ...stats(1), trials: 3 } }] }
    const bot = { ...state.bot, generation: 10, total: 30, history: [{ generation: 10, validation }] } as unknown as typeof state.bot
    const html = await render({ ...state, bot, champion: at }, lang)
    const [first, previous] = lang === 'en'
      ? ['This level’s first champion', 'Previous level’s champion'] : ['Premier champion du niveau', 'Champion du niveau précédent']
    expect(html.match(/data-testid="network-headline"[\s\S]*?<\/dl>/)![0]).toContain(text.versus(first, '1', '3'))
    expect(html.match(/data-testid="network-mode-change"[\s\S]*?<\/button>/)![0].toLowerCase()).toContain(previous.toLowerCase())
    expect(text.pilots).toMatchObject({ first, previous })
    const legend = html.match(/data-section="spread"[\s\S]*?<\/section>/)![0]
    for (const name of [text.pilots.here, previous]) expect(legend).toContain(name)
  })

  it(`explains the squares beside them in ${lang}`, async () => {
    const values = Float32Array.from(weights)
    const band = (pair?: { current: Float32Array, earlier: Float32Array, name: string }) =>
      renderToString(h(WeightsBand, { values, scale: 0.5, lang, gate: 'candidate', pair }))
    const learned = await band()
    for (const words of [text.everyNote, ...text.squares, text.sized(lang === 'en' ? '0.50' : '0,50'), text.biasColumn]) expect(learned).toContain(words)
    const change = await band({ current: values, earlier: values, name: text.pilots.previous })
    for (const words of [text.everyChange, ...text.squaresChange, text.peakChange]) expect(change).toContain(words)
    expect(change).not.toContain(text.everyNote)
  })

  it(`shows a sample's sensors with their units, time and gaps in ${lang}`, async () => {
    const fmt = formats(lang)
    const { moments, end } = readFlight(run([sensing(0, shares), frame(2933, pose), sensing(3000, () => 1)]))!
    const [near, blind, open] = moments as [typeof moments[0], typeof moments[0], typeof moments[0]]
    const sample = (moment: typeof near) => renderToString(h(SampleReadings, { moment, end, lang }))
    const html = await sample(near)
    expect(html).toContain(text.distance(fmt.tenths(10.24)))
    expect(html).toContain(lookName(9, lang))
    const words = html.replace(/<!--.*?-->/g, '').replace(/<small[^>]*>/g, '')
    expect(words).toContain(`${text.distance(fmt.tenths(10.24))} · ${lookName(9, lang)}`)
    expect(html).toContain(text.distance(fmt.tenths(36)))
    // The 29 rows wait until the player asks for them.
    expect(html).toContain(text.allReadings)
    expect(html).not.toContain('network-input')
    const missing = await sample(blind)
    expect(missing).toContain('data-time="2933"')
    expect(missing).toContain(lang === 'en' ? '2.933' : '2,933')
    expect(missing.split(text.notRecorded)).toHaveLength(3)
    const clear = await sample(open)
    for (const range of ['64', '96']) expect(clear).toContain(text.clearTo(range))

    const closing = { ...sensing(0, shares), clearance: Array(22).fill(0.08) }
    const adjusted = readFlight(run([closing, sensing(100, shares)]))!.moments[0]!
    expect(inputReading(adjusted.inputs, 9, text, fmt, adjusted.distances))
      .toMatchObject({ text: fmt.plain(0.08), measured: text.lineOf(fmt.tenths(10.24), '64') })
    expect(await sample(adjusted)).toContain(text.distance(fmt.tenths(10.24)))
    const read = (index: number) => inputReading(near.inputs, index, text, fmt)
    expect(read(9)).toMatchObject({ text: fmt.plain(0.16), measured: text.lineOf(fmt.tenths(10.24), '64') })
    expect(read(27)).toEqual({ value: -0.9, text: fmt.plain(-0.9), measured: text.ownAnswer })
    expect(read(28).measured).toBe('90 ' + text.hp)
    for (const index of unrecorded) expect(read(index)).toEqual({ value: undefined, text: text.notRecorded, measured: '' })
    // The note on gaps names what is missing, and doesn't deny the inputs shown above it.
    for (const name of [lang === 'en' ? 'speed' : 'vitesse', text.inputGroups.marker]) expect(text.blank.toLowerCase()).toContain(name.toLowerCase())
    expect(text.blank.toLowerCase()).not.toContain(text.layers.input.toLowerCase())

    const dimmed = async (moment: typeof near) => {
      const map = await renderToString(h(NetworkMap, { parameters: Float32Array.from(weights), gate: 'candidate', scale: 1, lang, moment }))
      return [...map.matchAll(/data-unit="input-(\d+)" class="blank unit"/g)].map(([, index]) => Number(index))
    }
    expect(await dimmed(near)).toEqual(unrecorded)
    expect(await dimmed(blind)).toEqual([...Array(lookCount).keys(), ...unrecorded])
    const chart = (looks: boolean) => renderToString(h(FlightMemory, { moments, looks, time: 0, lang }))
    expect(await chart(true)).toContain(text.looksKey)
    expect(await chart(false)).toContain(text.noLooks)
  })

  it(`never says that a training score put the winner of the final exam first in ${lang}`, async () => {
    const state = ready() as Extract<InspectionState, { status: 'ready' }>
    const { generation, population } = state.champion
    const show = (exam?: object) => render({ ...state, bot: { ...state.bot, history: [{ ...state.bot.history[0]!, generation, exam }] as typeof state.bot.history } }, lang)
    for (const exam of [undefined, { pilots: 16, caves: 16, flown: 3 }]) expect(await show(exam)).toContain(text.rankFact(population))
    const html = await show({ pilots: 16, caves: 16, flown: 16, finishes: 13 })
    expect(html).toContain(text.examFact(population))
    expect(html).toContain(text.examNote(16, 16))
    expect(html).not.toContain(text.rankFact(population))
  })

  it(`keeps showing the champion while a newer one waits in ${lang}`, async () => {
    expect(await render(ready({ newer: 'waiting' }), lang)).toContain(text.refresh)
    const examined = ready({ newer: 'waiting' }) as Extract<InspectionState, { status: 'ready' }>
    expect(await render(examined, lang)).not.toContain(text.examined)
    expect(await render({ ...examined, bot: { ...examined.bot, total: 5 } }, lang)).toContain(text.examined)
    expect(await render(ready({ newer: 'loading' }), lang)).toMatch(new RegExp(`aria-disabled="true"[^>]*>\\s*${text.refreshing}`))
    const failed = await render(ready({ newer: 'failed' }), lang)
    expect(failed).toContain(text.newerFailed)
    expect(failed).toContain(text.storage.replaced)
    expect(failed).toContain('data-testid="network-identity"')
  })

  const arrange = (status: 'occupied' | 'blocked', missed = false) => {
    setActivePinia(createPinia())
    const session = useSession()
    session.memory = { ...session.memory, status: 'saved', guest: { status, choices: [], archived: 0, memoryOnly: false } }
    session.checkpointMissed = missed
  }
  const tag = (html: string) => html.match(/<span class="tag"[^>]*>([^<]*)</)![1]

  // The heading stays neutral while a save is pending, in this tab only, replaced or in doubt.
  it(`calls the champion saved only when this browser holds it in ${lang}`, async () => {
    arrange('occupied')
    for (const storage of Object.keys(text.storage)) {
      const html = await render({ ...ready(), storage } as InspectionState, lang)
      expect(html).toContain(`data-storage="${storage}"`)
      expect(tag(html), storage).toBe(['browser', 'garage'].includes(storage) ? text.champion : text.groups.champion)
    }
    for (const newer of ['waiting', 'loading', 'failed'] as const) {
      expect(tag(await render(ready({ newer }), lang)), newer).toBe(text.groups.champion)
    }
  })

  it(`asks for a check once the last one fails, apart from a replaced or tab-only save, in ${lang}`, async () => {
    const { browser, unverified, tab, replaced } = text.storage
    arrange('occupied')
    const stored = await render(ready(), lang)
    expect(stored).toContain('data-storage="browser"')
    expect(stored).toContain(browser)
    expect(stored).not.toContain(unverified)
    expect(tag(stored)).toBe(text.champion)
    for (const [status, missed] of [['blocked', false], ['occupied', true]] as const) {
      arrange(status, missed)
      const page = await render(ready(), lang)
      expect(page).toContain('data-storage="unverified"')
      expect(page).toContain(unverified)
      expect(page).not.toContain(browser)
      expect(tag(page)).toBe(text.groups.champion)
      expect(await render(ready({ newer: 'waiting' }), lang)).toContain(replaced)
      const held = await render({ ...ready(), storage: 'tab' } as InspectionState, lang)
      expect(held).toContain(tab)
      expect(tag(held)).toBe(text.groups.champion)
    }
    // These also show when the browser stores nothing.
    for (const words of [text.loading, text.groups.champion, text.emptyIdle, text.newer('5', '1'), replaced]) expect(words).not.toMatch(/save|enregistr|sauvegard/i)
  })
}

it('names the earlier pilot only when it is a different one', () => {
  const tests = (extra: Parameters<typeof ready>[0]) => {
    const { bot, champion } = ready({ ...extra, comparison }) as Extract<InspectionState, { status: 'ready' }>
    return championTests(bot, champion, comparison)[0]!.counts.map(({ who, finished, trials }) => `${who} ${finished}/${trials}`)
  }
  expect(tests({})).toEqual(['here 8/8'])
  expect(tests({ reference: 'first' })).toEqual(['here 8/8', 'first 2/8'])
  expect(tests({ reference: 'previous' })).toEqual(['here 8/8', 'previous 2/8'])
})
