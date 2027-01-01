<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Look } from '../guest'
import { drawPortrait } from '../stage/pipPortrait'
import { performer, type ActName } from '../workshop/performance'
import { createScene, type WorkshopScene } from '../workshop/scene'
import { turntable } from '../workshop/turntable'
import { createVoice } from '../workshop/voice'

/** Pip hovers beside her cards, alive as in her Workshop: she looks, chats, answers a tap and turns with a drag. */
const props = defineProps<{ look: Look; label: string; reduced: boolean; use2d?: boolean }>()
const host = ref<HTMLElement>(), flat = ref<HTMLCanvasElement>()
const live = ref(false), slow = ref(false)
const animated = computed(() => !props.reduced && !slow.value)
const stand = turntable(), voice = createVoice(), pip = performer(voice)
let scene: WorkshopScene | undefined
let frame = 0, last = 0, busy = false, flung = false, light = false, load = 16
let gaze: { x: number; y: number; until: number } | undefined
let turning: ReturnType<typeof setTimeout> | undefined

function start() {
  if (scene || props.use2d || !host.value) return
  // A canvas never gets a second context, so each start brings its own.
  const canvas = document.createElement('canvas'), made = createScene(canvas)
  if (!made) return
  canvas.addEventListener('webglcontextlost', () => { if (scene === made) stop() })
  scene = made
  if (light) scene.lighten()
  scene.dress(props.look, false)
  host.value.replaceChildren(canvas)
  live.value = true
  fit()
  wake()
}
function stop() {
  const old = scene
  scene = undefined
  cancelAnimationFrame(frame)
  frame = last = 0
  host.value?.replaceChildren()
  live.value = false
  old?.dispose()
}
function fit() {
  const { clientWidth: width = 0, clientHeight: height = 0 } = host.value ?? {}
  if (!scene || !width || !height) return
  scene.resize(width, height, light ? 1 : Math.min(2, devicePixelRatio), false)
  // Resizing clears the canvas. Draw before the browser shows it.
  draw(0)
}
function draw(ms: number) {
  if (!scene) return
  stand.advance(ms)
  if (flung && Math.abs(stand.spin) < 140) {
    flung = false
    if (animated.value) pip.react('dizzy', true)
  }
  const { expression: resting, accessory } = props.look, look = gaze && performance.now() < gaze.until ? gaze : undefined
  const pose = pip.advance(ms, { resting, accessory, yaw: stand.yaw, spin: stand.spin, look, animated: animated.value })
  busy = scene.advance(animated.value ? ms : 0, pose) || !!pip.doing
  scene.pose(pose, stand.yaw, stand.pitch)
  scene.render()
}
function tick(now: number) {
  frame = 0
  const ms = last ? Math.min(100, now - last) : 0
  last = now
  draw(ms)
  if (ms) pace(ms)
  if (animated.value || busy || stand.moving || stand.held) wake()
  if (!frame) last = 0
}
function wake() { if (!frame && scene && !document.hidden) frame = requestAnimationFrame(tick) }
/** Well under 30 frames a second. She drops the extras first, and then she only moves when she answers. */
function pace(ms: number) {
  load += (ms - load) * .04
  if (load < 36) return
  load = 16
  if (light) slow.value = true
  else {
    light = true
    scene?.lighten()
    fit()
  }
}

function react(act: ActName) {
  if (scene) stand.show('front', animated.value)
  // Without a scene she still answers with her voice.
  pip.react(act, animated.value && live.value)
  wake()
}
/** She follows what the player moves, so she looks at a card on its way to her. */
function watchOut(x: number, y: number) {
  const box = host.value?.getBoundingClientRect()
  if (!scene || !animated.value || !box?.width) return
  const { x: faceX, y: faceY } = scene.face(), near = (offset: number) => Math.max(-1, Math.min(1, offset * 2))
  gaze = { x: near((x - box.left) / box.width - faceX), y: near(faceY - (y - box.top) / box.height), until: performance.now() + 1500 }
  wake()
}

let hold: { x: number; at: number; path: number } | undefined
function grab(event: PointerEvent) {
  if (!event.isPrimary || event.button) return
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  hold = { x: event.clientX, at: event.timeStamp, path: 0 }
  flung = false
  clearTimeout(turning)
  stand.grab()
  pip.touch()
  wake()
}
function drag(event: PointerEvent) {
  if (!hold || !event.isPrimary) return
  const dx = event.clientX - hold.x
  stand.drag(dx * 200 / (host.value?.clientWidth || 400), 0, event.timeStamp - hold.at)
  hold = { x: event.clientX, at: event.timeStamp, path: hold.path + Math.abs(dx) }
}
// A touch that becomes a scroll ends in pointercancel, and she stops there.
function drop(event: PointerEvent) {
  if (!hold || !event.isPrimary) return
  const { at, path } = hold, released = event.type === 'pointerup'
  hold = undefined
  stand.release(event.timeStamp - at, animated.value && released)
  if (released && path < 6) {
    stand.halt()
    react('boop')
  } else {
    flung = Math.abs(stand.spin) > 600
    // She turns back to the cards.
    turning = setTimeout(() => { stand.show('front', animated.value); wake() }, 6000)
  }
  wake()
}
/** The keyboard and a screen reader press her without a place. */
function press(event: MouseEvent) { if (!event.detail) react('boop') }

function drawFlat() {
  if (!live.value && flat.value) drawPortrait(flat.value, props.look, { mood: 'happy', timeMs: 900, ageMs: 300, animated: false, ended: false, intensity: 1 })
}
watch([flat, () => props.look], drawFlat, { flush: 'post' })
watch(() => props.look, look => { scene?.dress(look, animated.value); wake() })
watch(() => props.use2d, flat => flat ? stop() : start())
watch(animated, wake)

let sizes: ResizeObserver | undefined
const listening = new AbortController()
onMounted(() => {
  document.addEventListener('visibilitychange', wake, { signal: listening.signal })
  sizes = new ResizeObserver(fit)
  sizes.observe(host.value!)
  // Lets the page appear before the work starts.
  requestAnimationFrame(() => setTimeout(start))
})
onBeforeUnmount(() => {
  listening.abort()
  clearTimeout(turning)
  sizes?.disconnect()
  voice.hush()
  stop()
  host.value = undefined
})
defineExpose({ react, watchOut, touch: () => pip.touch(), chime: () => voice.chime(0) })
</script>

<template>
  <button type="button" class="pip-stage" :aria-label="label" data-testid="cards-pip" @pointerdown="grab" @pointermove="drag" @pointerup="drop" @pointercancel="drop" @click="press">
    <span ref="host" class="live" />
    <canvas v-if="!live" ref="flat" width="512" height="512" />
  </button>
</template>

<style scoped>
.pip-stage { position: relative; overflow: hidden; padding: 0; border: 0; background: none; touch-action: pan-y; cursor: grab; }
.pip-stage:focus-visible { outline-offset: -4px; }
.live { position: absolute; inset: 0; }
.live :deep(canvas) { display: block; width: 100%; height: 100%; }
.pip-stage > canvas { position: absolute; inset: 4%; width: 92%; height: 92%; object-fit: contain; }
</style>
