<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { blocks, dimensions } from '../brain-data/shape'
import { gateRay, lookAngle, lookCount, lookRange, sensorActivity, sensorColor, travelRay } from '../sensors'
import { radius as bodyRadius } from '../stage/hitbox'
import { useCanvas } from '../inspector/useCanvas'
import type { Lang } from '../types'
import { powers, type Thought } from './brain'
import { copy, jetPowers, jets } from './copy'
import { drawCave, face, ink, poseAt, textSize, wornLook } from './drawing'
import type { Lesson } from './lesson'
import Rich from './Rich'

const props = defineProps<{ lang: Lang, lesson: Lesson, thoughts: Thought[], own: boolean }>()
const look = inject(wornLook)!
const t = computed(() => copy[props.lang].thought)
const percent = computed(() => new Intl.NumberFormat(props.lang, { style: 'percent' }))
const last = computed(() => props.thoughts.length - 1)
const at = ref(0)
const row = ref(0)
let timer: ReturnType<typeof setInterval> | undefined
const playing = ref(false)
watch(() => props.lesson, () => { stop(); at.value = Math.round(last.value * .4) }, { immediate: true })

function stop() {
  clearInterval(timer)
  playing.value = false
}
function play() {
  if (playing.value) return stop()
  if (at.value >= last.value) at.value = 0
  playing.value = true
  // Half speed, so that each thought can be followed.
  timer = setInterval(() => { if (at.value >= last.value) stop(); else at.value++ }, 1000 / 15)
}
onDeactivated(stop)
onBeforeUnmount(stop)

const thought = computed(() => props.thoughts[at.value]!)
const power = computed(() => powers(thought.value.answers))
const strongest = computed(() => power.value.indexOf(Math.max(...power.value)))
/** The short beam that ends soonest. */
const nearest = computed(() => {
  const short = thought.value.inputs.slice(0, 16)
  const least = Math.min(...short)
  return least < .999 ? short.indexOf(least) : undefined
})
const near = computed(() => nearest.value === undefined ? t.value.far : t.value.near(t.value.where[Math.round(lookAngle(nearest.value)! / 45) % 8]!))
const seconds = computed(() => t.value.seconds((at.value / 30).toLocaleString(props.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })))
const now = computed(() => {
  const most = power.value[strongest.value]!
  // A push that reads as 0% is no push.
  return near.value + ' ' + (most < .005 ? t.value.drifts : t.value.strongest(jets[props.lang][strongest.value]!, percent.value.format(most)))
})
// While the flight plays, the row's text would change 15 times a second. Keep the last one to read.
const told = ref('')
watch([row, () => props.lang, () => playing.value ? undefined : thought.value], () => {
  const list = jetPowers[props.lang](power.value.map(value => percent.value.format(value)))
  told.value = [t.value.senses(near.value.replaceAll('**', '')), t.value.mixes, t.value.remembers, t.value.decides, t.value.blows(list)][row.value]!
}, { immediate: true })

// Speak a row when the player opens it. The slider moves the text too often to read it out each time.
const spoken = ref('')
watch(row, () => { spoken.value = told.value })
// An old text must not stay beside the new one. Emptying it says nothing.
watch([() => props.lang, at], () => { spoken.value = '' })

const flight = ref<HTMLCanvasElement>()
useCanvas(flight, () => 250, () => [thought.value, look.value, props.lang], (context, width) => {
  const { cave } = props.lesson.flight
  const scale = 250 / cave.height
  const [x, y] = poseAt(props.lesson.flight, at.value)
  const left = width / scale >= cave.length ? 0 : Math.max(0, Math.min(cave.length - width / scale, x - width / scale * .35))
  const { X, Y } = drawCave(context, cave, width, 250, left, scale, [t.value.gate, t.value.finish], textSize(.75))
  // This lesson plays screen courses. Undo the two speed and marker
  // scales for the moving beams. Rounded lesson samples are approximate.
  const inputs = thought.value.inputs
  const speed = (value: number) => .1 * value / Math.max(1e-6, 1 - Math.abs(value))
  const vx = speed(inputs[22]!), vy = speed(inputs[23]!)
  const travel = Math.hypot(vx, vy) > .001 ? Math.atan2(vy, vx) : 0
  const gate = Math.atan2(inputs[25]! * 22, inputs[24]! * 60)
  const beams: { angle: number; reach: number; heat: number; closest: boolean }[] = []
  for (let i = 0; i < lookCount; i++) {
    // A clipped marker offset cannot reconstruct a true direction. Never
    // draw a guessed line across rock in this input-only lesson.
    if (i === gateRay && (Math.abs(inputs[24]!) >= 1 || Math.abs(inputs[25]!) >= 1)) continue
    const range = lookRange(i)!
    const angle = i === travelRay ? travel : i === gateRay ? gate : lookAngle(i)! * Math.PI / 180
    const reading = thought.value.inputs[i]!
    beams.push({ angle, reach: range * reading, heat: sensorActivity(reading, range, bodyRadius), closest: i === nearest.value })
  }
  beams.sort((a, b) => a.heat - b.heat || (a.closest ? 1 : 0) - (b.closest ? 1 : 0))
  for (const { angle, reach, heat, closest } of beams) {
    context.strokeStyle = sensorColor(heat, closest ? 1 : .42 + .52 * heat)
    context.lineWidth = closest ? 3 : 1.1 + 1.2 * heat
    context.beginPath()
    context.moveTo(X(x), Y(y))
    context.lineTo(X(x + Math.cos(angle) * reach), Y(y + Math.sin(angle) * reach))
    context.stroke()
  }
  face(context, look.value, 'focus', X(x), Y(y), 46)
})

const pitch = 102
const network = ref<HTMLCanvasElement>()
const weight = (name: string) => blocks.find(block => block.name === name)!.w
const starts = [weight('encoder'), weight('candidate'), weight('decoder'), weight('output')]
useCanvas(network, () => pitch * 4 + 62, () => [thought.value, props.lesson], (context, width, colours) => {
  const { inputs, encoder, memory, decoder } = thought.value
  const layers = [inputs, encoder, memory, decoder, thought.value.answers]
  const x = layers.map((values, k) => values.map((_, i) => k === 4 ? width * (i + .5) / values.length : 12 + (width - (k === 2 ? 52 : 24)) * (i + .5) / values.length))
  const y = layers.map((_, k) => k * pitch + (k === 4 ? 42 : 44))
  starts.forEach((start, k) => {
    const [from, to] = [dimensions[k]!, dimensions[k + 1]!]
    const links = Array.from({ length: from * to }, (_, i) => ({ value: props.lesson.weights[start + i]! * layers[k]![i % from]!, from: i % from, to: Math.floor(i / from) }))
      .sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 150)
    const top = Math.abs(links[0]!.value) || 1
    for (const link of links.reverse()) {
      const size = Math.abs(link.value) / top
      context.globalAlpha = .06 + .75 * size ** 2
      context.strokeStyle = link.value > 0 ? ink.cyan : ink.rose
      context.lineWidth = .6 + 1.8 * size
      context.beginPath()
      context.moveTo(x[k]![link.from]!, y[k]! + 8)
      context.lineTo(x[k + 1]![link.to]!, (k + 1) * pitch - 3)
      context.stroke()
    }
  })
  context.globalAlpha = 1
  layers.slice(0, 4).forEach((values, k) => {
    const largest = Math.min(6, (width - 40) / values.length / 2 - .6)
    values.forEach((value, i) => {
      context.beginPath()
      context.arc(x[k]![i]!, y[k]!, Math.max(1.4, largest * Math.sqrt(Math.min(1, Math.abs(value)))), 0, 7)
      context.fillStyle = ink.cyan
      context.strokeStyle = ink.rose
      context.lineWidth = 1.6
      if (value >= 0) context.fill()
      else context.stroke()
    })
  })
  // The notes go back into the next thought.
  context.strokeStyle = context.fillStyle = ink.gold
  context.lineWidth = 2.5
  context.beginPath()
  context.arc(width - 20, y[2]!, 12, Math.PI * .75, Math.PI * 2.9)
  context.stroke()
  context.beginPath()
  context.moveTo(width - 36, y[2]! + 3)
  context.lineTo(width - 25, y[2]! + 4)
  context.lineTo(width - 31, y[2]! + 13)
  context.fill()
  thought.value.answers.forEach((answer, i) => {
    const value = Math.abs(answer)
    const size = 7 + 8 * value
    context.save()
    context.translate(x[4]![i]! - 16, y[4]! + 2)
    context.rotate((i === 0 ? (answer < 0 ? 180 : 0) : (answer < 0 ? 90 : -90)) * Math.PI / 180)
    context.fillStyle = value > .01 ? ink.gold : '#7f97bd'
    context.beginPath()
    for (const [a, b] of [[1, 0], [0, -.8], [0, -.35], [-1, -.35], [-1, .35], [0, .35], [0, .8]] as const) context.lineTo(a * size, b * size)
    context.fill()
    context.restore()
    const text = answer.toLocaleString(props.lang, { signDisplay: 'always', maximumFractionDigits: 2 })
    context.fillStyle = colours('color')
    context.font = `800 ${textSize(.81)}px Manrope, sans-serif`
    context.fillText(text, Math.min(x[4]![i]! + 2, width - context.measureText(text).width), y[4]! + 7)
  })
})
</script>

<template>
  <div class="two think">
    <figure>
      <div><canvas ref="flight" role="img" :aria-label="t.flight" /></div>
      <div class="player">
        <button type="button" :aria-label="playing ? t.pause : t.play" @click="play"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'" /></svg></button>
        <input v-model.number="at" type="range" min="0" :max="last" :aria-label="t.time" :aria-valuetext="seconds" data-testid="learn-time">
        <span aria-hidden="true">{{ seconds }}</span>
      </div>
      <p data-testid="learn-now"><Rich :text="now" /></p>
      <p class="kind">{{ own ? t.mine : t.theirs }}</p>
    </figure>
    <div>
      <div class="net">
        <canvas ref="network" role="img" :aria-label="t.network" />
        <button v-for="([name, size], i) in t.rows" :key="name" type="button" :style="{ top: i * pitch + 'px' }" :aria-pressed="row === i" @click="row = i"><span>{{ name }}</span><small>{{ size }}</small></button>
      </div>
      <ul class="keys">
        <li><i style="--c: var(--cyan)" />{{ t.keys[0] }}</li><li><i class="ring" style="--c: var(--rose)" />{{ t.keys[1] }}</li><li>{{ t.keys[2] }}</li>
      </ul>
    </div>
    <div class="told">
      <h3>{{ t.rows[row]![0] }}</h3>
      <p data-testid="learn-told">{{ told }}</p>
      <p class="visually-hidden" aria-live="polite">{{ spoken }}</p>
      <p class="soft">{{ t.tap }}</p>
    </div>
  </div>
</template>

<style scoped>
.player { display: flex; align-items: center; gap: .7rem; }
.player button { flex: none; display: grid; place-items: center; width: 2.9rem; height: 2.9rem; border: 1px solid var(--edge); border-radius: .6rem; background: #10264a; color: var(--cyan); }
svg { width: 1.3rem; fill: currentColor; }
.player input { flex: 1; min-width: 0; height: 2.75rem; }
.player span { min-width: 3.4rem; text-align: right; font-variant-numeric: tabular-nums; }
figure p { min-height: 3em; }
.kind { min-height: 0; }
.net { position: relative; }
.net button { position: absolute; left: 0; right: 0; display: flex; align-items: flex-start; justify-content: space-between; height: 62px; padding: 0 .2rem; border: 0; border-radius: .6rem; background: none; text-align: left; font-weight: 800; font-size: .92rem; line-height: 1.35; }
.net button small { color: var(--muted); font-weight: 600; font-size: .84rem; }
.net button > * { padding: .12rem .4rem; }
.net button:hover { background: #6de8ff12; }
.net [aria-pressed=true] { box-shadow: inset 0 0 0 2px var(--cyan); }
.told { min-height: 11rem; }
.told h3 { color: var(--cyan); }
.told p + p { margin-top: .4rem; }
@container learn (min-width: 46rem) {
  .think { grid-template-rows: auto 1fr; }
  .think > :nth-child(2) { grid-column: 2; grid-row: 1 / 3; }
}
@media (forced-colors: active) { .net [aria-pressed=true] { outline: 2px solid Highlight; } }
</style>
