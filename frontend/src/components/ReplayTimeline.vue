<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { fitMarks, flightMarks, markSize, type FlightMark } from '../flightMarks'
import type { Look } from '../stage/replay'
import type { FlightEvent, Lang } from '../types'
import Portrait from '../shell/Portrait.vue'
import Icon from './Icon.vue'
import MarkIcon from './MarkIcon.vue'

const props = defineProps<{
  time: number, duration: number, playing: boolean, frozen: boolean, lang: Lang, format: (ms: number) => string
  changingPilot?: boolean
  /** What was recorded about the followed pilot. Old recordings have none, so they show no marks. */
  events?: FlightEvent[]
  /** Whose flight this is. Her face travels along the slider. */
  look?: Look
  /** Just Play, the slider and what the slot adds. The time and the speed are in the flight options then. */
  compact?: boolean
}>()
const speed = defineModel<number>('speed', { required: true })
const emit = defineEmits<{ toggle: [], seek: [ms: number] }>()
const keyId = useId()
const t = computed(() => props.lang === 'fr' ? {
  speed: 'Vitesse de lecture', position: 'Position de lecture',
  play: 'Lire le vol', pause: 'Suspendre la lecture', replay: 'Revoir le vol',
  // The same words as beside the portrait.
  key: 'Repères de ce vol', checkpoint: 'Point franchi', finish: 'Arrivée', impact: 'Choc', loss: 'Zéro PV', at: ' à ', colon: ' : ',
} : {
  speed: 'Playback speed', position: 'Playback position',
  play: 'Play flight', pause: 'Pause playback', replay: 'Replay flight',
  key: 'Marks in this flight', checkpoint: 'Checkpoint', finish: 'Finish', impact: 'Impact', loss: 'Out of HP', at: ' at ', colon: ': ',
})
const ended = computed(() => !props.changingPilot && !props.playing && props.time >= props.duration)
const playLabel = computed(() => ended.value ? t.value.replay : props.playing ? t.value.pause : t.value.play)

const marks = computed(() => flightMarks(props.events))
const kinds: FlightMark['kind'][] = ['checkpoint', 'finish', 'impact', 'loss']
const track = ref<HTMLElement>()
const room = ref(8)
const shown = computed(() => fitMarks(marks.value, props.duration, room.value))
// The mark that the flight stands on. Its word lights up in the key.
const at = computed(() => marks.value.find(mark => mark.t === props.time))

/** Moves by 100 ms, and stops at a mark on the way. */
function step(by: number) {
  const next = props.time + by
  const between = marks.value.map(mark => mark.t).filter(ms => by > 0 ? ms > props.time && ms < next : ms < props.time && ms > next)
  emit('seek', between.length ? by > 0 ? Math.min(...between) : Math.max(...between) : next)
}
/** A tap on a mark goes to its exact time. A drag that ends beside one stays where it is. A touch on a slider sends no click. */
let pressed = Infinity
function release({ clientX }: PointerEvent) {
  if (Math.abs(clientX - pressed) > 6) return
  const { left, width } = track.value!.getBoundingClientRect()
  const near = shown.value.map(mark => ({ t: mark.t, gap: Math.abs(left + width * mark.at / 100 - clientX) }))
    .sort((a, b) => a.gap - b.gap)[0]
  if (near && near.gap <= 16) emit('seek', near.t)
}
// Name what is on the slider, with every time, also of marks that had to give way. A kind that
// lost all its marks on a narrow slider stays for screen readers alone.
const key = computed(() => kinds.flatMap(kind => {
  const found = marks.value.filter(mark => mark.kind === kind)
  if (!found.length) return []
  const times = found.map(({ number, t: ms }) => (number ? number + t.value.at : '') + props.format(ms) + ' s').join(', ')
  const drawn = shown.value.some(mark => mark.kind === kind)
  return [{ id: keyId + kind, kind, drawn, number: found[0]!.number, word: t.value[kind], times: t.value.colon + times }]
}))

let observer: ResizeObserver | undefined
onMounted(() => {
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = track.value!
    if (clientHeight) room.value = clientWidth / clientHeight
  })
  observer.observe(track.value!)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div class="timeline" :class="{ compact }">
    <button type="button" :aria-label="playLabel" :title="playLabel" :disabled="frozen" @click="emit('toggle')">
      <Icon :name="ended ? 'restart' : playing ? 'pause' : 'play'" />
    </button>
    <div class="scrub">
      <input type="range" min="0" :max="duration" step="1" :value="time" :aria-label="t.position"
        :aria-describedby="key.map(item => item.id).join(' ') || undefined" :style="{ '--at': 100 * time / duration + '%' }"
        :aria-valuetext="format(time) + ' s' + (at ? ', ' + t[at.kind] + (at.number ? ' ' + at.number : '') : '')"
        @pointerdown="pressed = $event.clientX" @pointerup="release" @input="emit('seek', ($event.target as HTMLInputElement).valueAsNumber)"
        @keydown.left.prevent="step(-100)" @keydown.right.prevent="step(100)">
      <span v-if="look" class="face" aria-hidden="true"><Portrait :look :style="{ left: 100 * time / duration + '%' }" /></span>
      <span ref="track" class="marks" aria-hidden="true" :style="{ '--course': markSize.course, '--health': markSize.health }">
        <MarkIcon v-for="mark in shown" :key="mark.kind + mark.t" :kind="mark.kind" :number="mark.number"
          :class="mark.kind === 'checkpoint' || mark.kind === 'finish' ? 'course' : 'health'" :style="{ left: mark.at + '%' }" />
      </span>
    </div>
    <slot v-if="compact" />
    <span v-if="!compact" class="clock">{{ format(time) }}<span class="total"> / {{ format(duration) }}</span> s</span>
    <select v-if="!compact" v-model.number="speed" :aria-label="t.speed">
      <option v-for="rate in [0.25, 0.5, 1, 2]" :key="rate" :value="rate">{{ rate.toLocaleString(lang) }}×</option>
    </select>
    <ul v-if="key.length" class="key" :aria-label="t.key" data-testid="flight-key">
      <li v-for="{ id, kind, drawn, number, word, times } in key" :id :key="kind" :class="{ 'visually-hidden': !drawn, now: at?.kind === kind }">
        <MarkIcon v-if="drawn" :kind :number />{{ word }}<span class="visually-hidden">{{ times }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.timeline {
  --scrub: 3rem; --button: 2.5rem;
  position: relative; display: grid; grid-template-columns: auto minmax(4rem, 1fr) auto auto; align-items: center; column-gap: .75rem; min-width: 0;
}
button, select {
  display: inline-flex; align-items: center; justify-content: center; height: var(--button); padding: .4rem .75rem;
  color: var(--muted); background: var(--void); border: 1px solid var(--edge); border-radius: .45rem; font-size: .84rem; font-weight: 800;
}
button { width: 2.5rem; padding: 0; color: var(--cyan); background: none; font-size: 1rem; }
button:hover:not(:disabled) { color: white; background: #1a2f51; }
button:disabled { opacity: .55; }
/* Three lanes: the course above, Pip in the middle, HP below. The whole height drags her. */
.scrub { position: relative; min-width: 0; }
.scrub input {
  --thumb: calc(var(--scrub) / 3); display: block; appearance: none; width: 100%; height: var(--scrub); margin: 0;
  padding: calc(var(--scrub) * .08) 0 0; background: none; cursor: pointer;
}
/* A tight ring, clear of the key just below. */
.scrub input:focus-visible { outline-offset: 0; }
.scrub input::-webkit-slider-runnable-track { height: .4rem; border-radius: 1rem; background: linear-gradient(90deg, var(--cyan) var(--at), #2a3e62 var(--at)); }
.scrub input::-moz-range-track { height: .4rem; border-radius: 1rem; background: linear-gradient(90deg, var(--cyan) var(--at), #2a3e62 var(--at)); }
.scrub input::-webkit-slider-thumb { appearance: none; width: var(--thumb); height: var(--thumb); margin-top: calc(.2rem - var(--thumb) / 2); border-radius: 50%; background: white; border: 3px solid var(--cyan); }
.scrub input::-moz-range-thumb { box-sizing: border-box; width: var(--thumb); height: var(--thumb); border-radius: 50%; background: white; border: 3px solid var(--cyan); }
/* Pip's face, or the plain thumb under it, moves between these two edges. */
:is(.face, .marks) { position: absolute; inset: 0 calc(var(--scrub) / 6); pointer-events: none; }
/* Pip's face covers the thumb. The marks lie over its edges, so none of them hides behind her. */
.face > * {
  --portrait: calc(var(--scrub) * .54); position: absolute; top: 50%; transform: translate(-50%, -50%); border: 2px solid var(--cyan); border-radius: 50%;
  background: radial-gradient(circle at 54% 60%, #4179ab, #122d4e 64%, #091733);
}
.marks svg { position: absolute; transform: translateX(-50%); }
.marks .course { top: 0; font-size: calc(var(--scrub) * var(--course)); }
.marks .health { bottom: 0; font-size: calc(var(--scrub) * var(--health)); }
.clock { font-variant-numeric: tabular-nums; white-space: nowrap; color: white; }
.key { grid-column: 2 / -1; display: flex; flex-wrap: wrap; gap: .1rem .9rem; margin: 0; padding: .25rem 0 0; list-style: none; font-size: .78rem; line-height: 1.2rem; }
.key li { display: flex; align-items: center; gap: .35rem; }
.key svg { font-size: 1rem; }
.key .now { color: white; text-decoration: underline; text-decoration-color: var(--cyan); text-decoration-thickness: 2px; text-underline-offset: .22em; }
/* On its own row, the key's line stays there for a flight without marks, so the buttons below never move. */
.timeline.compact { --button: 2.75rem; grid-template: auto minmax(1.3rem, auto) / auto minmax(4rem, 1fr) auto; column-gap: .5rem; }
.compact > button { width: 2.75rem; }
.compact .key { grid-column: 1 / -1; padding: 0 .15rem; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
/* Beside other buttons, the key hangs below the slider. They stay level with it, and Training keeps the line free. */
@media (min-width: 60.01rem) { .timeline:not(.compact) .key { position: absolute; top: 100%; left: 0; flex-wrap: nowrap; white-space: nowrap; } }
/* The narrowest phones with Larger text need two lines for three kinds of mark. Training reserves the same. */
@container flight (max-width: 17.5rem) { .timeline.compact { grid-template-rows: auto minmax(2.75rem, auto); } }
/* Held sideways, the slider keeps its height with Larger text, so the cave stays tall enough. */
@media (min-width: 34rem) and (max-height: 33rem) { .timeline.compact { --scrub: min(3rem, 44px); --button: min(2.75rem, 44px); } }
/* Forced colours drop the gradient that draws the track. */
@media (forced-colors: active) {
  .face > * { border-color: CanvasText; background: Canvas; }
  .key .now { text-decoration-color: CanvasText; }
  .scrub input::-webkit-slider-runnable-track { forced-color-adjust: none; outline: 1px solid CanvasText; background: linear-gradient(90deg, CanvasText var(--at), Canvas var(--at)); }
  .scrub input::-moz-range-track { forced-color-adjust: none; outline: 1px solid CanvasText; background: linear-gradient(90deg, CanvasText var(--at), Canvas var(--at)); }
  .scrub input::-webkit-slider-thumb { forced-color-adjust: none; border-color: CanvasText; background: Canvas; }
  .scrub input::-moz-range-thumb { forced-color-adjust: none; border-color: CanvasText; background: Canvas; }
}
</style>
