<script setup lang="ts">
import { computed, onActivated, onDeactivated, onMounted, ref, useId } from 'vue'
import { useThroughput } from '../performance/throughput'
import { useSession } from '../session'
import type { Lang } from '../types'

const props = defineProps<{ lang: Lang; fps?: number }>()
const session = useSession()
const inView = ref(false)
onMounted(() => { inView.value = true })
onActivated(() => { inView.value = true })
onDeactivated(() => { inView.value = false })
const reading = useThroughput(session, inView)
const detailsId = useId()
const expanded = ref(false)
const t = computed(() => props.lang === 'fr' ? {
  pilots: 'Pilotes évalués / s', generations: 'Générations / min', time: 'Temps actif',
  details: 'Détails de l’essai', counts: 'Pilotes évalués', completed: 'Générations terminées',
  game: 'Secondes de jeu / s', playback: 'Images / s en lecture (est.)',
  noGeneration: 'Aucune génération complète', unavailable: 'Indisponible', inactive: 'À l’arrêt ou en attente',
  workers: 'Workers d’entraînement', group: 'Dernier groupe / limite visible', off: 'Désactivé',
  save: 'Sauvegarde · gén.', bytes: 'octets',
  note: 'Les moyennes d’entraînement incluent le temps en arrière-plan, hors pauses et générations restaurées. Chaque pilote compte une fois par génération, quel que soit le nombre de vols.',
  gameNote: 'Le temps de jeu cumule les trois vols de chaque pilote des générations terminées, hors validation et relecture. On divise ce total par le temps actif.',
} : {
  pilots: 'Pilots evaluated / s', generations: 'Generations / min', time: 'Active time',
  details: 'Run details', counts: 'Pilots evaluated', completed: 'Completed generations',
  game: 'Game seconds / s', playback: 'Playback frames / s (est.)',
  noGeneration: 'No full generation', unavailable: 'Unavailable', inactive: 'Inactive or waiting',
  workers: 'Training workers', group: 'Latest group / visible limit', off: 'Off',
  save: 'Save · gen', bytes: 'bytes',
  note: 'Training averages include background time and exclude pauses and restored generations. Each pilot counts once per generation, regardless of how many flights it takes.',
  gameNote: 'Game seconds add up the three flights per pilot in completed generations, excluding validation and replays. We divide this total by active time.',
})

const number = computed(() => new Intl.NumberFormat(props.lang, { maximumFractionDigits: 1 }))
function formatRate(value: number) {
  if (!Number.isFinite(value) || value < 0) return t.value.unavailable
  if (value > 0 && value < 0.1) return '< ' + number.value.format(0.1)
  return number.value.format(value)
}
function rate(count: number, ms: number, unit: number) {
  if (!ms || !count) return '—'
  const value = count * unit / ms
  return formatRate(value < 10 ? value : Math.round(value))
}
const gameRate = computed(() => {
  const run = reading.value
  if (!run?.generations) return t.value.noGeneration
  if (!run.ms || run.simulatedMs === undefined) return t.value.unavailable
  return formatRate(run.simulatedMs / run.ms)
})
function duration(ms: number) {
  const seconds = Math.floor(ms / 1000)
  if (!seconds) return '< 1 s'
  const minutes = Math.floor(seconds / 60)
  return (minutes ? number.value.format(minutes) + ' min ' : '') + seconds % 60 + ' s'
}

// Only show bytes belonging to this level, even while the previous level's
// checkpoint is still selected. A checkpoint may live solely in this tab.
const checkpoint = computed(() => {
  const bot = session.memory.selected
  if (bot && bot.seed === session.seed && bot.total - bot.generation === session.origin) return bot
})
const limit = computed(() => session.plan?.visible ?? 0)
const group = computed(() => Math.min(limit.value, session.sample?.tracks.length ?? 0))
</script>

<template>
  <div v-if="reading && (session.active || reading.pilots)" class="performance" data-testid="training-performance">
    <dl class="rates">
      <div><dt>{{ t.pilots }}</dt><dd>{{ rate(reading.pilots, reading.ms, 1000) }}</dd></div>
      <div><dt>{{ t.generations }}</dt><dd>{{ rate(reading.generations, reading.ms, 60000) }}</dd></div>
      <div><dt>{{ t.time }}</dt><dd>{{ duration(reading.ms) }}</dd></div>
    </dl>
    <button type="button" :aria-expanded="expanded" :aria-controls="detailsId" @click="expanded = !expanded">
      {{ t.details }}
    </button>
    <div v-show="expanded" :id="detailsId" class="details">
      <dl>
        <div><dt>{{ t.counts }}</dt><dd>{{ number.format(reading.pilots) }}</dd></div>
        <div><dt>{{ t.completed }}</dt><dd>{{ number.format(reading.generations) }}</dd></div>
        <div><dt>{{ t.game }}</dt><dd :aria-describedby="detailsId + '-game'">{{ gameRate }}</dd></div>
        <div><dt>{{ t.playback }}</dt><dd>{{ fps === undefined ? t.inactive : formatRate(fps) }}</dd></div>
        <!-- startTraining owns one worker, retained on pause and stopped on finish. -->
        <div><dt>{{ t.workers }}</dt><dd>{{ session.active ? 1 : 0 }}</dd></div>
        <div><dt>{{ t.group }}</dt><dd>{{ limit ? group + ' / ' + limit : t.off }}</dd></div>
        <div v-if="checkpoint" data-testid="run-save" :data-generation="checkpoint.generation">
          <dt>{{ t.save }} {{ checkpoint.generation }}</dt>
          <dd>{{ number.format(checkpoint.size) }} {{ t.bytes }}</dd>
        </div>
      </dl>
      <p>{{ t.note }}</p>
      <p :id="detailsId + '-game'">{{ t.gameNote }}</p>
    </div>
  </div>
</template>

<style scoped>
.performance {
  flex: 1 1 100%;
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: .75rem 1rem;
  padding-top: .8rem;
  border-top: 1px solid #416084;
  font-size: .85rem;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
dl { display: grid; gap: .75rem; margin: 0; }
dl div { display: grid; grid-template-rows: 1fr auto; }
.rates { grid-template-columns: repeat(3, minmax(0, 1fr)); }
dt, p { color: var(--muted); }
dd { margin: 0; font-weight: 800; }
.rates dd { color: var(--cyan); font-size: 1.2rem; line-height: 1.3; }
.rates div:last-child dd { color: var(--amber); }
button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: .7rem;
  min-height: 2.75rem;
  border: 1px solid #496787;
  border-radius: .65rem;
  padding: .5rem .85rem;
  background: #0e1e37;
  color: var(--cyan);
  font-weight: 800;
}
button::after {
  content: '';
  width: .55rem;
  height: .55rem;
  border: solid currentColor;
  border-width: 0 2px 2px 0;
  transform: translateY(-20%) rotate(45deg);
}
button[aria-expanded=true]::after { transform: translateY(20%) rotate(225deg); }
button:hover { border-color: currentColor; }
.details { grid-column: 1 / -1; }
.details dl { grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr)); }
p { margin: .7rem 0 0; text-wrap: pretty; }
@container flight (min-width: 46rem) {
  .details dl { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@container flight (max-width: 42rem) {
  .performance { grid-template-columns: minmax(0, 1fr); }
  button { justify-self: start; }
}
@container flight (max-width: 30rem) {
  dl, .rates, .details dl { grid-template-columns: minmax(0, 1fr); gap: .35rem; }
  dl div { display: flex; align-items: baseline; justify-content: space-between; gap: .65rem; }
  dd { flex: none; max-width: 60%; text-align: right; }
  button { justify-self: stretch; }
}
@media (forced-colors: active) {
  button[aria-expanded=true] { border-color: Highlight; text-decoration: underline; }
}
</style>
