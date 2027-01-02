<script setup lang="ts">
import { computed } from 'vue'
import type { Snapshot } from '../types'
import { copy, scoreTerms } from '../activity/copy'
import { completedScores, formats, replayInfo, results } from '../activity/measurements'

const props = defineProps<{
  snapshot?: Snapshot; history: Snapshot[]; lang: 'en' | 'fr'
  inherited: boolean; earlierReplay: boolean; replayGeneration: number
}>()
const text = computed(() => copy[props.lang])
const fmt = computed(() => formats(props.lang))
const t = computed(() => props.lang === 'fr' ? {
  empty: 'Aucun résultat pour l’instant', start: 'Terminez une génération pour voir la courbe des arrivées.',
  rate: 'Arrivées à l’entraînement', flights: 'vols', rateNote: 'Part des vols qui atteignent l’arrivée. Les grottes changent à chaque génération.',
  exam: 'Examen final', examNote: (pilots: number) => `Grottes que le champion a réussies. Il est le meilleur de ${pilots} pilotes dans ces grottes précises, donc il fait en général moins bien ailleurs.`,
  tests: 'Grottes de test', reloaded: 'Le comparatif s’efface au rechargement. Un nouvel entraînement peut en produire un autre.',
  why: 'D’où viennent ses points', full: 'Ouvrir le bilan complet',
} : {
  empty: 'No results yet', start: 'Complete one generation to see the finish curve.',
  rate: 'Finishes in training', flights: 'flights', rateNote: 'Share of flights that reach the finish. Every generation flies new caves.',
  exam: 'Final exam', examNote: (pilots: number) => `Caves that the champion finished. She is the best of ${pilots} pilots in exactly these caves, so she usually does less well elsewhere.`,
  tests: 'Test caves', reloaded: 'Reloading clears the comparison. More training can record a new one.',
  why: 'Where its points came from', full: 'Open the full record',
})
const scores = computed(() => completedScores(props.history, props.snapshot))
const last = computed(() => scores.value.at(-1))
const exam = computed(() => props.snapshot?.exam)
const line = computed(() => {
  const all = scores.value
  const span = Math.max(1, all.length - 1)
  return all.map(({ generation, summary }, i) => ({
    generation, value: summary.completion, x: all.length > 1 ? 100 * i / span : 50, y: 100 - 100 * summary.completion,
  }))
})
const recording = computed(() => replayInfo(props.snapshot?.generation, props.replayGeneration, props.earlierReplay))
const tests = computed(() => {
  const pair = props.snapshot?.comparison
  const early = pair && results(pair.earlyStats), latest = pair && results(pair.latestStats)
  if (early && latest) return [
    { key: 'early', label: props.inherited ? text.value.previous : text.value.early, stats: early },
    { key: 'latest', label: (recording.value.current ? text.value.latest : text.value.recorded) + ' · ' + text.value.gen + ' ' + recording.value.generation, stats: latest },
  ]
})
const terms = computed(() => {
  const values = last.value?.summary.terms
  if (!values) return []
  const parts = scoreTerms(values, props.lang).map(part => ({ ...part, value: part.value ?? 0 }))
  const scale = Math.max(...parts.map(part => Math.abs(part.value))) || 1
  return parts.map(part => ({ ...part, ratio: part.value / scale }))
})
</script>

<template>
  <div class="results-panel">
    <slot name="summary" />
    <slot />
    <div v-if="!last" class="empty"><strong>{{ t.empty }}</strong><p>{{ t.start }}</p></div>
    <template v-else>
      <section>
        <h3 v-if="!$slots.summary">{{ t.tests }}</h3>
        <template v-if="tests">
          <div v-if="!$slots.summary" class="versus">
            <div v-for="side in tests" :key="side.key" :class="side.key">
              <span class="who"><i aria-hidden="true" />{{ side.label }}</span>
              <strong>{{ fmt.share(side.stats.completion) }}</strong>
              <span>{{ side.stats.finished }} / {{ side.stats.trials }}</span>
            </div>
          </div>
          <p>{{ text.heldOut(tests[0].stats.trials) }}</p>
        </template>
        <p v-else>{{ t.reloaded }}</p>
      </section>
      <section v-if="exam?.finishes !== undefined">
        <h3>{{ t.exam }} <b data-testid="exam-record">{{ exam.finishes }} / {{ exam.caves }}</b></h3>
        <p>{{ t.examNote(exam.pilots) }}</p>
      </section>
      <section>
        <h3>{{ t.rate }} <b data-testid="finish-rate">{{ fmt.share(last.summary.completion) }}</b></h3>
        <p v-if="last.flights" class="tally"><span data-testid="finish-count">{{ last.flights.finished }} / {{ last.flights.trials }}</span> {{ t.flights }} · {{ text.gen }} {{ last.generation }}</p>
        <div class="chart" aria-hidden="true">
          <span class="top">{{ fmt.percent(1) }}</span>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <path class="grid" d="M0 0H100M0 50H100M0 100H100" />
            <polygon v-if="line.length > 1" :points="'0,100 ' + line.map(p => p.x + ',' + p.y).join(' ') + ' 100,100'" />
            <polyline :points="line.map(p => p.x + ',' + p.y).join(' ')" />
          </svg>
          <i class="dot" :style="{ left: line.at(-1)!.x + '%', top: line.at(-1)!.y + '%' }" />
          <span class="from">{{ text.gen }} {{ line[0]!.generation }}</span><span class="to">{{ text.gen }} {{ line.at(-1)!.generation }}</span>
        </div>
        <p>{{ t.rateNote }}</p>
        <p v-if="'memory' in last.summary.terms">{{ lang === 'fr' ? 'Ce total inclut un vol souvenir sur trois.' : 'This includes one memory flight in every three.' }}</p>
      </section>
      <slot name="next" />
      <section>
        <h3>{{ t.why }}</h3>
        <dl class="terms">
          <div v-for="term in terms" :key="term.key" :class="{ minus: term.value < 0, none: !term.value }">
            <dt>{{ term.label }}</dt>
            <dd><span class="bar" aria-hidden="true"><i :style="{ '--r': Math.abs(term.ratio) }" /></span>{{ fmt.signed(term.value) }}</dd>
          </div>
        </dl>
        <p>{{ text.rewardNote }} · {{ text.gen }} {{ last.generation }}</p>
      </section>
      <RouterLink class="more" :to="{ name: 'record' }">{{ t.full }} →</RouterLink>
    </template>
    <slot name="after" />
  </div>
</template>

<style scoped>
.results-panel { display: grid; gap: 1.75rem; }
h3 { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; margin: 0 0 .65rem; font: italic 900 1.15rem/1.2 var(--display); }
h3 b { font-size: 1.5rem; color: var(--cyan); }
.tally { margin: -.4rem 0 0; font-variant-numeric: tabular-nums; }
p { margin: .6rem 0 0; color: var(--muted); font-size: .84rem; }
.empty strong { font: italic 900 1.3rem/1.2 var(--display); }
.versus { display: grid; grid-template-columns: 1fr 1fr; }
.versus > div { display: grid; gap: .1rem; color: var(--muted); font-size: .84rem; }
.versus > div + div { padding-left: 1.1rem; border-left: 1px solid var(--edge); }
.versus strong { font: italic 900 2.35rem/1.05 var(--display); color: var(--key); }
.early { --key: var(--amber); } .latest { --key: var(--cyan); }
.who { display: flex; align-items: center; gap: .5rem; color: white; font-weight: 800; }
.who i { width: 1.4rem; border-top: 3px solid var(--key); }
.early .who i { border-top-style: dashed; }
.chart { position: relative; margin: 1.1rem .4rem 1.6rem 0; height: 7.5rem; }
.chart svg { display: block; width: 100%; height: 100%; overflow: visible; }
.chart path { stroke: var(--edge); stroke-width: 1; vector-effect: non-scaling-stroke; }
.chart polyline { fill: none; stroke: var(--cyan); stroke-width: 2.5; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.chart polygon { fill: #6de8ff1f; }
.dot { position: absolute; width: .7rem; height: .7rem; margin: -.35rem; border-radius: 50%; background: var(--cyan); box-shadow: 0 0 0 3px var(--deck); }
.chart span { position: absolute; font-size: .75rem; color: var(--muted); }
.chart .top { top: -1.15rem; } .chart .from { bottom: -1.35rem; } .chart .to { bottom: -1.35rem; right: 0; }
.terms { margin: 0; font-size: .86rem; }
.terms div { display: grid; grid-template-columns: minmax(0, 1fr) 11.5rem; align-items: center; min-height: 1.85rem; }
dt { color: #dbe8fb; } dd { margin: 0; display: grid; grid-template-columns: 1fr 4.4rem; align-items: center; text-align: right; font-weight: 800; font-variant-numeric: tabular-nums; }
.none { opacity: .62; }
.bar { position: relative; height: .6rem; background: linear-gradient(var(--edge), var(--edge)) 50%/1px 100% no-repeat; }
.bar i { position: absolute; left: 50%; height: 100%; width: calc(50% * var(--r)); background: var(--plus); border-radius: 0 2px 2px 0; }
.minus .bar i { left: auto; right: 50%; border-radius: 2px 0 0 2px; background: repeating-linear-gradient(115deg, var(--rose) 0 4px, #a94d68 4px 6px); }
.minus dd { color: var(--rose); }
.more { justify-self: start; color: var(--cyan); font-weight: 800; text-underline-offset: .25em; }
@media (forced-colors: active) {
  .bar { background: linear-gradient(CanvasText, CanvasText) 50%/1px 100% no-repeat; forced-color-adjust: none; }
  .bar i { background: CanvasText; }
  /* Outlined, like the negative weights in Brain. */
  .minus .bar i { border: 1px solid CanvasText; background: none; }
}
</style>
