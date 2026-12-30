<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, toRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { profile, type Preferences } from './guest'
import { portraitLabel } from './bot-ui/look'
import { useTrainingLook } from './bot-ui/trainingLook'
import { useAccess } from './workshop/entitlements'
import { groupNote, groupOrigins } from './bot-ui/group'
import type { Run } from './types'
import { inProgress } from './performance/throughput'
import { useSession } from './session'
import { usePlayback } from './playback'
import { replayLabels } from './replayLabels'
import { useFlightSound } from './sound'
import { watchFlightAudio } from './stage/flightAudio'
import type { StageRenderer } from './stage/stage'
import Setup from './components/Setup.vue'
import Stage from './components/Stage.vue'
import FlightPortrait from './components/FlightPortrait.vue'
import SoundControls from './components/SoundControls.vue'
import SoundNote from './components/SoundNote.vue'
import RunControls from './components/RunControls.vue'
import BotMemory from './components/BotMemory.vue'
import VisibleBots from './components/VisibleBots.vue'
import PaceControl from './components/PaceControl.vue'
import LatestReplay from './components/LatestReplay.vue'
import Results from './components/Results.vue'
import PerformanceReadout from './components/PerformanceReadout.vue'
import Icon from './components/Icon.vue'
import Portrait from './shell/Portrait.vue'
import ResultsPanel from './shell/ResultsPanel.vue'
import { completedScores, share } from './activity/measurements'
import { labels } from './setup/labels'
import { isEdited } from './setup/config'
import { panels, usePanel, type Panel } from './shell/panel'
import { idleEscape } from './shell/escape'
import { naming } from './shell/freshStart'
import { lifetimeWords } from './shell/lifetime'
import { useMedia } from './shell/media'
import { useReplay } from './shell/replay'
import AccountInvite from './shell/AccountInvite.vue'
import { useGuestView } from './shell/guestView'
import { saveLabel } from './shell/saveLabel'

const props = withDefaults(defineProps<Preferences & { use2d?: boolean; health?: boolean; displayOpen?: boolean }>(), { health: true })
const emit = defineEmits<{ renderer: [mode?: StageRenderer] }>()
const session = useSession()
const { config, visible } = storeToRefs(session)
const controls = ref<InstanceType<typeof RunControls>>()
const setup = ref<InstanceType<typeof Setup>>()
async function recover() {
  await session.start(plan.value, 'resume')
  if (session.active) setup.value?.clearSetupDrafts()
  await nextTick()
  controls.value?.focus()
}
const plan = computed(() => ({ ...config.value, visible: visible.value }))
watch(() => config.value.population, population => {
  if (visible.value > population) session.setVisible(population)
})

const savedLook = ref(profile.read().look)
const { look, matchesWorkshop, applyWorkshop } = useTrainingLook(session, savedLook, useAccess())
const portraitAlt = computed(() => portraitLabel(look.value, props.lang))
const showRays = ref(false)
const showTrail = ref(true)
const open = ref(true)
const onScreen = ref(!document.hidden)
function refreshVisibility() { onScreen.value = open.value && !document.hidden }
document.addEventListener('visibilitychange', refreshVisibility)
onBeforeUnmount(() => document.removeEventListener('visibilitychange', refreshVisibility))
onActivated(() => {
  open.value = true
  savedLook.value = profile.read().look
  refreshVisibility()
})
onDeactivated(() => {
  open.value = false
  refreshVisibility()
})

const {
  comparing, comparison, sample, pending, latest, timeMs, secondaryTimeMs, duration, playing, speed, fps, toggle, seek, frozen, held,
  replayGeneration, earlierReplay, activitySnapshot, pendingReplayGeneration, loadLatestComparison, camera, timeline, endingAge,
} = usePlayback(session, visible, toRef(props, 'reduced'), onScreen)
useReplay().link({
  snapshot: activitySnapshot, timeMs: computed(() => comparison.value ? timeMs.value : 0), earlierReplay, generation: replayGeneration,
})

// Keep reactions on the displayed group or the pinned champion. Draft
// edits and later worker messages belong to different flights.
const leadTime = computed(() => Math.min(timeMs.value, timeline.value?.end ?? 0))
const lead = computed(() => timeline.value?.at(leadTime.value, camera.value.effects && !props.reduced, endingAge.value))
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
  return { track: timeline.value!.track, frame: lead.value, speed: speed.value, follow: camera.value.follow,
    comparison: comparing.value }
})

const measuredPopulation = computed(() => session.plan?.population ?? config.value.population)
const shown = computed(() => sample.value?.tracks.length ?? 0)
const origins = computed(() => sample.value && groupOrigins(sample.value, props.lang))
const clock = computed(() => new Intl.NumberFormat(props.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }))
const formatTime = (ms: number) => clock.value.format(ms / 1000)
const playingEarlier = computed(() => {
  const current = session.snapshot
  return !!sample.value && !!current && sample.value.generation < current.generation + (inProgress(current) ? 1 : 0)
})
const note = computed(() => groupNote(props.lang, shown.value, visible.value, session.active, playingEarlier.value))
const lastGeneration = computed(() => session.plan?.generations ?? config.value.generations)
const champions = computed(() => replayLabels(
  props.lang, replayGeneration.value, session.origin > 0, earlierReplay.value, !!pendingReplayGeneration.value,
))
// The panel is a drawer on wide screens and a tab strip under the cave on phones.
const { panel, show } = usePanel()
const drawer = useMedia('(min-width: 60.01rem) and (min-height: 33.01rem)')
// Nothing can train until the player picks a bot or the saves can be read.
const guest = useGuestView()
const choosing = computed(() => guest.status === 'choose' || guest.status === 'blocked')
const unopened = computed(() => choosing.value && !session.memory.selected)
const shownPanel = computed<Panel | undefined>(() => panel.value ?? (choosing.value ? 'bot' : drawer.value ? undefined
  : session.memory.selected ? 'results' : 'plan'))
// Once a bot is chosen or read, the panel that asked for it closes. Continue on the main button.
watch(() => guest.status, async (status, before) => {
  if (status !== 'occupied' || (before !== 'choose' && (before !== 'blocked' || panel.value))) return
  await nextTick()
  controls.value?.focus()
})
const paceInDock = useMedia('(min-width: 78rem) and (min-height: 33.01rem)')
const panelRoot = ref<HTMLElement>()
const panelBody = ref<HTMLElement>()
const botPanel = ref<InstanceType<typeof BotMemory>>()
watch(shownPanel, () => { if (drawer.value) panelBody.value?.scrollTo(0, 0) }, { flush: 'post' })
async function openPanel(next: Panel) {
  if (drawer.value && panel.value === next) return closePanel()
  await show(next)
  await nextTick()
  if (drawer.value) panelRoot.value?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus()
}
// The panel has the details and the retry. On phones it starts below the fold.
async function openBot() {
  await show('bot')
  await nextTick()
  botPanel.value?.showStatus()
}
// The place is free again, or the new bot's name isn't valid. Open the Bot panel on the name.
async function nameBot() {
  await show('bot')
  await nextTick()
  botPanel.value?.nameBot()
  naming.value = false
}
// The Brain page can erase the bot too. Training may open for the first time after that.
watch(() => naming.value && open.value, asked => { if (asked) void nameBot() }, { immediate: true })
async function closePanel() {
  const closed = shownPanel.value
  await show()
  await nextTick()
  document.getElementById('open-' + closed)?.focus()
}
async function moveTab(step: number) {
  const next = panels[(panels.indexOf(shownPanel.value!) + step + panels.length) % panels.length]!
  await show(next)
  await nextTick()
  panelRoot.value?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus()
}
async function fix(kind: 'setup' | 'rewards') {
  await show('plan')
  await nextTick()
  if (kind === 'setup') setup.value?.focusPendingSetup()
  else setup.value?.focusInvalidReward()
}
const finishes = computed(() => completedScores(session.history, session.snapshot).map(({ summary, flights }) => ({ rate: summary.completion, flights })))
const lastFinishes = computed(() => finishes.value.at(-1))
const spark = computed(() => finishes.value.map(({ rate }, i, all) =>
  (all.length > 1 ? 60 * i / (all.length - 1) : 30) + ',' + (22 - 20 * rate)).join(' '))
const percent = computed(() => share(props.lang, 0))
const planned = computed(() => session.active && session.plan ? session.plan : config.value)
const planText = computed(() => {
  const words = labels[props.lang], plan = planned.value
  return {
    course: words.styles[plan.style].name + (plan.route ? ' · ' + plan.route.screens + ' ' + words.plan.screens : ''),
    rules: words.presets[plan.preset].name + (isEdited(plan) ? ' (' + words.modified.toLowerCase() + ')' : '') + ' · ' + plan.population + ' × ' + plan.generations,
  }
})
const saved = computed(() => saveLabel(session, guest.status, props.lang))
// Recorded cues only. Old recordings without annotations show no marks.
const marks = computed(() => {
  const events = sample.value?.leadEvents ?? comparison.value?.latest.tape.leadEvents ?? []
  return duration.value ? events.filter(e => e.kind !== 'progress' && e.kind !== 'timeout')
    .map(e => ({ ...e, at: Math.min(100, 100 * e.t / duration.value) })) : []
})
const outcome = (run: Run) => {
  const w = t.value.outcome
  return run.finished ? w.finished + ' ' + clock.value.format(run.ms / 1000) + ' s' : (run.hp <= 0 ? w.lost : w.unfinished) + ' ' + percent.value(run.progress) // Only a finish reaches 1, so only a finish reads 100%.
}
const compareButton = ref<HTMLButtonElement>()
async function openComparison() {
  comparing.value = true
  await nextTick()
  compareButton.value?.focus()
}
const t = computed(() => props.lang === 'fr' ? {
  cave: 'Grotte', strip: 'Vol enregistré', panel: 'Panneaux', closePanel: 'Fermer le panneau',
  tabs: { plan: 'Plan', results: 'Résultats', bot: 'Bot' }, fresh: 'Nouveau bot', pick: 'Choisir un bot', unread: 'Bot non ouvert', none: 'Pas encore de résultat',
  finishRate: 'Arrivées', locked: 'Plan en cours. Vous pourrez le modifier après l’arrêt.',
  outcome: { finished: 'Arrivé en', lost: 'À court de PV,', unfinished: 'Inachevé,' },
  group: 'Groupe', compare: 'Comparer', preview: 'Aperçu', test: 'Grotte inédite', generation: 'Gén.',
  show: 'visibles sur', hidden: 'hors écran', awaiting: 'En attente d’un vol enregistré',
  waitingGroup: 'Les groupes de plusieurs pilotes apparaissent en fin de génération.',
  off: 'Affichage du groupe désactivé', explain: 'Tous les pilotes participent, même hors écran. Augmentez le nombre de pilotes visibles pour suivre un groupe.',
  noSample: 'Aucun vol de groupe enregistré. Choisissez des pilotes visibles pour le prochain essai.',
  compareHint: 'La comparaison reste accessible dès que deux vols sont disponibles.',
  deferred: 'Sans affichage en direct, la prochaine comparaison peut attendre la fin du niveau.',
  apply: 'Utiliser le style de l’atelier', applied: 'Style de l’atelier appliqué',
  sample: 'Vol enregistré', trails: 'Tracés', rays: 'Capteurs',
  speed: 'Vitesse de lecture', timeline: 'Position de lecture',
  play: 'Lire le vol', pause: 'Suspendre la lecture', replay: 'Revoir le vol', views: 'Vue du vol',
  how: 'Comment les pilotes apprennent',
  gates: 'Le centre du bot doit franchir les points de contrôle lumineux dans l’ordre, puis l’arrivée, toujours de gauche à droite.',
  reactions: 'Le portrait suit le premier pilote du groupe. Les signes + et − indiquent si l’événement rapporte ou coûte des points selon les réglages de ce vol. En comparaison, le portrait suit le champion en trait plein, sans attribution de points.',
  guide: 'Chaque génération explore trois nouvelles grottes. Les meilleurs pilotes et leurs variantes rejoignent la génération suivante. Tous participent, même hors écran. Les vols de test ne comptent pas dans la sélection.',
} : {
  cave: 'Cave', strip: 'Recorded flight', panel: 'Panels', closePanel: 'Close panel',
  tabs: { plan: 'Plan', results: 'Results', bot: 'Bot' }, fresh: 'New bot', pick: 'Choose a bot', unread: 'Bot not opened', none: 'No results yet',
  finishRate: 'Finishes', locked: 'This plan is running. You can edit it after you stop.',
  outcome: { finished: 'Finished in', lost: 'Out of HP,', unfinished: 'Unfinished,' },
  group: 'Group', compare: 'Compare', preview: 'Preview', test: 'Unseen cave', generation: 'Gen',
  show: 'shown of', hidden: 'off screen', awaiting: 'Waiting for a recorded flight',
  waitingGroup: 'Groups of two or more appear at the end of a generation.',
  off: 'Group graphics off', explain: 'All pilots participate, even off screen. Increase visible pilots to watch a group.',
  noSample: 'No group flight was recorded. Choose visible pilots for the next run.',
  compareHint: 'You can still compare pilots once their flights are ready.',
  deferred: 'With live graphics off, the next comparison may wait until the level ends.',
  apply: 'Use workshop look', applied: 'Workshop look applied',
  sample: 'Recorded flight', trails: 'Trails', rays: 'Sensors',
  speed: 'Playback speed', timeline: 'Playback position',
  play: 'Play flight', pause: 'Pause playback', replay: 'Replay flight', views: 'Flight view',
  how: 'How pilots learn',
  gates: 'The centre of the bot must cross each glowing band from left to right, passing all checkpoints in order before the finish.',
  reactions: 'The portrait follows the first pilot in the group. A + or − shows whether the event earns or costs points under that flight’s reward settings. In Compare, the portrait follows the champion with the solid line. Test flights earn no points.',
  guide: 'Every generation tries three fresh caves. Top pilots and their variants join the next generation. All pilots take part, even off screen. Test flights never affect selection.',
})
const playLabel = computed(() => timeMs.value >= duration.value ? t.value.replay : playing.value ? t.value.pause : t.value.play)
</script>

<template>
  <div class="flightdeck" :data-panel="shownPanel">
    <section class="cave flight" :aria-label="t.cave">
      <div v-if="comparison || (visible && (sample || session.active || !session.plan))" ref="scene" class="scene">
        <Stage v-if="onScreen" :key="use2d ? '2d' : 'auto'" :use2d @renderer="emit('renderer', $event)"
          v-model:camera="camera" :comparison :sample :visible="sample ? shown : visible"
          :time-ms :secondary-time-ms :lang :reduced :show-rays :show-trail :look :performance="lead" :inherited="session.origin > 0"
          :earlier-replay :replay-generation="replayGeneration" :pinned="!!pendingReplayGeneration" />
        <FlightPortrait v-if="lead && onScreen" :frame="lead" :lang :look :comparing :health>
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
    </section>

    <section class="strip" :aria-label="t.strip">
      <div class="row controls">
        <div class="switcher" role="group" :aria-label="t.views">
          <button :aria-pressed="!comparing" @click="comparing = false">{{ t.group }}</button>
          <button ref="compareButton" :aria-pressed="comparing" :disabled="!session.snapshot?.comparison" data-testid="compare"
            :class="{ available: !comparing && session.snapshot?.comparison }" @click="comparing = true">{{ t.compare }}</button>
        </div>
        <div v-if="duration" class="timeline">
          <button :aria-label="playLabel" :title="playLabel" :disabled="frozen" @click="toggle">
            <Icon :name="timeMs >= duration ? 'restart' : playing ? 'pause' : 'play'" />
          </button>
          <div class="scrub">
            <input type="range" min="0" :max="duration" step="1" :value="timeMs" :aria-label="t.timeline"
              :style="{ '--at': 100 * timeMs / duration + '%' }"
              :aria-valuetext="formatTime(timeMs) + ' s'" @input="seek(($event.target as HTMLInputElement).valueAsNumber)"
              @keydown.left.prevent="seek(timeMs - 100)" @keydown.right.prevent="seek(timeMs + 100)">
            <span class="marks" aria-hidden="true"><i v-for="(mark, i) in marks" :key="i" :class="mark.kind" :style="{ left: mark.at + '%' }" /></span>
          </div>
          <span class="clock">{{ formatTime(timeMs) }}<span class="total"> / {{ formatTime(duration) }}</span> s</span>
          <select v-model.number="speed" :aria-label="t.speed">
            <option v-for="rate in [0.25, 0.5, 1, 2]" :key="rate" :value="rate">{{ rate.toLocaleString(lang) }}×</option>
          </select>
        </div>
        <div v-else-if="session.active" class="timeline" />
        <div class="tools">
          <VisibleBots v-if="!comparing" :model-value="visible" :population="config.population"
            :lang @update:model-value="session.setVisible" />
          <template v-else>
            <button class="toggle" :title="t.trails" :aria-pressed="showTrail" @click="showTrail = !showTrail"><Icon name="trail" />{{ t.trails }}</button>
            <button class="toggle" :title="t.rays" :aria-pressed="showRays" @click="showRays = !showRays"><Icon name="rays" />{{ t.rays }}</button>
          </template>
          <SoundControls :lang @open="mixerOpen = $event" />
        </div>
      </div>
      <SoundNote :lang />
      <div v-if="comparison" class="row facts legend">
        <span class="early"><span class="pilot-line" aria-hidden="true" />{{ champions.early }} <b>{{ outcome(comparison.early) }}</b></span>
        <span class="latest"><span class="pilot-line" aria-hidden="true" />{{ champions.latest }} <b>{{ outcome(comparison.latest) }}</b></span>
        <LatestReplay :lang :generation="pendingReplayGeneration" :last="lastGeneration" @load="loadLatestComparison" />
        <span v-if="!visible && session.active" class="deferred">{{ t.deferred }}</span>
      </div>
      <div v-else-if="sample" class="row facts">
        <span data-testid="group-count">{{ shown }} {{ t.show }} {{ measuredPopulation }} · {{ measuredPopulation - shown }} {{ t.hidden }}</span>
        <span v-if="origins" class="origins" data-testid="group-origins" :data-generation="sample.generation">{{ origins }}</span>
        <LatestReplay group :lang :generation="pending ? session.sample?.generation : undefined" :last="lastGeneration" @load="latest">
          <span v-if="note" :class="{ hint: shown < visible }">{{ note }}</span>
        </LatestReplay>
      </div>
      <div v-else-if="session.active" class="row facts"><span class="waiting">{{ session.plan?.route && visible > 1 ? t.waitingGroup : t.awaiting }}</span></div>
    </section>

    <aside v-show="shownPanel" id="deck-panel" ref="panelRoot" class="panel" :aria-label="t.panel" @keydown.esc="drawer && idleEscape($event) && closePanel()">
      <div class="panel-head">
        <div class="tabs" role="tablist" :aria-label="t.panel" @keydown.right.prevent="moveTab(1)" @keydown.left.prevent="moveTab(-1)">
          <button v-for="name in panels" :id="'tab-' + name" :key="name" type="button" role="tab" :aria-selected="shownPanel === name"
            :aria-controls="'panel-' + name" :tabindex="shownPanel === name ? 0 : -1" @click="show(name)">
            <span>{{ t.tabs[name] }}<em v-if="name === 'results' && lastFinishes">{{ percent(lastFinishes.rate) }}</em></span>
          </button>
        </div>
        <button v-if="drawer && (panel || !choosing)" type="button" class="close" :aria-label="t.closePanel" :title="t.closePanel" @click="closePanel"><Icon name="close" /></button>
      </div>
      <div ref="panelBody" class="panel-body">
        <!-- Hidden, never unmounted: these own drafts and start blockers. -->
        <div v-show="shownPanel === 'plan'" id="panel-plan" role="tabpanel" aria-labelledby="tab-plan">
          <p v-if="session.active" class="locked">{{ t.locked }}</p>
          <Setup v-if="!session.active || session.plan?.route" :key="session.draftKey" ref="setup"
            v-model="config" :lang :max-screens="session.maxScreens"
            :disabled="choosing || session.active || ['loading', 'failed'].includes(session.memory.status)" />
          <PaceControl v-if="!paceInDock" class="pace-row" :lang :pace="session.pace" @change="session.setPace" />
          <details class="guide"><summary>{{ t.how }}</summary><p>{{ t.gates }}</p><p>{{ t.reactions }}</p><p>{{ t.guide }}</p></details>
        </div>
        <div v-show="shownPanel === 'results'" id="panel-results" role="tabpanel" aria-labelledby="tab-results">
          <ResultsPanel :snapshot="activitySnapshot" :history="session.history" :lang :inherited="session.origin > 0"
            :earlier-replay :replay-generation="replayGeneration">
            <Results v-if="comparison" :comparison :generation="replayGeneration" :inherited="session.origin > 0"
              :earlier-replay :pinned="!!pendingReplayGeneration" :lang />
            <template #next><AccountInvite place="results" :lang /></template>
            <template #after><PerformanceReadout :fps :lang /></template>
          </ResultsPanel>
        </div>
        <div v-show="shownPanel === 'bot'" id="panel-bot" role="tabpanel" aria-labelledby="tab-bot">
          <BotMemory ref="botPanel" :lang @resume="recover" @tab-only="controls?.focus()">
            <button v-if="savedLook" type="button" class="apply-look" data-testid="bot-look"
              :disabled="!session.available" :aria-disabled="matchesWorkshop" @click="applyWorkshop">
              <Icon v-if="matchesWorkshop" name="check" />{{ matchesWorkshop ? t.applied : t.apply }}
            </button>
          </BotMemory>
        </div>
      </div>
    </aside>

    <RunControls ref="controls" :config="plan" :lang :comparing @compare="openComparison" @recover="recover"
      @fix-name="nameBot" :pending-setup="setup?.pendingSetup" @fix-setup="fix('setup')"
      :invalid-rewards="setup?.invalidRewards" @fix-rewards="fix('rewards')" :bot-open="drawer && shownPanel === 'bot'" @open-bot="openBot">
      <button id="open-bot" type="button" class="opener badge" :aria-expanded="shownPanel === 'bot'" aria-controls="deck-panel" @click="openPanel('bot')">
        <span v-if="unopened"><strong>{{ guest.status === 'choose' ? t.pick : t.unread }}</strong></span>
        <template v-else>
        <Portrait :look :label="portraitAlt" data-testid="bot-portrait" />
        <span><strong><bdi>{{ session.name || t.tabs.bot }}</bdi></strong>
          <small>{{ session.memory.selected ? session.memory.selected.total + ' ' + lifetimeWords(session.memory.selected.total, lang, true) : t.fresh }}</small>
          <small :class="{ warn: saved.alert }">{{ saved.text }}</small></span>
        </template>
      </button>
      <button id="open-plan" type="button" class="opener" :aria-expanded="shownPanel === 'plan'" aria-controls="deck-panel" @click="openPanel('plan')">
        <span><strong>{{ t.tabs.plan }}</strong><small>{{ planText.course }}</small><small>{{ planText.rules }}</small></span>
      </button>
      <button id="open-results" type="button" class="opener" :aria-expanded="shownPanel === 'results'" aria-controls="deck-panel" @click="openPanel('results')">
        <span><strong>{{ t.tabs.results }}</strong>
          <small v-if="!lastFinishes">{{ t.none }}</small>
          <small v-else>{{ t.finishRate }}<template v-if="lastFinishes.flights"> · {{ lastFinishes.flights.finished }} / {{ lastFinishes.flights.trials }}</template></small></span>
        <span v-if="lastFinishes" class="rate"><b>{{ percent(lastFinishes.rate) }}</b>
          <svg v-if="finishes.length > 1" viewBox="0 0 60 24" aria-hidden="true"><path d="M0 22H60" /><polyline :points="spark" /></svg></span>
      </button>
      <template #after><AccountInvite v-if="shownPanel !== 'results' && session.phase === 'done'" place="dock" :lang /></template>
      <template #pace><PaceControl v-if="paceInDock" compact :lang :pace="session.pace" @change="session.setPace" /></template>
    </RunControls>
  </div>
</template>

<style scoped>
.flightdeck {
  display: grid;
  /* The cave's least height is in pixels. With Larger text it would otherwise push the main button below a laptop's screen. */
  grid-template: 'cave panel' minmax(256px, 1fr) 'strip panel' auto 'notice notice' auto 'dock dock' auto / minmax(0, 1fr) auto;
  height: calc(100dvh - var(--mast)); min-height: 30rem;
}
.cave { grid-area: cave; container: flight / inline-size; min-width: 0; min-height: 0; background: #071027; }
.scene { position: relative; isolation: isolate; width: 100%; height: 100%; overflow: hidden; }
/* The stage is at least 270 px high unless told otherwise. A shorter cave would cut off the floor. */
.scene > :deep(.dd-stage) { width: 100%; height: 100%; min-height: 0; }
.preview {
  position: absolute; inset: 1rem auto auto 1rem; display: flex; align-items: center; gap: .5em; padding: .4em .8em;
  border-radius: .5em; background: #051329e6; color: #effbff; font-weight: 800; font-size: .84rem;
}
.preview svg { color: var(--cyan); }
.dark-view {
  display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; gap: .7rem; padding: 1.25rem;
  text-align: center; background: radial-gradient(ellipse at 50% 30%, #193555, #081630);
}
.dark-view > svg { font-size: 2rem; color: var(--cyan); }
.dark-view strong { font: italic 900 1.45rem var(--display); }
.dark-view p { margin: 0; font-size: .9rem; color: var(--muted); max-width: 50ch; }

.strip { grid-area: strip; container: flight / inline-size; min-width: 0; background: var(--void); color: var(--muted); font-size: .84rem; }
.row { display: flex; align-items: center; gap: .5rem 1.1rem; padding: .45rem 1.25rem; }
/* When the timeline takes the first row, Tab starts there too. Only Chromium browsers know this property so far. */
.controls { reading-flow: flex-visual; }
.facts { flex-wrap: wrap; padding-top: 0; padding-bottom: .55rem; gap: .2rem 1.6rem; }
.facts b { color: white; }
.legend > span { display: flex; flex-wrap: wrap; align-items: center; gap: 0 .55rem; font-weight: 800; }
.early, .hint { color: var(--amber); } .latest { color: var(--cyan); }
:deep(.pilot-line) { display: inline-block; flex: none; width: 1.7rem; border-top: 3px solid currentColor; }
:deep(.early .pilot-line) { border-top-style: dashed; }
.strip button, .strip select {
  display: inline-flex; align-items: center; justify-content: center; gap: .45rem; min-height: 2.5rem; padding: .4rem .75rem;
  color: var(--muted); background: none; border: 1px solid var(--edge); border-radius: .45rem; font-size: .84rem; font-weight: 800;
}
.strip select { background: var(--void); }
.strip button:hover:not(:disabled) { color: white; background: #1a2f51; }
.strip button[aria-pressed=true] { color: var(--cyan); background: #15304f; border-color: #3d7a99; }
.strip button:disabled { opacity: .55; }
.switcher { display: flex; flex: none; }
.switcher button { border-radius: 0; }
.switcher button:first-child { border-radius: .45rem 0 0 .45rem; border-right: 0; }
.switcher button:last-child { border-radius: 0 .45rem .45rem 0; }
.switcher .available { color: var(--amber); }
.timeline { flex: 1; display: flex; align-items: center; gap: .75rem; min-width: 0; }
.timeline:empty { display: none; }
.timeline > button { flex: none; width: 2.5rem; padding: 0; color: var(--cyan); font-size: 1rem; }
.scrub { position: relative; flex: 1; min-width: 4rem; }
.scrub input { display: block; appearance: none; width: 100%; height: 2.5rem; margin: 0; background: none; cursor: pointer; }
.scrub input::-webkit-slider-runnable-track { height: .4rem; border-radius: 1rem; background: linear-gradient(90deg, var(--cyan) var(--at), #2a3e62 var(--at)); }
.scrub input::-moz-range-track { height: .4rem; border-radius: 1rem; background: linear-gradient(90deg, var(--cyan) var(--at), #2a3e62 var(--at)); }
.scrub input::-webkit-slider-thumb { appearance: none; width: 1.1rem; height: 1.1rem; margin-top: -.35rem; border-radius: 50%; background: white; border: 3px solid var(--cyan); }
.scrub input::-moz-range-thumb { width: .8rem; height: .8rem; border-radius: 50%; background: white; border: 3px solid var(--cyan); }
.marks { position: absolute; inset: 0 .55rem auto; height: 0; pointer-events: none; }
.marks i { position: absolute; top: .22rem; width: .5rem; height: .5rem; margin-left: -.25rem; background: var(--cyan); transform: rotate(45deg); }
.marks .impact { background: var(--rose); border-radius: 50%; }
.marks .loss { background: none; border: 2px solid var(--rose); }
.marks .finish { background: var(--gold); border-radius: 1px; transform: none; }
.clock { font-variant-numeric: tabular-nums; white-space: nowrap; color: white; }
.tools { display: flex; align-items: center; gap: .5rem; flex: none; margin-left: auto; }
.tools :deep(.sound button) { min-height: 2.5rem; min-width: 2.5rem; background: none; border-color: var(--edge); }

.panel {
  grid-area: panel; display: grid; grid-template-rows: auto minmax(0, 1fr); width: clamp(23rem, 31vw, 27rem); min-height: 0;
  background: var(--deck); container: panel / inline-size;
}
.panel-head { display: flex; align-items: stretch; padding: .55rem .6rem 0 1.25rem; border-bottom: 1px solid var(--edge); }
.tabs { display: flex; flex: 1; gap: .25rem; min-width: 0; }
.tabs button {
  position: relative; min-height: 2.9rem; padding: .3rem .85rem; border: 0; background: none; color: var(--muted); font: italic 900 1.05rem var(--display); isolation: isolate;
}
.tabs button::before { content: ''; position: absolute; z-index: -1; inset: 0 .1rem -1px; transform: skewX(-12deg); border-radius: .35rem .35rem 0 0; }
.tabs button:hover { color: white; }
.tabs [aria-selected=true] { color: white; }
.tabs [aria-selected=true]::before { background: #1a3259; border-bottom: 3px solid var(--cyan); }
.tabs em { margin-left: .5rem; color: var(--cyan); font: 800 .78rem var(--body); }
.close { width: 2.75rem; border: 0; background: none; color: var(--muted); }
.close:hover { color: white; }
.panel-body { overflow: auto; overscroll-behavior: contain; padding: 1.25rem; scrollbar-color: #3a5480 transparent; }
.locked { margin: 0 0 1rem; color: var(--amber); font-size: .84rem; }
.guide { margin-top: 1.5rem; color: var(--muted); font-size: .84rem; }
.guide summary { color: var(--cyan); font-weight: 800; padding-block: .4rem; }
.guide p { margin: .4rem 0 .6rem; }
.pace-row { margin-top: 1.5rem; }
.apply-look { min-height: 2.75rem; }
.panel :deep(.results) { padding: 0; border: 0; background: none; }
/* Side by side on every phone, and one above the other once larger text no longer fits. */
.panel :deep(.results .columns) { grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.4rem), 1fr)); gap: 1.1rem; }
.panel :deep(.performance) { grid-template-columns: minmax(0, 1fr); border-color: var(--edge); }

.opener {
  position: relative; flex: 1 1 auto; display: flex; align-items: center; gap: .7rem; min-width: 0; padding: .7rem 1.25rem; border: 0; background: none; text-align: left; color: white;
}
.opener::after { content: ''; position: absolute; inset: 0 auto 0 -.55rem; width: 1px; background: var(--edge); transform: skewX(-14deg); }
.opener:first-child::after { display: none; }
.opener:hover { background: #12264a; }
.opener[aria-expanded=true] { background: #15304f; box-shadow: inset 0 3px var(--cyan); }
.opener > span { display: grid; min-width: 0; }
.opener strong { font: italic 900 1.08rem/1.25 var(--display); }
.opener small { color: var(--muted); font-size: .78rem; line-height: 1.4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rate { justify-items: end; } .rate b { color: var(--cyan); font: italic 900 1.35rem/1.1 var(--display); }
.opener .warn { color: var(--amber); }
.opener .rate svg { width: 4rem; height: 1.5rem; }
.opener path { stroke: var(--edge); } .opener polyline { fill: none; stroke: var(--cyan); stroke-width: 2; stroke-linejoin: round; }
.badge { --portrait: 3.9rem; padding-left: 1rem; }
.badge strong { color: var(--amber); max-width: 9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* Beside an open panel the timeline keeps its length and the toggles keep only their icons. */
@container flight (max-width: 62rem) {
  .tools .toggle, .tools :deep(.speaker) { font-size: 0; gap: 0; min-width: 2.5rem; padding-inline: .6rem; }
  .tools .toggle svg, .tools :deep(.speaker svg) { font-size: 1.05rem; }
}

@media (max-width: 68rem) { .opener small { display: none; } }
/* The cave gets the height that the strip leaves. Keep two lines from the start of a level, so no
   recording can resize the cave or move the playback buttons. LatestReplay keeps room for its button. */
@media (min-width: 60.01rem) and (min-height: 33.01rem) {
  .facts {
    display: grid; grid-template: repeat(2, minmax(1.05rem, auto)) / minmax(0, 1fr) auto; gap: 0 1.1rem;
    padding-bottom: .45rem; line-height: 1.25;
  }
  .newest { grid-area: 1 / 2 / span 2; }
  .waiting { grid-area: 1 / 1 / span 2; }
  .deferred { grid-column: 1 / -1; }
}
/* A short window has its buttons beside the cave instead of a panel, and the same controls to fit in the strip. */
@media (min-width: 60.01rem) {
  /* The note about a single pilot takes a line under the controls instead of covering the timeline. */
  .controls:has(small) { flex-wrap: wrap; column-gap: .5rem; }
  .controls:has(small) .tools, .controls:has(small) :deep(.visible-bots) { display: contents; }
  .controls:has(small) :deep(label) { margin-left: auto; }
  .controls:has(small) :deep(small) { order: 1; flex: 1 1 100%; max-width: none; text-align: right; }
  /* Beside an open panel in a small window, the timeline takes its own row. It is there before the first flight too. */
  @container flight (max-width: 53rem) {
    .controls { flex-wrap: wrap; }
    .timeline { order: -1; flex: 1 1 100%; min-height: 2.5rem; }
    .timeline:empty { display: flex; }
  }
  /* Larger text needs these to stay on two rows. */
  @container flight (max-width: 36rem) {
    .controls { column-gap: .4rem; }
    .switcher button { padding-inline: .35rem; }
    .tools, .tools :deep(.visible-bots) { gap: .3rem; }
    .tools :deep(input[type=number]) { width: 2.9rem; }
  }
  /* The line below also says how many pilots there are. Moving a button to the first row instead would make Tab jump back up to it. */
  @container flight (max-width: 28rem) {
    .controls, .controls:has(small) { column-gap: .3rem; }
    .tools :deep(.visible-bots > span) { display: none; }
  }
}
/* A finger needs a taller replay button, so the two lines leave room for it from the start. */
@media (min-width: 60.01rem) and (min-height: 33.01rem) and (any-pointer: coarse) { .facts { grid-template-rows: repeat(2, minmax(1.375rem, auto)); } }
/* Phones, and any window too short for a dock: one page, with the panel's tabs under the cave. */
@media (max-width: 60rem), (max-height: 33rem) {
  .flightdeck { height: auto; min-height: calc(100dvh - var(--mast)); }
  .panel { width: auto; display: block !important; }
  .panel-head { position: sticky; top: 0; z-index: 4; padding: .4rem 1rem 0; background: var(--deck); }
  .tabs button { flex: 1; padding-inline: .3rem; }
  .panel-body { overflow: visible; padding: 1.1rem 1rem 1.5rem; }
  /* Keyboard focus stops clear of the fixed tabs. style.css does the same for the dock. */
  .panel-body :deep(:is(a, button, input, select, summary)) { scroll-margin-top: 4.5rem; }
  .row { padding-inline: 1rem; }
  .facts { gap: .15rem 1rem; }
}
@media (max-width: 60rem) {
  .controls { flex-wrap: wrap; }
  .timeline { order: -1; flex: 1 1 100%; }
  .tools { flex: 1; justify-content: space-between; }
}
/* Held upright, the action stays under the thumb. Warnings come right after the cave, where the fixed dock never covers them. */
@media (max-width: 60rem) and (min-height: 33.01rem), (max-width: 33.99rem) {
  .flightdeck { grid-template: 'cave' clamp(17rem, 68vw, 46dvh) 'notice' auto 'strip' auto 'panel' 1fr 'dock' auto / minmax(0, 1fr); }
}
/* The dock takes half of a very short screen, so the warning goes first and the cave ends above the buttons.
   The cave's least height is in pixels: Larger text must not push the camera buttons under the dock. */
@media (max-width: 33.99rem) and (max-height: 40rem) {
  .flightdeck { grid-template: 'notice' auto 'cave' clamp(216px, 68vw, 17rem) 'strip' auto 'panel' 1fr 'dock' auto / minmax(0, 1fr); }
}
/* Larger text makes the warning and the dock taller, so taller phones need the same order. */
@media (max-width: 33.99rem) and (max-height: 52rem) {
  :root[data-large] .flightdeck { grid-template: 'notice' auto 'cave' clamp(216px, 68vw, 17rem) 'strip' auto 'panel' 1fr 'dock' auto / minmax(0, 1fr); }
}
/* Held sideways, the cave and its timeline fill the screen beside the warning and the buttons. The rest scrolls. */
@media (min-width: 34rem) and (max-height: 33rem) {
  .flightdeck {
    --timeline: 52px;
    grid-template: 'cave run' calc(100dvh - var(--mast) - var(--timeline)) 'strip run' auto 'panel run' 1fr / minmax(0, 1fr) clamp(15rem, 32vw, 18rem);
  }
  /* The timeline keeps this height with Larger text, so the cave stays tall enough to keep Pip above the mini-map. */
  .controls { padding-block: 4px; }
  .timeline { min-height: min(2.5rem, 44px); }
  .timeline :is(button, select, input) { min-height: 0; height: min(2.5rem, 44px); }
}
/* Too narrow for the mini-map and three full buttons side by side. */
@container flight (max-width: 279px) {
  .scene :deep(.camera) { gap: 3px; }
  .scene :deep(.camera button) { min-width: 40px; }
}
@media (max-width: 30rem) {
  .timeline { gap: .5rem; }
  .timeline select { padding-inline: .4rem; }
  .controls { gap: .5rem .4rem; }
  .switcher button { padding-inline: .35rem; }
  .tools { gap: .3rem; }
  .controls:has(.visible-bots) .tools { display: contents; }
  .controls:has(.visible-bots) :deep(.sound) { margin-left: auto; }
  .controls :deep(.visible-bots) { order: 1; flex: 1 1 100%; justify-content: flex-start; }
  .strip .toggle, .strip :deep(.sound button) { min-width: 2.5rem; padding-inline: .4rem; }
  .controls { column-gap: .3rem; }
}
/* Beside the buttons on a small phone, the timeline gives way before Play or the speed menu. Its end stands for the length. */
@container flight (max-width: 18rem) { .total { display: none; } }
@container flight (max-width: 20rem) {
  .controls { padding-inline: .6rem; }
  .timeline { gap: .4rem; }
  .timeline select { padding-inline: .3rem; }
  .scrub { min-width: 1.5rem; }
}
</style>
