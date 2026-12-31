<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onDeactivated, ref, watch, type Ref } from 'vue'
import { blocks } from '../brain-data/shape'
import { lookAngle, lookCount } from '../inspector/layout'
import { useCanvas } from '../inspector/useCanvas'
import type { Lang } from '../types'
import { copy } from './copy'
import { drawCave, face, ink, line, wornLook } from './drawing'
import type { Flight, Lesson, Point } from './lesson'
import Rich from './Rich'

const props = defineProps<{ lang: Lang, lesson: Lesson, reduced: boolean }>()
const look = inject(wornLook)!
const t = computed(() => copy[props.lang].brains)
const percent = computed(() => new Intl.NumberFormat(props.lang, { style: 'percent' }))
const earlier = computed(() => props.lesson.earlier)

function ending({ finished, hp, ms, progress }: Flight) {
  const words = {
    finished, hp, seconds: (ms / 1000).toLocaleString(props.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    // Rounding up would say that she got all the way.
    share: percent.value.format(Math.min(.99, Math.floor(progress * 100) / 100)),
  }
  return finished ? t.value.finish(words) : hp > 0 ? t.value.late(words) : t.value.crash(words)
}

/** The time in both flights. Infinity shows them whole. */
const clock = ref(Infinity)
let frame = 0
function stop() {
  cancelAnimationFrame(frame)
  clock.value = Infinity
}
function race() {
  cancelAnimationFrame(frame)
  const end = Math.max(props.lesson.flight.ms, earlier.value!.flight.ms)
  const start = performance.now()
  // Long flights go faster, so a race takes eight seconds at most.
  const speed = Math.max(1, end / 8000)
  const go = (now: number) => {
    clock.value = Math.max(0, now - start) * speed
    if (clock.value > end) stop()
    else frame = requestAnimationFrame(go)
  }
  frame = requestAnimationFrame(go)
}
onDeactivated(stop)
onBeforeUnmount(stop)
watch(() => [props.lesson, props.reduced], stop)

const canvases = [ref<HTMLCanvasElement>(), ref<HTMLCanvasElement>()]
const set = (side: number) => (element: unknown) => { canvases[side]!.value = element as HTMLCanvasElement | undefined }
const tall = (width: number) => {
  const { cave } = props.lesson.flight
  return Math.max(110, Math.min(200, width * cave.height / cave.length))
}
const flights = computed(() => earlier.value ? [earlier.value.flight, props.lesson.flight] : [props.lesson.flight])
canvases.forEach((canvas, side) => useFlight(canvas, () => flights.value[side], side))
function useFlight(canvas: Ref<HTMLCanvasElement | undefined>, get: () => Flight | undefined, side: number) {
  useCanvas(canvas, tall, () => [get(), clock.value, look.value], (context, width) => {
    const flight = get()
    if (!flight) return
    const { X, Y } = drawCave(context, flight.cave, width, tall(width))
    const flown = flight.path.filter(([ms]) => ms <= clock.value)
    const [, x, y] = flown.at(-1)!
    // Dashes tell the two apart without colour.
    const old = side === 0 && !!earlier.value
    context.strokeStyle = old ? ink.rose : ink.cyan
    context.lineWidth = 2.5
    if (old) context.setLineDash([6, 6])
    line(context, flown.map(([, x, y]): Point => [x, y]), X, Y)
    context.setLineDash([])
    face(context, look.value, flown.length < flight.path.length ? 'focus' : flight.finished ? 'proud' : 'tired', X(x), Y(y), 28)
  })
}

type View = 'before' | 'today' | 'change'
const view = ref<View>('today')
watch(() => props.lesson, () => { view.value = 'today' })
const map = ref<HTMLCanvasElement>()
const [columns, rows] = [88, 76]
watch([map, view, () => props.lesson], () => {
  const context = map.value?.getContext('2d')
  if (!context) return
  const { weights } = props.lesson
  const image = context.createImageData(columns, rows)
  for (let i = 0; i < weights.length; i++) {
    const old = earlier.value?.weights[i]
    const value = view.value === 'today' || old === undefined ? weights[i]! : view.value === 'before' ? old : weights[i]! - old
    const strength = Math.min(1, Math.abs(value) / .5)
    const colour = value > 0 ? [109, 232, 255] : [255, 142, 168]
    colour.forEach((part, channel) => { image.data[i * 4 + channel] = 8 + (part - 8) * strength })
    image.data[i * 4 + 3] = 255
  }
  context.putImageData(image, 0, 0)
}, { flush: 'post' })

const same = computed(() => {
  const { weights } = props.lesson
  let count = 0
  for (let i = 0; i < weights.length; i++) if (weights[i] === earlier.value?.weights[i]) count++
  return { count, share: count / weights.length }
})
/** The beam weight of the first layer that moved most. */
const moved = computed(() => {
  if (!earlier.value) return
  const { rows, cols, w } = blocks[0]!
  let best = w
  const gap = (i: number) => Math.abs(props.lesson.weights[i]! - earlier.value!.weights[i]!)
  for (let row = 0; row < rows; row++) for (let col = 0; col < lookCount; col++) if (gap(w + row * cols + col) > gap(best)) best = w + row * cols + col
  const before = earlier.value.weights[best]!
  const now = props.lesson.weights[best]!
  const angle = (lookAngle((best - w) % cols)! + 360) % 360
  const limit = Math.max(1, Math.abs(before), Math.abs(now))
  return { before, now, beam: Math.round(angle / 45) % 8, at: (value: number) => 50 + 48 * value / limit + '%' }
})
const effect = computed(() => {
  const { before, now } = moved.value!
  return before * now < 0 ? t.value.flip : Math.abs(now) > Math.abs(before) ? t.value.more : t.value.less
})
const exact = (value: number) => value.toLocaleString(props.lang, { minimumFractionDigits: 3, maximumFractionDigits: 3 }).replace('-', '−')
</script>

<template>
  <div class="two">
    <figure v-for="(flight, side) in flights" :key="side">
      <h3 :class="earlier && !side ? 'old' : 'now'">{{ earlier && !side ? t.before[earlier.kind] : t.today(lesson.generation) }}</h3>
      <div><canvas :ref="set(side)" role="img" :aria-label="ending(flight)" /></div>
      <p><strong>{{ ending(flight) }}</strong></p>
    </figure>
    <p v-if="!earlier">{{ t.onlyNote }}</p>
  </div>
  <template v-if="earlier">
    <p v-if="!reduced"><button type="button" class="ghost" data-testid="learn-race" @click="race">{{ t.again }}</button></p>
    <p data-testid="learn-tests"><Rich :text="t.tests(earlier.tests, lesson.tests)" /> <template v-if="lesson.tests < earlier.tests">{{ t.worse }}</template></p>
  </template>
  <div class="two">
    <figure class="box">
      <h3>{{ t.map }}</h3>
      <div v-if="earlier" class="seg" role="group" :aria-label="t.view">
        <button type="button" :aria-pressed="view === 'before'" @click="view = 'before'">{{ t.short[earlier.kind] }}</button>
        <button type="button" :aria-pressed="view === 'today'" @click="view = 'today'">{{ t.now }}</button>
        <button type="button" :aria-pressed="view === 'change'" data-testid="learn-change" @click="view = 'change'">{{ t.change }}</button>
      </div>
      <canvas ref="map" class="map" :width="columns" :height="rows" role="img" :aria-label="t.map" />
      <ul class="keys"><li v-for="(key, i) in view === 'change' ? t.moved : t.value" :key="key"><i v-if="i < 2" :style="{ '--c': i ? 'var(--rose)' : 'var(--cyan)' }" />{{ key }}</li></ul>
    </figure>
    <div v-if="earlier && moved">
      <p class="fact" data-testid="learn-same">{{ t.same(percent.format(same.share)) }}</p>
      <p>{{ t.shared[earlier.kind](same.count.toLocaleString(lang)) }} {{ same.share > .05 ? t.family[earlier.kind] : t.other }}</p>
      <p v-if="same.share > .05" class="soft">{{ t.gone }}</p>
      <h3>{{ t.one }}</h3>
      <p>{{ t.beam(t.beams[moved.beam]!) }}</p>
      <p class="number"><b class="old">{{ t.then }}</b><span :style="{ '--v': moved.at(moved.before), '--c': 'var(--rose)' }" aria-hidden="true" /><b>{{ exact(moved.before) }}</b></p>
      <p class="number"><b class="now">{{ t.now }}</b><span :style="{ '--v': moved.at(moved.now), '--c': 'var(--cyan)' }" aria-hidden="true" /><b>{{ exact(moved.now) }}</b></p>
      <p>{{ effect }} {{ t.careful }}</p>
    </div>
  </div>
</template>

<style scoped>
.old { color: var(--rose); } .now { color: var(--cyan); }
.map { aspect-ratio: 88 / 76; border-radius: .4rem; image-rendering: pixelated; }
.fact { color: var(--gold); font: italic 900 2.4rem/1.05 var(--display); }
.two > div > * + * { margin-top: .7rem; }
.two > div > h3 { margin-top: 1.4rem; }
.number { display: grid; grid-template-columns: 6.2rem 1fr 3.6rem; gap: .6rem; align-items: center; font-variant-numeric: tabular-nums; }
.number > :last-child { text-align: right; }
.number span { position: relative; height: .5rem; border-radius: .3rem; background: #1c2f52; }
.number span::before { content: ''; position: absolute; left: 50%; top: -.3rem; bottom: -.3rem; width: 2px; background: #6f8bb4; }
.number span::after { content: ''; position: absolute; top: 50%; left: var(--v); width: 1.1rem; height: 1.1rem; margin: -.55rem; border-radius: 50%; background: var(--c); }
@media (forced-colors: active) { .number span { forced-color-adjust: none; } }
</style>
