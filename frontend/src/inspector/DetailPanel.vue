<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { Lang } from '../types'
import { copy, formats, formulas, inputGroupList, inputNote, inputReading, memoryFormula, unitCode, unitName } from './copy'
import {
  biasIndex, blockOf, blockRange, gates, incoming, isUnit, layers, matrix, outgoing, sizes,
  type Gate, type Layer, type Matrix, type Target,
} from './layout'
import { links, strongest, type Values } from './network'
import type { Moment } from './recording'
import GruDiagram from './GruDiagram.vue'
import WeightBars from './WeightBars.vue'

const props = defineProps<{
  parameters: Values
  scale: number
  lang: Lang
  target?: Target
  moment?: Moment
  /** Set while the values are differences between two winners. */
  pair?: { current: Float32Array, earlier: Float32Array, name: string }
}>()
const emit = defineEmits<{ select: [target?: Target] }>()
const gate = defineModel<Gate>('gate', { required: true })
const text = computed(() => copy[props.lang])
const fmt = computed(() => formats(props.lang))
const unit = computed(() => isUnit(props.target) ? props.target : undefined)
const layer = computed(() => props.target?.layer)

const learned = (name: Layer) => {
  if (name === 'input') return text.value.nothingLearned
  const count = (name === 'memory' ? gates : [name]).reduce((sum, block) => {
    const [start, end] = blockRange(blockOf(block))
    return sum + end - start
  }, 0)
  return text.value.learnedHere(fmt.value.whole(count))
}

const formula = computed(() => layer.value && layer.value !== 'input'
  ? formulas[layer.value === 'memory' ? gate.value : layer.value] : '')

// Typical size of the encoder weights that read each group of inputs.
const readings = computed(() => {
  if (layer.value !== 'input' || unit.value) return []
  const encoder = matrix('encoder')
  return inputGroupList.map(({ group, start, end }) => {
    const values = Array.from({ length: end - start }, (_, i) => links(props.parameters, encoder, { col: start + i })).flat()
    return { group, start, rms: Math.sqrt(values.reduce((sum, { value }) => sum + value * value, 0) / values.length) }
  })
})

const from = (found: ReturnType<typeof links>, { from: source }: Matrix) =>
  found.map(({ index, value, col }) => ({ index, value, unit: { layer: source, index: col } }))
const largest = computed(() => !layer.value || unit.value ? [] : strongest(
  incoming(layer.value, gate.value).flatMap(m => links(props.parameters, m).map(({ index, value, row, col }) =>
    ({ index, value, unit: { layer: m.from, index: col }, into: { layer: m.to, index: row } }))), 8))
const into = computed(() => unit.value
  ? incoming(unit.value.layer, gate.value).flatMap(m => from(links(props.parameters, m, { row: unit.value!.index }), m)) : [])
const next = computed(() => {
  const m = unit.value && outgoing(unit.value.layer, gate.value)
  return m ? links(props.parameters, m, { col: unit.value!.index }).map(({ index, value, row }) =>
    ({ index, value, unit: { layer: m.to, index: row } })) : []
})
const bias = computed(() => {
  const index = unit.value && biasIndex(unit.value, gate.value)
  return index === undefined ? undefined : { index, value: props.parameters[index]! }
})
const lists = computed(() => [
  { key: 'incoming', title: props.pair ? text.value.incomingChange : text.value.incoming, summary: text.value.allIncoming(into.value.length), head: text.value.source, rows: into.value, bias: bias.value },
  { key: 'outgoing', title: props.pair ? text.value.outgoingChange : text.value.outgoing, summary: text.value.allOutgoing(next.value.length), head: text.value.target, rows: next.value, bias: undefined },
].filter(list => list.rows.length).map(list => ({ ...list, all: [...list.rows, ...(list.bias ? [{ ...list.bias, unit: undefined }] : [])] })))
const opened = ref<Record<string, boolean>>({})
watch(() => props.target?.layer, () => { opened.value = {} })

const now = computed(() => {
  if (!props.moment || !unit.value) return
  const { layer, index } = unit.value
  if (layer === 'memory') return { value: props.moment.memory[index]!, text: fmt.value.signed(props.moment.memory[index]!), measured: '' }
  if (layer === 'output') {
    const value = props.moment.choices[index]!
    const pair = index === 0 ? [2, 3] : [1, 0]
    const measured = pair.map(i => text.value.jets[i] + ' ' + fmt.value.percent(props.moment!.jets[i]!)).join(' · ')
    return { value, text: fmt.value.signed(value), measured }
  }
  if (layer === 'input') return inputReading(props.moment.inputs, index, text.value, fmt.value, props.moment.distances)
  return { value: undefined, text: text.value.notRecorded, measured: '' }
})
const heading = computed(() => {
  if (!unit.value) return ''
  const { layer, index } = unit.value
  return layer === 'input' || layer === 'output' ? unitName(unit.value, props.lang)
    : `${text.value.unitTitles[layer]} ${unitCode({ layer, index }, text.value)}`
})
const parent = computed<Target | undefined>(() => unit.value ? { layer: unit.value.layer } : undefined)
function step(by: number) {
  const { layer, index } = unit.value!
  emit('select', { layer, index: (index + by + sizes[layer]) % sizes[layer] })
}

const panel = ref<HTMLElement>()
// Beside a recording the panel scrolls by itself. Another unit or layer starts at its name.
watch(() => props.target, () => { panel.value!.scrollTop = 0 })
const title = ref<HTMLElement>()
/** The link just used may be gone, and a new list starts at its top. */
async function open(target?: Target) {
  emit('select', target)
  await nextTick()
  title.value?.focus()
}
</script>

<template>
  <section ref="panel" class="panel" :aria-label="unit ? heading : layer ? text.layers[layer] : text.overview">
    <button v-if="target" type="button" class="back" @click="open(parent)">
      <span aria-hidden="true">‹</span>
      <span class="visually-hidden">{{ text.back }}</span>
      {{ parent ? text.layers[parent.layer] : text.overview }}
    </button>

    <template v-if="!layer">
      <h3 ref="title" tabindex="-1">{{ text.overview }}</h3>
      <p>{{ text.overviewNote }}</p>
      <ol class="steps">
        <li v-for="name in layers" :key="name">
          <button type="button" @click="open({ layer: name })">
            <strong>{{ text.layers[name] }}</strong>
            <span class="count">{{ learned(name) }}</span>
            <span class="note">{{ text.steps[name] }}</span>
          </button>
        </li>
      </ol>
      <p class="caveat">{{ text.caveat }}</p>
    </template>

    <template v-else>
      <div class="title">
        <h3 ref="title" tabindex="-1">{{ unit ? heading : text.layers[layer] }}</h3>
        <div v-if="unit" class="stepper">
          <button type="button" :aria-label="text.previous" @click="step(-1)"><span aria-hidden="true">‹</span></button>
          <span>{{ layer === 'input' ? text.numbered(unit.index) : `${unit.index + 1} / ${sizes[layer]}` }}</span>
          <button type="button" :aria-label="text.next" @click="step(1)"><span aria-hidden="true">›</span></button>
        </div>
      </div>
      <p>{{ unit?.layer === 'input' ? inputNote(unit.index, text) : text.about[layer] }}</p>
      <p v-if="now" class="now">{{ layer === 'output' ? text.answerNow : text.now }} <strong><data data-testid="network-now" :value="now.value">{{ now.text }}</data></strong> <small v-if="now.measured">{{ now.measured }}</small></p>

      <div v-if="layer === 'memory'" class="choice">
        <div class="segments" role="group" :aria-label="text.gateLabel">
          <button v-for="name in gates" :key="name" type="button" :aria-pressed="gate === name" @click="gate = name">{{ text.gates[name] }}</button>
        </div>
        <p>{{ text.gateNotes[gate] }}</p>
        <GruDiagram :gate :lang />
      </div>
      <p v-if="formula" class="formula" translate="no">
        <span>{{ formula }}</span>
        <span v-if="layer === 'memory'">{{ memoryFormula }}</span>
      </p>

      <div v-if="unit" class="lists">
        <div v-for="list in lists" :key="list.key" class="list">
          <h4>{{ list.title }}</h4>
          <!-- What an encoder unit feeds depends on the gate. -->
          <div v-if="layer === 'encoder' && list.key === 'outgoing'" class="segments" role="group" :aria-label="text.gateLabel">
            <button v-for="name in gates" :key="name" type="button" :aria-pressed="gate === name" @click="gate = name">{{ text.gates[name] }}</button>
          </div>
          <WeightBars :rows="strongest(list.rows, list.key === 'incoming' ? 8 : 5)" :scale :lang @open="open($event)" />
          <p v-if="list.bias" class="bias"><span>{{ text.bias }}<small>{{ text.biasNote }}</small></span><strong>{{ fmt.weight(list.bias.value) }}</strong></p>
          <details :open="opened[list.key]" @toggle="opened[list.key] = ($event.target as HTMLDetailsElement).open">
            <summary>{{ list.summary }}</summary>
            <template v-if="opened[list.key]">
              <p>{{ pair ? text.deltaNote : text.indexNote }}</p>
              <!-- Three numbers and a name don't fit side by side on a phone, so each name gets its own line. -->
              <table v-if="pair" class="pair" :data-testid="'network-weights-' + list.key">
                <thead><tr><th scope="col">{{ text.current }}</th><th scope="col">{{ pair.name }}</th><th scope="col">{{ text.difference }}</th></tr></thead>
                <tbody v-for="row in list.all" :key="row.index" :data-index="row.index">
                  <tr><th scope="rowgroup" colspan="3">{{ row.unit ? unitName(row.unit, lang) : text.bias }}</th></tr>
                  <tr>
                    <td>{{ fmt.exact(pair.current[row.index]!) }}</td><td>{{ fmt.exact(pair.earlier[row.index]!) }}</td>
                    <td><data :value="row.value">{{ fmt.precise(row.value) }}</data></td>
                  </tr>
                </tbody>
              </table>
              <table v-else :data-testid="'network-weights-' + list.key">
                <thead><tr><th scope="col">{{ list.head }}</th><th scope="col">{{ text.weight }}</th><th scope="col">{{ text.index }}</th></tr></thead>
                <tbody>
                  <tr v-for="row in list.all" :key="row.index" :data-index="row.index">
                    <th scope="row">{{ row.unit ? unitName(row.unit, lang) : text.bias }}</th>
                    <td>{{ fmt.exact(row.value) }}</td><td>{{ row.index }}</td>
                  </tr>
                </tbody>
              </table>
            </template>
          </details>
        </div>
      </div>

      <ul v-else-if="layer === 'input'" class="readings">
        <li v-for="{ group, start, rms } in readings" :key="group">
          <button type="button" @click="open({ layer: 'input', index: start })">
            <strong>{{ text.inputGroups[group] }}</strong>
            <span class="meter" aria-hidden="true"><i :style="{ width: Math.min(1, rms / scale) * 100 + '%' }" /></span>
            <span class="rms">{{ fmt.plain(rms) }}</span>
            <span class="note">{{ text.inputNotes[group] }}</span>
          </button>
        </li>
      </ul>

      <div v-else>
        <h4>{{ pair ? text.largestChange : text.largestHere }}</h4>
        <WeightBars :rows="largest" :scale :lang @open="open($event)" />
      </div>
      <p class="caveat">{{ text.caveat }}</p>
    </template>
  </section>
</template>

<style scoped>
.panel { min-width: 0; }
h3 { margin: 0; scroll-margin-top: 6rem; font: italic 900 1.5rem/1.15 var(--display); color: var(--ink); }
h4 { margin: 1.2rem 0 .3rem; font: 800 .92rem/1.3 var(--body); color: var(--ink); }
.back { margin: -.3rem 0 .5rem -.5rem; padding: .3rem .6rem; border-color: transparent; background: none; color: var(--cyan); }
.title { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem 1rem; }
.stepper { display: flex; align-items: center; gap: .4rem; font-variant-numeric: tabular-nums; font-size: .85rem; color: var(--muted); }
.stepper button { min-width: 2.75rem; font-size: 1.2rem; line-height: 1; }
.steps, .readings { list-style: none; margin: 1rem 0 0; padding: 0; }
.steps { counter-reset: step; }
.steps li { counter-increment: step; }
.steps li + li, .readings li + li { border-top: 1px solid var(--line); }
.steps button, .readings button {
  display: grid;
  width: 100%;
  gap: .1rem .8rem;
  align-items: baseline;
  padding: .7rem .5rem;
  border: 0;
  border-radius: 6px;
  background: none;
  text-align: left;
  color: var(--muted);
  font: 600 .86rem/1.4 var(--body);
}
.steps button { grid-template-columns: 1.4rem minmax(0, 1fr) auto; }
.steps button::before { content: counter(step); grid-row: 1 / 3; color: var(--cyan); font: italic 900 1.3rem/1.2 var(--display); }
.steps strong, .readings strong { color: var(--ink); font-size: 1rem; font-weight: 800; }
.steps .note { grid-column: 2 / -1; }
.count { font-size: .8rem; font-variant-numeric: tabular-nums; }
.readings button { grid-template-columns: minmax(0, 1fr) minmax(4rem, 28%) 2.6rem; align-items: center; }
.readings .note { grid-column: 1 / -1; font-size: .82rem; }
.meter { height: .6rem; background: var(--line); border-radius: 2px; }
.meter i { display: block; height: 100%; border-radius: 2px; background: #a9c4e6; }
.rms { color: var(--ink); font-weight: 800; text-align: right; font-variant-numeric: tabular-nums; }
.steps button:hover, .readings button:hover { background: var(--raised); }
.now { margin-top: .8rem; padding: .55rem .8rem; border-radius: 6px; background: var(--deep); }
.now small { margin-left: .35rem; font-size: .9em; }
.now strong { margin-left: .4rem; color: var(--ink); font-size: 1.1rem; font-variant-numeric: tabular-nums; }
.choice { margin-top: 1rem; font-size: .86rem; color: var(--muted); }
.choice .segments { margin-top: .35rem; }
.formula {
  display: flex;
  flex-wrap: wrap;
  gap: .15rem 1.4rem;
  margin-block: .9rem 1rem;
  color: #d5e4f7;
  font: 500 .86rem/1.5 ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace;
}
.bias { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; margin: .3rem 0 0; padding: .5rem .4rem; border-top: 1px solid var(--line); color: var(--ink); font-size: .84rem; }
.bias small { display: block; color: var(--muted); font-size: .92em; }
.bias strong { font-variant-numeric: tabular-nums; }
table { width: 100%; border-collapse: collapse; margin-top: .6rem; font-size: .82rem; font-variant-numeric: tabular-nums; }
th, td { padding: .3rem .25rem; text-align: right; vertical-align: baseline; }
th:first-child { text-align: left; font-weight: 600; }
thead th { color: var(--muted); }
tbody th, td { color: var(--ink); }
tbody tr { border-top: 1px solid var(--line); }
.pair { table-layout: fixed; font-size: .79rem; }
.pair thead th { text-align: right; vertical-align: bottom; }
.pair tr + tr { border: 0; }
.pair tr + tr td { padding-top: 0; }
.caveat { margin-top: 1.2rem; padding-top: .8rem; border-top: 1px solid var(--line); font-size: .82rem; }
/* Each layer explains itself once open, so a phone lists only the names. */
@container inspector (max-width: 43.99rem) {
  .steps .note { display: none; }
}
@container inspector (min-width: 44rem) and (max-width: 73.99rem) {
  .lists { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 2.5rem; align-items: start; }
}
@media (forced-colors: active) {
  .meter { border: 1px solid CanvasText; background: Canvas; }
  .meter i { background: CanvasText; }
}
</style>
