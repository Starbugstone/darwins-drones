<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import pip from '../../../arcade/art/pip.webp'
import type { Lang } from '../types'
import { copy, formats, inputReading, unitCode, unitName } from './copy'
import { curve, mapGeometry, narrow } from './geometry'
import {
  biasIndex, incoming, isUnit, layers, lookCount, matrix, outgoing, sizes, type Gate, type Layer, type Matrix, type Target, type Unit,
} from './layout'
import { links, strongest, type Values } from './network'
import type { Moment } from './recording'

const props = defineProps<{
  /** The learned weights, or their differences from an earlier winner. */
  parameters: Values
  gate: Gate
  scale: number
  lang: Lang
  target?: Target
  /** The recorded state to show instead of the learned weights. */
  moment?: Moment
}>()
const compact = defineModel<boolean>('compact')
const emit = defineEmits<{ select: [target?: Target] }>()
const text = computed(() => copy[props.lang])
const fmt = computed(() => formats(props.lang))
const help = useId()

const root = ref<HTMLElement>()
const width = ref(960)
let observer: ResizeObserver | undefined
let frame = 0
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    const wide = Math.round(entry?.contentRect.width ?? 0)
    if (!wide) return
    // A new width changes the height too. Waiting a frame keeps that out of this resize pass.
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      width.value = wide
      compact.value = wide < narrow
    })
  })
  observer.observe(root.value!)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  cancelAnimationFrame(frame)
})
// A phone shows the chosen layer under the one it reads. Everything else shows the whole network.
const shown = computed<readonly Layer[]>(() => {
  const layer = props.target?.layer
  if (!compact.value) return layers
  // The recording skips the encoder. A phone shows the sensors while Inputs is open, and the memory onwards otherwise.
  if (props.moment) return layer === 'input' ? [layer] : layers.slice(layers.indexOf('memory'))
  if (!layer) return layers
  return layers.filter((_, i) => i === layers.indexOf(layer) || i === layers.indexOf(layer) - 1)
})
const map = computed(() => mapGeometry(width.value, shown.value))

/** The unit under the mouse or the keyboard, on any layer the map draws. */
const hovered = ref<Unit>()
// A layer can leave the map without the pointer moving. Its unit must not stay in charge, or return with it.
watch(shown, drawn => { if (hovered.value && !drawn.includes(hovered.value.layer)) hovered.value = undefined })
const focus = computed<Target | undefined>(() => hovered.value ?? props.target)
const unit = computed(() => isUnit(focus.value) ? focus.value : undefined)

interface Edge { key: string, d: string, value: number, quiet: boolean }
const edges = computed<Edge[]>(() => {
  const { parameters, gate, moment } = props
  // Rank only links with both ends on the map, or hidden ones would take the place of those a phone can show.
  const drawn = ({ from, to }: Matrix) => shown.value.includes(from) && shown.value.includes(to)
  const draw = (table: Matrix, found: { row: number, col: number, index: number, value: number }[], quiet = false) =>
    found.flatMap(({ row, col, index, value }) => {
      const d = curve(map.value, { layer: table.from, index: col }, { layer: table.to, index: row })
      return d ? [{ key: table.block + index, d, value, quiet }] : []
    })
  if (moment) {
    // Only the memory is recorded, so only its products with the decoder weights are known.
    const table = matrix('decoder')
    const chosen = unit.value
    const range = !chosen ? {} : chosen.layer === 'memory' ? { col: chosen.index } : chosen.layer === 'decoder' ? { row: chosen.index } : undefined
    if (!range || !drawn(table)) return []
    const terms = links(parameters, table, range).map(link => ({ ...link, value: link.value * moment.memory[link.col]! }))
    return draw(table, strongest(terms, chosen ? 8 : 16))
  }
  if (unit.value) {
    const { layer, index } = unit.value
    const into = incoming(layer, gate).filter(drawn).flatMap(table =>
      links(parameters, table, { row: index }).map(link => ({ ...link, table })))
    const next = outgoing(layer, gate)
    return [
      ...strongest(into, 8).flatMap(link => draw(link.table, [link])),
      ...(next && drawn(next) ? draw(next, strongest(links(parameters, next, { col: index }), 8)) : []),
    ]
  }
  const layer = focus.value?.layer
  const lit = layer === 'input' ? [outgoing('input', gate)!] : layer ? incoming(layer, gate) : undefined
  return [matrix('encoder'), matrix(gate), matrix(gate, 'u'), matrix('decoder'), matrix('output')]
    .filter(drawn).flatMap(table => draw(table, strongest(links(parameters, table), 10), !!lit && !lit.some(({ start }) => start === table.start)))
})

/** One number per unit: its weight with the chosen unit, its bias, or its recorded value. */
const dots = computed(() => {
  const { parameters, gate, moment } = props
  const values = Object.fromEntries(layers.map(layer => [layer, new Array(sizes[layer]).fill(undefined)])) as
    Record<Layer, (number | undefined)[]>
  if (moment) return { ...values, input: moment.inputs, memory: moment.memory, output: [...moment.jets] }
  const bias = (layer: Layer, index: number) => {
    const position = biasIndex({ layer, index }, gate)
    return position === undefined ? undefined : parameters[position]
  }
  const chosen = unit.value
  if (!chosen) {
    for (const layer of layers) values[layer] = values[layer].map((_, index) => bias(layer, index))
    return values
  }
  for (const table of incoming(chosen.layer, gate)) {
    for (const { col, value } of links(parameters, table, { row: chosen.index })) values[table.from][col] = value
  }
  const next = outgoing(chosen.layer, gate)
  if (next) for (const { row, value } of links(parameters, next, { col: chosen.index })) values[next.to][row] = value
  if (chosen.layer !== 'memory') values[chosen.layer][chosen.index] = bias(chosen.layer, chosen.index)
  return values
})

const full = computed(() => props.moment ? 1 : props.scale)
const size = (value: number, whole = full.value) => Math.min(1, Math.abs(value) / whole)
const radius = (layer: Layer) => layer === 'output' ? 17 : 9.5
function dot(layer: Layer, index: number) {
  const value = dots.value[layer][index]
  if (value === undefined) return
  const r = Math.sqrt(size(value)) * (radius(layer) - 2.5)
  if (value >= 0) return { r: Math.max(0.6, r), class: 'positive' }
  // A ring keeps the same outer size as a filled dot, down to the smallest one that still looks hollow.
  const outer = Math.max(2, r)
  const stroke = outer < 3 ? 1 : 1.8
  return { r: outer - stroke / 2, class: 'negative', style: { strokeWidth: stroke } }
}

const names = computed(() => Object.fromEntries(layers.map(layer => [layer, Array.from({ length: sizes[layer] }, (_, index) => {
  const name = unitName({ layer, index }, props.lang)
  return layer === 'input' || layer === 'output' ? name
    : `${text.value.unitTitles[layer]} ${text.value.unitOf(index + 1, sizes[layer])}`
})])) as Record<Layer, string[]>)

function label(layer: Layer, index: number) {
  const { x, y } = map.value.units[layer][index]!
  if (layer === 'memory') {
    const angle = Math.atan2(y - map.value.ring.y, x - map.value.ring.x)
    return { x: x + Math.cos(angle) * 23, y: y + Math.sin(angle) * 22 + 4, anchor: 'middle' }
  }
  if (map.value.tall) return { x, y: y + (layer === 'output' ? 37 : 23), anchor: 'middle' }
  // Between two decoder labels.
  if (layer === 'output') return { x, y: y + 40, anchor: 'middle' }
  const right = layer === 'decoder' || index % 2
  return { x: x + (right ? 14 : -14), y: y + 3.5, anchor: right ? 'start' : 'end' }
}

const tip = computed(() => {
  // The details beside the map already name an open unit.
  const over = hovered.value
  if (isUnit(props.target) && over?.layer === props.target.layer && over.index === props.target.index) return
  const at = over && map.value.units[over.layer][over.index]
  if (!at) return
  const { layer, index } = over
  let reading = ''
  if (props.moment) {
    const value = dots.value[layer][index]
    if (value === undefined) reading = text.value.notRecorded
    else if (layer === 'input') {
      const { text: number, measured } = inputReading(props.moment.inputs, index, text.value, fmt.value)
      reading = `${number} · ${measured}`
    } else if (layer === 'output') {
      reading = `${text.value.answer(fmt.value.plain(props.moment.choices[index]!))} · ${text.value.jetAt(fmt.value.percent(value))}`
    } else reading = fmt.value.signed(value)
  } else {
    const position = biasIndex(over, props.gate)
    if (position !== undefined) reading = `${text.value.bias} ${fmt.value.signed(props.parameters[position]!)}`
  }
  const side = at.x < 120 ? '0' : at.x > width.value - 120 ? '-100%' : '-50%'
  return {
    name: names.value[layer][index], reading,
    style: {
      left: at.x + (side === '0' ? -radius(layer) : side === '-100%' ? radius(layer) : 0) + 'px',
      top: at.y - radius(layer) - 8 + 'px',
      transform: `translate(${side}, -100%)`,
    },
  }
})

// Each layer is one tab stop. Arrow keys move inside it.
const stops = ref<Record<Layer, number>>({ input: 0, encoder: 0, memory: 0, decoder: 0, output: 0 })
function stop(layer: Layer, index: number) {
  const chosen = props.target
  return index === (isUnit(chosen) && chosen.layer === layer ? chosen.index : stops.value[layer]) ? 0 : -1
}
async function move(to: Unit) {
  stops.value[to.layer] = to.index
  await nextTick()
  root.value?.querySelector<SVGElement>(`[data-unit="${to.layer}-${to.index}"]`)?.focus()
}
function key(event: KeyboardEvent, { layer, index }: Unit) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const count = sizes[layer]
  // Moving along the flow changes layer. Moving across it changes unit.
  const [back, onward, before, after] = map.value.tall
    ? ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] : ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']
  const unitStep = event.key === after ? 1 : event.key === before ? -1 : 0
  const layerStep = event.key === onward ? 1 : event.key === back ? -1 : 0
  // The jets sit around Pip in the engine's order, so each arrow goes to the jet on its side.
  const side = layer === 'output' ? ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(event.key) : -1
  if (side >= 0 && !(side === index && event.key === back)) void move({ layer, index: side })
  else if (unitStep) void move({ layer, index: (index + unitStep + count) % count })
  else if (event.key === 'Home') void move({ layer, index: 0 })
  else if (event.key === 'End') void move({ layer, index: count - 1 })
  else if (layerStep) {
    const next = shown.value[shown.value.indexOf(layer) + layerStep]
    if (next) void move({ layer: next, index: stops.value[next] })
  } else if (event.key === 'Enter' || event.key === ' ') choose({ layer, index })
  else if (event.key === 'Escape' && props.target) {
    hovered.value = undefined
    emit('select', isUnit(props.target) ? { layer: props.target.layer } : undefined)
  } else return
  event.preventDefault()
}
function enter(event: PointerEvent, over: Unit) {
  if (event.pointerType !== 'touch') hovered.value = over
}
function choose(chosen: Unit) {
  hovered.value = undefined
  stops.value[chosen.layer] = chosen.index
  emit('select', chosen)
}
function focused(event: FocusEvent, over: Unit) {
  if ((event.target as Element).matches(':focus-visible')) hovered.value = over
}
</script>

<template>
  <div ref="root" class="map" :class="{ tall: map.tall, flight: moment }" role="group"
    :aria-label="text.mapLabel" :aria-describedby="help" :style="{ height: map.height + 'px' }">
    <p :id="help" class="visually-hidden">{{ text.mapHelp }}</p>
    <button v-for="layer in shown" :key="layer" type="button" class="heading" :data-layer="layer"
      :aria-pressed="target?.layer === layer && !isUnit(target)" :style="map.tall
        ? { left: 0, top: map.headings[layer].y + 'px' }
        : { left: map.headings[layer].x + 'px', top: 0 }"
      @click="emit('select', { layer })">
      <strong>{{ text.layers[layer] }}</strong>
      <span>{{ layer === 'input' ? text.readings(sizes.input) : layer === 'output' ? sizes.output : text.units(sizes[layer]) }}</span>
    </button>

    <svg :width="map.width" :height="map.height" :viewBox="`0 0 ${map.width} ${map.height}`"
      @pointerleave="hovered = undefined">
      <g v-if="shown.includes('input')" class="looks" aria-hidden="true">
        <line v-for="(at, index) in map.units.input.slice(0, lookCount)" :key="index" :x1="map.pip.x" :y1="map.pip.y" :x2="at.x" :y2="at.y"
          :class="unit?.layer === 'encoder' && !moment ? dot('input', index)?.class : ''"
          :stroke-width="unit?.layer === 'encoder' && !moment ? 1 + 5 * size(dots.input[index] ?? 0) : 1" />
        <image :href="pip" :x="map.pip.x - 21" :y="map.pip.y - 21" width="42" height="42" />
      </g>
      <g class="edges" aria-hidden="true">
        <path v-for="edge in edges" :key="edge.key" :d="edge.d" :class="[edge.value < 0 ? 'negative' : 'positive', { quiet: edge.quiet }]"
          :stroke-width="1 + 4 * size(edge.value, scale)" />
      </g>
      <g v-for="layer in layers" :key="layer" class="layer" :class="[layer, { blank: moment && (layer === 'encoder' || layer === 'decoder') }]">
        <g v-for="(at, index) in map.units[layer]" :key="index" class="unit" role="button" :data-unit="layer + '-' + index"
          :class="{ chosen: isUnit(target) && target.layer === layer && target.index === index, blank: moment && layer === 'input' && moment.inputs[index] === undefined }"
          :tabindex="stop(layer, index)" :aria-label="names[layer][index]"
          :aria-pressed="isUnit(target) && target.layer === layer && target.index === index"
          @click="choose({ layer, index })" @keydown="key($event, { layer, index })"
          @pointerenter="enter($event, { layer, index })" @focus="focused($event, { layer, index })" @blur="hovered = undefined">
          <circle class="hit" :cx="at.x" :cy="at.y" :r="layer === 'output' ? 24 : 13" />
          <circle class="body" :cx="at.x" :cy="at.y" :r="radius(layer)" />
          <circle v-if="dot(layer, index)" class="dot" :cx="at.x" :cy="at.y" v-bind="dot(layer, index)" />
        </g>
      </g>
      <g class="labels" aria-hidden="true">
        <template v-for="layer in (['encoder', 'memory', 'decoder', 'output'] as const)" :key="layer">
          <text v-for="(_, index) in map.units[layer]" :key="index" :x="label(layer, index).x" :y="label(layer, index).y"
            :text-anchor="label(layer, index).anchor" :class="{ strong: layer === 'output' || (isUnit(target) && target.layer === layer && target.index === index) }">
            {{ layer === 'output' ? text.jets[index] : unitCode({ layer, index }, text) }}
          </text>
        </template>
        <template v-if="moment && shown.includes('output')">
          <text v-for="(value, index) in moment.jets" :key="index" class="power" text-anchor="middle"
            :x="map.units.output[index]!.x" :y="map.units.output[index]!.y - (map.tall ? 27 : 26)">{{ fmt.percent(value) }}</text>
        </template>
        <image v-if="shown.includes('output')" :href="pip" :x="map.jets.x - 14" :y="map.jets.y - 14" width="28" height="28" />
      </g>
    </svg>
    <template v-if="shown.includes('input')">
      <span v-for="(name, index) in text.inputs" :key="index" class="reading" aria-hidden="true" :style="map.tall
        ? { left: map.units.input[lookCount + index]!.x + 16 + 'px', top: map.units.input[lookCount + index]!.y + 'px', width: map.width / 2 - 32 + 'px' }
        : { right: map.width - map.units.input[lookCount + index]!.x + 16 + 'px', top: map.units.input[lookCount + index]!.y + 'px' }">{{ name }}</span>
    </template>
    <div v-if="tip" class="tip" aria-hidden="true" :style="tip.style">
      <strong>{{ tip.name }}</strong><span v-if="tip.reading">{{ tip.reading }}</span>
    </div>
  </div>
</template>

<style scoped>
.map { position: relative; min-width: 0; }
svg { display: block; position: absolute; inset: 0; overflow: visible; }
.heading {
  position: absolute;
  z-index: 1;
  display: grid;
  justify-items: center;
  gap: .05rem;
  min-width: 5.4rem;
  min-height: 2.75rem;
  padding: .3rem .4rem;
  transform: translateX(-50%);
  border: 1px solid transparent;
  border-radius: 6px;
  background: none;
  color: var(--muted);
  font: 600 .75rem/1.25 var(--body);
}
.heading strong { color: var(--ink); font: italic 900 1.05rem/1.15 var(--display); }
.heading:hover { background: var(--raised); }
.heading[aria-pressed=true] { border-color: var(--cyan); background: var(--raised); }
.heading[aria-pressed=true] strong { color: var(--cyan); }
.tall .heading { transform: none; display: flex; align-items: center; gap: .5rem; min-height: 2.75rem; padding: .3rem .6rem; border-color: var(--line); background: #0b1830; }
.looks line { stroke: var(--line); }
.looks .positive, .edges .positive { stroke: var(--plus); }
.looks .negative, .edges .negative { stroke: var(--minus); stroke-dasharray: 5 4; }
.edges path { fill: none; opacity: .62; }
.edges .quiet { opacity: .1; }
.unit { cursor: pointer; outline: none; }
.hit { fill: transparent; }
.body { fill: var(--deep); stroke: var(--edge); stroke-width: 1.5; }
.dot.positive { fill: var(--plus); }
.dot.negative { fill: none; stroke: var(--minus); }
.unit:hover .body { stroke: var(--ink); }
.chosen .body { stroke: var(--ink); stroke-width: 3; }
.unit:focus-visible .body { stroke: white; stroke-width: 3; }
.unit:focus-visible .hit { stroke: white; stroke-width: 2; stroke-dasharray: 3 2; }
.blank { opacity: .38; }
.labels { pointer-events: none; }
.labels text {
  fill: #d5e4f7;
  font: 700 12px/1 var(--body);
  paint-order: stroke;
  stroke: var(--deep);
  stroke-width: 5px;
  stroke-linejoin: round;
}
.labels .strong { fill: var(--ink); font-size: 12.5px; }
.labels .power { fill: var(--ink); font-size: 14px; font-weight: 800; font-variant-numeric: tabular-nums; }
.reading {
  position: absolute;
  transform: translateY(-50%);
  width: 11.5rem;
  text-align: right;
  pointer-events: none;
  color: #d5e4f7;
  font: 600 .76rem/1.15 var(--body);
  text-shadow: 0 0 2px var(--deep), 0 0 2px var(--deep), 0 0 3px var(--deep), 0 0 3px var(--deep), 0 0 5px var(--deep), 0 0 5px var(--deep);
}
.tall .reading { text-align: left; }
.tip {
  position: absolute;
  z-index: 2;
  display: grid;
  width: max-content;
  padding: .4rem .65rem;
  pointer-events: none;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: #050d1cf5;
  color: var(--ink);
  font: 700 .8rem/1.3 var(--body);
  font-variant-numeric: tabular-nums;
}
.tip span { color: var(--muted); }
@media (forced-colors: active) {
  .looks line, .edges path:is(.positive, .negative), .dot.negative { stroke: CanvasText; }
  .body { fill: Canvas; stroke: CanvasText; }
  .dot.positive { fill: CanvasText; }
  .labels :is(text, .strong, .power) { fill: CanvasText; stroke: Canvas; }
  .chosen .body, .unit:hover .body, .unit:focus-visible :is(.body, .hit) { stroke: CanvasText; }
  .chosen .body { stroke-width: 5; }
}
</style>
