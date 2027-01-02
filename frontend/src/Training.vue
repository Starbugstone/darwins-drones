<script setup lang="ts">
import { ringRange, longRange, sensorGradient } from './sensors'
import RoomBuilder from './setup/RoomBuilder.vue'
import type { Blueprint } from './setup/roomBuilder'
import TrainingMemories from './setup/TrainingMemories.vue'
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
import { replayLabels, stillFlying } from './replayLabels'
import { useFlightSound } from './sound'
import { bodyOf } from './bot-ui/chassis'
import { gateClock } from './stage/flightTimeline'
import { watchFlightAudio } from './stage/flightAudio'
import type { StageRenderer } from './stage/stage'
import Setup from './components/Setup.vue'
import GroupControls from './components/GroupControls.vue'
import Stage from './components/Stage.vue'
import FlightPortrait from './components/FlightPortrait.vue'
import ReplayTimeline from './components/ReplayTimeline.vue'
import SoundNote from './components/SoundNote.vue'
import SaveNotice from './components/SaveNotice.vue'
import ChoiceSheet from './components/ChoiceSheet.vue'
import Sheet from './components/Sheet.vue'
import FlightOptions from './components/FlightOptions.vue'
import CardSlots from './cards/CardSlots.vue'
import GenerationMix from './components/GenerationMix.vue'
import ChampionTest from './components/ChampionTest.vue'
import FirstTraining from './components/FirstTraining.vue'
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
import { courseOf, routeLength } from './setup/course'
import CardPage from './cards/CardPage.vue'
import CardShapes from './cards/CardShapes.vue'
import { cardName, cardsOf, ownRewards, placed, scoringHint } from './cards/plan'
import { words as cardWords } from './cards/words'
import { places, type Place } from './setup/places'
import { panels, usePanel, type Panel } from './shell/panel'
import { idleEscape } from './shell/escape'
import { naming } from './shell/freshStart'
import { lifetimeWords } from './shell/lifetime'
import { useCompact, useMedia, useMoreBelow } from './shell/media'
import { useReplay } from './shell/replay'
import { useSheet } from './shell/sheet'
import { replayTags, sectionCount } from './stage/replay'
import { copy } from './activity/copy'
import AccountInvite from './shell/AccountInvite.vue'
import { useGuestView } from './shell/guestView'
import { saveLabel } from './shell/saveLabel'

const props = withDefaults(defineProps<Preferences & { use2d?: boolean; health?: boolean; autoSwitch?: boolean; displayOpen?: boolean }>(), { health: true, autoSwitch: false })
const emit = defineEmits<{ renderer: [mode?: StageRenderer] }>()
const session = useSession()
const { config, visible } = storeToRefs(session)
const guide = ref<InstanceType<typeof FirstTraining>>()
async function replayGuide() {
  if (compact.value) await clear()
  else await hide()
  await guide.value?.replay()
}
const controls = ref<InstanceType<typeof RunControls>>()
const setup = ref<InstanceType<typeof Setup>>()
const building = ref<Blueprint>()
function applyRooms(route: Blueprint, waypoints: boolean) {
  setup.value?.applyRooms(route, waypoints)
  building.value = undefined
}
watch(() => session.draftKey, () => { building.value = undefined })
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

const savedLook = ref(session.accountSlot ? null : profile.read().look)
const { look, flightLook, matchesWorkshop, applyWorkshop } = useTrainingLook(session, savedLook, useAccess())
const portraitAlt = computed(() => portraitLabel(look.value, props.lang))
const showRays = ref(false)
const showTrail = ref(true)
const open = ref(true)
const onScreen = ref(false)
// One layout for this page and the top bar. Her cards cover the cave, and Pip needs the device's 3D for herself there.
const compact = useCompact()
const { panel, page, about, open: covered, over, clear, clearFor, show, hide } = usePanel(compact)
function refreshVisibility() { onScreen.value = open.value && !page.value && !document.hidden }
watch(page, refreshVisibility)
document.addEventListener('visibilitychange', refreshVisibility)
refreshVisibility()
onBeforeUnmount(() => document.removeEventListener('visibilitychange', refreshVisibility))
onActivated(() => {
  open.value = true
  savedLook.value = session.accountSlot ? null : profile.read().look
  refreshVisibility()
})
onDeactivated(() => {
  building.value = undefined
  open.value = false
  refreshVisibility()
})

// Phones, upright tablets and short windows get one calm screen. It starts beside Pip, and the details open over it.
const more = useMoreBelow()
const {
  comparing, comparison, sample, pending, latest, timeMs, secondaryTimeMs, duration, playing, speed, fps, toggle, seek, frozen, held,
  replayGeneration, earlierReplay, activitySnapshot, pendingReplayGeneration, loadLatestComparison, camera, timeline, endingAge, focus, watchLeader, nextPilot, changingPilot,
} = usePlayback(session, visible, toRef(props, 'reduced'), onScreen, compact.value, toRef(props, 'autoSwitch'))
const { focused: groupFlight, number: pilot, pinned, transition, highlight, rank, switched, canWatchLeader, canSwitch } = focus
const timelinePlaying = computed(() => playing.value || (changingPilot.value && !held.value))
const showStage = computed(() => !!comparison.value || (visible.value > 0 && (!!sample.value || session.active || !session.plan)))
const canChooseBody = computed(() => session.available && !session.bodyLocked && !comparison.value && !sample.value)
useReplay().link({
  snapshot: activitySnapshot, timeMs: computed(() => comparison.value ? timeMs.value : 0), earlierReplay, generation: replayGeneration,
})

// Keep reactions on the displayed group or the pinned champion. Draft
// edits and later worker messages belong to different flights.
const leadTime = computed(() => Math.min(timeMs.value, timeline.value?.end ?? 0))
const gateTimer = computed(() => gateClock(comparison.value?.latest.tape ?? groupFlight.value ?? undefined, leadTime.value))
const lead = computed(() => timeline.value?.at(leadTime.value, camera.value.effects && !props.reduced, endingAge.value))
const sound = useFlightSound(() => bodyOf(flightLook.value.chassis))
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
    props.displayOpen || held.value || !lead.value) return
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
// Where the full names don't fit, the results carry the names that the cave shows beside the two pilots.
const tags = computed(() => replayTags({
  inherited: session.origin > 0, earlierReplay: earlierReplay.value, replayGeneration: replayGeneration.value,
}, copy[props.lang]))
// The panel stands beside the cave on a large screen and opens as a sheet over it on a small one.
// Nothing can train until the player picks a bot or the saves can be read.
const guest = useGuestView()
const choosing = computed(() => guest.status === 'choose' || guest.status === 'blocked')
const unopened = computed(() => choosing.value && !session.memory.selected)
const collapsed = ref(false)
const tuning = ref(false)
async function chooseCourse() {
  tuning.value = true
  await nextTick()
  panelRoot.value?.querySelector<HTMLButtonElement>('.tuning')?.focus()
}
const shownPanel = computed<Panel | undefined>(() => {
  const explicit = panels.find(name => name === panel.value)
  if (compact.value) return explicit
  if (choosing.value) return explicit ?? 'bot'
  if (collapsed.value && !explicit) return
  return explicit ?? (session.active || session.snapshot ? 'results' : 'plan')
})
watch(panel, name => {
  if (name) collapsed.value = false
}, { immediate: true })
watch(() => session.active, active => {
  if (active && !compact.value && panel.value === 'plan') void show('results')
})
watch(() => session.phase, phase => {
  if (phase === 'done' && !compact.value && !tuning.value && !held.value && !comparing.value && session.snapshot?.comparison) comparing.value = true
})
// Once a bot is chosen or read, the panel that asked for it closes. Continue on the main button.
watch(() => guest.status, async (status, before) => {
  if (status !== 'occupied' || (before !== 'choose' && (before !== 'blocked' || panel.value))) return
  // The sheet asked for the choice. Its answer is on the main button.
  if (before === 'choose' && compact.value && panel.value === 'bot') await hide()
  await nextTick()
  controls.value?.focus()
})
// The news and the way on are on the calm screen.
clearFor(() => session.phase === 'failed')
const simple = computed(() => compact.value)
// In a short landscape column the extra row would push the controls below the cave.
const shortColumn = useMedia('(min-width: 34rem) and (max-height: 26rem)')
const mix = computed(() => session.active && !session.snapshot?.exam ? {
  population: measuredPopulation.value, parents: session.origin > 0 || !!session.snapshot?.generation, cards: effects.value,
} : undefined)
const tested = computed(() => {
  const pair = activitySnapshot.value?.comparison
  return session.phase === 'done' && !!pair?.earlyStats.trials && pair.earlyStats.trials === pair.latestStats.trials
})
const panelRoot = ref<HTMLElement>()
const panelBody = ref<HTMLElement>()
const botPanel = ref<InstanceType<typeof BotMemory>>()
const panelTitle = ref<HTMLElement>()
const { guard, settled } = useSheet(() => compact.value && !!shownPanel.value, panelTitle, () => shownPanel.value === 'bot' ? 'open-menu' : 'open-' + shownPanel.value)
watch(shownPanel, () => panelBody.value?.scrollTo(0, 0), { flush: 'post' })
// Before a level, a small screen asks two questions and keeps the full plan behind them. A running plan can only be read, and
// without a bot that can fly there is nothing to ask. Back, a link or another tab can still lead here then.
const canAsk = computed(() => !session.active && !choosing.value && !session.incompatibleSave)
const asking = computed(() => panel.value === 'choose' && canAsk.value)
watch(() => panel.value === 'choose' && !canAsk.value, async stale => {
  if (!stale) return
  await clear()
  await nextTick()
  // The choice goes while the buttons under it still take no focus. By now they do, and Try again is the way on.
  if (document.activeElement === document.body) controls.value?.focus()
})
// Closing the full plan or her cards leads back to the sheet under it, onto the button that opened it.
watch(panel, async (now, before) => {
  const id = now === 'choose' ? before === 'plan' ? 'open-full-plan' : before === 'cards' ? 'open-cards' : '' : now === 'plan' && before === 'cards' ? 'plan-cards' : now === 'cards' && before === 'plan' ? 'cards-plan' : ''
  if (!id) return
  await nextTick()
  document.getElementById(id)?.focus({ preventScroll: true })
})
/** What the last training changed can only be measured once it has ended, with a bot that was saved. */
const canCompare = computed(() => !session.active && !choosing.value && !session.incompatibleSave && !!session.memory.selected)
/** A level that was stopped before its first save left nothing to compare. The save is still the one of the level before. */
const compared = computed(() => canCompare.value && session.memory.selected!.total > 1 && session.memory.selected!.seed === session.seed)
watch(() => page.value === 'cards' ? !canAsk.value : page.value === 'changed' && !canCompare.value, stale => { if (stale) void clear() }, { immediate: true })
const openCards = () => over.value === 'cards' ? hide() : show('cards')
/** The full plan at the rewards. The cards can lie over it already. */
async function openRewards() {
  if (panel.value === 'about' || page.value && about.value) await hide()
  if (over.value === 'plan' || !compact.value) await hide()
  tuning.value = true
  if (panel.value !== 'plan') await show('plan')
  await nextTick()
  setup.value?.showRewards()
}
async function fullPlan() {
  if (compact.value) return show('plan')
  if (asking.value) await hide()
  if (panel.value !== 'plan') await openPanel('plan')
}
async function openPanel(next: Panel) {
  if (compact.value) return show(next === 'plan' && canAsk.value ? 'choose' : next)
  if (panel.value === next) return closePanel()
  await show(next)
  await nextTick()
  panelRoot.value?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus()
}
// The panel has the details and the retry.
async function openBot() {
  if (page.value && !compact.value) await clear()
  await show('bot')
  await nextTick()
  botPanel.value?.showStatus()
}
// The place is free again, or the new bot's name isn't valid. Open the Bot panel on the name.
async function nameBot() {
  if (page.value && !compact.value) await clear()
  await show('bot')
  await nextTick()
  botPanel.value?.nameBot()
  naming.value = false
}
// The Brain page can erase the bot too. Training may open for the first time after that.
watch(() => naming.value && open.value, asked => { if (asked) void nameBot() }, { immediate: true })
async function closePanel() {
  if (compact.value) return hide()
  const closed = shownPanel.value
  collapsed.value = true
  await hide()
  await nextTick()
  document.getElementById(shownPanel.value ? 'tab-' + shownPanel.value : 'open-' + closed)?.focus()
}
async function moveTab(step: number) {
  const next = panels[(panels.indexOf(shownPanel.value!) + step + panels.length) % panels.length]!
  await show(next)
  await nextTick()
  panelRoot.value?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus()
}
// The save is checked first. Until the level runs, the sheet keeps a second tap away from the buttons under it.
async function train() {
  await controls.value?.start()
  if (!session.active) return
  await clear()
  await nextTick()
  controls.value?.focus()
}
async function fix(kind: 'setup' | 'rewards') {
  if (kind === 'rewards') {
    if (page.value !== 'cards') await openCards()
    document.querySelector<HTMLElement>('[data-slot="0"] button')?.focus()
    return
  }
  if (page.value && !compact.value) await clear()
  tuning.value = true
  await show('plan')
  await nextTick()
  setup.value?.focusPendingSetup()
}
const finishes = computed(() => completedScores(session.history, session.snapshot).map(({ summary, flights }) => ({ rate: summary.completion, flights })))
const lastFinishes = computed(() => finishes.value.at(-1))
const spark = computed(() => finishes.value.map(({ rate }, i, all) =>
  (all.length > 1 ? 60 * i / (all.length - 1) : 30) + ',' + (22 - 20 * rate)).join(' '))
const percent = computed(() => share(props.lang, 0))
// A small screen has no room for these beside the slider, so the flight options say them.
const displayed = computed(() => comparison.value?.latest.tape ?? sample.value)
const sections = computed(() => sectionCount(displayed.value))
const roomGates = computed(() => displayed.value ? 'level' in displayed.value : planned.value.route?.version === 5)
const planned = computed(() => session.active && session.plan ? session.plan : config.value)
const planText = computed(() => {
  const words = labels[props.lang], plan = planned.value, course = courseOf(plan), own = ownRewards(plan).length
  const names = placed(cardsOf(plan)).map(one => cardName(one, props.lang))
  const count = session.memorySlots.filter(Boolean).length
  const memories = count && (props.lang === 'fr' ? count + (count === 1 ? ' souvenir' : ' souvenirs') : count + (count === 1 ? ' memory' : ' memories'))
  const rules = [names.join(', ') || !own && cardWords[props.lang].normal, own && cardWords[props.lang].byHand(own), memories].filter(Boolean).join(' · ')
  return {
    place: words.styles[course].name,
    course: words.styles[course].name + (plan.route ? ' · ' + routeLength(plan.route) + ' ' + (plan.route.version === 5 ? words.plan.rooms : words.plan).screens : ''),
    picture: places[course as Place] as string | undefined,
    rules: rules + ' · ' + plan.population + ' × ' + plan.generations,
  }
})
const effects = computed(() => placed(cardsOf(planned.value)).map(one => scoringHint(one, props.lang)).join(' · '))
const saved = computed(() => saveLabel(session, guest.status, props.lang))
const outcome = (run: Run) => {
  const w = t.value.outcome
  return run.finished ? w.finished + ' ' + clock.value.format(run.ms / 1000) + ' s' : (run.hp <= 0 ? w.lost : w.unfinished) + ' ' + percent.value(run.progress) // Only a finish reaches 1, so only a finish reads 100%.
}
const compareButton = ref<HTMLButtonElement>()
const stripRoot = ref<HTMLElement>()
async function openComparison() {
  comparing.value = true
  await nextTick()
  // The button that led here is gone. On a small screen the focus moves to Play, never to Next level, which replaces the pilots.
  ;(compareButton.value ?? stripRoot.value?.querySelector<HTMLElement>('.timeline button'))?.focus({ preventScroll: true })
}
const t = computed(() => props.lang === 'fr' ? {
  fullPlan: 'Plan complet', back: 'Retour', options: 'Options du vol', change: 'Modifier', brain: 'Cerveau', level: 'Ce niveau',
  time: 'Temps', generations: 'Générations terminées', evaluated: 'Pilotes évalués', seed: 'Graine', training: 'entraînement',
  unscored: 'Ce vol traverse une grotte inédite et ne rapporte aucun point.',
  cave: 'Grotte', strip: 'Vol enregistré', panel: 'Panneaux', closePanel: 'Fermer le panneau',
  tabs: { plan: 'Plan', results: 'Résultats', bot: 'Bot' }, fresh: 'Nouveau bot', pick: 'Choisir un bot', unread: 'Bot non ouvert', none: 'Pas encore de résultat',
  finishRate: 'Arrivées', locked: 'Plan en cours. Vous pourrez le modifier après l’arrêt.',
  outcome: { finished: 'Arrivé en', lost: 'À court de PV,', unfinished: 'Inachevé,' },
  group: 'Groupe', compare: 'Comparer', preview: 'Aperçu', test: 'Grotte inédite', generation: 'Gén.',
  chooseBody: 'Choisir le châssis', bodyLock: 'Fixé dès l’entraînement',
  show: 'visibles sur', hidden: 'hors écran', awaiting: 'En attente d’un vol enregistré',
  waitingGroup: 'Les groupes de plusieurs pilotes apparaissent en fin de génération.',
  off: 'Affichage du groupe désactivé', explain: 'Tous les pilotes participent, même hors écran. Augmentez le nombre de pilotes visibles pour suivre un groupe.',
  noSample: 'Aucun vol de groupe enregistré. Choisissez des pilotes visibles pour le prochain essai.',
  compareHint: 'La comparaison reste accessible dès que deux vols sont disponibles.',
  deferred: 'Sans affichage en direct, la prochaine comparaison peut attendre la fin du niveau.',
  apply: 'Utiliser le style de l’atelier', applied: 'Style de l’atelier appliqué',
  sample: 'Vol enregistré', trails: 'Tracés', rays: 'Capteurs', range: `Du bleu au rouge à l’approche des parois (${ringRange} unités courts, ${longRange} longs). Losange rose · déplacement. Carré vert · centre de la prochaine porte.`,
  views: 'Vue du vol',
  how: 'Comment les pilotes apprennent', learn: 'Voir comment Pip apprend, pas à pas',
  gates: roomGates.value
    ? 'Le centre du bot doit franchir les points de contrôle lumineux dans l’ordre, dans le sens des flèches, puis l’arrivée.'
    : 'Le centre du bot doit franchir les points de contrôle lumineux dans l’ordre, puis l’arrivée, toujours de gauche à droite.',
  reactions: 'Le portrait montre le pilote que vous suivez. Les signes + et − indiquent si l’événement rapporte ou coûte des points selon les réglages de ce vol. En comparaison, le portrait suit le champion en trait plein, sans attribution de points.',
  guide: 'Chaque génération explore trois nouvelles grottes. Les meilleurs pilotes et leurs variantes rejoignent la génération suivante. Tous participent, même hors écran. À la fin du niveau, les 16 meilleurs pilotes passent un examen final dans 16 nouvelles grottes, et le meilleur devient le champion. Les autres vols de test ne comptent pas dans la sélection.',
} : {
  fullPlan: 'Full plan', back: 'Back', options: 'Flight options', change: 'Change', brain: 'Brain', level: 'This level',
  time: 'Time', generations: 'Generations complete', evaluated: 'Pilots evaluated', seed: 'Seed', training: 'training',
  unscored: 'This flight crosses an unseen cave and earns no points.',
  cave: 'Cave', strip: 'Recorded flight', panel: 'Panels', closePanel: 'Close panel',
  tabs: { plan: 'Plan', results: 'Results', bot: 'Bot' }, fresh: 'New bot', pick: 'Choose a bot', unread: 'Bot not opened', none: 'No results yet',
  finishRate: 'Finishes', locked: 'This plan is running. You can edit it after you stop.',
  outcome: { finished: 'Finished in', lost: 'Out of HP,', unfinished: 'Unfinished,' },
  group: 'Group', compare: 'Compare', preview: 'Preview', test: 'Unseen cave', generation: 'Gen',
  chooseBody: 'Choose body', bodyLock: 'Training locks this choice',
  show: 'shown of', hidden: 'off screen', awaiting: 'Waiting for a recorded flight',
  waitingGroup: 'Groups of two or more appear at the end of a generation.',
  off: 'Group graphics off', explain: 'All pilots participate, even off screen. Increase visible pilots to watch a group.',
  noSample: 'No group flight was recorded. Choose visible pilots for the next run.',
  compareHint: 'You can still compare pilots once their flights are ready.',
  deferred: 'With live graphics off, the next comparison may wait until the level ends.',
  apply: 'Use workshop look', applied: 'Workshop look applied',
  sample: 'Recorded flight', trails: 'Trails', rays: 'Sensors', range: `Cool to red as walls get closer (${ringRange} units short, ${longRange} long). Pink diamond · travel. Green square · next gate centre.`,
  views: 'Flight view',
  how: 'How pilots learn', learn: 'See how Pip learns, step by step',
  gates: roomGates.value
    ? 'The centre of the bot must cross each glowing band in the direction of its arrow, passing all checkpoints in order before the finish.'
    : 'The centre of the bot must cross each glowing band from left to right, passing all checkpoints in order before the finish.',
  reactions: 'The portrait shows the pilot you’re watching. A + or − shows whether the event earns or costs points under that flight’s reward settings. In Compare, the portrait follows the champion with the solid line. Test flights earn no points.',
  guide: 'Every generation tries three fresh caves. Top pilots and their variants join the next generation. All pilots take part, even off screen. At the end of the level, the 16 best pilots take a final exam in 16 new caves, and the best of them becomes the champion. Other test flights never affect selection.',
})
</script>

<template>
  <div class="flightdeck" :class="{ compact, simple, 'goes-on': compact && more }" :data-panel="shownPanel">
    <CardShapes />
    <RoomBuilder v-if="building && !session.active" :initial="building" :waypoints="config.waypoints" :limit="session.maxScreens" :earlier="session.earlier" :lang
      @apply="applyRooms" @close="building = undefined" />
    <section class="cave flight" :class="{ 'dark-view': !showStage }" :aria-label="t.cave" :inert="covered">
      <RouterLink v-if="canChooseBody && (compact ? session.phase !== 'ready' : shownPanel !== 'plan')" to="/workshop" class="first-body" data-testid="preview-body">
        <b>{{ t.chooseBody }} <span aria-hidden="true">→</span></b>
        <small>{{ t.bodyLock }}</small>
      </RouterLink>
      <div v-if="showStage" ref="scene" class="scene">
        <Stage v-if="onScreen" :key="use2d ? '2d' : 'auto'" :use2d :compact @renderer="emit('renderer', $event)"
          v-model:camera="camera" :comparison :sample="groupFlight" :transition :highlight="playing ? highlight : undefined" :visible="sample ? shown : visible"
          :time-ms :secondary-time-ms :lang :reduced :show-rays :show-trail :look="flightLook" :performance="lead" :inherited="session.origin > 0"
          :earlier-replay :replay-generation="replayGeneration" :pinned="!!pendingReplayGeneration" />
        <div v-if="lead && onScreen" class="flight-hud">
          <FlightPortrait :frame="lead" :clock="gateTimer" :pilot :lang :look="flightLook" :comparing :health>
            <span v-if="comparison" class="scene-label">{{ t.test }}</span>
            <span v-else-if="sample" class="scene-label">{{ t.sample }} · {{ t.generation }} {{ sample.generation }}</span>
          </FlightPortrait>
          <div v-if="groupFlight && !comparison" class="group-tools">
            <GroupControls v-if="pilot" :pilot :lang :rank :switched :can-watch-leader :can-switch :reduced
              v-model:pinned="pinned" :auto-switch @watch-leader="watchLeader" @next-pilot="nextPilot" />
            <button type="button" class="group-sensors" :aria-pressed="showRays" :aria-label="t.rays"
              :title="t.range" @click="showRays = !showRays">
              <Icon name="rays" />{{ t.rays }}
            </button>
          </div>
          <div v-if="showRays && !compact && (groupFlight || comparison)" class="sensor-key" :title="t.range">
            <span class="sensor-heat">{{ lang === 'fr' ? 'Loin' : 'Far' }}<i :style="{ background: sensorGradient }" aria-hidden="true" />{{ lang === 'fr' ? 'Proche' : 'Close' }}</span>
            <span class="sensor-travel">{{ lang === 'fr' ? 'Vol' : 'Travel' }}</span>
            <span class="sensor-gate">{{ lang === 'fr' ? 'Porte' : 'Gate' }}</span>
          </div>
          <div v-if="comparison" class="example">{{ lang === 'fr' ? 'Exemple hors test' : 'Example outside the test' }}</div>
        </div>
        <div v-else-if="!lead" class="scene-label preview"><Icon name="cave" />{{ t.preview }}<template v-if="!compact"> · {{ planText.course }}</template></div>
        <div v-if="!session.plan && !compact" class="challenge"><Icon name="lock" />{{ lang === 'fr' ? 'Défi mensuel · Fermé pour le moment' : 'Monthly challenge · Currently closed' }}</div>
      </div>
      <template v-else>
        <Icon v-if="!canChooseBody" name="hidden" />
        <strong>{{ visible ? t.noSample : t.off }}</strong>
        <p v-if="!visible">{{ t.explain }}</p>
        <span v-if="!visible && session.plan">0 {{ t.show }} {{ measuredPopulation }} · {{ measuredPopulation }} {{ t.hidden }}</span>
        <p v-if="!visible && (session.active || !session.plan)">{{ t.deferred }}</p>
        <p v-else-if="!session.snapshot?.comparison">{{ t.compareHint }}</p>
      </template>
    </section>

    <section v-if="compact" ref="stripRoot" class="strip" :aria-label="t.strip" :inert="covered">
      <div v-if="duration || session.active || session.plan || !visible" class="row controls">
        <ReplayTimeline v-if="duration" v-model:speed="speed" compact :time="timeMs" :duration :playing="timelinePlaying" :changing-pilot :frozen :lang :look="flightLook" :format="formatTime"
          :events="(comparison?.latest.tape ?? groupFlight)?.leadEvents" @toggle="toggle" @seek="seek">
          <button id="open-flight" type="button" class="options-button" :aria-label="t.options" :title="t.options" aria-haspopup="dialog" @click="show('flight')"><Icon name="settings" /></button>
        </ReplayTimeline>
        <div v-else class="timeline waits">
          <span class="waiting">{{ session.active ? session.plan?.route && visible > 1 ? t.waitingGroup : t.awaiting : '' }}</span>
          <button id="open-flight" type="button" class="options-button" :aria-label="t.options" :title="t.options" aria-haspopup="dialog" @click="show('flight')"><Icon name="settings" /></button>
        </div>
      </div>
      <SoundNote :lang />
      <div v-if="comparison" class="row facts legend">
        <span class="early"><span class="pilot-line" aria-hidden="true" /><span class="name">{{ champions.early }}</span><span class="tag" aria-hidden="true">{{ tags.early }}</span> <b>{{ outcome(comparison.early) }}</b><template v-if="stillFlying(lang, comparison)"><span class="visually-hidden">, </span><small>{{ stillFlying(lang, comparison) }}</small></template></span>
        <span class="latest"><span class="pilot-line" aria-hidden="true" /><span class="name">{{ champions.latest }}</span><span class="tag" aria-hidden="true">{{ tags.latest }}</span> <b>{{ outcome(comparison.latest) }}</b></span>
      </div>
    </section>
    <section v-else ref="stripRoot" class="strip" :aria-label="t.strip" :inert="covered">
      <div v-if="duration || session.active || session.plan" class="row controls">
        <div class="switcher" role="group" :aria-label="t.views">
          <button :aria-pressed="!comparing" @click="comparing = false">{{ t.group }}</button>
          <button ref="compareButton" :aria-pressed="comparing" :disabled="!session.snapshot?.comparison" data-testid="compare"
            :class="{ available: !comparing && session.snapshot?.comparison }" @click="comparing = true">{{ t.compare }}</button>
        </div>
        <ReplayTimeline v-if="duration" v-model:speed="speed" :look="flightLook" :time="timeMs" :duration :playing="timelinePlaying" :changing-pilot :frozen :lang :format="formatTime"
          :events="(comparison?.latest.tape ?? groupFlight)?.leadEvents" @toggle="toggle" @seek="seek" />
        <div v-else-if="session.active" class="timeline waits" />
        <div class="tools">
          <VisibleBots v-if="!comparing" :model-value="visible" :population="config.population"
            :lang @update:model-value="session.setVisible" />
          <template v-else>
            <button class="toggle" :title="t.trails" :aria-pressed="showTrail" @click="showTrail = !showTrail"><Icon name="trail" />{{ t.trails }}</button>
            <button class="toggle" :title="t.range" :aria-pressed="showRays" @click="showRays = !showRays"><Icon name="rays" />{{ t.rays }}</button>
          </template>
        </div>
      </div>
      <SoundNote :lang />
      <div v-if="comparison" class="row facts legend">
        <span class="early"><span class="pilot-line" aria-hidden="true" />{{ champions.early }} <b>{{ outcome(comparison.early) }}</b><template v-if="stillFlying(lang, comparison)"><span class="visually-hidden">, </span><small>{{ stillFlying(lang, comparison) }}</small></template></span>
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

    <div v-if="compact && shownPanel" class="sheet-shade" aria-hidden="true" @mousedown.prevent @click="settled($event) && hide()" />
    <div class="rail">
    <aside v-show="shownPanel" id="deck-panel" :inert="!!page || asking" ref="panelRoot" :class="compact ? 'sheet' : 'panel'" :role="compact ? 'dialog' : undefined" :tabindex="compact ? -1 : undefined"
      :aria-label="compact ? undefined : t.panel" :aria-labelledby="compact ? 'panel-title' : undefined" v-bind="guard" @keydown.esc="idleEscape($event) && closePanel()">
      <div v-if="compact" class="sheet-head">
        <button v-if="over" type="button" class="sheet-close" :aria-label="t.back" :title="t.back" @click="hide"><Icon name="back" /></button>
        <h2 id="panel-title" ref="panelTitle" tabindex="-1">{{ shownPanel === 'plan' && !session.active ? t.fullPlan : shownPanel && t.tabs[shownPanel] }}</h2>
        <button v-if="!over" type="button" class="sheet-close" :aria-label="t.closePanel" :title="t.closePanel" @click="hide"><Icon name="close" /></button>
      </div>
      <div v-else class="panel-head">
        <div class="tabs" role="tablist" :aria-label="t.panel" @keydown.right.prevent="moveTab(1)" @keydown.left.prevent="moveTab(-1)">
          <button v-for="name in panels" :id="'tab-' + name" :key="name" type="button" role="tab" :aria-selected="shownPanel === name"
            :aria-controls="'panel-' + name" :tabindex="shownPanel === name ? 0 : -1" @click="show(name)">
            <span>{{ name === 'results' && session.active ? lang === 'fr' ? 'En direct' : 'Live' : t.tabs[name] }}<em v-if="!simple && name === 'results' && lastFinishes">{{ percent(lastFinishes.rate) }}</em></span>
          </button>
        </div>
        <button v-if="panel || !choosing" type="button" class="close" :aria-label="t.closePanel" :title="t.closePanel" @click="closePanel"><Icon name="close" /></button>
      </div>
      <!-- The calm screen under the sheet can't tell anyone while it's covered. -->
      <SaveNotice v-if="compact && covered && shownPanel !== 'bot'" :lang data-testid="sheet-save-notice" @open-bot="openBot" />
      <div ref="panelBody" :class="compact ? 'sheet-body' : 'panel-body'">
        <!-- Hidden, never unmounted: these own drafts and start blockers. -->
        <div v-show="shownPanel === 'plan'" id="panel-plan" :role="compact ? undefined : 'tabpanel'" :aria-labelledby="compact ? undefined : 'tab-plan'">
          <div v-if="!compact && !session.active && shownPanel === 'plan'" class="preparation">
            <div class="step"><b>1</b> {{ lang === 'fr' ? 'Votre bot' : 'Your bot' }} <RouterLink to="/workshop">Garage →</RouterLink></div>
            <div class="pilot-card">
              <Portrait :look :label="portraitAlt" data-testid="bot-portrait" />
              <div><strong><bdi>{{ session.name || t.tabs.bot }}</bdi></strong>
                <small :class="{ warn: saved.alert }">{{ saved.text }}</small>
                <RouterLink v-if="canChooseBody" to="/workshop" data-testid="preview-body">{{ t.chooseBody }} · {{ t.bodyLock }}</RouterLink>
              </div>
            </div>
            <template v-if="!tuning">
              <div class="step"><b>2</b> {{ lang === 'fr' ? 'Où voler' : 'Where to fly' }}
                <button type="button" aria-haspopup="dialog" :disabled="!setup || !!setup.pendingSetup || controls?.starting || choosing || ['loading', 'failed'].includes(session.memory.status)" @click="setup?.build()">{{ lang === 'fr' ? 'Construire' : 'Build a cave' }} →</button>
              </div>
              <button id="choose-course" type="button" class="first-plan" @click="chooseCourse">
                <img v-if="planText.picture" :src="planText.picture" alt=""><Icon v-else name="cave" />
                <span>{{ planText.course }}<small>{{ labels[lang].styles[courseOf(planned)].hint }}</small></span><Icon name="next" />
              </button>
              <div class="step"><b>3</b> {{ lang === 'fr' ? 'Ce qui rapporte des points' : 'What earns points' }}</div>
              <CardSlots id="quick-cards" summary :config="planned" :lang :look @open="openCards" />
            </template>
            <button type="button" class="tuning" :aria-expanded="tuning" aria-controls="advanced-plan" @click="tuning = !tuning">
              <span>{{ lang === 'fr' ? 'Réglages avancés' : 'Advanced tuning' }}<small>{{ planText.rules }}</small></span>
              <span>{{ tuning ? '−' : '+' }}</span>
            </button>
          </div>
          <div v-show="compact || tuning || session.active" id="advanced-plan">
          <p v-if="session.active" class="locked">{{ t.locked }}</p>
          <Setup v-if="!session.active || session.plan?.route" :key="session.draftKey" ref="setup"
            v-model="config" :lang :look :name="session.name" :max-screens="session.maxScreens" @cards="openCards" @build="building = $event"
            :disabled="controls?.starting || choosing || session.active || ['loading', 'failed'].includes(session.memory.status)">
            <TrainingMemories :lang :config="planned" />
          </Setup>
          <PaceControl v-if="!session.active || compact" class="pace-row" :lang :pace="session.pace" @change="session.setPace" />
          <!-- The flight options hold this, but a small screen has no button for them before the first flight. -->
          <VisibleBots v-if="!duration && !session.active && !session.plan && panel !== 'flight'" class="pace-row" :model-value="visible"
            :population="config.population" :lang @update:model-value="session.setVisible" />
          <button v-if="session.available && session.guestSlot" type="button" class="news replay-guide" @click="replayGuide">
            {{ lang === 'fr' ? 'Revoir le guide' : 'Replay first training guide' }}
          </button>
          </div>
          <details class="guide"><summary>{{ t.how }}</summary><p>{{ t.gates }}</p><p>{{ t.reactions }}</p><p>{{ t.guide }}</p><p><RouterLink to="/learn">{{ t.learn }}</RouterLink></p></details>
        </div>
        <div v-show="shownPanel === 'results'" id="panel-results" :role="compact ? undefined : 'tabpanel'" :aria-labelledby="compact ? undefined : 'tab-results'">
          <PaceControl v-if="session.active && !compact" :lang :pace="session.pace" @change="session.setPace" />
          <RouterLink v-if="!compact && session.memory.selected" to="/bot" class="inspect-link"><Icon name="brain" /> {{ t.brain }} →</RouterLink>
          <ResultsPanel :snapshot="activitySnapshot" :history="session.history" :lang :inherited="session.origin > 0"
            :earlier-replay :replay-generation="replayGeneration">
            <template v-if="!compact && tested && activitySnapshot?.comparison" #summary>
              <ChampionTest :lang :pair="activitySnapshot.comparison" rates
                :generation="replayGeneration" :inherited="session.origin > 0" :earlier="earlierReplay" />
            </template>
            <GenerationMix v-if="mix && (!simple || shortColumn)" v-bind="mix" :lang />
            <button v-if="compared" :id="compact ? 'results-changed' : 'open-changed'" type="button" class="news" aria-haspopup="dialog" @click="show('changed')">{{ cardWords[lang].result }}<Icon name="next" /></button>
            <Results v-if="comparison" :comparison :generation="replayGeneration" :inherited="session.origin > 0"
              :earlier-replay :pinned="!!pendingReplayGeneration" :lang />
            <template #next><AccountInvite place="results" :lang /></template>
            <template #after>
              <section v-if="simple && session.plan" class="level">
                <h3>{{ t.level }}</h3>
                <dl>
                  <div><dt>{{ t.generations }}</dt><dd>{{ session.snapshot?.generation ?? 0 }} / {{ session.plan.generations }}</dd></div>
                  <div v-if="session.active"><dt>{{ t.evaluated }}</dt><dd>{{ inProgress(session.snapshot) }} / {{ session.plan.population }}</dd></div>
                  <div><dt>{{ t.seed }} ({{ t.training }})</dt><dd data-testid="run-seed" :data-seed="session.seed">{{ session.seed }}</dd></div>
                </dl>
              </section>
              <PerformanceReadout :fps :lang />
            </template>
          </ResultsPanel>
        </div>
        <div v-show="shownPanel === 'bot'" id="panel-bot" :role="compact ? undefined : 'tabpanel'" :aria-labelledby="compact ? undefined : 'tab-bot'">
          <BotMemory ref="botPanel" :lang @resume="recover" @tab-only="controls?.focus()">
            <button v-if="savedLook" type="button" class="apply-look" data-testid="bot-look"
              :disabled="!session.available" :aria-disabled="matchesWorkshop" @click="applyWorkshop">
              <Icon v-if="matchesWorkshop" name="check" />{{ matchesWorkshop ? t.applied : t.apply }}
            </button>
          </BotMemory>
        </div>
      </div>
    </aside>

    <Sheet v-if="compact" low :open="panel === 'flight'" :title="t.options" :lang opener="open-flight" @close="hide">
      <SaveNotice :lang data-testid="sheet-save-notice" class="edge" @open-bot="openBot" />
      <FlightOptions v-model:comparing="comparing" v-model:camera="camera" v-model:speed="speed" v-model:trails="showTrail" v-model:rays="showRays"
        :visible @update:visible="session.setVisible" :lang :reduced :name="flightLook.name || 'Pip'" :sections :population="config.population" :comparable="!!session.snapshot?.comparison">
        <template #sensors>{{ t.range }}</template>
        <template #newest>
          <LatestReplay v-if="comparison" :lang :generation="pendingReplayGeneration" @load="loadLatestComparison" />
          <LatestReplay v-else-if="sample" group :lang :generation="pending ? session.sample?.generation : undefined" @load="latest" />
        </template>
        <template v-if="duration" #about>
          <span>{{ t.time }} · <b>{{ formatTime(timeMs) }} / {{ formatTime(duration) }} s</b></span>
          <template v-if="comparison"><span>{{ t.unscored }}</span><span v-if="!visible && session.active">{{ t.deferred }}</span></template>
          <template v-else-if="sample">
            <span data-testid="group-count">{{ shown }} {{ t.show }} {{ measuredPopulation }} · {{ measuredPopulation - shown }} {{ t.hidden }}</span>
            <span v-if="origins" data-testid="group-origins" :data-generation="sample.generation">{{ origins }}</span>
            <span v-if="note" :class="{ hint: shown < visible }">{{ note }}</span>
          </template>
          <span>{{ t.reactions }}</span>
        </template>
      </FlightOptions>
    </Sheet>

    <ChoiceSheet v-if="setup" :open="asking" :config="setup.course" :lang :look :disabled="controls?.starting || choosing || ['loading', 'failed'].includes(session.memory.status)"
      :pending-setup="setup.pendingSetup" :invalid-rewards="setup.invalidRewards" @build="setup.build" @place="setup.selectCourse" @length="setup.selectLength"
      @close="hide" @train="train" @cards="show('cards')" @plan="fullPlan" @open-bot="openBot" @fix-name="nameBot" @fix-setup="fix('setup')" @fix-rewards="fix('rewards')">
      <template #body>
        <RouterLink v-if="canChooseBody" to="/workshop" class="body-choice" data-testid="preview-body">{{ t.bodyLock }}. <b>{{ t.chooseBody }} ›</b></RouterLink>
      </template>
    </ChoiceSheet>

    <CardPage v-if="setup" :page :about :config="setup.course" :lang :look :compact :reduced :use2d :disabled="controls?.starting || choosing || ['loading', 'failed'].includes(session.memory.status)"
      :pending-setup="setup.pendingSetup" :invalid-rewards="setup.invalidRewards" @close="hide" @deal="setup.dealCards" @ask="show('about', $event)" @plan="openRewards" @cards="openCards"
      @train="train" @open-bot="openBot" @fix-name="nameBot" @fix-setup="fix('setup')" @fix-rewards="fix('rewards')" />

    <RunControls ref="controls" :simple :tested="compact && tested" :prepared="!compact && !tuning" :config="plan" :lang :comparing :compact :inert="covered" @compare="openComparison" @choose="show('choose')" @recover="recover"
      @fix-name="nameBot" :pending-setup="setup?.pendingSetup" @fix-setup="fix('setup')"
      :invalid-rewards="setup?.invalidRewards" @fix-rewards="fix('rewards')" :bot-open="!compact && shownPanel === 'bot'" @open-bot="openBot">
      <template #guide>
        <FirstTraining ref="guide" :lang :visible="onScreen && !covered && !displayOpen && !building"
          :compared :comparison="comparison ?? session.snapshot?.comparison" :generation="replayGeneration" :changed="page === 'changed'"
          @cards="openCards" @test="show('changed')" @close="controls?.focus()" />
      </template>
      <template v-if="!shownPanel">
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
        <span><strong>{{ simple ? t.fullPlan : t.tabs.plan }}</strong><small v-if="!simple">{{ planText.course }}</small><small v-if="!simple">{{ planText.rules }}</small></span>
      </button>
      <button v-if="!simple || session.active || session.snapshot" id="open-results" type="button" class="opener" :aria-expanded="shownPanel === 'results'" aria-controls="deck-panel" @click="openPanel('results')">
        <span><strong>{{ tested ? lang === 'fr' ? 'Bilan' : 'Compare results' : t.tabs.results }}</strong>
          <small v-if="!simple && !lastFinishes">{{ t.none }}</small>
          <small v-else-if="!simple && lastFinishes">{{ t.finishRate }}<template v-if="lastFinishes.flights"> · {{ lastFinishes.flights.finished }} / {{ lastFinishes.flights.trials }}</template></small></span>
        <span v-if="!simple && lastFinishes" class="rate"><b>{{ percent(lastFinishes.rate) }}</b>
          <svg v-if="finishes.length > 1" viewBox="0 0 60 24" aria-hidden="true"><path d="M0 22H60" /><polyline :points="spark" /></svg></span>
      </button>
      </template>
      <template #body>
        <RouterLink v-if="canChooseBody" to="/workshop" class="body-choice" data-testid="preview-body">{{ t.bodyLock }}. <b>{{ t.chooseBody }} ›</b></RouterLink>
      </template>
      <template #plan>
        <div class="quick">
          <div class="intent">
            <span><span class="scoring">{{ lang === 'fr' ? 'Vous fixez les points.' : 'You choose what scores.' }} </span>{{ lang === 'fr' ? 'Les pilotes dirigent le bot.' : 'Pilots steer.' }}</span>
            <button v-if="compact" type="button" aria-haspopup="dialog" @click="fullPlan">{{ t.fullPlan }} ›</button>
          </div>
          <button :id="compact ? 'open-plan' : 'choose-course'" type="button" class="first-plan" aria-haspopup="dialog" @click="show('choose')">
            <img v-if="planText.picture" :src="planText.picture" alt=""><Icon v-else name="cave" />
            <span><small>{{ lang === 'fr' ? 'Grotte' : 'Cave' }}</small><strong>{{ planText.place }}</strong></span><Icon name="next" />
          </button>
          <CardSlots id="quick-cards" summary :config="planned" :lang :look @open="openCards" />
        </div>
      </template>
      <template #doors>
        <button id="open-plan" type="button" class="door" aria-haspopup="dialog" @click="openPanel('plan')"><Icon name="cave" />{{ t.tabs.plan }}</button>
        <button id="open-results" type="button" class="door" aria-haspopup="dialog" @click="openPanel('results')"><Icon name="results" />{{ t.tabs.results }}</button>
        <RouterLink id="open-brain" class="door" :to="{ name: 'bot' }"><Icon name="brain" />{{ t.brain }}</RouterLink>
      </template>
      <template #news>
        <button v-if="compact && compared && ['done', 'cancelled'].includes(session.phase)" id="open-changed" type="button" class="news" aria-haspopup="dialog" @click="show('changed')">{{ cardWords[lang].result }}<Icon name="next" /></button>
      </template>
      <template #after>
        <GenerationMix v-if="simple && !shortColumn && mix" v-bind="mix" :lang />
        <ChampionTest v-if="compact && tested && activitySnapshot?.comparison" :lang :pair="activitySnapshot.comparison"
          :generation="replayGeneration" :inherited="session.origin > 0" :earlier="earlierReplay" />
        <AccountInvite v-if="!simple && shownPanel !== 'results' && session.phase === 'done'" place="dock" :lang />
      </template>
    </RunControls>
    </div>
  </div>
</template>

<style scoped>
.flightdeck {
  position: relative;
  display: grid;
  /* The cave's least height is in pixels. With Larger text it would otherwise push the main button below a laptop's screen. */
  grid-template: 'cave rail' minmax(0, 1fr) 'strip rail' auto / minmax(0, 1fr) clamp(23rem, 29vw, 27rem);
  height: calc(100dvh - var(--mast)); min-height: 30rem;
}
.cave { position: relative; grid-area: cave; container: flight / inline-size; min-width: 0; min-height: 0; background: #071027; }
.flight-hud {
  position: absolute; inset: 5px 8px auto; pointer-events: none;
  display: flex; flex-direction: column; align-items: flex-start; gap: 5px;
}
.group-tools { max-width: 100%; display: flex; flex-wrap: wrap; gap: 5px; }
.group-sensors {
  max-width: 100%; flex-wrap: wrap; pointer-events: auto; display: inline-flex; align-items: center; gap: .4em; cursor: pointer;
  min-height: 2rem; padding: 0 .65rem; border-radius: .65rem; border: 1px solid #86dfff45;
  background: #06132dd9; color: #dceafe; font: 800 .78rem/1.2 var(--body);
}
.group-sensors:hover, .group-sensors[aria-pressed=true] { background: #103449; border-color: #82efff; color: #a6f6ff; }
.group-sensors:focus-visible { outline: 2px solid #ffce75; outline-offset: 2px; }
.sensor-key {
  display: flex; max-width: 100%; flex-wrap: wrap; align-items: center; gap: .65em; padding: .3em .65em;
  background: #06132dd9; border-radius: .5em; color: #dceafe; font: 800 .78rem/1.2 var(--body);
}
.sensor-key span { display: inline-flex; align-items: center; gap: .3em; }
.sensor-heat i { display: inline-block; width: 4.2em; height: .5em; border-radius: 99px; }
.sensor-travel { color: #ffa0d5; }
.sensor-travel::before { content: ''; width: .52em; height: .52em; border: 1.8px solid currentColor; transform: rotate(45deg); }
.sensor-gate { color: #74ffaf; }
.sensor-gate::before { content: ''; width: .52em; height: .52em; border: 1.8px solid currentColor; }
@media (forced-colors: active) {
  .group-sensors, .sensor-key { background: Canvas; border: 1px solid ButtonText; }
  .group-sensors[aria-pressed=true] { outline: 2px solid Highlight; }
  .sensor-heat i, .sensor-travel::before, .sensor-gate::before { forced-color-adjust: none; }
}
@media (pointer: coarse) { .group-sensors { min-height: 2.5rem; } }
.scene { position: relative; isolation: isolate; width: 100%; height: 100%; overflow: hidden; }
@supports (overflow: clip) { .scene { overflow: clip; } }
/* The stage is at least 270 px high unless told otherwise. A shorter cave would cut off the floor. */
.scene > :deep(.dd-stage) { width: 100%; height: 100%; min-height: 0; }
.preview {
  position: absolute; inset: 1rem auto auto 1rem; display: flex; align-items: center; gap: .5em; padding: .4em .8em;
  border-radius: .5em; background: #051329e6; color: #effbff; font-weight: 800; font-size: .84rem;
}
.preview svg { color: var(--cyan); }
.first-body {
  position: absolute; z-index: 1; inset: 1rem 1rem auto auto; display: grid; gap: .15em; padding: .5em .9em;
  border: 1px solid #477ca1; border-radius: .65rem; background: #051329ed; text-align: center;
  color: var(--cyan); font-size: .9rem; line-height: 1.25; text-decoration: none;
}
.first-body small { color: var(--muted); }
.first-body:hover { border-color: var(--cyan); background: #142c4d; }
@container flight (max-width: 21rem) {
  .first-body + .scene .preview { display: none; }
}
.dark-view {
  display: flex; flex-direction: column; align-items: center; justify-content: safe center; overflow: auto; gap: .7rem; padding: 1.25rem;
  text-align: center; background: radial-gradient(ellipse at 50% 30%, #193555, #081630);
}
.dark-view .first-body { position: static; }
.dark-view:has(.first-body) { padding: .65rem; gap: .45rem; }
.dark-view > svg { font-size: 2rem; color: var(--cyan); }
.dark-view strong { font: italic 900 1.45rem var(--display); }
.dark-view p { margin: 0; font-size: .9rem; color: var(--muted); max-width: 50ch; }

.strip:has(.initial-sound) { container-type: normal; }
.initial-sound { position: absolute; inset: .8rem 1rem auto auto; z-index: 1; }
.strip { grid-area: strip; container: flight / inline-size; min-width: 0; background: var(--void); color: var(--muted); font-size: .84rem; }
.row { display: flex; align-items: center; gap: .5rem 1.1rem; padding: .45rem 1.25rem; }
.controls { --pad: .45rem; padding-block: var(--pad); }
/* When the timeline takes the first row, Tab starts there too. Only Chromium browsers know this property so far. */
.controls { reading-flow: flex-visual; }
.facts { flex-wrap: wrap; padding-top: 0; padding-bottom: .55rem; gap: .2rem 1.6rem; }
.facts b { color: white; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.legend > span { display: flex; flex-wrap: wrap; align-items: center; gap: 0 .55rem; font-weight: 800; }
.early, .hint { color: var(--amber); } .latest { color: var(--cyan); }
:deep(.pilot-line) { display: inline-block; flex: none; width: 1.7rem; border-top: 3px solid currentColor; }
:deep(.early .pilot-line) { border-top-style: dashed; }
.strip button {
  display: inline-flex; align-items: center; justify-content: center; gap: .45rem; min-height: 2.5rem; padding: .4rem .75rem;
  color: var(--muted); background: none; border: 1px solid var(--edge); border-radius: .45rem; font-size: .84rem; font-weight: 800;
}
.strip button:hover:not(:disabled) { color: white; background: #1a2f51; }
.strip button[aria-pressed=true] { color: var(--cyan); background: #15304f; border-color: #3d7a99; }
.strip button:disabled { opacity: .55; }
.switcher { display: flex; flex: none; }
.switcher button { border-radius: 0; }
.switcher button:first-child { border-radius: .45rem 0 0 .45rem; border-right: 0; }
.switcher button:last-child { border-radius: 0 .45rem .45rem 0; }
.switcher .available { color: var(--amber); }
.timeline { flex: 1; }
.waits { height: 3rem; }
.tools { display: flex; align-items: center; gap: .5rem; flex: none; margin-left: auto; }
.tools :deep(.sound button) { min-height: 2.5rem; min-width: 2.5rem; background: none; border-color: var(--edge); }

.panel {
  grid-area: panel; display: grid; grid-template-rows: auto minmax(0, 1fr); width: 100%; min-height: 0;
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
.replay-guide { margin-top: 1.25rem; }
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
  /* Too narrow to add "the replay is shorter" to every result. The note gets its own line, kept free without it. */
  @container flight (max-width: 53rem) {
    .early small { flex: 1 0 100%; line-height: .875rem; }
    .early:not(:has(small)) { padding-bottom: .875rem; }
  }
}
/* A short window has its buttons beside the cave instead of a panel, and the same controls to fit in the strip. */
@media (min-width: 60.01rem) {
  /* The slider and the line with its key are there from the start of a level, so the first recording resizes nothing. */
  .controls { --key: 1.45rem; }
  .controls:has(.timeline) { padding-bottom: calc(var(--pad) + var(--key)); }
  /* The note about a single pilot takes a line under the controls instead of covering the timeline. */
  .controls:has(small) { flex-wrap: wrap; column-gap: .5rem; }
  .controls:has(small) .tools, .controls:has(small) :deep(.visible-bots) { display: contents; }
  .controls:has(small) :deep(label) { margin-left: auto; }
  .controls:has(small) :deep(small) { order: 1; flex: 1 1 100%; max-width: none; text-align: right; }
  .controls:has(.timeline):has(small) { padding-bottom: var(--pad); }
  .controls:has(.timeline) :deep(small) { margin-top: var(--key); }
  /* Beside an open panel in a small window, the timeline takes its own row. It is there before the first flight too. */
  @container flight (max-width: 53rem) {
    .controls { flex-wrap: wrap; }
    .controls:has(.timeline) { padding-bottom: var(--pad); }
    .controls .timeline { order: -1; flex: 1 1 100%; margin-bottom: var(--key); }
    .controls:has(.timeline) :deep(small) { margin-top: 0; }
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

/* Phones, upright tablets and short windows. One screen: the cave takes all the height that the rest leaves. */
.flightdeck.compact {
  height: auto; min-height: calc(100dvh - var(--mast));
  grid-template: 'cave' minmax(216px, 1fr) 'strip' auto 'notice' auto 'dock' auto / minmax(0, 1fr);
}
.compact .row { padding-inline: .75rem; }
.compact .controls { display: block; --pad: .3rem; }
/* The height of the timeline with its key, so the first recording moves nothing. */
.compact .waits { display: flex; align-items: center; justify-content: space-between; gap: .75rem; height: 4.3rem; }
@container flight (max-width: 17.5rem) { .compact .waits { height: 5.75rem; } }
.compact .facts { display: grid; gap: .1rem; padding-bottom: .5rem; }
.tag { display: none; }
/* Too narrow for the full names. Beside the note they need more, so it takes no line from the cave. */
@container flight (max-width: 20.5rem) {
  .compact .tag { display: inline; }
  .compact .name { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
}
@container flight (max-width: 28rem) {
  .compact .legend:has(small) .tag { display: inline; }
  .compact .legend:has(small) .name { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .compact .legend:has(small) .pilot-line { width: 1.2rem; }
}
.compact .options-button { flex: none; width: 2.75rem; height: 2.75rem; min-height: 0; padding: 0; font-size: 1rem; }
.sheet > :deep(.notice) { flex: none; }
.first-plan {
  display: flex; align-items: center; gap: .7rem; width: 100%; min-height: 3.1rem; padding: .3rem .8rem; border: 1px solid var(--edge); border-radius: .6rem;
  background: #0a1730; text-align: left; line-height: 1.3;
}
.first-plan img { flex: none; width: 4.2rem; height: 2.4rem; border-radius: .35rem; object-fit: cover; object-position: 50% 60%; }
.first-plan:hover, .door:hover { background: #1a2f51; }
.first-plan svg { font-size: 1.15rem; color: var(--cyan); }
.first-plan span { flex: 1; display: grid; min-width: 0; font-weight: 800; font-size: .94rem; overflow-wrap: anywhere; }
.first-plan strong { font-weight: 800; }
.first-plan small { color: var(--muted); font-size: .82rem; font-weight: 600; }
.first-plan em { color: var(--cyan); font-style: normal; font-weight: 800; font-size: .88rem; }
.news { display: inline-flex; align-items: center; gap: .3rem; min-height: 2.5rem; padding: .2rem .7rem; border: 1px solid var(--edge); border-radius: .55rem; background: #0a1730; color: var(--cyan); font-weight: 800; font-size: .92rem; }
.news:hover { background: #1a2f51; }
.news svg { width: 1em; height: 1em; }
.door {
  flex: 1 1 0; display: flex; align-items: center; justify-content: center; gap: .4rem; min-width: min-content; min-height: 3.1rem; padding: .3rem .35rem;
  border: 1px solid var(--edge); border-radius: .55rem; background: none; color: var(--muted); font-weight: 800; font-size: .86rem; line-height: 1.15; text-decoration: none;
}
.door:hover { color: white; }
.door svg { color: var(--cyan); }
.level h3 { margin-top: 0; }
.level dl { margin: 0; font-size: .86rem; }
.level dl > div { display: flex; justify-content: space-between; gap: 1rem; padding-block: .25rem; }
.level dd { margin: 0; font-weight: 800; font-variant-numeric: tabular-nums; }
.sheet :deep(.results) { padding: 0; border: 0; background: none; }
/* Side by side on every phone, and one above the other once larger text no longer fits. */
.sheet :deep(.results .columns) { grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.4rem), 1fr)); gap: 1.1rem; }
.sheet :deep(.performance) { grid-template-columns: minmax(0, 1fr); border-color: var(--edge); }
@media (max-width: 22rem) { .door { font-size: .8rem; } .door svg { display: none; } }
:root[data-large] .door svg, :root[data-large] .first-plan img { display: none; }
@media (forced-colors: active) { :is(.door, .first-plan) svg { color: inherit; } }
/* The dock takes half of a very short screen, so a warning goes first and the cave ends above the buttons.
   The cave's least height is in pixels: Larger text must not push the camera button under the dock. */
@media (max-width: 33.99rem) and (max-height: 40rem) {
  .flightdeck.compact { grid-template: 'notice' auto 'cave' minmax(216px, 1fr) 'strip' auto 'dock' auto / minmax(0, 1fr); }
  .compact .facts { padding-bottom: .15rem; }
}
/* Larger text makes the warning and the dock taller, so taller phones need the same order. */
@media (max-width: 33.99rem) and (max-height: 52rem) {
  :root[data-large] .flightdeck.compact { grid-template: 'notice' auto 'cave' minmax(216px, 1fr) 'strip' auto 'dock' auto / minmax(0, 1fr); }
}
/* Held sideways, the cave and its timeline fill the screen beside the warning and the buttons. */
@media (min-width: 34rem) and (max-height: 33rem) {
  .flightdeck.compact {
    grid-template: 'cave run' minmax(min(208px, 100dvh - var(--mast) - 52px), 1fr) 'strip run' auto / minmax(0, 1fr) clamp(15rem, 32vw, 18rem);
  }
  /* The slider keeps this height with Larger text, so the cave stays tall enough to keep Pip above the mini-map. */
  .compact .controls { --pad: 4px; padding-bottom: 0; }
  .compact .waits { height: calc(min(3rem, 44px) + 1.3rem); }
  .compact .options-button { height: min(2.75rem, 44px); }
  .door { min-height: min(2.75rem, 44px); padding-inline: .2rem; font-size: .8rem; }
  .compact .legend { display: flex; gap: 0 1rem; padding-block: 0 .15rem; }
  /* Side by side on one line, so they cost the cave as little as possible. */
  @container flight (max-width: 48rem) {
    .compact .tag { display: inline; }
    .compact .name { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .compact .pilot-line { width: 1.2rem; }
    /* Often two lines after all. They are closer together then, so both stay in view on a phone 360 px high. */
    .compact .legend:has(small) { column-gap: .6rem; font-size: .78rem; line-height: 1.2; }
    .compact .legend:has(small) .pilot-line { width: .8rem; }
  }
  /* Here the buttons are beside the page, so the arrow stands at the window's lower edge. */
  .compact.goes-on .strip::after {
    content: ''; position: sticky; bottom: .6rem; display: block; width: .6rem; height: .6rem; margin: -1.2rem 1.8rem .6rem auto;
    border: solid var(--cyan); border-width: 0 3px 3px 0; transform: rotate(45deg); pointer-events: none;
  }
  .door svg, .first-plan img { display: none; }
}

/* The replay shows both outcomes. Keep the guide's test button beside the scores. */
@media (max-width: 33.99rem) and (max-height: 52rem) {
  .compact:has(.legend) :deep(.first-training .test > span) { display: none; }
  .compact:has(.first-training) .legend { padding-bottom: .15rem; line-height: 1.2; }
}
/* The guide introduces scoring. Keep a single card picker underneath it. */
.simple:has(.quick) :deep(.first-training .goal),
.simple:has(.first-training[data-step="1"]) .scoring { display: none; }
.quick { display: grid; gap: .55rem; }
.intent { display: flex; gap: .4rem; align-items: center; justify-content: space-between; font-size: .88rem; font-weight: 800; }
.intent button, .simplify { color: var(--cyan); background: none; border: 0; font-size: .87rem; font-weight: 800; padding: .3rem; min-height: 2.5rem; }
.intent button { flex: none; }
.body-choice { font-size: .84rem; color: var(--muted); line-height: 1.35; text-align: center; text-decoration: none; padding: .35rem; }
.body-choice b { color: var(--cyan); white-space: nowrap; }
.body-choice:hover b, .intent button:hover, .simplify:hover { text-decoration: underline; }
.first-plan { border-color: #43648e; padding-left: .4rem; min-height: 3.75rem; }
.simple .opener { padding: .42rem .6rem; border-radius: .55rem; }
.simple .opener::after { display: none; }
.simple .badge { --portrait: 2.75rem; }
.simple .opener:not(.badge) strong { font: 800 .94rem var(--body); color: var(--cyan); }
.simple .plain { flex-wrap: wrap; gap: .5rem; }
.plain .timeline { min-width: min(16rem, 100%); }
.plain .options-button { margin-left: auto; color: var(--cyan); }
.example { font-size: .78rem; padding: .25rem .55rem; background: #051329e6; border-radius: .4rem; pointer-events: none; }
@media (min-width: 60.01rem) and (min-height: 33.01rem) {
  .quick { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: stretch; gap: .7rem; }
  .intent { grid-column: 1 / -1; font-size: 1rem; }
  .quick :deep(.card-slots button) { height: 100%; }
  .first-plan img { height: 3rem; }
  .flightdeck :deep(.sheet:has(#open-full-plan)) { inset: var(--mast) 0 0 auto; width: clamp(25rem, 34vw, 32rem); max-height: none; border-radius: 0; }
}
@media (max-height: 42rem), (max-width: 22rem) {
  .quick { gap: .25rem; }
  .quick .first-plan { min-height: 2.75rem; }
  .quick .intent { font-size: .8rem; }
}
.compact .rail { display: contents; }
.flightdeck:not(.compact) .rail { grid-area: rail; display: grid; grid-template: 'panel' minmax(11rem,1fr) 'notice' auto 'dock' auto / minmax(0,1fr); min-height: 0; background: var(--deck); border-left: 1px solid var(--edge); }
.flightdeck:not(.compact):not([data-panel]) { grid-template: 'cave' minmax(16rem,1fr) 'strip' auto 'rail' auto / minmax(0,1fr); }
.flightdeck:not(.compact):not([data-panel]) .rail { border-left: none; grid-template: 'notice' auto 'dock' auto / minmax(0,1fr); }
.challenge { display: flex; align-items: center; gap: .6rem; position: absolute; bottom: 1.1rem; left: 1.1rem; padding: .6rem 1rem; color: var(--gold); background: #051329e6; border-radius: .6rem; font-size: .85rem; font-weight: 800; }
.preparation { display: grid; gap: .7rem; }
.step { display: flex; align-items: center; gap: .5rem; color: #b6cee6; font-size: .9rem; font-weight: 800; }
.step:not(:first-child) { margin-top: .55rem; }
.step b { background: #18395b; border-radius: 50%; width: 1.45rem; line-height: 1.45rem; text-align: center; color: var(--cyan); }
.step button, .step a { min-height: 2.75rem; display: inline-flex; align-items: center; }
.step button, .step a, .inspect-link { margin-left: auto; font-size: .83rem; color: var(--cyan); border: 0; background: none; text-decoration: none; font-weight: 800; }
.inspect-link { display: inline-flex; gap: .5rem; align-items: center; margin: .8rem 0; }
.pilot-card, .tuning { display: flex; gap: .85rem; align-items: center; padding: .85rem; border-radius: .7rem; background: #132849; border: 1px solid #335072; overflow-wrap: anywhere; }
.pilot-card { --portrait: 3.75rem; }
.pilot-card small, .tuning small { display: block; color: var(--muted); font-weight: 600; }
.pilot-card a { color: var(--gold); font-size: .8rem; }
.tuning { text-align: left; justify-content: space-between; font-weight: 800; margin: .55rem 0; }
.tuning:hover, .first-plan:hover { border-color: var(--cyan); }
.panel :deep(.tests) { background: #103341; border: 1px solid #28606a; padding: .9rem; border-radius: .65rem; }
.panel :deep(.tests .summary strong) { color: #72f6cf; }
.panel-body { padding: 1rem; }
.rail :deep(.first-training .goal) { display: none; }
@media (min-width: 60.01rem) and (min-height: 33.01rem) {
  .rail :deep(.notices) { max-height: 24vh; overflow: auto; }
  .rail :deep(.first-training p) { font: 700 .88rem/1.35 var(--body); text-align: left; }
  .rail :deep(.first-training .inside) { padding-inline: 1rem; }
  .rail :deep(.first-training .steps button) { min-height: 2rem; }
  .rail :deep(.first-training .skip-guide) { min-height: 2rem; }
}
</style>
