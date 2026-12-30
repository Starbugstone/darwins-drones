<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Lang } from '../types'
import { copy, formats } from './copy'
import { blocks, gates, matrix, type BlockName, type Gate, type Layer, type Target, type Unit } from './layout'
import { describe, type Values } from './network'
import WeightMatrix from './WeightMatrix.vue'

const props = defineProps<{
  values: Values
  scale: number
  lang: Lang
  target?: Target
  pair?: { current: Float32Array, earlier: Float32Array, name: string }
}>()
const emit = defineEmits<{ select: [target: Target] }>()
const gate = defineModel<Gate>('gate', { required: true })
const text = computed(() => copy[props.lang])
const fmt = computed(() => formats(props.lang))

const isGate = (name: BlockName): name is Gate => (gates as readonly string[]).includes(name)
const shown = ref<Exclude<Layer, 'input'>>('encoder')
/** The memory's three blocks share one choice with the map and the panel. */
const chosen = computed<BlockName>(() => shown.value === 'memory' ? gate.value : shown.value)
const part = ref<'w' | 'u'>('w')
// Follow the map, but let the player browse another block without losing the open unit.
watch(() => props.target?.layer, layer => {
  if (layer) shown.value = layer === 'input' ? 'encoder' : layer
}, { immediate: true })
// Only an open memory unit brings its new block into view.
watch(gate, () => { if (props.target?.layer === 'memory') shown.value = 'memory' })
const table = computed(() => matrix(chosen.value, part.value))
const row = computed(() => props.target?.layer === table.value.to ? props.target.index : undefined)
const stats = computed(() => {
  const { start, rows, cols } = table.value
  return describe(props.values.subarray(start, start + rows * cols))
})
function choose(name: BlockName) {
  if (isGate(name)) gate.value = name
  shown.value = isGate(name) ? 'memory' : name
}
</script>

<template>
  <div>
    <h3 data-heading tabindex="-1">{{ text.every }}</h3>
    <p>{{ pair ? text.everyChange : text.everyNote }}</p>
    <div class="controls">
      <div class="segments blocks" role="group" :aria-label="text.block">
        <button v-for="block in blocks" :key="block.name" type="button" data-testid="network-block" :data-block="block.name" :aria-pressed="chosen === block.name" @click="choose(block.name)">
          {{ text.blocks[block.name] }}
        </button>
      </div>
      <div v-if="isGate(chosen)" class="segments" role="group" :aria-label="text.sources">
        <button type="button" data-testid="network-part-w" :aria-pressed="part === 'w'" @click="part = 'w'">{{ text.fromEncoder }}</button>
        <button type="button" data-testid="network-part-u" :aria-pressed="part === 'u'" @click="part = 'u'">{{ text.fromMemory }}</button>
      </div>
    </div>
    <dl>
      <div><dt>{{ pair ? text.difference : text.weight }}</dt><dd>{{ table.rows }} × {{ table.cols }}</dd></div>
      <div><dt>{{ text.mean }}</dt><dd>{{ fmt.weight(stats.mean) }}</dd></div>
      <div><dt>{{ text.deviation }}</dt><dd>{{ fmt.plain(stats.deviation) }}</dd></div>
      <div><dt>{{ text.range }}</dt><dd>{{ fmt.signed(stats.min) }} … {{ fmt.signed(stats.max) }}</dd></div>
    </dl>
    <ul>
      <li v-for="(meaning, i) in pair ? text.squaresChange : text.squares" :key="i"><i :class="i ? 'hollow' : 'solid'" aria-hidden="true" />{{ meaning }}</li>
      <li>{{ text.sized(fmt.plain(scale)) }}</li>
      <li>{{ text.biasColumn }}</li>
    </ul>
    <WeightMatrix :parameters="values" :table :scale :lang :row :pair @open="emit('select', $event)" />
  </div>
</template>

<style scoped>
h3 { margin: 0; font: italic 900 1.5rem/1.2 var(--display); color: var(--ink); }
.controls { display: flex; flex-wrap: wrap; gap: .6rem; margin-top: 1rem; }
dl { display: flex; flex-wrap: wrap; gap: .3rem 2rem; margin: 1rem 0; font-size: .86rem; }
dl div { display: flex; gap: .5rem; }
dd { margin: 0; color: var(--ink); font-weight: 800; font-variant-numeric: tabular-nums; }
ul { display: flex; flex-wrap: wrap; gap: .3rem 1.4rem; margin: 0 0 1rem; padding: 0; list-style: none; font-size: .82rem; }
li { display: flex; align-items: center; gap: .5rem; }
i { width: .8rem; height: .8rem; box-sizing: border-box; border: 1.6px solid var(--plus); }
.solid { background: var(--plus); }
.hollow { border-color: var(--minus); }
@media (forced-colors: active) {
  i { border-color: CanvasText; }
  .solid { background: CanvasText; forced-color-adjust: none; }
}
@container inspector (max-width: 43.99rem) {
  .controls { display: grid; }
  .blocks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
