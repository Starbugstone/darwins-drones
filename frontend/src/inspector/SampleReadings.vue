<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Lang } from '../types'
import { copy, formats, inputReading, lookName, unitName } from './copy'
import { lookCount, lookRange } from './layout'
import { closest, type Moment } from './recording'

const props = defineProps<{ moment: Moment, end: number, lang: Lang }>()
const text = computed(() => copy[props.lang])
const fmt = computed(() => formats(props.lang))

const nearest = computed(() => ([['short', 0, 16], ['long', 16, lookCount]] as const).map(([key, start, stop]) => {
  const found = closest(props.moment.distances ?? props.moment.inputs, start, stop)
  const range = lookRange(start)!
  return {
    key, label: text.value.nearest[key],
    value: !found ? text.value.notRecorded : found.clear ? text.value.clearTo(String(range)) : text.value.distance(fmt.value.tenths(found.share * range)),
    where: found && !found.clear ? lookName(found.index, props.lang) : '',
  }
}))
const opened = ref(false)
const rows = computed(() => opened.value ? props.moment.inputs.map((_, index) => ({
  index, name: unitName({ layer: 'input', index }, props.lang), ...inputReading(props.moment.inputs, index, text.value, fmt.value, props.moment.distances),
})) : [])
</script>

<template>
  <!-- The slider can sit between two samples. Everything here belongs to the one named first. -->
  <div class="sample" data-testid="network-sample" :data-time="moment.t">
    <dl>
      <div><dt>{{ text.sampleAt }}</dt><dd>{{ fmt.thousandths(moment.t / 1000) }} {{ text.seconds }}</dd></div>
      <div v-for="item in nearest" :key="item.key"><dt>{{ item.label }}</dt><dd>{{ item.value }} <small v-if="item.where">· {{ item.where }}</small></dd></div>
    </dl>
    <details @toggle="opened = ($event.target as HTMLDetailsElement).open">
      <summary>{{ text.allReadings }}</summary>
      <template v-if="opened">
        <p>{{ moment.t === end ? text.lastSample : text.timingNote }} {{ text.readingsNote }}</p>
        <table>
          <thead><tr><th scope="col">{{ text.input }}</th><th scope="col">{{ text.value }}</th><th scope="col">{{ text.measured }}</th></tr></thead>
          <tbody>
            <tr v-for="row in rows" :key="row.index" data-testid="network-input" :data-index="row.index">
              <th scope="row">{{ row.name }}</th>
              <td v-if="row.value === undefined" colspan="2" class="missing">{{ row.text }}</td>
              <template v-else><td><data :value="row.value">{{ row.text }}</data></td><td>{{ row.measured }}</td></template>
            </tr>
          </tbody>
        </table>
      </template>
    </details>
  </div>
</template>

<style scoped>
.sample { margin-top: .6rem; font-size: .84rem; }
dl { display: flex; flex-wrap: wrap; gap: .5rem 1.8rem; margin: 0; }
dt { color: var(--muted); font-size: .78rem; }
dd { margin: 0; color: var(--ink); font-weight: 800; font-variant-numeric: tabular-nums; }
small { margin-left: .25rem; color: var(--muted); font-size: .92em; font-weight: 600; }
p { max-width: 80ch; font-size: .82rem; }
table { width: 100%; max-width: 44rem; border-collapse: collapse; margin-top: .6rem; font-size: .82rem; font-variant-numeric: tabular-nums; }
th, td { padding: .3rem .25rem; text-align: right; vertical-align: baseline; }
th:first-child { text-align: left; font-weight: 600; }
thead th { color: var(--muted); }
tbody th, td { color: var(--ink); }
tbody tr { border-top: 1px solid var(--line); }
.missing { color: var(--muted); }
</style>
