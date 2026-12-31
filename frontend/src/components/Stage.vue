<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import { copy } from '../activity/copy'
import { defaultCamera } from '../playback'
import { replayLabels } from '../replayLabels'
import { restingPuffOpacity } from '../stage/damage'
import { puffCrowd } from '../stage/jetEffects'
import { hasJets } from '../stage/jets'
import type { PipPerformance } from '../stage/reaction'
import { describeReplay, replayTags, sectionCount, visibleCount, type StageProps } from '../stage/replay'
import { createStage, type StageRenderer } from '../stage/stage'

const props = defineProps<StageProps & { pinned?: boolean; use2d?: boolean; performance?: PipPerformance; compact?: boolean }>()
const emit = defineEmits<{ renderer: [mode?: StageRenderer] }>()
const camera = defineModel<ReturnType<typeof defaultCamera>>('camera', { default: () => defaultCamera() })
const host = ref<HTMLDivElement>()
const background = ref<HTMLCanvasElement>()
const foreground = ref<HTMLCanvasElement>()
const overlay = ref<HTMLCanvasElement>()
const surface = ref<HTMLCanvasElement>()
const follow = computed(() => camera.value.follow)
const locator = ref('')
const name = computed(() => props.look?.name || 'Pip')
const fr = computed(() => props.lang === 'fr')
const followLabel = computed(() => fr.value ? `Suivre ${name.value}` : `Follow ${name.value}`)
const followHint = computed(() => fr.value ? `Suivre ${name.value} en gros plan` : `Follow ${name.value} in close-up`)
const effectsLabel = computed(() => fr.value ? 'Effets animés' : 'Animated effects')
const mapLabel = computed(() => fr.value ? 'Toute la grotte' : 'Whole cave')
const course = computed(() => props.sample ?? props.comparison?.latest.tape)
const sections = computed(() => sectionCount(course.value))
const roomLevel = computed(() => course.value && 'level' in course.value ? course.value.level : undefined)
const fullView = computed(() => sections.value > 1 && camera.value.full && !follow.value)
const tags = computed(() => replayTags(props, copy[props.lang]))

// Small screens have one camera button. The flight options offer the other views.
const whole = computed(() => !follow.value && (camera.value.full || sections.value === 1))
function toggleWhole() {
  setCamera(whole.value ? { full: false, follow: !props.reduced } : { full: true, follow: false })
}
function setCamera(changes: Partial<typeof camera.value>) {
  camera.value = { ...camera.value, ...changes }
}

watch(sections, () => { if (camera.value.full && !props.compact) setCamera({ full: false }) })

const framing = computed(() => {
  const n = sections.value
  const rooms = !!roomLevel.value
  let text = ''
  if (rooms) text = fr.value ? ` Parcours de ${n} salles.` : ` Course of ${n} rooms.`
  else if (n > 1) text = fr.value ? ` Parcours de ${n} sections.` : ` Course of ${n} sections.`
  if (fullView.value) return text + (fr.value ? ' Vue d’ensemble fixe.' : ' Fixed full view.')
  if (follow.value) text += fr.value
    ? ' Vue rapprochée avec le parcours complet en médaillon.'
    : ' Close-up with the full course shown in the inset.'
  else if (rooms) text += fr.value
    ? ' La caméra suit le vol horizontalement et verticalement. Le médaillon indique la salle et les positions des pilotes.'
    : ' The camera tracks the flight horizontally and vertically. The inset shows the current room and pilot positions.'
  else if (n > 1) text += fr.value
    ? ' Défilement à raison d’une section par écran. Le médaillon indique la section actuelle et les positions des pilotes.'
    : ' The cave scrolls one section per screen. The inset shows the current section and pilot positions.'
  if (sections.value > 1 && props.reduced) text += fr.value
    ? ' Activez Toute la grotte pour une vue fixe.'
    : ' Turn on Whole cave for a fixed view.'
  if (sections.value > 1 && locator.value) text += ' ' + locator.value
  return text
})

function roomDescription(count: number) {
  const fr = props.lang === 'fr'
  const gates = count === 1 ? fr ? 'le point de contrôle lumineux' : 'the illuminated checkpoint'
    : fr ? `les ${count} points de contrôle lumineux dans l’ordre` : `the ${count} illuminated checkpoints in order`
  return fr
    ? ` Dans le sens des flèches, le centre du personnage doit franchir ${gates}, puis l’arrivée à damier.`
    : ` Following the arrows, the character’s centre must cross ${gates}, then the checkered finish.`
}

const description = computed(() => {
  const tape = course.value && !('level' in course.value) ? course.value : undefined
  const level = roomLevel.value
  const windowed = tape?.gateWindow || tape?.finishWindow || tape?.checkpoints?.some(g => g.window)
  const count = tape?.checkpoints?.length ?? 1
  const gates = level ? roomDescription(level.gates.length - 1) : fr.value
    ? (count > 1
      ? ` Le centre du personnage doit franchir de gauche à droite les ${count} points de contrôle lumineux dans l’ordre, puis l’arrivée à damier.`
      : ' Le centre du personnage doit traverser vers la droite la zone lumineuse du point de contrôle 01, puis celle de l’arrivée à damier.')
      + (windowed ? ' Passer hors de la lumière reste possible, mais ne compte pas.' : ' Chaque zone va du sol au plafond.')
    : (count > 1
      ? ` The centre of the character must cross the ${count} illuminated checkpoints in order from left to right, then the checkered finish.`
      : ' The centre of the character must cross the light from left to right at checkpoint 01, then at the checkered finish.')
      + (windowed ? ' Passing outside the light is possible but does not count.' : ' Each opening spans the full height of the cave.')
  // Describe only crash markers that remain visible with motion off.
  const puff = fr.value ? ' Un nuage rond signale un crash à zéro PV.' : ' A round puff marks a crash at zero HP.'
  const recorded = props.sample?.tracks[0] ?? props.comparison?.latest.tape.frames
  const crowded = !!props.sample && visibleCount(props.sample, props.visible) > puffCrowd
  const jets = !recorded || !hasJets(recorded) ? ''
    : crowded ? fr.value ? ` Des bouffées montrent les propulseurs actifs de la première pilote et de ${puffCrowd - 1} autres dans tout le groupe.`
      : ` Puffs show the working jets of the first pilot and ${puffCrowd - 1} others across the group.`
    : fr.value ? ' Des bouffées montrent chaque propulseur actif et sa puissance.' : ' Puffs show each working jet and its power.'
  if (props.sample) {
    const n = visibleCount(props.sample, props.visible)
    const generation = props.sample.generation
    const end = props.sample.tracks[0]?.at(-1)?.[0] ?? 0
    // Someone who crashes after the replay ends is still flying in the last picture.
    const crash = props.sample.tracks.slice(0, n).some((track, i) => {
      const last = track.at(-1)
      return restingPuffOpacity(i, n) && last?.[4] === 0 && last[0]! <= end
    })
    const until = n < 2 ? '' : fr.value ? ' La rediffusion s’arrête à la fin du vol de la première pilote.' : ' The replay ends with the first pilot’s flight.'
    return (fr.value
      ? `Entraînement, génération ${generation}. ${n} ${n === 1 ? 'pilote visible' : 'pilotes visibles'}. Un carré indique la fin du vol.`
      : `Training, generation ${generation}. Showing ${n} ${n === 1 ? 'pilot' : 'pilots'}. A square marks a stopped flight.`) + until + jets + (crash ? puff : '') + gates + framing.value
  }
  if (!props.comparison) return fr.value
    ? `Aperçu de ${name.value} dans la grotte de cristal. Aucun vol n’est affiché.`
    : `Preview of ${name.value} in the crystal cavern. No flight is showing.`
  const titles = props.replayGeneration
    ? replayLabels(props.lang, props.replayGeneration, props.inherited, props.earlierReplay, props.pinned)
    : tags.value
  const { early, latest } = props.comparison
  const outlasted = early.ms > latest.ms
  const until = !outlasted ? '' : fr.value ? ' La rediffusion s’arrête là, alors que l’autre pilote vole encore.'
    : ' The replay ends there, while the other pilot is still flying.'
  const crash = (early.hp === 0 && !outlasted) || latest.hp === 0
  return describeReplay(props.lang, name.value, props.comparison, titles) + until + jets + (crash ? puff : '') + gates + framing.value
})

let stage: ReturnType<typeof createStage> | undefined
let observer: ResizeObserver | undefined
const width = ref(0), height = ref(0), density = ref(1)
let measured: typeof course.value

function draw() {
  // A new course can come with other rows below the cave. Measure once now. The observer
  // only answers after this draw, so the scenery would be painted at both sizes.
  if (course.value && course.value !== measured) resize()
  measured = course.value
  locator.value = stage?.render(props, width.value, height.value, density.value, follow.value,
    camera.value.effects, tags.value, fullView.value, props.performance) ?? ''
}

function resize() {
  if (!host.value) return
  width.value = host.value.clientWidth
  height.value = host.value.clientHeight
  density.value = window.devicePixelRatio || 1
}

onMounted(() => {
  stage = createStage(background.value!, foreground.value!, overlay.value!, surface.value!, {
    use2d: props.use2d,
    onLoss() {
      emit('renderer', '2d')
      draw()
    },
  })
  emit('renderer', stage.renderer)
  resize()
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(resize)
    observer.observe(host.value!)
  }
  window.addEventListener('resize', resize)
  watchEffect(draw, { flush: 'post' })
})

onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('resize', resize)
  stage?.dispose()
  stage = undefined
  emit('renderer')
})
</script>

<template>
  <div ref="host" class="dd-stage" :lang="lang">
    <div role="img" :aria-label="description">
      <canvas ref="background" aria-hidden="true" />
      <canvas ref="foreground" aria-hidden="true" />
      <canvas ref="overlay" aria-hidden="true" />
      <canvas ref="surface" aria-hidden="true" />
    </div>
    <div v-if="course && compact" class="camera single">
      <button type="button" :aria-pressed="whole" data-testid="whole-cave" @click="toggleWhole">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5l7-2 6 3 7-2v15l-7 2-6-3-7 2zM9 3v15m6-12v15" /></svg>
        <span>{{ mapLabel }}</span>
      </button>
    </div>
    <div v-else-if="course" class="camera" role="group" :aria-label="fr ? 'Caméra' : 'Camera'">
      <button v-if="sections > 1" type="button" :aria-pressed="fullView" :aria-label="mapLabel" :title="mapLabel"
        @click="setCamera({ full: !fullView, follow: false })">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M2 5l7-2 6 3 7-2v15l-7 2-6-3-7 2zM9 3v15m6-12v15" />
        </svg>
      </button>
      <button type="button" :aria-pressed="follow" :aria-label="followLabel" :title="followHint" @click="setCamera({ follow: !follow })">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 9V5a2 2 0 0 1 2-2h4m6 0h4a2 2 0 0 1 2 2v4m0 6v4a2 2 0 0 1-2 2h-4m-6 0H5a2 2 0 0 1-2-2v-4" />
          <circle cx="12" cy="12" r="4" :fill="follow ? 'currentColor' : 'none'" />
        </svg>
        <span>{{ fr ? 'Suivre' : 'Follow' }}</span>
      </button>
      <button v-if="!reduced" type="button" :aria-pressed="camera.effects" :aria-label="effectsLabel" :title="effectsLabel"
        @click="setCamera({ effects: !camera.effects })">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m10 3 2.4 7.6L20 13l-7.6 2.4L10 23l-2.4-7.6L1 13l6.6-2.4Zm9-2v6m-3-3h6" />
          <path v-if="!camera.effects" d="M2 2l20 20" />
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.dd-stage {
  position: relative;
  isolation: isolate;
  container-type: inline-size;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 270px;
  overflow: hidden;
  background: #070e29;
}
/* The drawings reach past the cave, and "hidden" lets the browser scroll them to bring a focused button into view. */
@supports (overflow: clip) { .dd-stage { overflow: clip; } }
[role="img"], canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  transform-origin: 0 0;
  pointer-events: none;
}
.camera {
  position: absolute;
  top: clamp(.6rem, 1.6cqi, 1.1rem);
  right: clamp(.6rem, 1.6cqi, 1.1rem);
  display: flex;
  gap: .38rem;
}
button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .45em;
  min-width: 2.4rem;
  min-height: 2.4rem;
  padding: .36rem .54rem;
  background: #06132ded;
  border: 1px solid #86dfff75;
  border-radius: .65rem;
  color: #ebf8ff;
  font: 800 .84rem Manrope, sans-serif;
  cursor: pointer;
}
button[aria-pressed=true] {
  background: #124963f5;
  border-color: #82efff;
  color: #a6f6ff;
}
button:hover { background: #134d71; }
button:focus-visible { outline: 3px solid #ffce75; outline-offset: 2px; }
svg {
  width: 1.24em;
  height: 1.24em;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
@container (max-width: 540px) {
  .camera { top: auto; right: 9px; bottom: 9px; gap: .24rem; }
  button { font-size: .75rem; min-width: 2.25rem; min-height: 2.25rem; padding: .33rem .45rem; }
}
.single button { min-height: 2.75rem; padding-inline: .8rem; }
@container (max-width: 320px) {
  .camera:has(button:nth-child(3)) span { display: none; }
}
</style>
