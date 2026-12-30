<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import type { Lang } from '../types'
import { copy, formats, inputGroupList, unitCode, unitName } from './copy'
import { weightMark } from './geometry'
import { blockOf, type Matrix, type Unit } from './layout'
import type { Values } from './network'
import { useCanvas } from './useCanvas'

const props = defineProps<{
  parameters: Values
  table: Matrix
  scale: number
  lang: Lang
  /** Row of the unit open in the map. */
  row?: number
  /** Both winners' own values, for the exact reading of one weight. */
  pair?: { current: Float32Array, earlier: Float32Array, name: string }
}>()
const emit = defineEmits<{ open: [unit: Unit] }>()
const text = computed(() => copy[props.lang])
const fmt = computed(() => formats(props.lang))
const id = useId()

const left = 30
const top = 22
/** The biases sit in one more column, after a gap. */
const columns = computed(() => props.table.cols + 1)
const canvas = ref<HTMLCanvasElement>()
const cell = (width: number) => Math.min(24, (width - left - 2) / (columns.value + 0.5))
const across = (col: number, step: number) => left + (col + (col === props.table.cols ? 0.5 : 0)) * step
const position = (row: number, col: number) => col === props.table.cols
  ? blockOf(props.table.block).b + row : props.table.start + row * props.table.cols + col
const value = (row: number, col: number) => props.parameters[position(row, col)]!

const width = useCanvas(canvas, width => top + props.table.rows * cell(width) + 2,
  () => [props.parameters, props.table, props.scale, props.lang, props.row],
  (context, width, colours) => {
    const { rows, cols, from, to } = props.table
    const step = cell(width)
    const [plus, minus, line, muted] = ['--plus', '--minus', '--line', '--muted'].map(colours) as [string, string, string, string]
    if (props.row !== undefined) {
      context.fillStyle = '#ffffff1c'
      context.fillRect(0, top + props.row * step, across(cols, step) + step, step)
    }

    // Quiet lines between groups of readings make a column easy to find.
    context.fillStyle = line
    const bounds = from === 'input' ? inputGroupList.map(group => group.start) : [0]
    for (const start of [...bounds, cols]) {
      if (start) context.fillRect(left + (start + (start === cols ? 0.25 : 0)) * step - 0.5, top - 4, 1, rows * step + 4)
    }
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col <= cols; col++) {
        const weight = value(row, col)
        const mark = weightMark(weight, props.scale, step - 1.5)
        if (!mark) continue
        const x = across(col, step) + (step - mark.width) / 2
        const y = top + row * step + (step - mark.height) / 2
        if (mark.shape === 'hollow') {
          const stroke = Math.min(1.6, step / 8, mark.width / 4)
          context.strokeStyle = minus
          context.lineWidth = stroke
          context.strokeRect(x + stroke / 2, y + stroke / 2, mark.width - stroke, mark.height - stroke)
        } else {
          context.fillStyle = mark.shape === 'dash' ? minus : plus
          // A whole pixel keeps the thin dash sharp.
          context.fillRect(x, mark.shape === 'dash' ? Math.round(y) : y, mark.width, mark.height)
        }
      }
    }

    context.fillStyle = muted
    context.font = '700 12px Manrope, system-ui, sans-serif'
    context.textBaseline = 'middle'
    context.textAlign = 'right'
    const every = Math.ceil(13 / step)
    for (let row = 0; row < rows; row += every) {
      context.fillText(unitCode({ layer: to, index: row }, text.value), left - 6, top + (row + 0.5) * step)
    }
    context.textAlign = 'center'
    const skip = from === 'input' || step < 14 ? 4 : 2
    for (let col = 0; col < cols; col += skip) {
      context.fillText(unitCode({ layer: from, index: col }, text.value), across(col, step) + step / 2, top - 11)
    }
    context.fillText('b', across(cols, step) + step / 2, top - 11)
  })

const cursor = ref<{ row: number, col: number }>()
const marked = ref<HTMLElement>()
const said = ref('')
watch(() => props.table.start, () => {
  cursor.value = undefined
  said.value = ''
})
// Until the player points at a weight, the reading shows the largest one.
const peak = computed(() => {
  const { rows, cols } = props.table
  let best = 0
  for (let i = 1; i < rows * cols; i++) {
    if (Math.abs(props.parameters[props.table.start + i]!) > Math.abs(props.parameters[props.table.start + best]!)) best = i
  }
  return { row: Math.floor(best / cols), col: best % cols }
})
const target = computed<Unit>(() => ({ layer: props.table.to, index: (cursor.value ?? peak.value).row }))
const reading = computed(() => {
  const { row, col } = cursor.value ?? peak.value
  const { table, lang } = props
  const source = col === table.cols ? text.value.bias : unitName({ layer: table.from, index: col }, lang)
  const index = position(row, col)
  const { pair } = props
  return {
    source, target: unitName(target.value, lang), value: fmt.value.weight(value(row, col)), index,
    row, col,
    /** Saved values in full. The difference is worked out from them, so it is rounded. */
    numbers: pair ? [
      { key: 'current', label: text.value.current, value: pair.current[index]!, text: fmt.value.exact(pair.current[index]!) },
      { key: 'earlier', label: pair.name, value: pair.earlier[index]!, text: fmt.value.exact(pair.earlier[index]!) },
      { key: 'difference', label: text.value.difference, value: value(row, col), text: fmt.value.precise(value(row, col)) },
    ] : [{ key: 'current', label: col === table.cols ? text.value.bias : text.value.weight, value: value(row, col), text: fmt.value.exact(value(row, col)) }],
  }
})
/** Where the weight comes from, then the unit that reads it. */
const axes = computed(() => {
  const { from, to, cols } = props.table
  const t = text.value
  const { col, source, target } = reading.value
  const origin = col === cols ? 'b' : from === 'input' ? t.numbered(col) : t.layers[from]
  return [
    { key: 'column', ...t.axes.column, place: origin, unit: source },
    { key: 'row', ...t.axes.row, place: t.layers[to], unit: target },
  ] as const
})
/** Reaches any weight without aiming for its square. Both directions wrap around, so the bias is one step before the first column. */
function step(axis: 'column' | 'row', by: number) {
  const { row, col } = cursor.value ?? peak.value
  const { rows } = props.table
  cursor.value = axis === 'row' ? { row: (row + by + rows) % rows, col } : { row, col: (col + by + columns.value) % columns.value }
  said.value = `${reading.value.source} → ${reading.value.target}, ${reading.value.value}`
}
const mark = computed(() => {
  if (!cursor.value || !width.value) return
  const step = cell(width.value)
  return {
    left: across(cursor.value.col, step) - 1 + 'px', top: top + cursor.value.row * step - 1 + 'px',
    width: step + 2 + 'px', height: step + 2 + 'px',
  }
})

function point(event: PointerEvent) {
  const box = canvas.value!.getBoundingClientRect()
  const step = cell(width.value)
  const row = Math.floor((event.clientY - box.top - top) / step)
  let col = (event.clientX - box.left - left) / step
  col = col >= props.table.cols ? props.table.cols : Math.floor(col)
  if (row >= 0 && row < props.table.rows && col >= 0) cursor.value = { row, col }
}
async function key(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const { row, col } = cursor.value ?? { row: 0, col: 0 }
  const bottom = props.table.rows - 1
  const end = props.table.cols
  const next: Record<string, [number, number]> = {
    ArrowUp: [row - 1, col], ArrowDown: [row + 1, col], ArrowLeft: [row, col - 1], ArrowRight: [row, col + 1],
    Home: [row, 0], End: [row, end], PageUp: [0, col], PageDown: [bottom, col],
  }
  const to = next[event.key]
  if (to) cursor.value = { row: Math.max(0, Math.min(bottom, to[0])), col: Math.max(0, Math.min(end, to[1])) }
  else if (event.key === 'Enter') emit('open', target.value)
  else return
  event.preventDefault()
  if (!to) return
  // A tall grid keeps focus as a whole, so the page doesn't follow the active weight by itself.
  await nextTick()
  marked.value?.scrollIntoView({ block: 'nearest' })
}
</script>

<template>
  <div class="matrix">
    <!-- Only the active weight is an element. The canvas draws the rest. -->
    <div class="grid" role="grid" tabindex="0" data-testid="network-matrix" :data-block="table.block" :data-part="table.part" :aria-rowcount="table.rows" :aria-colcount="columns" :aria-describedby="id + '-help'"
      :aria-label="text.matrix(text.layers[table.to], text.layers[table.from])" :aria-activedescendant="cursor ? id + '-cell' : undefined"
      @keydown="key" @focus="cursor ??= { row: 0, col: 0 }" @pointermove="point" @pointerdown="point">
      <canvas ref="canvas" aria-hidden="true" />
      <div v-if="cursor" role="row" :aria-rowindex="cursor.row + 1">
        <div :id="id + '-cell'" ref="marked" role="gridcell" class="mark" :aria-colindex="cursor.col + 1" :style="mark">
          <span class="visually-hidden">{{ reading.source }} → {{ reading.target }}, {{ reading.value }}</span>
        </div>
      </div>
    </div>
    <p :id="id + '-help'" class="visually-hidden">{{ text.matrixHelp }}</p>
    <!-- `value` holds the saved number itself, whatever the language. -->
    <div class="readout" data-testid="network-cell" :data-index="reading.index" :data-row="reading.row" :data-col="reading.col">
      <!-- Always one line, so the buttons stay under the finger. -->
      <p>{{ cursor ? pair ? text.chosenChange : text.chosen : pair ? text.peakChange : text.peak }}</p>
      <strong class="value">{{ reading.value }}</strong>
      <div v-for="axis in axes" :key="axis.key" class="axis">
        <button type="button" :data-testid="`network-${axis.key}-previous`" :aria-label="axis.previous" @click="step(axis.key, -1)"><span aria-hidden="true">‹</span></button>
        <p><small>{{ axis.name }} · {{ axis.place }}</small> {{ axis.unit }}</p>
        <button type="button" :data-testid="`network-${axis.key}-next`" :aria-label="axis.next" @click="step(axis.key, 1)"><span aria-hidden="true">›</span></button>
      </div>
      <p class="visually-hidden" role="status">{{ said }}</p>
      <dl>
        <div v-for="item in reading.numbers" :key="item.key"><dt>{{ item.label }}</dt><dd><data :data-testid="'network-cell-' + item.key" :value="item.value">{{ item.text }}</data></dd></div>
        <div><dt>{{ text.index }}</dt><dd>{{ reading.index }}</dd></div>
      </dl>
      <button type="button" @click="emit('open', target)">{{ text.open(reading.target) }}</button>
    </div>
  </div>
</template>

<style scoped>
.grid { position: relative; cursor: crosshair; touch-action: pan-y; border-radius: .3rem; }
canvas { display: block; width: 100%; }
.mark { position: absolute; pointer-events: none; border: 2px solid white; border-radius: 3px; box-shadow: 0 0 0 1px #05102b; scroll-margin-block: calc(var(--nav) + 1rem) 5rem; }
.matrix { display: grid; gap: 1rem 2rem; align-items: start; }
.grid { max-width: 52rem; }
.readout { min-height: 13rem; color: var(--muted); font-size: .86rem; }
.readout p { margin: 0; }
.axis { display: grid; grid-template-columns: 2.75rem minmax(0, 1fr) 2.75rem; align-items: center; gap: .7rem; max-width: 22rem; min-height: 4.1rem; }
.axis button { min-height: 2.75rem; padding: 0; font-size: 1.3rem; line-height: 1; touch-action: manipulation; }
.axis p { color: var(--ink); font-weight: 800; line-height: 1.3; }
.axis small { display: block; color: var(--muted); font-size: .92em; font-weight: 600; }
.value { display: block; color: var(--ink); font: italic 900 1.8rem/1.2 var(--display); font-variant-numeric: tabular-nums; }
dl { display: grid; gap: .2rem; margin: .7rem 0 .9rem; font-variant-numeric: tabular-nums; }
dl div { display: flex; justify-content: space-between; gap: 1rem; max-width: 20rem; }
dd { margin: 0; color: var(--ink); font-weight: 800; }
@container inspector (min-width: 60rem) {
  .matrix { grid-template-columns: minmax(0, 52rem) minmax(15rem, 1fr); }
}
</style>
