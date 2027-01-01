<script setup lang="ts">
import { bodyOf } from '../bot-ui/chassis'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Look } from '../guest'
import { drawPortrait } from '../stage/pipPortrait'
import { performer, type ActName } from '../workshop/performance'
import type { WorkshopScene } from '../workshop/scene'
import { endStage, keepStage, openStage } from '../workshop/stages'
import { turntable } from '../workshop/turntable'
import { createVoice } from '../workshop/voice'

/** Pip hovers beside her cards, alive as in her Workshop: she looks, chats, answers a tap and turns with a drag. */
const props = defineProps<{ look: Look; label: string; reduced: boolean; use2d?: boolean }>()
const host = ref<HTMLElement>(), flat = ref<HTMLCanvasElement>()
const live = ref(false), slow = ref(false)
/** For a moment her flat portrait fades out over the stage, as in her Workshop. */
const arriving = ref(false)
const animated = computed(() => !props.reduced && !slow.value)
const body = () => bodyOf(props.look.chassis)
const stand = turntable(), voice = createVoice(body)
let pip = performer(voice, Math.random, body)
const listening = new AbortController()
let scene: WorkshopScene | undefined
/** The stage being built. The work stops as soon as this names another one, or none. */
let making: object | undefined
/** The stage that gets its simpler shaders. It keeps its last picture until they are ready. */
let changing: WorkshopScene | undefined
/** The size of her last picture. */
let sized = ''
let frame = 0, last = 0, busy = false, flung = false, light = false, load = 16
let gaze: { x: number; y: number; until: number } | undefined
let turning: ReturnType<typeof setTimeout> | undefined

/** Brings her stage while the player already uses the page. Until then they see her flat portrait. */
async function start() {
  if (scene || making || props.use2d) return
  const mine = making = {}, wanted = () => making === mine
  let { look } = props
  const made = await openStage({ look, light, wanted }, stage => {
    // What she did as a flat portrait is over.
    pip = performer(voice, Math.random, body)
    light = stage.light
    look = props.look
    stage.dress(look, false)
    sized = ''
    fit(stage)
  })
  if (!wanted()) return made && keepStage(made)
  making = undefined
  if (!made) return
  made.canvas.addEventListener('webglcontextlost', () => { if (scene === made) endStage(stop()) }, { signal: listening.signal })
  scene = made
  if (look !== props.look) {
    scene.dress(props.look, false)
    draw(0)
  }
  host.value!.replaceChildren(scene.canvas)
  live.value = true
  if (!props.reduced) {
    arriving.value = true
    setTimeout(() => { arriving.value = false }, 300)
  }
  fit()
  wake()
}
function stop() {
  const old = scene
  scene = making = undefined
  cancelAnimationFrame(frame)
  frame = last = 0
  host.value?.replaceChildren()
  live.value = false
  return old
}
function fit(on = scene) {
  const { clientWidth: width = 0, clientHeight: height = 0 } = host.value ?? {}, density = light ? 1 : Math.min(2, devicePixelRatio)
  const next = [width, height, density].join()
  if (!on || changing === on || !width || !height || next === sized) return
  sized = next
  on.resize(width, height, density, false)
  // Resizing clears the canvas. Draw before the browser shows it.
  draw(0, on)
}
function draw(ms: number, on = scene) {
  if (!on) return
  stand.advance(ms)
  if (flung && Math.abs(stand.spin) < 140) {
    flung = false
    if (animated.value) pip.react('dizzy', true)
  }
  const { expression: resting, accessory } = props.look, look = gaze && performance.now() < gaze.until ? gaze : undefined
  const pose = pip.advance(ms, { resting, accessory, yaw: stand.yaw, spin: stand.spin, look, animated: animated.value })
  busy = on.advance(animated.value ? ms : 0, pose) || !!pip.doing
  on.pose(pose, stand.yaw, stand.pitch)
  on.render()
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
function wake() { if (!frame && scene && changing !== scene && !document.hidden) frame = requestAnimationFrame(tick) }
/** Well under 30 frames a second. She drops the extras first, and then she only moves when she answers. */
function pace(ms: number) {
  load += (ms - load) * .04
  if (load < 36) return
  load = 16
  if (light) slow.value = true
  else {
    light = true
    void lighten()
  }
}
async function lighten() {
  const slow = changing = scene
  await slow?.lighten().catch(() => {})
  if (changing === slow) changing = undefined
  if (scene !== slow) return
  fit()
  wake()
}

function react(act: ActName) {
  if (scene) stand.show('front', animated.value)
  // Without a scene she still answers with her voice. Nothing plays then, so nothing ever ends, and each answer starts afresh.
  else pip = performer(voice, Math.random, body)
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

/** With `turns` she stood on her turntable when the hand came. Her flat portrait doesn't turn. */
let hold: { x: number; at: number; path: number; turns: boolean } | undefined
function grab(event: PointerEvent) {
  if (!event.isPrimary || event.button) return
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  hold = { x: event.clientX, at: event.timeStamp, path: 0, turns: !!scene }
  flung = false
  clearTimeout(turning)
  if (scene) stand.grab()
  pip.touch()
  wake()
}
function drag(event: PointerEvent) {
  if (!hold || !event.isPrimary) return
  const dx = event.clientX - hold.x
  if (hold.turns) stand.drag(dx * 200 / (host.value?.clientWidth || 400), 0, event.timeStamp - hold.at)
  hold = { ...hold, x: event.clientX, at: event.timeStamp, path: hold.path + Math.abs(dx) }
}
// A touch that becomes a scroll ends in pointercancel, and she stops there.
function drop(event: PointerEvent) {
  if (!hold || !event.isPrimary) return
  const { at, path, turns } = hold, released = event.type === 'pointerup'
  hold = undefined
  if (turns) stand.release(event.timeStamp - at, animated.value && released)
  if (released && path < 6) {
    stand.halt()
    react('boop')
  } else if (turns) {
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
watch(() => props.use2d, use2d => { use2d ? endStage(stop()) : void start() })
watch(animated, wake)

let sizes: ResizeObserver | undefined
onMounted(() => {
  document.addEventListener('visibilitychange', () => {
    // The browser may take an unfinished stage back while nobody looks.
    if (document.hidden) return void (making = undefined)
    void start()
    wake()
  }, { signal: listening.signal })
  sizes = new ResizeObserver(() => fit())
  sizes.observe(host.value!)
  void start()
})
onBeforeUnmount(() => {
  listening.abort()
  clearTimeout(turning)
  sizes?.disconnect()
  voice.hush()
  // Her Workshop, or her cards the next time, get the same stage.
  const old = stop()
  if (old) keepStage(old)
  host.value = undefined
})
defineExpose({ react, watchOut, touch: () => pip.touch(), chime: () => voice.chime(0) })
</script>

<template>
  <button type="button" class="pip-stage" :class="{ arriving }" :aria-label="label" data-testid="cards-pip" @pointerdown="grab" @pointermove="drag" @pointerup="drop" @pointercancel="drop" @click="press">
    <span ref="host" class="live" />
    <canvas v-if="!live || arriving" ref="flat" width="512" height="512" />
  </button>
</template>

<style scoped>
.pip-stage { position: relative; overflow: hidden; padding: 0; border: 0; background: none; touch-action: pan-y; cursor: grab; }
.pip-stage:focus-visible { outline-offset: -4px; }
.live { position: absolute; inset: 0; }
.live :deep(canvas) { display: block; width: 100%; height: 100%; }
.pip-stage > canvas { position: absolute; inset: 4%; width: 92%; height: 92%; object-fit: contain; }
@media (prefers-reduced-motion: no-preference) {
  .arriving .live { animation: arrive .3s linear both; }
  .arriving > canvas { animation: arrive .3s linear reverse both; }
}
@keyframes arrive { from { opacity: 0; } }
</style>
