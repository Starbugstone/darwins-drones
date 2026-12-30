<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, useId, watch } from 'vue'
import Icon from '../components/Icon.vue'
import type { Lang, WorkshopPlaces } from '../guest'
import { performer, type Outfit } from './performance'
import { createScene, type WorkshopScene } from './scene'
import { readSettings, saveSettings, voiceLevel, type Settings } from './settings'
import { turntable, type View } from './turntable'
import { createVoice } from './voice'

const props = defineProps<{
  places: WorkshopPlaces
  outfit: Outfit
  lang: Lang
  reduced: boolean
  effects: boolean
  muted: boolean
  use2d: boolean
}>()
const emit = defineEmits<{ live: [on: boolean] }>()

const t = computed(() => props.lang === 'fr' ? {
  pad: 'Vue 3D', keys: 'Les flèches font tourner la vue, avec Maj pour de plus grands pas. Origine revient de face. Entrée dit bonjour.',
  hint: 'Glissez ou touchez', angle: 'Angle de vue',
  front: 'Face', side: 'Côté', back: 'Dos', top: 'Dessus', under: 'Dessous',
  spoken: { front: 'De face', right: 'De côté, vers la droite', back: 'De dos', left: 'De côté, vers la gauche', top: 'Vue de dessus', under: 'Vue de dessous' },
  pause: 'Pause', sound: 'Son de l’atelier',
} : {
  pad: '3D view', keys: 'Arrow keys turn the view, with Shift for bigger steps. Home returns to the front. Enter says hello.',
  hint: 'Drag or tap', angle: 'Viewing angle',
  front: 'Front', side: 'Side', back: 'Back', top: 'Top', under: 'Under',
  spoken: { front: 'Front view', right: 'Side view, facing right', back: 'Back view', left: 'Side view, facing left', top: 'Seen from above', under: 'Seen from below' },
  pause: 'Pause', sound: 'Workshop sound',
})

const settings = ref(readSettings())
const paused = ref(settings.value.paused)
const silent = computed(() => settings.value.muted || props.muted)
const moves = computed(() => props.effects && !props.reduced)
const animated = computed(() => moves.value && !paused.value)
function keep(change: Partial<Settings>) {
  settings.value = { ...settings.value, ...change }
  saveSettings(settings.value)
}

const id = useId()
const host = ref<HTMLElement>(), pad = ref<HTMLElement>()
const live = ref(false), played = ref(false)
const facing = ref<View>('front'), spoken = ref('')
const stand = turntable()
const voice = createVoice({ level: voiceLevel, silent: () => silent.value })
let pip = performer(voice)
let scene: WorkshopScene | undefined
let open = true, onScreen = true
let frame = 0, last = 0, busy = false, flung = false
let load = 16, light = false
let gaze: { x: number; y: number; until: number } | undefined

function setLive(on: boolean) {
  live.value = on
  emit('live', on)
}

function start() {
  if (scene || props.use2d || !open || !host.value) return
  // A canvas never gets a second context, so each start brings its own.
  const canvas = document.createElement('canvas')
  const made = createScene(canvas)
  // The page can't tell a failure from a slow start by itself.
  if (!made) return setLive(false)
  canvas.addEventListener('webglcontextlost', () => { if (scene === made) stop() })
  scene = made
  pip = performer(voice)
  load = 16
  light = false
  scene.dress(props.outfit, false)
  host.value.replaceChildren(canvas)
  setLive(true)
  fit()
  wake()
}

// The flat portrait takes over. Her voice still answers each change.
function stop() {
  const old = scene
  scene = undefined
  rest()
  host.value?.replaceChildren()
  if (live.value) setLive(false)
  old?.dispose()
}

function rest() {
  cancelAnimationFrame(frame)
  frame = last = 0
  hold = gaze = undefined
  busy = flung = false
  stand.release(0, false)
  stand.halt()
}

function fit() {
  const box = host.value
  if (!scene || !box?.clientWidth) return
  scene.resize(box.clientWidth, box.clientHeight, light ? 1 : Math.min(2, window.devicePixelRatio))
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
  const { expression: resting, accessory } = props.outfit
  const look = gaze && performance.now() < gaze.until ? gaze : undefined
  const pose = pip.advance(ms, { resting, accessory, yaw: stand.yaw, spin: stand.spin, look, animated: animated.value })
  busy = scene.advance(animated.value ? ms : 0, pose) || !!pip.doing
  scene.pose(pose, stand.yaw, stand.pitch)
  scene.render()
  facing.value = stand.facing()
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

function wake() {
  if (!frame && scene && open && onScreen && !document.hidden) frame = requestAnimationFrame(tick)
}

// Well under 30 frames a second. Drop the extras first, then stand still.
// The player sees the pause and can lift it.
function pace(ms: number) {
  load += (ms - load) * .04
  if (load < 36) return
  load = 16
  if (light) paused.value = true
  else {
    light = true
    scene?.lighten()
    fit()
  }
}

// Browsers only open the speaker during a gesture.
function unlock() {
  if (navigator.userActivation?.isActive !== false) voice.unlock()
}

function lookAt(x: number, y: number, ms = Infinity) {
  const box = host.value?.getBoundingClientRect()
  if (!scene || !animated.value || !box?.width) return
  const face = scene.face()
  const near = (offset: number) => Math.max(-1, Math.min(1, offset * 2))
  gaze = {
    x: near((x - box.left) / box.width - face.x), y: near(face.y - (y - box.top) / box.height),
    until: performance.now() + ms,
  }
}

let hold: { x: number; y: number; at: number; path: number } | undefined
function grab(event: PointerEvent) {
  if (!event.isPrimary || event.button) return
  pad.value?.setPointerCapture(event.pointerId)
  hold = { x: event.clientX, y: event.clientY, at: event.timeStamp, path: 0 }
  flung = false
  played.value = true
  stand.grab()
  pip.touch()
  wake()
}
function drag(event: PointerEvent) {
  if (!hold || !event.isPrimary) return
  const { clientX: x, clientY: y, timeStamp: at } = event
  const dx = x - hold.x, dy = y - hold.y
  // One sweep across the stage shows a little more than her other side.
  const turn = 200 / (pad.value?.clientWidth || 400)
  stand.drag(dx * turn, dy * turn, at - hold.at)
  hold = { x, y, at, path: hold.path + Math.hypot(dx, dy) }
}
// A touch that becomes a scroll ends in pointercancel, and she stops there.
function drop(event: PointerEvent) {
  if (!hold || !event.isPrimary) return
  const { at, path } = hold, released = event.type === 'pointerup'
  hold = undefined
  stand.release(event.timeStamp - at, moves.value && released)
  flung = Math.abs(stand.spin) > 600
  if (released && path < 6) {
    stand.halt()
    greet()
  }
  wake()
}
/** False when she is too busy with a new look to answer. */
function greet() {
  unlock()
  const answered = pip.react('boop', animated.value && live.value)
  wake()
  return answered
}

const turns: Record<string, readonly [number, number]> = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, 15], ArrowDown: [0, -15] }
function press(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const turn = turns[event.key], steps = event.shiftKey ? 3 : 1
  if (turn) {
    stand.nudge(turn[0] * steps, turn[1] * steps, moves.value)
    turned()
  } else if (event.key === 'Home') show('front')
  else if (event.key !== 'Enter' && event.key !== ' ') return
  else if (!event.repeat) greet()
  event.preventDefault()
}
function show(view: View) {
  stand.show(view, moves.value)
  turned()
}
function turned() {
  flung = false
  played.value = true
  pip.touch()
  spoken.value = t.value.spoken[stand.facing()]
  wake()
}
const views = computed(() => [
  { key: 'front', to: 'front', on: facing.value === 'front' },
  // A second press shows the other side.
  { key: 'side', to: facing.value === 'right' ? 'left' : 'right', on: facing.value === 'right' || facing.value === 'left' },
  { key: 'back', to: 'back', on: facing.value === 'back' },
  { key: 'top', to: 'top', on: facing.value === 'top' },
  { key: 'under', to: 'under', on: facing.value === 'under' },
] as const)

function togglePause() {
  paused.value = !paused.value
  keep({ paused: paused.value })
}
function toggleSound() {
  if (props.muted) return
  keep({ muted: !settings.value.muted })
  // The button always gets its chirp, or it would seem broken. In 2D no frame
  // ends her last reaction, so she stays busy with it until the next one.
  if (!silent.value && !greet()) voice.say('boop', 0, false)
}

watch(() => props.outfit, (outfit, before) => {
  const { reaction, accessory } = outfit
  scene?.dress(outfit, animated.value && !!reaction)
  if (reaction) {
    unlock()
    pip.react(reaction, animated.value && live.value)
    if (accessory !== before.accessory && accessory !== 'none') voice.chime(live.value && animated.value ? 170 : 0)
  }
  wake()
})
watch(animated, moving => {
  // Finish a half-played change, or it would wait for the next frame forever.
  if (!moving) scene?.dress(props.outfit, false)
  wake()
})
watch(silent, off => { if (off) voice.hush() })
watch(() => props.use2d, flat => flat ? stop() : start())

const listening = new AbortController()
let sizes: ResizeObserver | undefined, sight: IntersectionObserver | undefined
onMounted(() => {
  const { view } = props.places, options = { signal: listening.signal, passive: true }
  view.addEventListener('pointermove', event => {
    if (event.pointerType !== 'touch') lookAt(event.clientX, event.clientY)
  }, options)
  view.addEventListener('pointerleave', () => { gaze = undefined }, options)
  view.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch') lookAt(event.clientX, event.clientY, 1400)
  }, options)
  view.addEventListener('focusin', ({ target }) => {
    if (!(target instanceof HTMLElement) || target === pad.value || !target.matches(':focus-visible')) return
    const { left, top, width, height } = target.getBoundingClientRect()
    lookAt(left + width / 2, top + height / 2, 1400)
  }, options)
  // Before the editor's own handlers, so the first change can already be heard.
  view.addEventListener('click', unlock, { ...options, capture: true })
  view.addEventListener('keydown', unlock, { ...options, capture: true })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) voice.sleep()
    else {
      start()
      wake()
    }
  }, options)
  sizes = new ResizeObserver(fit)
  sight = new IntersectionObserver(entries => {
    onScreen = entries[entries.length - 1].isIntersecting
    wake()
  })
  sizes.observe(props.places.portrait)
  sight.observe(props.places.portrait)
  // Let the flat portrait appear before the sculpting starts.
  requestAnimationFrame(() => setTimeout(start))
})
onActivated(() => {
  open = true
  start()
  wake()
})
onDeactivated(() => {
  open = false
  voice.sleep()
  rest()
})
onBeforeUnmount(() => {
  open = false
  listening.abort()
  sizes?.disconnect()
  sight?.disconnect()
  stop()
  voice.dispose()
})
</script>

<template>
  <Teleport :to="places.portrait"><div ref="host" class="dw-canvas" /></Teleport>
  <Teleport :to="places.scene">
    <div v-show="live" ref="pad" class="dw-pad" data-testid="turntable" tabindex="0" role="application"
      :aria-label="t.pad" :aria-describedby="id"
      @pointerdown="grab" @pointermove="drag" @pointerup="drop" @pointercancel="drop" @lostpointercapture="drop" @keydown="press">
      <span :id class="dw-sr">{{ t.keys }}</span>
      <span class="dw-hint" :class="{ 'dw-done': played }" aria-hidden="true">{{ t.hint }}</span>
    </div>
  </Teleport>
  <Teleport :to="places.controls">
    <div class="dw-tools">
      <div v-if="live" class="dw-views" role="group" :aria-label="t.angle">
        <button v-for="{ key, to, on } in views" :key="key" type="button" :aria-pressed="on" :data-testid="'view-' + key" @click="show(to)">{{ t[key] }}</button>
      </div>
      <button v-if="live && moves" type="button" :aria-pressed="paused" data-testid="workshop-pause" @click="togglePause">
        <Icon name="pause" />{{ t.pause }}
      </button>
      <button type="button" :aria-pressed="!silent" :aria-disabled="muted" data-testid="workshop-sound" @click="toggleSound">
        <svg class="dw-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" /><path :d="silent ? 'm16 9 5 6m0-6-5 6' : 'M15.5 9q2 3 0 6M18.5 6.5q4 5.5 0 11'" />
        </svg>{{ t.sound }}
      </button>
    </div>
    <p class="dw-sr" role="status">{{ spoken }}</p>
  </Teleport>
</template>
