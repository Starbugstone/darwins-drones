<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, toRef, watch } from 'vue'
import pip from '../../arcade/art/pip.webp'
import { storeToRefs } from 'pinia'
import { profile, type Preferences } from './guest'
import { namedLook, portraitLabel, sameAppearance } from './bot-ui/look'
import { groupOrigins } from './bot-ui/group'
import { inProgress } from './performance/throughput'
import { useSession } from './session'
import { usePlayback } from './playback'
import { replayLabels } from './replayLabels'
import { useFlightSound } from './sound'
import { watchFlightAudio } from './stage/flightAudio'
import { flightTimeline } from './stage/flightTimeline'
import type { StageRenderer } from './stage/stage'
import Setup from './components/Setup.vue'
import Activity from './components/Activity.vue'
import Stage from './components/Stage.vue'
import FlightPortrait from './components/FlightPortrait.vue'
import SoundControls from './components/SoundControls.vue'
import RunControls from './components/RunControls.vue'
import BotMemory from './components/BotMemory.vue'
import VisibleBots from './components/VisibleBots.vue'
import PaceControl from './components/PaceControl.vue'
import LatestReplay from './components/LatestReplay.vue'
import Results from './components/Results.vue'
import Icon from './components/Icon.vue'

const props = defineProps<Preferences & { use2d?: boolean; displayOpen?: boolean }>()
const emit = defineEmits<{ renderer: [mode?: StageRenderer] }>()
const session = useSession()
const { config, visible, look } = storeToRefs(session)
const controls = ref<InstanceType<typeof RunControls>>()
const setup = ref<InstanceType<typeof Setup>>()
onMounted(() => { void session.chooseBot() })
async function recover() {
  session.start(plan.value, 'resume')
  if (session.active) setup.value?.clearSetupDrafts()
  await nextTick()
  controls.value?.focus()
}
const plan = computed(() => ({ ...config.value, visible: visible.value }))
watch(() => config.value.population, population => {
  if (visible.value > population) session.setVisible(population)
})

const workshop = ref(profile.read().look)
const standard = namedLook('Pip')
// Names are rendered only by Vue, outside the trusted decorative SVG.
const portrait = computed(() => sameAppearance(look.value, standard)
  ? undefined : globalThis.DDLook.render(namedLook('', look.value)))
const portraitAlt = computed(() => portraitLabel(look.value, props.lang))
const matchesWorkshop = computed(() => workshop.value && sameAppearance(workshop.value, look.value))
const showRays = ref(false)
const showTrail = ref(true)
const open = ref(true)
const onScreen = ref(!document.hidden)
function refreshVisibility() { onScreen.value = open.value && !document.hidden }
document.addEventListener('visibilitychange', refreshVisibility)
onBeforeUnmount(() => document.removeEventListener('visibilitychange', refreshVisibility))
onActivated(() => {
  open.value = true
  workshop.value = profile.read().look
  refreshVisibility()
})
onDeactivated(() => {
  open.value = false
  refreshVisibility()
})

const {
  comparing, comparison, sample, pending, latest, timeMs, duration, playing, speed, fps, toggle, seek, frozen, held,
  replayGeneration, earlierReplay, activitySnapshot, pendingReplayGeneration, loadLatestComparison, camera,
} = usePlayback(session, visible, toRef(props, 'reduced'), onScreen)

// Keep reactions on the displayed group or the pinned champion. Draft
// edits and later worker messages belong to different flights.
const timeline = computed(() => flightTimeline(sample.value, comparison.value?.latest, session.plan?.weights))
const leadTime = computed(() => Math.min(timeMs.value, timeline.value?.end ?? 0))
const lead = computed(() => timeline.value?.at(leadTime.value, camera.value.effects && !props.reduced))
const sound = useFlightSound()
const mixerOpen = ref(false)
const scene = ref<HTMLElement>()
const inView = ref(false)
const foreground = ref(false)
function focused() { foreground.value = true }
function blurred() { foreground.value = false }
onMounted(() => {
  foreground.value = document.hasFocus()
  window.addEventListener('focus', focused)
  window.addEventListener('blur', blurred)
})
onBeforeUnmount(() => {
  window.removeEventListener('focus', focused)
  window.removeEventListener('blur', blurred)
})
watch(scene, (element, _, cleanup) => {
  inView.value = false
  if (!element) return
  if (typeof IntersectionObserver === 'undefined') {
    inView.value = true
    return
  }
  const observer = new IntersectionObserver(entries => {
    if (scene.value === element) inView.value = !!entries.at(-1)?.isIntersecting
  })
  observer.observe(element)
  cleanup(() => observer.disconnect())
})
watchFlightAudio(sound, () => {
  if (!sound.enabled.value || !onScreen.value || !inView.value || !foreground.value ||
    props.displayOpen || mixerOpen.value || held.value || !lead.value) return
  return { track: timeline.value!.track, frame: lead.value, speed: speed.value, follow: camera.value.follow }
})

const measuredPopulation = computed(() => session.plan?.population ?? config.value.population)
const shown = computed(() => sample.value?.tracks.length ?? 0)
const origins = computed(() => sample.value && groupOrigins(sample.value, props.lang))
const clock = computed(() => new Intl.NumberFormat(props.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }))
const formatTime = (ms: number) => clock.value.format(ms / 1000)
const playingEarlier = computed(() => {
  const current = session.snapshot
  return sample.value && current && sample.value.generation < current.generation + (inProgress(current) ? 1 : 0)
})
const champions = computed(() => replayLabels(
  props.lang, replayGeneration.value, session.origin > 0, earlierReplay.value, !!pendingReplayGeneration.value,
))
const compareButton = ref<HTMLButtonElement>()
async function openComparison() {
  comparing.value = true
  await nextTick()
  compareButton.value?.focus()
}
const t = computed(() => props.lang === 'fr' ? {
  group: 'Groupe', compare: 'Comparer', preview: 'Aperçu', test: 'Grotte inédite', generation: 'Gén.',
  show: 'visibles sur', hidden: 'hors écran', awaiting: 'En attente d’un vol enregistré',
  waitingGroup: 'Les groupes de plusieurs pilotes apparaissent en fin de génération.',
  pending: 'Demandé pour le prochain groupe', nextRun: 'Au prochain essai',
  off: 'Affichage du groupe désactivé', explain: 'Tous les pilotes participent, même hors écran. Augmentez le nombre de pilotes visibles pour suivre un groupe.',
  noSample: 'Aucun vol de groupe enregistré. Choisissez des pilotes visibles pour le prochain essai.',
  compareHint: 'La comparaison reste accessible dès que deux vols sont disponibles.',
  deferred: 'Sans affichage en direct, la prochaine comparaison peut attendre la fin du niveau.',
  apply: 'Utiliser le style de l’atelier', applied: 'Style de l’atelier appliqué',
  sample: 'Vol enregistré', recent: 'Voir le dernier groupe', trails: 'Tracés', rays: 'Capteurs',
  earlier: 'Ce vol a été enregistré lors d’une génération précédente.',
  speed: 'Vitesse de lecture', timeline: 'Position de lecture',
  play: 'Lire le vol', pause: 'Suspendre la lecture', replay: 'Revoir le vol', views: 'Vue du vol',
  plan: 'Plan d’entraînement', edit: 'Personnaliser', how: 'Comment les pilotes apprennent',
  gates: 'Le centre du bot doit franchir les points de contrôle lumineux dans l’ordre, puis l’arrivée, toujours de gauche à droite.',
  reactions: 'Le portrait suit le premier pilote du groupe. Les signes + et − indiquent si l’événement rapporte ou coûte des points selon les réglages de ce vol. En comparaison, le portrait suit le champion en trait plein, sans attribution de points.',
  guide: 'Chaque génération explore trois nouvelles grottes. Les meilleurs pilotes et leurs variantes rejoignent la génération suivante. Tous participent, même hors écran. Les vols de test ne comptent pas dans la sélection.',
} : {
  group: 'Group', compare: 'Compare', preview: 'Preview', test: 'Unseen cave', generation: 'Gen',
  show: 'shown of', hidden: 'off screen', awaiting: 'Waiting for a recorded flight',
  waitingGroup: 'Groups of two or more appear at the end of a generation.',
  pending: 'Requested for next group', nextRun: 'Next run',
  off: 'Group graphics off', explain: 'All pilots participate, even off screen. Increase visible pilots to watch a group.',
  noSample: 'No group flight was recorded. Choose visible pilots for the next run.',
  compareHint: 'You can still compare pilots once their flights are ready.',
  deferred: 'With live graphics off, the next comparison may wait until the level ends.',
  apply: 'Use workshop look', applied: 'Workshop look applied',
  sample: 'Recorded flight', recent: 'Show latest group', trails: 'Trails', rays: 'Sensors',
  earlier: 'This recording is from an earlier generation.',
  speed: 'Playback speed', timeline: 'Playback position',
  play: 'Play flight', pause: 'Pause playback', replay: 'Replay flight', views: 'Flight view',
  plan: 'Training plan', edit: 'Customise', how: 'How pilots learn',
  gates: 'The centre of the bot must cross each glowing band from left to right, passing all checkpoints in order before the finish.',
  reactions: 'The portrait follows the first pilot in the group. A + or − shows whether the event earns or costs points under that flight’s reward settings. In Compare, the portrait follows the champion with the solid line. Test flights earn no points.',
  guide: 'Every generation tries three fresh caves. Top pilots and their variants join the next generation. All pilots take part, even off screen. Test flights never affect selection.',
})
const playLabel = computed(() => timeMs.value >= duration.value ? t.value.replay : playing.value ? t.value.pause : t.value.play)
</script>

<template>
  <div class="grounds">
    <section class="flight">
      <div class="toolbar u-flex u-flex-wrap u-items-center u-justify-between">
        <div class="switcher u-flex" role="group" :aria-label="t.views">
          <button :aria-pressed="!comparing" @click="comparing = false">{{ t.group }}</button>
          <button ref="compareButton" :aria-pressed="comparing" :disabled="!session.snapshot?.comparison" data-testid="compare"
            :class="{ available: !comparing && session.snapshot?.comparison }" @click="comparing = true">
            {{ t.compare }}
          </button>
        </div>
        <SoundControls :lang :sound @open="mixerOpen = $event" />
        <VisibleBots v-if="!comparing" :model-value="visible" :population="config.population"
          :lang @update:model-value="session.setVisible" />
        <div v-else class="toggles u-flex u-gap-2">
          <button :aria-pressed="showTrail" @click="showTrail = !showTrail"><Icon name="trail" />{{ t.trails }}</button>
          <button :aria-pressed="showRays" @click="showRays = !showRays"><Icon name="rays" />{{ t.rays }}</button>
        </div>
        <PaceControl :lang :pace="session.pace" @change="session.setPace" />
      </div>
      <div v-if="comparison || (visible && (sample || session.active || !session.plan))" ref="scene" class="scene">
        <Stage v-if="onScreen" :key="use2d ? '2d' : 'auto'" :use2d @renderer="emit('renderer', $event)"
          v-model:camera="camera" :comparison :sample :visible="sample ? shown : visible"
          :time-ms :lang :reduced :show-rays :show-trail :look :performance="lead" :inherited="session.origin > 0"
          :earlier-replay :replay-generation="replayGeneration" :pinned="!!pendingReplayGeneration" />
        <FlightPortrait v-if="lead && onScreen" :frame="lead" :lang :look :comparing>
          <span v-if="comparison" class="scene-label">{{ t.test }}</span>
          <span v-else-if="sample" class="scene-label">{{ t.sample }} · {{ t.generation }} {{ sample.generation }}</span>
        </FlightPortrait>
        <div v-else-if="!lead" class="scene-label preview"><Icon name="cave" />{{ t.preview }}</div>
      </div>
      <div v-else class="dark-view">
        <Icon name="hidden" />
        <strong>{{ visible ? t.noSample : t.off }}</strong>
        <p v-if="!visible">{{ t.explain }}</p>
        <span v-if="!visible && session.plan">0 {{ t.show }} {{ measuredPopulation }} · {{ measuredPopulation }} {{ t.hidden }}</span>
        <p v-if="!visible && (session.active || !session.plan)">{{ t.deferred }}</p>
        <p v-else-if="!session.snapshot?.comparison">{{ t.compareHint }}</p>
      </div>

      <RunControls ref="controls" :config="plan" :lang :comparing :fps @compare="openComparison"
        :pending-setup="setup?.pendingSetup" @fix-setup="setup?.focusPendingSetup()"
        :invalid-rewards="setup?.invalidRewards" @fix-rewards="setup?.focusInvalidReward()" />
      <div v-if="sample || comparison || (visible && session.active)" class="playback">
        <div v-if="comparison" class="legend u-flex u-items-center u-flex-wrap">
          <span class="early"><span class="pilot-line" aria-hidden="true" />{{ champions.early }}</span>
          <span class="latest"><span class="pilot-line" aria-hidden="true" />{{ champions.latest }}</span>
          <LatestReplay :lang :generation="pendingReplayGeneration" @load="loadLatestComparison" />
          <span v-if="!visible && session.active" class="earlier">{{ t.deferred }}</span>
        </div>
        <div v-else-if="sample" class="group-info u-flex u-items-center u-flex-wrap u-gap-2">
          <span data-testid="group-count">{{ shown }} {{ t.show }} {{ measuredPopulation }} · {{ measuredPopulation - shown }} {{ t.hidden }}</span>
          <span v-if="shown < visible && !pending" class="notice">{{ session.active ? t.pending : t.nextRun }} · {{ visible }}</span>
          <button v-if="pending" @click="latest">{{ t.recent }} · {{ t.generation }} {{ session.sample?.generation }}</button>
          <span v-if="origins" class="origins" data-testid="group-origins" :data-generation="sample.generation">{{ origins }}</span>
          <span v-if="playingEarlier" class="earlier">{{ t.earlier }}</span>
        </div>
        <span v-else>{{ session.plan?.route && visible > 1 ? t.waitingGroup : t.awaiting }}</span>
        <div v-if="duration" class="timeline u-flex u-items-center">
          <button :aria-label="playLabel" :title="playLabel" :disabled="frozen" @click="toggle">
            <Icon :name="timeMs >= duration ? 'restart' : playing ? 'pause' : 'play'" />
          </button>
          <input type="range" min="0" :max="duration" step="1" :value="timeMs" :aria-label="t.timeline"
            :aria-valuetext="formatTime(timeMs) + ' s'" @input="seek(($event.target as HTMLInputElement).valueAsNumber)"
            @keydown.left.prevent="seek(timeMs - 100)" @keydown.right.prevent="seek(timeMs + 100)">
          <span>{{ formatTime(timeMs) }} / {{ formatTime(duration) }} s</span>
          <select v-model.number="speed" :aria-label="t.speed">
            <option v-for="rate in [0.25, 0.5, 1, 2]" :key="rate" :value="rate">{{ rate.toLocaleString(lang) }}×</option>
          </select>
        </div>
      </div>
      <Results v-if="comparison" :comparison :generation="replayGeneration" :inherited="session.origin > 0"
        :earlier-replay :pinned="!!pendingReplayGeneration" :lang />
    </section>
    <aside aria-labelledby="plan-heading">
      <div class="pilot">
        <RouterLink to="/workshop" class="u-flex u-items-center">
          <div v-if="portrait" class="portrait" role="img" data-testid="bot-portrait" :aria-label="portraitAlt" v-html="portrait" />
          <img v-else :src="pip" width="72" height="72" class="portrait" data-testid="bot-portrait" :alt="portraitAlt">
          <div class="u-min-w-0">
            <h2 id="plan-heading">{{ t.plan }}</h2>
            <span>{{ t.edit }} <bdi>{{ look.name }}</bdi> ›</span>
          </div>
        </RouterLink>
        <button v-if="workshop" type="button" class="apply-look" data-testid="bot-look"
          :disabled="!session.available"
          :aria-disabled="!!matchesWorkshop" @click="session.applyLook(workshop)">
          <Icon v-if="matchesWorkshop" name="check" />
          {{ matchesWorkshop ? t.applied : t.apply }}
        </button>
      </div>
      <BotMemory :lang @resume="recover" />
      <Setup v-if="!session.active || session.plan?.route" :key="session.draftKey" ref="setup"
        v-model="config" :lang :max-screens="session.maxScreens"
        :disabled="session.active || ['loading', 'failed'].includes(session.memory.status)" />
      <details class="guide"><summary>{{ t.how }}</summary><p>{{ t.gates }}</p><p>{{ t.reactions }}</p>{{ t.guide }}</details>
    </aside>
    <section class="activity">
      <Activity :snapshot="activitySnapshot" :history="session.history" :time-ms="comparison ? timeMs : 0"
        :inherited="session.origin > 0" :earlier-replay :replay-generation="replayGeneration" :lang :reduced />
    </section>
  </div>
</template>

<style scoped>
.grounds {
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(20.5rem, 26vw, 22.5rem);
  align-items: start;
  gap: clamp(.85rem, 1.65vw, 1.5rem);
}
.activity { grid-column: 1/-1; }
.grounds > * { min-width: 0; }
.flight, aside {
  background: #0e1b34;
  border: 1px solid #3d597d;
  border-radius: 1.35rem;
  box-shadow: inset 0 1px #5971964d, 0 1rem 2rem #03061940;
}
.flight { container: flight / inline-size; }
.flight > :last-child { border-radius: 0 0 1.35rem 1.35rem; }
aside { padding: 1.2rem; background: linear-gradient(160deg, #162843, #0d1b32); }
.pilot {
  padding-bottom: 1rem;
  margin-bottom: 1rem;
  border-bottom: 1px solid var(--line);
  overflow-wrap: anywhere;
}
.pilot a { text-decoration: none; gap: .85rem; }
.pilot h2 { margin: 0 0 .25rem; font: italic 900 1.55rem/1.1 var(--display); }
.pilot span { color: var(--cyan); font-size: .88rem; font-weight: 800; }
.pilot a:hover span { text-decoration: underline; }
.pilot .apply-look { width: 100%; margin-top: .65rem; color: var(--cyan); }
.pilot .apply-look[aria-disabled=true] { border-color: transparent; background: none; cursor: default; }
.guide { margin-top: 1rem; border-top: 1px solid var(--line); color: var(--muted); font-size: .85rem; }
.guide summary { padding-top: .9rem; color: var(--cyan); font-weight: 800; }
.guide[open] summary { padding-bottom: .65rem; }
.guide p { margin: 0 0 .6rem; }
.portrait { width: 3.65rem; height: 3.65rem; flex: none; filter: drop-shadow(0 3px 8px #52dfff30); }
.portrait :deep(svg) { width: 100%; height: 100%; }
.toolbar { padding: .8rem 1.1rem; gap: .65rem; }
button, select {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.5rem;
  color: var(--muted);
  border: 1px solid #3c5375;
  background: #122541;
  font-size: .88rem;
  font-weight: 800;
  padding: .55rem .85rem;
  border-radius: .6rem;
  gap: .45rem;
}
button:hover:not(:disabled), select:hover { background: #223b5d; color: white; }
button:disabled { color: #93a2c2; background: none; }
button[aria-pressed=true] { color: var(--cyan); background: #193958; border-color: #3d7a99; }
.switcher { padding: .18rem; border-radius: .8rem; background: #08142b; }
.switcher button { min-height: 2.35rem; padding: .44rem .9rem; border-color: transparent; }
.switcher .available { color: var(--amber); }
.switcher .available::after { content: '›'; font-size: 1.2em; line-height: 1; }
.scene {
  position: relative;
  isolation: isolate;
  height: clamp(30.5rem, min(58vh, 68cqi), 40rem);
  background: #071027;
  overflow: hidden;
}
.scene-label.preview {
  position: absolute;
  inset: clamp(.6rem, 1.6cqi, 1.1rem) auto auto clamp(.6rem, 1.6cqi, 1.1rem);
  display: flex;
  align-items: center;
  gap: .48em;
  padding: .38em .8em;
  border: 1px solid #86dfff61;
  border-radius: .65em;
  background: #051329e0;
  color: #effbff;
  font-weight: 800;
  font-size: .84rem;
  pointer-events: none;
}
.scene-label svg { color: var(--cyan); }
.dark-view {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 15rem;
  gap: .7rem;
  padding: 1.25rem;
  text-align: center;
  background: radial-gradient(ellipse at 50% 30%, #193555, #081630);
}
.dark-view > svg { font-size: 2rem; color: var(--cyan); }
.dark-view strong { font: italic 900 1.45rem var(--display); }
.dark-view p { margin: 0; font-size: .9rem; color: var(--muted); max-width: 50ch; }
.playback {
  padding: 1rem 1.2rem;
  font-size: .9rem;
  color: var(--muted);
  border-top: 1px solid var(--line);
}
.legend { gap: .4rem 1.3rem; }
.legend > span { display: flex; align-items: center; gap: .6rem; font-weight: 800; overflow-wrap: anywhere; }
.early, .notice { color: var(--amber); }
.latest { color: var(--cyan); }
:deep(.pilot-line) { display: inline-block; flex: none; width: 1.85rem; border-top: 3px solid currentColor; }
:deep(.early .pilot-line) { border-top-style: dashed; }
.group-info button { margin-left: auto; color: var(--cyan); }
.origins { width: 100%; color: #e6f3ff; font-variant-numeric: tabular-nums; }
.earlier { width: 100%; font-size: .84rem; }
.timeline { gap: .75rem; margin-top: .75rem; }
.timeline button { min-width: 2.8rem; min-height: 2.8rem; color: var(--cyan); padding: .4rem; }
.timeline input { flex: 1; min-width: 2rem; height: 2.75rem; cursor: pointer; margin: 0; }
.timeline span { font-variant-numeric: tabular-nums; white-space: nowrap; color: white; }
select { min-width: 3.5rem; padding-inline: .5rem; }
@container flight (min-width: 34rem) and (max-width: 63rem) {
  .toolbar :deep(.pace-control) {
    display: flex;
    align-items: center;
    gap: .45rem 1rem;
    flex-basis: 100%;
    flex-wrap: wrap;
  }
  .toolbar :deep(.pace-control p) { flex: 1 1 12rem; margin-top: 0; }
}
@container flight (max-width: 42rem) {
  .toolbar { padding: .75rem; }
  .switcher { flex: 1; }
  .switcher button { flex: 1; }
  .scene { height: clamp(270px, 71cqi, 30rem); }
  .scene-label.preview { font-size: .75rem; }
}
@container flight (max-width: 28rem) {
  .timeline { display: grid; grid-template-columns: auto 1fr auto; gap: .4rem; }
  .timeline input { grid-column: 1/-1; grid-row: 1; width: 100%; }
  .timeline span { text-align: center; font-size: .83rem; }
  .playback { padding: .8rem; }
  .toggles { width: 100%; flex-wrap: wrap; }
  .toggles button { flex: 1; padding-inline: .35rem; gap: .3em; }
  .scene-label.preview { font-size: .72rem; }
}
@container flight (max-width: 23rem) {
  .toolbar { gap: .5rem; padding-inline: .55rem; }
  .switcher button { padding-inline: .36rem; font-size: .83rem; }
  .toolbar :deep(.sound) { flex: 1 0 auto; max-width: 100%; }
  .toolbar :deep(.speaker) { flex: 1; }
}
@media (orientation: landscape) and (max-height: 33rem) {
  .scene { height: clamp(270px, 100svh - 1rem, 28rem); }
}
@media (max-width: 59rem) {
  .grounds { grid-template-columns: minmax(0, 1fr); }
}
</style>
