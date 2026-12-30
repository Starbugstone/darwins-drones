<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { frameAt } from '../activity/measurements'
import type { BotMeta } from '../bot-store'
import type { Champion } from '../brain-data'
import { useGuestView } from '../shell/guestView'
import type { Comparison, Lang } from '../types'
import { copy, formats, unitName, type Copy } from './copy'
import { isUnit, layers, parameterCount, type Gate, type Target } from './layout'
import { compare, markScale } from './network'
import { neighbour, readFlight } from './recording'
import { championTests } from './results'
import BlockSpread from './BlockSpread.vue'
import ChampionFacts from './ChampionFacts.vue'
import DetailPanel from './DetailPanel.vue'
import FlightMemory from './FlightMemory.vue'
import NetworkMap from './NetworkMap.vue'
import SampleReadings from './SampleReadings.vue'
import SectionNav from './SectionNav.vue'
import WeightsBand from './WeightsBand.vue'

const props = defineProps<{
  champion: Champion
  bot: Readonly<BotMeta>
  storage: keyof Copy['storage']
  comparison?: Comparison
  lang: Lang
  reduced: boolean
}>()
const guest = useGuestView()
const text = computed(() => copy[props.lang])
const fmt = computed(() => formats(props.lang))

const parameters = computed(() => Float32Array.from(props.champion.weights))
const reference = computed(() => props.champion.reference)
const earlier = computed(() => reference.value && Float32Array.from(reference.value.weights))
const difference = computed(() => earlier.value && Float64Array.from(parameters.value, (value, i) => value - earlier.value![i]!))

type Mode = 'learned' | 'change' | 'memory'
const mode = ref<Mode>('learned')
const target = ref<Target>()
const gate = ref<Gate>('candidate')
const compact = ref(false)
const values = computed(() => mode.value === 'change' && difference.value || parameters.value)
const scale = computed(() => markScale(values.value))
const pair = computed(() => mode.value === 'change' && earlier.value && reference.value
  ? { current: parameters.value, earlier: earlier.value, name: text.value.pilots[reference.value.kind] } : undefined)

const differ = computed(() => earlier.value ? compare(parameters.value, earlier.value, [0, parameterCount]).changed : 0)

// The fairest result this save holds comes first: unseen caves with every attempt counted, then the training score.
const tests = computed(() => championTests(props.bot, props.champion, props.comparison))
const best = computed(() => props.bot.history.find(entry => entry.generation === props.champion.generation)?.summary?.best)

const run = computed(() => props.comparison?.latest)
const flight = computed(() => readFlight(run.value))
const time = ref(0)
const playing = ref(false)
const moment = computed(() => mode.value === 'memory' && flight.value ? frameAt(flight.value.moments, time.value) : undefined)
const outcome = computed(() => {
  if (!run.value) return ''
  const { finished, hp, ms } = run.value
  const seconds = fmt.value.seconds(ms)
  const t = text.value.outcome
  return finished ? t.finished(seconds, fmt.value.points(hp)) : hp === 0 ? t.lost(seconds) : t.timeout(seconds)
})

// Another bot starts from the overview. A newer champion of the same bot keeps the player's place.
watch(() => props.bot.id, () => {
  target.value = undefined
  mode.value = 'learned'
})
watch(reference, found => { if (!found && mode.value === 'change') mode.value = 'learned' })
watch(flight, () => {
  time.value = 0
  playing.value = false
  if (!flight.value && mode.value === 'memory') mode.value = 'learned'
})
watch(mode, () => { playing.value = false })
watch(() => props.reduced, reduced => { if (reduced) playing.value = false })
onDeactivated(() => { playing.value = false })

let frame = 0
let previous: number | undefined
function advance(now: number) {
  if (!playing.value || !flight.value) return
  // A long stall, such as a hidden tab, must not skip the rest of the flight.
  if (previous !== undefined) time.value = Math.min(flight.value.end, time.value + Math.min(100, now - previous))
  previous = now
  if (time.value >= flight.value.end) playing.value = false
  else frame = requestAnimationFrame(advance)
}
watch(playing, active => {
  cancelAnimationFrame(frame)
  previous = undefined
  if (active) frame = requestAnimationFrame(advance)
})
onBeforeUnmount(() => cancelAnimationFrame(frame))

const ended = computed(() => time.value >= (flight.value?.end ?? 0))
function toggle() {
  if (!playing.value && ended.value) time.value = 0
  playing.value = !playing.value
}
function seek(ms: number) {
  playing.value = false
  time.value = Math.max(0, Math.min(flight.value?.end ?? 0, ms))
}
/** The arrow keys visit every sample. */
function step(by: 1 | -1) {
  if (flight.value) seek(neighbour(flight.value.moments, time.value, by))
}

// On a phone the whole network comes first, then one layer at a time.
const stage = computed(() => target.value ? layers.indexOf(target.value.layer) + 1 : 0)
function go(by: number) {
  const next = layers[stage.value + by - 1]
  target.value = next && { layer: next }
}
const root = ref<HTMLElement>()
const explore = ref<HTMLElement>()
/** Opens a unit from further down the page and brings the map back into view. */
async function show(unit: Target) {
  // A phone's recording leaves the encoder off the map, so its units open on their learned weights.
  if (compact.value && moment.value && unit.layer === 'encoder') mode.value = 'learned'
  target.value = unit
  await nextTick()
  const map = explore.value
  const mark = map?.querySelector<SVGElement>(`[data-unit="${unit.layer}-${unit.index}"]`)
  if (!map || !mark) return
  mark.focus({ preventScroll: true })
  // The bars at the top and bottom take up to 170 px. A unit too low for a short screen comes to its middle instead.
  const low = mark.getBoundingClientRect().bottom - map.getBoundingClientRect().top > innerHeight - 170
  const place = low ? mark : map
  place.scrollIntoView({ block: low ? 'center' : 'start', behavior: props.reduced ? 'auto' : 'smooth' })
}
/** Another layer changes what a phone draws. Keep its top in view if it slid under the section bar. */
async function pick(chosen?: Target) {
  const moved = chosen?.layer !== target.value?.layer
  target.value = chosen
  if (!compact.value || !moved) return
  await nextTick()
  if (explore.value && explore.value.getBoundingClientRect().top < 0) explore.value.scrollIntoView()
}
/** The recording skips the encoder, so a phone shows either the sensors or the memory onwards. */
const sensing = computed(() => target.value?.layer === 'input')
function sense(on: boolean) {
  if (on !== sensing.value) target.value = on ? { layer: 'input' } : undefined
}
const announcement = ref('')
watch(target, chosen => { announcement.value = isUnit(chosen) ? text.value.opened(unitName(chosen, props.lang)) : '' })
const lines = computed(() => {
  const t = text.value
  if (moment.value) {
    // An open input has no lines, because the encoder isn't recorded. Neither does a phone's sensor view.
    const bare = target.value?.layer === 'input' && (compact.value || isUnit(target.value))
    return bare ? t.dotsFlight : `${t.dotsFlight} ${t.linesFlight}`
  }
  if (pair.value && !differ.value) return t.same
  const what = pair.value ? `${t.differ(fmt.value.whole(differ.value), fmt.value.whole(parameterCount))} ${t.linesChange}` : isUnit(target.value) ? t.linesUnit : t.linesNone
  const layer = target.value?.layer
  return !layer || layer === 'encoder' || layer === 'memory' ? `${what} ${t.linesGate(t.gates[gate.value])}` : what
})
</script>

<template>
  <div ref="root">
    <dl v-if="tests[0] || best !== undefined" class="headline" data-testid="network-headline">
      <div v-if="tests[0]">
        <dt>{{ text.finishedOf[tests[0].key] }}</dt>
        <dd>{{ fmt.whole(tests[0].counts[0]!.finished) }} / {{ fmt.whole(tests[0].trials) }}</dd>
        <dd v-if="tests[0].counts[1]" class="versus">{{ text.versus(text.pilots[tests[0].counts[1].who], fmt.whole(tests[0].counts[1].finished), fmt.whole(tests[0].counts[1].trials)) }}</dd>
      </div>
      <div v-if="best !== undefined">
        <dt>{{ text.best }}</dt>
        <dd>{{ fmt.points(best) }}</dd>
        <dd class="versus">{{ text.scoreNote(fmt.whole(champion.population)) }}</dd>
      </div>
    </dl>
    <SectionNav :root :lang :reduced />
    <section data-section="map">
      <h3 class="visually-hidden" data-heading tabindex="-1">{{ text.mapLabel }}</h3>
      <div class="modes" role="group" :aria-label="text.modes">
        <button type="button" data-testid="network-mode-learned" :aria-pressed="mode === 'learned'" @click="mode = 'learned'">
          <strong>{{ text.learned }}</strong><em>{{ text.learnedCount }}</em><span>{{ text.learnedNote }}</span>
        </button>
        <button type="button" data-testid="network-mode-change" :aria-pressed="mode === 'change'" :disabled="!reference" @click="mode = 'change'">
          <strong>{{ text.change }}</strong><em v-if="reference">{{ text.changeCount[reference.kind] }}</em>
          <span>{{ reference ? text.changeNote : text.noChange }}</span>
        </button>
        <button type="button" data-testid="network-mode-memory" :aria-pressed="mode === 'memory'" :disabled="!flight" @click="mode = 'memory'">
          <strong>{{ text.recorded }}</strong><em>{{ text.recordedCount }}</em>
          <span>{{ flight ? text.recordedNote : guest.status ? text.noRecording : text.noRecordingLibrary }}</span>
        </button>
      </div>

      <div ref="explore" class="explore">
        <div class="figure">
          <div v-if="compact && !moment" class="stages">
            <button type="button" :disabled="!stage" :aria-label="text.previousLayer" @click="go(-1)"><span aria-hidden="true">‹</span></button>
            <strong>{{ stage ? text.layers[layers[stage - 1]!] : text.whole }}<small v-if="stage">{{ stage }} / {{ layers.length }}</small></strong>
            <button type="button" :disabled="stage === layers.length" :aria-label="text.nextLayer" @click="go(1)"><span aria-hidden="true">›</span></button>
          </div>
          <div v-else-if="compact" class="segments views" role="group" :aria-label="text.mapLabel">
            <button type="button" data-testid="network-view-input" :aria-pressed="sensing" @click="sense(true)">{{ text.layers.input }}</button>
            <button type="button" data-testid="network-view-memory" :aria-pressed="!sensing" @click="sense(false)">{{ text.layers.memory }}</button>
          </div>
          <NetworkMap v-model:compact="compact" :parameters="values" :gate :scale :lang :target :moment @select="pick" />
          <p class="visually-hidden" role="status">{{ announcement }}</p>
          <div v-if="moment && flight" class="transport" data-testid="network-recording" :data-seed="comparison!.seed"
            :data-moments="flight.moments.length" :data-missing="flight.missing">
            <button type="button" :aria-label="playing ? text.pause : ended ? text.restart : text.play" @click="toggle">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-if="playing" d="M6 4h4v16H6zM14 4h4v16h-4z" />
                <path v-else-if="!ended" d="M7 4l12 8-12 8z" />
                <path v-else class="arc" d="M3 11a9 9 0 1 1 1 6M3 4v7h7" />
              </svg>
            </button>
            <input type="range" min="0" :max="flight.end" step="1" :value="time" :aria-label="text.time"
              :aria-valuetext="`${fmt.plain(time / 1000)} ${text.seconds}`" @input="seek(($event.target as HTMLInputElement).valueAsNumber)"
              @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)">
            <span class="clock">{{ fmt.seconds(time) }} / {{ fmt.seconds(flight.end) }} {{ text.seconds }}</span>
            <span class="health">{{ text.hp }} <strong>{{ fmt.points(moment.hp) }}</strong></span>
          </div>
          <SampleReadings v-if="moment && flight" :moment :end="flight.end" :lang />
          <div class="legend">
            <p>{{ lines }}</p>
            <ul>
              <li>
                <svg viewBox="0 0 34 12" aria-hidden="true"><path class="line plus" d="M1 6h20" /><circle class="fill" cx="28" cy="6" r="5" /></svg>
                {{ pair ? text.increase : text.linkPositive }}
              </li>
              <li>
                <svg viewBox="0 0 34 12" aria-hidden="true"><path class="line minus" d="M1 6h20" /><circle class="ring" cx="28" cy="6" r="4.2" /></svg>
                {{ pair ? text.decrease : text.linkNegative }}
              </li>
              <li>{{ moment ? text.sizedFlight(fmt.plain(scale)) : text.sized(fmt.plain(scale)) }}</li>
            </ul>
          </div>
          <template v-if="moment && flight">
            <FlightMemory :moments="flight.moments" :looks="flight.sensed > 0" :time :lang :target
              @seek="seek" @open="target = { layer: 'memory', index: $event }" />
            <p class="flight-note">
              {{ outcome }} {{ text.cave(String(comparison!.seed)) }} {{ text.blank }}
              <template v-if="flight.sensed && flight.sensed < flight.moments.length">{{ text.missingLooks(fmt.whole(flight.moments.length - flight.sensed), fmt.whole(flight.moments.length)) }}</template>
              <template v-if="flight.missing">{{ text.missing(fmt.whole(flight.missing), fmt.whole(flight.missing + flight.moments.length)) }}</template>
            </p>
          </template>
        </div>
        <DetailPanel v-model:gate="gate" class="detail" :parameters="values" :scale :lang :target :moment :pair @select="target = $event" />
      </div>

    </section>

    <section class="band" data-section="matrix">
      <WeightsBand v-model:gate="gate" :values :scale :lang :target :pair @select="show" />
    </section>
    <section class="band" data-section="spread">
      <h3 data-heading tabindex="-1">{{ text.spread }}</h3>
      <BlockSpread :parameters :earlier :earlier-name="reference ? text.pilots[reference.kind] : ''" :lang :compact />
    </section>
    <div class="band">
      <ChampionFacts :bot :storage :champion :tests :lang :compact />
    </div>
  </div>
</template>

<style scoped>
h3 { margin: 0; font: italic 900 1.5rem/1.2 var(--display); color: var(--ink); }
.headline { display: flex; flex-wrap: wrap; gap: .8rem 2.6rem; margin: 1.1rem 0 0; }
.headline div { min-width: 0; display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: baseline; gap: 0 .8rem; }
.headline dt { grid-area: 1 / 2; color: var(--ink); font-weight: 800; }
.headline dd { margin: 0; color: var(--ink); font: italic 900 1.9rem/1.2 var(--display); font-variant-numeric: tabular-nums; }
.headline .versus { grid-column: 1 / -1; color: var(--muted); font: 600 .84rem/1.4 var(--body); }
.modes { display: grid; gap: .5rem; margin-top: 1rem; }
.modes button { display: grid; align-content: start; gap: .1rem; padding: .7rem 1rem .8rem; text-align: left; border-radius: 14px; }
.modes strong { font: italic 900 1.15rem/1.25 var(--display); }
.modes em { color: var(--muted); font-style: normal; font-size: .82rem; }
.modes span { margin-top: .25rem; color: var(--muted); font-weight: 600; font-size: .84rem; line-height: 1.4; }
.modes [aria-pressed=true] { border-color: var(--cyan); background: #143150; }
.modes [aria-pressed=true] strong { color: var(--cyan); }
.modes button:disabled { cursor: default; background: none; border-style: dashed; }
.modes button:disabled strong { color: var(--muted); }
.explore { scroll-margin-top: calc(var(--nav) + 1rem); display: grid; gap: 1.6rem; margin-top: 1.2rem; align-items: start; }
.explore > * { min-width: 0; }
.figure { padding: .7rem clamp(.4rem, 1.4cqi, 1.1rem) 1.1rem; border: 1px solid var(--line); border-radius: 14px; background: radial-gradient(ellipse at 60% 40%, #12284a, var(--deep) 74%); }
.stages { display: flex; align-items: center; gap: .5rem; margin-bottom: .3rem; }
.stages strong { flex: 1; text-align: center; color: var(--ink); font: italic 900 1.2rem/1.2 var(--display); }
.stages small { margin-left: .5rem; color: var(--muted); font: 700 .8rem/1 var(--body); }
.stages button { min-width: 2.75rem; font-size: 1.3rem; line-height: 1; }
.stages button:disabled { opacity: .35; cursor: default; }
.views { margin-bottom: .6rem; }
.transport { display: flex; align-items: center; gap: .7rem; margin-top: .5rem; }
.transport button { display: grid; place-items: center; min-width: 2.75rem; padding: .4rem; color: var(--cyan); }
.transport svg { width: 1.3rem; fill: currentColor; }
.transport .arc { fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.transport input { flex: 1; min-width: 2.5rem; height: 2.75rem; margin: 0; accent-color: var(--cyan); cursor: pointer; }
.clock, .health { white-space: nowrap; color: var(--ink); font-size: .84rem; font-variant-numeric: tabular-nums; }
.health { min-width: 3.8rem; }
.legend { display: grid; gap: .4rem 2rem; margin-top: .8rem; font-size: .82rem; }
.legend p { margin: 0; max-width: 66ch; }
.legend ul { display: flex; flex-wrap: wrap; gap: .3rem 1.4rem; margin: 0; padding: 0; list-style: none; }
.legend li { display: flex; align-items: center; gap: .5rem; }
.legend svg { width: 2.2rem; height: .8rem; flex: none; }
.line { fill: none; stroke-width: 2.6; }
.plus { stroke: var(--plus); }
.minus { stroke: var(--minus); stroke-dasharray: 4 3; }
.fill { fill: var(--plus); }
.ring { fill: none; stroke: var(--minus); stroke-width: 1.8; }
.flight-note { margin-top: .9rem; font-size: .82rem; max-width: 80ch; }
.band { margin-top: 2.4rem; padding-top: 1.7rem; border-top: 1px solid var(--line); }
@container inspector (max-width: 41.99rem) {
  .modes button:not([aria-pressed=true]):not(:disabled) span, .health { display: none; }
}
@container inspector (min-width: 42rem) {
  .modes { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
/* The rail starts where the map beside it still fits side by side. */
@container inspector (min-width: 74rem) {
  .explore { grid-template-columns: minmax(0, 1fr) 21rem; gap: 2rem; }
}
@media (min-height: 50rem) {
  @container inspector (min-width: 74rem) {
    .explore > * { position: sticky; top: calc(var(--nav) + 1rem); }
    /* A recording makes the map's column taller than the screen, which would hold the end of the details out of reach.
       They scroll by themselves above the bar at the bottom. The padding leaves room for focus rings. */
    .figure:has(> .transport) + .detail {
      top: calc(var(--nav) + .5rem); max-height: calc(100dvh - var(--nav) - 4rem);
      margin: -.5rem; padding: .5rem; overflow-y: auto; scrollbar-width: thin;
    }
  }
}
@media (forced-colors: active) {
  .plus, .minus, .ring { stroke: CanvasText; }
  .fill { fill: CanvasText; }
}
</style>
