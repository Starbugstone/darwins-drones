import { readFileSync } from 'node:fs'
import { createPinia, setActivePinia } from 'pinia'
import ts from 'typescript'
import * as Vue from 'vue'
import { compileTemplate, parse } from 'vue/compiler-sfc'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defaultConfig, type Lang } from '../types'
import { copy, formats, unitName } from './copy'
import { weightMark } from './geometry'
import { blockOf, blocks, gates, layers, lookAngle, lookRange, matrix, parameterCount, sizes, type BlockName, type Gate, type Layer } from './layout'
import BlockSpread from './BlockSpread.vue'
import DetailPanel from './DetailPanel.vue'
import NetworkExplorer from './NetworkExplorer.vue'
import WeightMatrix from './WeightMatrix.vue'

const { createRenderer, h, markRaw, nextTick, ssrContextKey } = Vue

// Vitest compiles components for the server, which leaves out everything that answers a press.
// Give each one the browser's version of its own template.
const files = import.meta.glob<{ default: Vue.ComponentOptions }>('./*.vue', { eager: true })
const components = Object.fromEntries(Object.entries(files).map(([path, file]) => [path.slice(2, -4), file.default]))
for (const [name, component] of Object.entries(components)) {
  const filename = `./${name}.vue`
  const { descriptor } = parse(readFileSync(new URL(filename, import.meta.url), 'utf8'), { filename })
  const { code, errors } = compileTemplate({
    id: name, filename, source: descriptor.template!.content,
    compilerOptions: { mode: 'function', prefixIdentifiers: true, hoistStatic: false, expressionPlugins: ['typescript'] },
  })
  if (errors.length) throw errors[0]
  const { setup } = component
  Object.assign(component, {
    components,
    // Vue passes the context only to a setup that names it.
    setup: (props: never, context: never) => ({ ...setup!(props, context) as object }),
    render: new Function('Vue', ts.transpile(code, { target: ts.ScriptTarget.ES2022 }))(Vue),
  })
}

// Just enough of a page to press a real button, move focus and read what changed.
let active: El | undefined
let scrolled: [El, ScrollLogicalPosition | undefined] | undefined
class El {
  props: Record<string, unknown> = {}
  children: El[] = []
  parentElement: El | null = null
  own = ''
  constructor(readonly tag: string) {
    // Vue leaves a browser's elements as they are too.
    markRaw(this)
  }
  get text(): string { return this.own + this.children.map(child => child.text).join('') }
  get all(): El[] { return this.children.flatMap(child => [child, ...child.all]) }
  find(key: string, value: unknown) { return this.all.filter(({ props }) => String(props[key]) === String(value)) }
  id(name: string) {
    const found = this.find('data-testid', name)
    expect(found, name).toHaveLength(1)
    return found[0]!
  }
  async fire(name: string, event: object = {}) {
    (this.props[name] as (event: object) => void)({ target: this, preventDefault() {}, ...event })
    await nextTick()
    await nextTick()
  }
  hear(name: string) { (this.props[name] as ((event: object) => void) | undefined)?.({ target: this }) }
  /** Every move here follows a key press, so the unit that takes focus also shows its ring. */
  focus() {
    if (active === this) return
    const old = active
    active = this
    old?.hear('onBlur')
    this.hear('onFocus')
  }
  matches(selector: string) { return selector === ':focus-visible' && active === this }
  querySelector(selector: string) {
    const unit = selector.match(/^\[data-unit="(.+)"\]$/)?.[1]
    return unit ? this.find('data-unit', unit)[0] ?? null : null
  }
  scrollIntoView(options: ScrollIntoViewOptions = {}) { scrolled = [this, options.block] }
  bottom = 0
  getBoundingClientRect() { return { top: 0, left: 0, bottom: this.bottom } }
}
const renderer = createRenderer<El, El>({
  createElement: tag => new El(tag),
  createText: own => Object.assign(new El('#text'), { own }),
  createComment: () => new El('#comment'),
  insert(child, parent, anchor) {
    if (child.parentElement) child.parentElement.children.splice(child.parentElement.children.indexOf(child), 1)
    child.parentElement = parent
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, child)
  },
  remove(child) { child.parentElement?.children.splice(child.parentElement.children.indexOf(child), 1) },
  patchProp(el, key, _, next) { el.props[key] = next },
  setText(el, own) { el.own = own },
  setElementText(el, own) {
    el.children = []
    el.own = own
  },
  parentNode: el => el.parentElement,
  nextSibling: el => el.parentElement?.children[el.parentElement.children.indexOf(el) + 1] ?? null,
})
let unmount: (() => void) | undefined
async function mount(component: Vue.Component, props: object) {
  const page = new El('page')
  const app = renderer.createApp(() => h(component, props))
  app.provide(ssrContextKey, {})
  app.mount(page)
  unmount = () => app.unmount()
  await nextTick()
  await nextTick()
  return page
}

const phone = 320
const observers = new Set<(width: number) => void>()
async function resize(width: number) {
  for (const tell of observers) tell(width)
  await nextTick()
  await nextTick()
}
beforeEach(() => {
  setActivePinia(createPinia())
  vi.stubGlobal('ResizeObserver', class {
    private readonly tell: (width: number) => void
    constructor(report: (entries: object[]) => void) { this.tell = width => report([{ contentRect: { width } }]) }
    observe() {
      observers.add(this.tell)
      this.tell(phone)
    }
    disconnect() { observers.delete(this.tell) }
  })
  vi.stubGlobal('requestAnimationFrame', (run: (now: number) => void) => {
    run(0)
    return 0
  })
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.stubGlobal('innerHeight', 900)
  vi.stubGlobal('addEventListener', () => {})
  vi.stubGlobal('removeEventListener', () => {})
  // The canvases have nothing to draw on here.
  Object.assign(El.prototype, { getContext: () => null })
})
afterEach(() => {
  unmount?.()
  unmount = undefined
  active = scrolled = undefined
  vi.unstubAllGlobals()
})

/** Every number differs, so a wrong row, column or sign can't pass by chance. */
const current = Float32Array.from({ length: parameterCount }, (_, i) => (i % 2 ? -1 : 1) * (i + 1) / 4096)
const earlier = Float32Array.from(current, (value, i) => value + ((i % 3) - 1) / 7)
const difference = Float64Array.from(current, (value, i) => value - earlier[i]!)
const saved = {
  champion: { seed: 9, generation: 1, generations: 8, population: 64, rank: 1, sigma: 0.12, blocks, weights: [...current], screens: 2 },
  bot: { id: 'a', name: 'Pip', revision: 1, updated: 0, seed: 9, total: 1, generation: 1, config: defaultConfig(), history: [] },
  storage: 'browser', reduced: true,
}
/** A recorded flight of two moments, with every sensor reading. */
const comparison = (() => {
  const pose = { x: 30, y: 20, a: 0 }
  const rays = Array.from({ length: 22 }, (_, i) => {
    const angle = lookAngle(i)! * Math.PI / 180
    return [pose.x + Math.cos(angle) * lookRange(i)! / 2, pose.y + Math.sin(angle) * lookRange(i)! / 2]
  })
  const frame = (t: number) => ({ t, ...pose, hp: 80, memory: new Array(sizes.memory).fill(0.5), choices: [0.2, 0.9, 0, 0.5], jets: [0.2, 0.75, 0, 0], rays })
  const stats = { trials: 8, completion: 1, progress: 1, meanHp: 90, medianMs: 4200 }
  const latest = { finished: true, hp: 80, ms: 67, tape: { frames: [frame(0), frame(67)] } }
  return { seed: 77, early: latest, latest, earlyStats: stats, latestStats: stats }
})()

for (const lang of ['en', 'fr'] as const) {
  const text = copy[lang]
  const fmt = formats(lang)

  it(`reaches every weight with buttons, and still with the keyboard in ${lang}`, async () => {
    const table = matrix('encoder')
    const page = await mount(WeightMatrix, { parameters: current, table, scale: 0.5, lang })
    const cell = page.id('network-cell')
    const at = () => [cell.props['data-row'], cell.props['data-col'], cell.props['data-index']]
    const grid = page.id('network-matrix')
    const press = (name: string) => page.id('network-' + name).fire('onClick')
    const key = (name: string) => grid.fire('onKeydown', { key: name })

    // The largest weight is the last one. One step on from its column is the bias, then the first column.
    expect(at()).toEqual([23, 30, 743])
    expect(cell.text).toContain(text.peak)
    await press('column-next')
    expect(at()).toEqual([23, 31, 767])
    expect(cell.text).toContain(text.bias)
    expect(cell.text).toContain(text.chosen)
    await press('column-next')
    expect(at()).toEqual([23, 0, 713])
    await press('row-next')
    expect(at()).toEqual([0, 0, 0])
    await press('column-previous')
    expect(at()).toEqual([0, 31, 744])
    await press('row-previous')
    expect(at()).toEqual([23, 31, 767])

    await key('Home')
    await key('PageUp')
    await key('ArrowDown')
    for (let i = 0; i < 8; i++) await key('ArrowRight')
    expect(at()).toEqual([1, 8, 39])
    await press('column-next')
    expect(at()).toEqual([1, 9, 40])
    await key('ArrowLeft')
    expect(at()).toEqual([1, 8, 39])

    // The number above the column comes with what that input measures.
    expect(cell.text).toContain(text.numbered(8))
    expect(cell.text).toContain(unitName({ layer: 'input', index: 8 }, lang))
    expect(cell.text).toContain('E2')
    await press('column-next')
    expect(cell.find('role', 'status')[0]!.text).toContain(fmt.weight(current[40]!))
    for (const axis of ['column', 'row'] as const) {
      for (const way of ['previous', 'next'] as const) expect(page.id(`network-${axis}-${way}`).props['aria-label']).toBe(text.axes[axis][way])
    }
  })

  it(`lists the signed difference of every weight and the bias in ${lang}`, async () => {
    const page = await mount(DetailPanel, {
      parameters: difference, scale: 0.2, lang, gate: 'candidate', target: { layer: 'encoder', index: 1 },
      pair: { current, earlier, name: text.pilots.previous },
    })
    expect(page.find('data-testid', 'network-weights-incoming')).toHaveLength(0)
    await page.all.find(({ tag }) => tag === 'details')!.fire('onToggle', { target: { open: true } })
    const table = page.id('network-weights-incoming')
    const rows = table.all.filter(({ tag }) => tag === 'tbody')
    expect(rows.map(row => row.props['data-index'])).toEqual([...Array.from({ length: 31 }, (_, i) => 31 + i), 745])
    expect(rows.at(-1)!.text).toContain(text.bias)
    const signs = new Set<string>()
    for (const row of rows) {
      const index = row.props['data-index'] as number
      const delta = row.all.find(({ tag }) => tag === 'data')!
      expect(delta.props.value).toBe(current[index]! - earlier[index]!)
      expect(delta.text).toBe(fmt.precise(difference[index]!))
      expect(row.text).toContain(fmt.exact(current[index]!) + fmt.exact(earlier[index]!))
      signs.add(delta.text[0]!)
    }
    expect([...signs].sort()).toEqual(['+', '0', '−'])
    expect(page.text).toContain(text.deltaNote)
  })

  it(`numbers an input like its column in ${lang}`, async () => {
    const page = await mount(DetailPanel, { parameters: current, scale: 1, lang, gate: 'candidate', target: { layer: 'input', index: 8 } })
    expect(page.text).toContain(text.numbered(8))
    expect(page.text).not.toContain('9 / 31')
  })

  it(`switches a phone between the recorded inputs and memory in ${lang}`, async () => {
    const page = await mount(NetworkExplorer, { ...saved, comparison, lang })
    const drawn = () => ['input', 'encoder', 'memory', 'decoder', 'output'].filter(layer => page.find('data-unit', layer + '-0').length)
    const view = (name: string) => page.id('network-view-' + name)
    const pressed = () => ['input', 'memory'].map(name => view(name).props['aria-pressed'])
    expect(page.find('data-testid', 'network-view-input')).toHaveLength(0)

    await page.id('network-mode-memory').fire('onClick')
    expect([view('input').text, view('memory').text]).toEqual([text.layers.input, text.layers.memory])
    expect(pressed()).toEqual([false, true])
    expect(drawn()).toEqual(['memory', 'decoder', 'output'])
    await view('input').fire('onClick')
    expect(pressed()).toEqual([true, false])
    expect(drawn()).toEqual(['input'])
    // Moving along the flight keeps the chosen view.
    await page.id('network-recording').all.find(({ tag }) => tag === 'input')!.fire('onInput', { target: { valueAsNumber: 67 } })
    expect(page.id('network-sample').props['data-time']).toBe(67)
    expect(drawn()).toEqual(['input'])
    await view('memory').fire('onClick')
    expect(pressed()).toEqual([false, true])
    expect(drawn()).toEqual(['memory', 'decoder', 'output'])
    // An open memory unit stays open when its own view is pressed again.
    await page.find('data-unit', 'memory-3')[0]!.fire('onClick')
    await view('memory').fire('onClick')
    expect(page.find('data-unit', 'memory-3')[0]!.props['aria-pressed']).toBe(true)

    await page.id('network-mode-learned').fire('onClick')
    expect(page.find('data-testid', 'network-view-input')).toHaveLength(0)
  })

  it(`never rounds one weight to none, or all but one to all, in ${lang}`, async () => {
    const lead = async (parameters: Float32Array) =>
      (await mount(BlockSpread, { parameters, earlierName: '', lang, compact: false })).find('class', 'lead')[0]!.text
    expect(await lead(new Float32Array(parameterCount).fill(0.5, 0, 1))).toMatch(/\(<\s?0[.,]1\s?%\)/)
    expect(await lead(new Float32Array(parameterCount).fill(0.5, 1))).toMatch(/\(>\s?99[.,]9\s?%\)/)
  })
}

it.each([
  ['a phone', phone, 'encoder', 'learned'], ['a phone', phone, 'memory', 'memory'], ['a phone', phone, 'decoder', 'memory'],
  ['a computer', 1000, 'encoder', 'memory'],
] as const)('moves focus from the grid to its unit on the map while a recording is open on %s (%i px, %s)', async (_, width, layer, mode) => {
  const page = await mount(NetworkExplorer, { ...saved, comparison, lang: 'en' })
  await resize(width)
  await page.id('network-mode-memory').fire('onClick')
  const block = layer === 'memory' ? 'candidate' : layer
  await page.find('data-testid', 'network-block').find(({ props }) => props['data-block'] === block)!.fire('onClick')
  const grid = page.id('network-matrix')
  grid.focus()
  await grid.fire('onKeydown', { key: 'Home' })
  await grid.fire('onKeydown', { key: 'PageUp' })
  await grid.fire('onKeydown', { key: 'Enter' })
  expect(active?.props['data-unit']).toBe(layer + '-0')
  expect(active?.props['aria-pressed']).toBe(true)
  // Only a unit that the recording leaves off the map brings back the learned weights.
  expect(page.id('network-mode-' + mode).props['aria-pressed']).toBe(true)
})

it.each([[360, 189, 'map'], [360, 191, 'unit'], [780, 609, 'map']] as const)('on a screen %i px high, a unit %i px down the map brings the %s into view', async (height, bottom, shown) => {
  vi.stubGlobal('innerHeight', height)
  const { page, unit } = await opened('encoder')
  unit('encoder', 23).bottom = bottom
  const grid = page.id('network-matrix')
  grid.focus()
  await grid.fire('onKeydown', { key: 'PageDown' })
  await grid.fire('onKeydown', { key: 'Enter' })
  expect(active).toBe(unit('encoder', 23))
  expect(scrolled![0].props[shown === 'map' ? 'class' : 'data-unit']).toBe(shown === 'map' ? 'explore' : 'encoder-23')
  expect(scrolled![1] ?? 'start').toBe(shown === 'map' ? 'start' : 'center')
})

it('starts the details of another unit at its name', async () => {
  const { page, unit } = await opened('memory')
  const panel = page.find('class', 'panel detail')[0]!
  const scrolled = Object.assign(panel, { scrollTop: 120 })
  await unit('memory', 3).fire('onClick')
  expect(scrolled.scrollTop).toBe(0)
})

it('keeps the sign of the smallest weights in their shape', () => {
  // A phone draws the encoder in squares of about 9 px, and a computer in squares of up to 24 px.
  for (const room of [7.6, 22.5]) {
    expect(weightMark(0, 0.5, room)).toBeUndefined()
    for (const size of [1e-7, 0.001, 0.02, 0.1, 0.5, 2]) {
      const plus = weightMark(size, 0.5, room)!
      const minus = weightMark(-size, 0.5, room)!
      expect(plus).toMatchObject({ shape: 'solid', height: plus.width })
      expect(minus.shape).not.toBe('solid')
      // A dash is clearly wider than it is high, and a hollow square has room for its hole.
      expect(minus.width).toBeGreaterThanOrEqual(minus.shape === 'dash' ? 3 * minus.height : 4)
      for (const mark of [plus, minus]) expect(mark.width).toBeLessThanOrEqual(room)
    }
    expect(weightMark(-0.5, 0.5, room)).toEqual({ shape: 'hollow', width: room, height: room })
  }
})

/** The explorer with one unit open, and what "Every weight" and the panel show for it. */
async function opened(layer: Layer) {
  const page = await mount(NetworkExplorer, { ...saved, lang: 'en' })
  const unit = (name: Layer, index = 0) => page.find('data-unit', `${name}-${index}`)[0]!
  await unit(layer).fire('onClick')
  const pressed = (buttons: El[]) => buttons.filter(({ props }) => props['aria-pressed'])
  const panel = (gate: Gate) => page.all.filter(({ tag, text }) => tag === 'button' && text === copy.en.gates[gate])
  return {
    page, unit,
    block: (name: BlockName) => page.find('data-testid', 'network-block').find(({ props }) => props['data-block'] === name)!.fire('onClick'),
    gate: (name: Gate) => panel(name)[0]!.fire('onClick'),
    /** The pressed block, the grid drawn for it and the weight read from it must agree. */
    shown() {
      const names = pressed(page.find('data-testid', 'network-block')).map(({ props }) => props['data-block'] as BlockName)
      expect(names).toHaveLength(1)
      expect(page.id('network-matrix').props['data-block']).toBe(names[0])
      const { w, b } = blockOf(names[0]!)
      const index = page.id('network-cell').props['data-index'] as number
      expect(index >= w && index < b).toBe(true)
      return names[0]
    },
    inPanel: () => gates.filter(gate => pressed(panel(gate)).length),
    isOpen: (name: Layer, index = 0) => unit(name, index)?.props['aria-pressed'],
  }
}

it.each(layers)('shows any block on the first press with a unit of the %s layer open', async layer => {
  const { block, shown, isOpen } = await opened(layer)
  expect(shown()).toBe(layer === 'input' ? 'encoder' : layer === 'memory' ? 'candidate' : layer)
  const wrong: string[] = []
  for (const name of ['update', 'reset', 'candidate', 'encoder', 'reset', 'decoder', 'update', 'output', 'candidate'] as const) {
    await block(name)
    if (shown() !== name) wrong.push(`${name} showed ${shown()}`)
    expect(isOpen(layer)).toBe(true)
  }
  expect(wrong).toEqual([])
})

it('keeps one memory block for the grid and an open memory unit', async () => {
  const { page, block, gate, shown, inPanel, isOpen } = await opened('memory')
  await block('update')
  expect([shown(), inPanel()]).toEqual(['update', ['update']])
  await gate('reset')
  expect([shown(), inPanel()]).toEqual(['reset', ['reset']])
  // Another block leaves the memory's choice alone, and choosing in the panel brings the memory back.
  await block('decoder')
  expect([shown(), inPanel()]).toEqual(['decoder', ['reset']])
  await gate('candidate')
  expect([shown(), inPanel()]).toEqual(['candidate', ['candidate']])
  // A row of the grid opens its own unit with the same block.
  await block('update')
  await page.id('network-row-next').fire('onClick')
  const row = page.id('network-cell').props['data-row'] as number
  await page.id('network-cell').all.filter(({ tag }) => tag === 'button').at(-1)!.fire('onClick')
  expect(isOpen('memory', row)).toBe(true)
  expect([shown(), inPanel()]).toEqual(['update', ['update']])
})

it('keeps the grid where the player left it when an encoder unit changes memory block', async () => {
  const { block, gate, shown, inPanel, isOpen } = await opened('encoder')
  await gate('reset')
  expect([shown(), inPanel()]).toEqual(['encoder', ['reset']])
  await block('decoder')
  await gate('update')
  expect([shown(), inPanel()]).toEqual(['decoder', ['update']])
  // A grid of the memory shows the block chosen above it.
  await block('candidate')
  expect([shown(), inPanel()]).toEqual(['candidate', ['candidate']])
  await gate('reset')
  expect([shown(), inPanel()]).toEqual(['reset', ['reset']])
  expect(isOpen('encoder')).toBe(true)
})

/** A phone's map with one layer open, and what the unit under the mouse or the keyboard adds to it. */
async function layerMap(layer: Layer, lang: Lang) {
  // The earlier a weight, the larger. So the largest links into a unit come from the layer a phone may leave out.
  const champion = { ...saved.champion, weights: [...saved.champion.weights].reverse() }
  const page = await mount(NetworkExplorer, { ...saved, champion, lang })
  const map = () => page.all.find(({ props }) => props.role === 'group' && props['aria-label'] === copy[lang].mapLabel && props.style)!
  const unit = (name: Layer, index = 0) => page.find('data-unit', `${name}-${index}`)[0]!
  await page.find('data-layer', layer)[0]!.fire('onClick')
  return {
    page, unit,
    drawn: () => layers.filter(name => unit(name)),
    tip: () => map().all.find(({ props }) => props.class === 'tip')?.text,
    /** Counts the lines, and checks that both ends of each one sit on a unit of the map. */
    lines() {
      const place = (x: number, y: number) => `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`
      const centres = map().all.filter(({ props }) => props.class === 'body').map(({ props }) => place(props.cx as number, props.cy as number))
      const paths = map().all.find(({ props }) => props.class === 'edges')!.all.filter(({ tag }) => tag === 'path')
      for (const { props } of paths) {
        const numbers = (props.d as string).match(/-?[\d.]+/g)!.map(Number)
        expect(centres).toContain(place(numbers[0]!, numbers[1]!))
        expect(centres).toContain(place(numbers.at(-2)!, numbers.at(-1)!))
      }
      return paths.length
    },
  }
}
const mouse = { pointerType: 'mouse' }
/** Lines from one unit with only this layer and the one before it on the map: at most 8 in and 8 out. */
const linked: Record<Layer, Partial<Record<Layer, number>>> = {
  input: { input: 0 }, encoder: { input: 8, encoder: 8 }, memory: { encoder: 8, memory: 8 },
  decoder: { memory: 16, decoder: 8 }, output: { decoder: 4, output: 8 },
}

for (const lang of ['en', 'fr'] as const) {
  it.each(layers)(`links any unit a phone draws with %s open, by mouse and by keyboard, in ${lang}`, async layer => {
    const { unit, drawn, lines, tip } = await layerMap(layer, lang)
    expect(drawn()).toEqual(Object.keys(linked[layer]))
    const resting = lines()
    for (const [name, count] of Object.entries(linked[layer]) as [Layer, number][]) {
      for (const index of [0, sizes[name] - 1]) {
        await unit(name, index).fire('onPointerenter', mouse)
        expect(lines(), `mouse on ${name} ${index}`).toBe(count)
        const named = tip()
        expect(named).toContain(unit(name, index).props['aria-label'])
        await unit(name, index).parentElement!.parentElement!.fire('onPointerleave')
        expect([lines(), tip()]).toEqual([resting, undefined])

        // Arrow keys reach it from the unit beside it. The jets stand in a cross, so each has its own key.
        const key = name === 'output' ? index ? 'ArrowRight' : 'ArrowUp' : 'ArrowLeft'
        unit(name, (index + 1) % sizes[name]).focus()
        await unit(name, (index + 1) % sizes[name]).fire('onKeydown', { key })
        expect(active?.props['data-unit']).toBe(`${name}-${index}`)
        expect([lines(), tip()], `keyboard on ${name} ${index}`).toEqual([count, named])
        await unit(name, index).fire('onBlur')
        active = undefined
      }
    }
  })

  it.each([['memory', 'encoder'], ['output', 'decoder']] as const)(`steps up from %s to %s, whose own inputs are off the map, in ${lang}`, async (layer, above) => {
    const { unit, lines, tip } = await layerMap(layer, lang)
    unit(layer).focus()
    await unit(layer).fire('onKeydown', { key: 'ArrowUp' })
    expect(active?.props['data-unit']).toBe(above + '-0')
    expect(tip()).toContain(unit(above).props['aria-label'])
    expect(lines()).toBe(linked[layer][above])
  })

  it(`lets go of a unit once its layer leaves the map in ${lang}`, async () => {
    const { page, unit, drawn, lines, tip } = await layerMap('memory', lang)
    const turn = (label: string) => page.find('aria-label', label)[0]!.fire('onClick')
    const resting = lines()
    // The mouse rests on the map while the keyboard moves to the next layer and back.
    await unit('encoder').fire('onPointerenter', mouse)
    await turn(copy[lang].nextLayer)
    expect(drawn()).toEqual(['memory', 'decoder'])
    expect([lines(), tip()]).toEqual([20, undefined])
    await turn(copy[lang].previousLayer)
    expect(drawn()).toEqual(['encoder', 'memory'])
    expect([lines(), tip()]).toEqual([resting, undefined])

    // A unit the wider map still draws keeps its lines, now with its inputs.
    await unit('encoder').fire('onPointerenter', mouse)
    const named = tip()
    await resize(1000)
    expect(drawn()).toEqual([...layers])
    expect([lines(), tip()]).toEqual([16, named])
    // The narrower map leaves out the inputs, whether the mouse or the keyboard was there.
    for (const reach of [() => unit('input').fire('onPointerenter', mouse), async () => unit('input').focus()]) {
      await resize(1000)
      await reach()
      await nextTick()
      expect([lines(), tip()]).toEqual([8, expect.stringContaining(unit('input').props['aria-label'] as string)])
      await resize(phone)
      expect(drawn()).toEqual(['encoder', 'memory'])
      expect([lines(), tip()]).toEqual([resting, undefined])
    }
  })
}
