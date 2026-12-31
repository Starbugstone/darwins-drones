<script setup lang="ts">
import { computed } from 'vue'
import type { Run, Snapshot } from '../types'
import type { Lang } from '../guest'
import { replayLabels } from '../replayLabels'
import { share } from '../activity/measurements'

const props = defineProps<{
  comparison: NonNullable<Snapshot['comparison']>
  generation: number
  inherited?: boolean
  earlierReplay?: boolean
  pinned?: boolean
  lang: Lang
}>()
const t = computed(() => props.lang === 'fr' ? {
  title: 'Même grotte inédite', seed: 'graine de la grotte',
  champions: 'Un champion a le meilleur score d’entraînement de sa génération. Après la dernière, l’examen final désigne le champion. Cette grotte est réservée à la rediffusion.',
  checkpoints: 'Points de contrôle franchis', finish: 'Temps final',
  progress: 'Parcours', hp: 'PV', success: 'Arrivée', incomplete: 'Inachevé', lost: 'À court de PV',
  first: 'Les deux tracés montrent le même champion de la génération 1.',
  previous: 'Le champion du niveau précédent sert de référence.',
} : {
  title: 'Same unseen cave', seed: 'cave seed',
  champions: 'A champion has the top training score of its generation. After the last one, the final exam picks the champion. This cave is used only for the replay.',
  checkpoints: 'Checkpoints passed', finish: 'Finish time',
  progress: 'Progress', hp: 'HP', success: 'Finished', incomplete: 'Unfinished', lost: 'Out of HP',
  first: 'Both paths show the same generation 1 champion.',
  previous: 'The previous level’s champion sets the baseline.',
})
const labels = computed(() => replayLabels(props.lang, props.generation, props.inherited, props.earlierReplay, props.pinned))
const pilots = computed(() => [
  { id: 'early', label: labels.value.early, run: props.comparison.early },
  { id: 'latest', label: labels.value.latest, run: props.comparison.latest },
])
const number = (value: number, precision = 1) => value.toLocaleString(props.lang, { maximumFractionDigits: precision })
const percent = computed(() => share(props.lang))
const seconds = (ms: number | null) => ms == null ? '—' : number(ms / 1000, 2) + ' s'
// Without a count, a missed flag gives an exact result only on a single-checkpoint course.
function checkpoints({ checkpoint, passedCheckpoints, checkpointCount, tape }: Run) {
  // In rooms every gate counts but the last, which is the finish.
  const total = 'level' in tape ? tape.level.gates.length - 1 : tape.checkpoints?.length ?? checkpointCount ?? 1
  const passed = passedCheckpoints ?? (checkpoint ? total : total === 1 ? 0 : undefined)
  return passed === undefined ? '—' : number(passed) + ' / ' + number(total)
}
</script>

<template>
  <section class="results" data-testid="results">
    <h2>{{ t.title }} <span>#{{ comparison.seed }} ({{ t.seed }})</span></h2>
    <p class="explanation">
      {{ t.champions }}
      <template v-if="inherited">{{ t.previous }}</template>
      <template v-else-if="generation === 1">{{ t.first }}</template>
    </p>
    <div class="columns">
      <article v-for="pilot in pilots" :key="pilot.id" :class="pilot.id">
        <h3><span class="pilot-line" aria-hidden="true" />{{ pilot.label }}</h3>
        <p>{{ pilot.run.finished ? t.success : pilot.run.hp <= 0 ? t.lost : t.incomplete }}</p>
        <div class="distance" aria-hidden="true"><div :style="{ width: pilot.run.progress * 100 + '%' }" /></div>
        <dl>
          <div><dt>{{ t.progress }}</dt><dd>{{ percent(pilot.run.progress) }}</dd></div>
          <div><dt>{{ t.checkpoints }}</dt><dd>{{ checkpoints(pilot.run) }}</dd></div>
          <div><dt>{{ t.finish }}</dt><dd>{{ seconds(pilot.run.finished ? pilot.run.ms : null) }}</dd></div>
          <div><dt>{{ t.hp }}</dt><dd>{{ number(pilot.run.hp) }}</dd></div>
        </dl>
      </article>
    </div>
  </section>
</template>

<style scoped>
.results { background: #101f38; padding: 1.15rem; border-top: 1px solid var(--line); }
h2 { font: italic 900 1.38rem/1.2 var(--display); margin: 0; }
h2 span { color: var(--muted); font: 700 .88rem var(--body); }
h3 { display: flex; align-items: center; gap: .55rem; margin: 0; font-size: 1rem; color: var(--key); overflow-wrap: anywhere; }
p { margin: .25rem 0 0; font-size: .9rem; }
.explanation { color: var(--muted); line-height: 1.5; }
.columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 1.5rem; margin-top: 1rem; }
.early { --key: var(--amber); }
.latest { --key: var(--cyan); }
.distance { height: .33rem; border-radius: .2rem; background: #23395a; margin: .65rem 0; }
.distance div { height: 100%; background: var(--key); border-radius: inherit; }
dl { margin: .5rem 0 0; font-size: .9rem; }
dl div { display: flex; gap: .85rem; justify-content: space-between; padding-block: .15rem; }
dt { color: var(--muted); }
dd { margin: 0; font-variant-numeric: tabular-nums; white-space: nowrap; font-weight: 800; }
@media (forced-colors: active) {
  .distance { border: 1px solid CanvasText; background: Canvas; }
  .distance div { background: CanvasText; }
}
</style>
