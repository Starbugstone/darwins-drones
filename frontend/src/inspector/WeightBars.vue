<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../types'
import { formats, unitCode, unitName, copy } from './copy'
import type { Unit } from './layout'

const props = defineProps<{
  /** `into` names the reading unit in lists that mix several. */
  rows: { index: number, value: number, unit: Unit, into?: Unit }[]
  scale: number
  lang: Lang
}>()
defineEmits<{ open: [unit: Unit] }>()
const fmt = computed(() => formats(props.lang))
const name = (unit: Unit) => unit.layer === 'input' || unit.layer === 'output'
  ? unitName(unit, props.lang)
  : `${copy[props.lang].layers[unit.layer]} ${unitCode(unit, copy[props.lang])}`
const share = (value: number) => Math.min(1, Math.abs(value) / props.scale) * 50 + '%'
</script>

<template>
  <p v-if="!rows.length">{{ copy[lang].none }}</p>
  <ul v-else>
    <li v-for="row in rows" :key="row.index">
      <button type="button" @click="$emit('open', row.into ?? row.unit)">
        <span class="name">{{ name(row.unit) }}<template v-if="row.into"> → {{ unitCode(row.into, copy[lang]) }}</template></span>
        <span class="track" aria-hidden="true"><i :class="row.value < 0 ? 'negative' : 'positive'" :style="{ width: share(row.value) }" /></span>
        <span class="value">{{ fmt.weight(row.value) }}</span>
      </button>
    </li>
  </ul>
</template>

<style scoped>
ul { margin: 0; padding: 0; list-style: none; }
button {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(3.6rem, 30%) 3.6rem;
  align-items: center;
  gap: .6rem;
  width: 100%;
  min-height: 2.2rem;
  padding: .2rem .4rem;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--ink);
  font: 600 .84rem/1.25 var(--body);
  text-align: left;
}
button:hover { background: var(--raised); }
.value { text-align: right; font-weight: 800; font-variant-numeric: tabular-nums; }
.track { position: relative; height: .7rem; background: linear-gradient(var(--muted), var(--muted)) center / 1px 100% no-repeat; }
i { position: absolute; inset-block: 1px; box-sizing: border-box; }
.positive { left: 50%; background: var(--plus); border-radius: 0 3px 3px 0; }
.negative { right: 50%; border: 1.6px solid var(--minus); border-radius: 3px 0 0 3px; }
@media (forced-colors: active) {
  .positive { background: CanvasText; }
}
</style>
