<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Lang } from '../types'
import { copy, formats } from './copy'
import { blockRange, blocks, startRange } from './layout'
import Fold from './Fold.vue'
import { compare, describe, histogram } from './network'

const props = defineProps<{ parameters: Float32Array, earlier?: Float32Array, earlierName: string, lang: Lang, compact: boolean }>()
const text = computed(() => copy[props.lang])
const fmt = computed(() => formats(props.lang))
const bins = 28

const groups = computed(() => {
  const all = describe(props.parameters)
  // One shared scale lets the six blocks be compared directly.
  const before = props.earlier && describe(props.earlier)
  const limit = Math.max(startRange * 1.5, Math.ceil(Math.max(-all.min, all.max, -(before?.min ?? 0), before?.max ?? 0) * 10) / 10)
  const list = blocks.map(block => {
    const range = blockRange(block)
    const values = props.parameters.subarray(...range)
    const counts = histogram(values, limit, bins)
    const past = props.earlier && histogram(props.earlier.subarray(...range), limit, bins)
    const peak = Math.max(...counts, ...(past ?? []))
    return {
      name: block.name, stats: describe(values), counts, peak,
      change: props.earlier && compare(props.parameters, props.earlier, range),
      outline: past && 'M0 74' + past.map((count, bin) => `V${(74 - 72 * count / peak).toFixed(1)}H${(bin + 1) * 10}`).join('') + 'V74',
    }
  })
  return { all, limit, list }
})
const at = ref<{ block: string, bin: number }>()
const edge = (bin: number) => (bin / bins * 2 - 1) * groups.value.limit

function reading(group: { name: string, counts: number[], stats: { count: number } }) {
  if (at.value?.block !== group.name) return
  const { bin } = at.value
  const count = group.counts[bin]!
  return text.value.bar(fmt.value.signed(edge(bin)), fmt.value.signed(edge(bin + 1)), fmt.value.whole(count), fmt.value.percent(count / group.stats.count))
}
function point(event: PointerEvent, block: string) {
  const box = (event.currentTarget as Element).getBoundingClientRect()
  at.value = { block, bin: Math.max(0, Math.min(bins - 1, Math.floor((event.clientX - box.left) / box.width * bins))) }
}
function key(event: KeyboardEvent, block: string) {
  const bin = at.value?.block === block ? at.value.bin : bins / 2
  const next: Record<string, number> = { ArrowLeft: bin - 1, ArrowDown: bin - 1, ArrowRight: bin + 1, ArrowUp: bin + 1, Home: 0, End: bins - 1 }
  if (!(event.key in next)) return
  event.preventDefault()
  at.value = { block, bin: Math.max(0, Math.min(bins - 1, next[event.key]!)) }
}
</script>

<template>
  <div>
    <p class="lead">
      {{ text.spreadNote }}
      <strong>{{ text.spreadCount(fmt.whole(groups.all.outside), fmt.percent(groups.all.outside / groups.all.count)) }}</strong>
      {{ text.spreadInside }}
    </p>
    <div class="blocks">
      <figure v-for="group in groups.list" :key="group.name">
        <figcaption>
          <strong>{{ text.blocks[group.name] }}</strong>
          <span>{{ text.values(fmt.whole(group.stats.count)) }}</span>
        </figcaption>
        <div class="chart" role="slider" tabindex="0" :aria-label="`${text.chart}, ${text.blocks[group.name]}`" aria-valuemin="1" :aria-valuemax="bins"
          :aria-valuenow="(at?.block === group.name ? at.bin : bins / 2) + 1"
          :aria-valuetext="reading(group) ?? `${text.mean} ${fmt.signed(group.stats.mean)}`"
          @pointermove="point($event, group.name)" @pointerdown="point($event, group.name)" @pointerleave="at = undefined"
          @keydown="key($event, group.name)" @focus="at ??= { block: group.name, bin: bins / 2 }" @blur="at = undefined">
          <svg viewBox="0 0 280 74" preserveAspectRatio="none" aria-hidden="true">
            <rect class="start" :x="140 - 140 * startRange / groups.limit" width="0" y="0" height="74"
              :style="{ width: 280 * startRange / groups.limit + 'px' }" />
            <rect v-for="(count, bin) in group.counts" :key="bin" class="bin" :class="{ lit: at?.block === group.name && at.bin === bin }"
              :x="bin * 10 + .75" width="8.5" :y="74 - 72 * count / group.peak" :height="72 * count / group.peak" />
            <path v-if="group.outline" class="past" :d="group.outline" />
          </svg>
        </div>
        <div class="axis" aria-hidden="true">
          <template v-if="reading(group)">{{ reading(group) }}</template>
          <template v-else><span>{{ fmt.signed(-groups.limit) }}</span><span>0</span><span>{{ fmt.signed(groups.limit) }}</span></template>
        </div>
        <Fold :fold="compact" :label="`${text.mean} ${fmt.weight(group.stats.mean)} · ${text.deviation} ${fmt.plain(group.stats.deviation)}`">
          <dl>
            <template v-if="!compact">
              <div><dt>{{ text.mean }}</dt><dd>{{ fmt.weight(group.stats.mean) }}</dd></div>
              <div><dt>{{ text.deviation }}</dt><dd>{{ fmt.plain(group.stats.deviation) }}</dd></div>
            </template>
            <div><dt>{{ text.range }}</dt><dd>{{ fmt.signed(group.stats.min) }} … {{ fmt.signed(group.stats.max) }}</dd></div>
            <div v-if="group.change"><dt>{{ text.changedLabel }}</dt><dd>{{ fmt.whole(group.change.changed) }} / {{ fmt.whole(group.stats.count) }}</dd></div>
            <div v-if="group.change"><dt>{{ text.meanChange }}</dt><dd>{{ fmt.thousandths(group.change.mean) }}</dd></div>
            <div><dt>{{ text.outside }}</dt><dd>{{ fmt.percent(group.stats.outside / group.stats.count) }}</dd></div>
          </dl>
        </Fold>
      </figure>
    </div>
    <ul class="key">
      <li><i class="now" aria-hidden="true" />{{ text.pilots.here }}</li>
      <li v-if="earlier"><i class="then" aria-hidden="true" />{{ earlierName }}</li>
      <li><i aria-hidden="true" />{{ text.startRange }} · −{{ fmt.plain(startRange) }} … +{{ fmt.plain(startRange) }}</li>
    </ul>
  </div>
</template>

<style scoped>
.lead { max-width: 74ch; }
.lead strong { color: var(--ink); }
.blocks { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr)); gap: 1.6rem 2rem; margin-top: 1.4rem; }
figure { margin: 0; min-width: 0; }
figcaption, .axis, dl div { display: flex; justify-content: space-between; align-items: baseline; gap: .75rem; }
figcaption strong { color: var(--ink); font-weight: 800; }
figcaption span, .axis, dt { color: var(--muted); }
.chart { margin-top: .5rem; cursor: crosshair; border-bottom: 1px solid var(--muted); touch-action: pan-y; }
svg { display: block; width: 100%; height: 5.5rem; }
.start { fill: #ffffff14; }
.bin { fill: #a9c4e6; }
.lit { fill: white; }
.axis { min-height: 1.5rem; font-size: .8rem; padding-top: .2rem; font-variant-numeric: tabular-nums; }
dl { margin: .5rem 0 0; font-size: .82rem; }
dl div + div { border-top: 1px solid var(--line); }
dl div { padding-block: .22rem; }
dd { margin: 0; color: var(--ink); font-weight: 800; text-align: right; font-variant-numeric: tabular-nums; }
.key { display: flex; flex-wrap: wrap; gap: .4rem 1.6rem; margin: 1rem 0 0; padding: 0; list-style: none; font-size: .82rem; }
.key li { display: flex; align-items: center; gap: .55rem; }
.key .now { background: #a9c4e6; border: 0; }
.key .then { height: 0; background: none; border: 0; border-top: 2px solid white; }
.past { fill: none; stroke: white; stroke-width: 1.5; vector-effect: non-scaling-stroke; }
.key i { width: 1.6rem; height: .9rem; background: #ffffff24; border-inline: 1px solid var(--muted); }
@media (forced-colors: active) {
  .bin { fill: CanvasText; }
  .lit { fill: Highlight; }
  .start { fill: none; stroke: GrayText; }
}
@container inspector (max-width: 43.99rem) {
  .blocks { gap: .7rem 2rem; }
  .chart svg { height: 3.6rem; }
}
</style>
