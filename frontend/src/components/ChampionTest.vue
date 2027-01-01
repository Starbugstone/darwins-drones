<script setup lang="ts">
import { computed } from 'vue'
import { results } from '../activity/measurements'
import type { Comparison, Lang } from '../types'

const props = defineProps<{
  lang: Lang; pair: Pick<Comparison, 'earlyStats' | 'latestStats'>; generation: number; inherited: boolean; earlier: boolean
}>()
const rows = computed(() => {
  const first = results(props.pair.earlyStats), last = results(props.pair.latestStats)
  if (!first || !last || first.trials !== last.trials) return
  const { previous, initial, recorded, latest, gen } = t.value
  return [
    { label: props.inherited ? previous : initial, stats: first },
    { label: (props.earlier ? recorded : latest) + ' · ' + gen + ' ' + props.generation, stats: last },
  ] as const
})
const t = computed(() => props.lang === 'fr' ? {
  previous: 'Précédent', initial: 'Premier · Gén. 1', latest: 'Dernier', recorded: 'Enregistré', gen: 'Gén.',
  tied: 'Autant d’arrivées', up: 'Plus d’arrivées', down: 'Moins d’arrivées', same: 'Même champion',
  short: (n: number) => 'Mêmes ' + n + ' grottes',
  caves: (n: number) => 'Test sur les mêmes ' + n + ' grottes inédites.',
} : {
  previous: 'Previous', initial: 'First · Gen 1', latest: 'Latest', recorded: 'Recorded', gen: 'Gen',
  tied: 'Tied on finishes', up: 'More finishes', down: 'Fewer finishes', same: 'Same champion',
  short: (n: number) => 'Same ' + n + ' caves',
  caves: (n: number) => 'Both champions tried the same ' + n + ' new caves.',
})
const same = computed(() => !props.inherited && props.generation === 1)
const headline = computed(() => {
  if (!rows.value) return
  if (same.value) return t.value.same
  const [a, b] = rows.value
  const delta = b.stats.finished - a.stats.finished
  return delta === 0 ? t.value.tied : delta > 0 ? t.value.up : t.value.down
})
</script>

<template>
  <div v-if="rows" class="tests" :class="{ same }" data-testid="champion-test">
    <div class="summary"><strong>{{ headline }}<span v-if="same" class="single"> · {{ rows[0].stats.finished }} / {{ rows[0].stats.trials }}</span></strong>
      <span v-if="!same" class="short" aria-hidden="true">{{ t.short(rows[0].stats.trials) }}</span>
      <div class="note">{{ t.caves(rows[0].stats.trials) }}</div></div>
    <div class="bars">
      <div v-for="{ label, stats } in rows" :key="label" class="result">
        <span>{{ label }}</span><div aria-hidden="true"><i :style="{ width: stats.completion * 100 + '%' }" /></div>
        <b>{{ stats.finished }} / {{ stats.trials }}</b>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tests { display: grid; gap: .6rem 1.6rem; align-items: center; grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr)); }
strong { font: italic 900 1.35rem/1.15 var(--display); }
.note { margin-top: .2rem; font-size: .84rem; color: var(--muted); }
/* The two bars share a scale even when their labels and digits have different widths. */
.bars { display: grid; grid-template-columns: minmax(0, 1fr) minmax(1.5rem, 1fr) auto; gap: .4rem .6rem; }
.result { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; color: var(--cyan); font-size: .85rem; font-weight: 800; }
.result:first-child { color: var(--amber); }
.result span::before { content: ''; display: inline-block; vertical-align: middle; margin-right: .4em; width: 1.4em; border-top: 3px solid; }
.result:first-child span::before { border-top-style: dashed; }
.result div { overflow: hidden; height: 1rem; border-radius: .3rem; background: var(--edge); }
i { display: block; height: 100%; background: currentColor; }
b { font: italic 900 1.4rem/1.1 var(--display); white-space: nowrap; }
.single, .short { display: none; }
@media (max-width: 33.99rem) {
  .same .single { display: inline; }
  .same .bars, .same .note { display: none; }
}
/* The full test description is also in Results. Keep the two counts beside a short cave. */
@media (min-width: 34rem) and (max-height: 26rem), (max-width: 33.99rem) and (max-height: 48rem) {
  .tests { gap: .25rem; }
  .summary { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; }
  .short { display: inline; font-size: .78rem; color: var(--muted); }
  .note { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  strong, b { font-size: 1rem; }
  .bars { grid-template-columns: fit-content(55%) minmax(1rem, 1fr) auto; gap: .15rem .35rem; }
  .result { font-size: .78rem; }
  .result div { height: .55rem; }
}
</style>
