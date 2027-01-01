<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, useId, watch } from 'vue'
import { bodyOf, robots } from '../bot-ui/chassis'
import Icon from '../components/Icon.vue'
import type { Lang, WorkshopPlaces } from '../guest'
import { useSpeaker } from '../sound/speaker'
import { soundWords } from '../sound/words'
import { performer, reactionTo, type ActName, type Outfit } from './performance'
import type { WorkshopScene } from './scene'
import { readSettings, saveSettings } from './settings'
import { dropStage, endStage, keepStage, openStage } from './stages'
import { turntable, type View } from './turntable'
import { createVoice } from './voice'

const props = defineProps<{
  places: WorkshopPlaces
  outfit: Outfit
  lang: Lang
  reduced: boolean
  use2d: boolean
  /** 3D is on its way. Her buttons then keep their room, so nothing jumps when it arrives. */
  coming: boolean
}>()
const emit = defineEmits<{
  /** True while her 3D stage is on show, also as the picture that stands in
   * for it. False once 3D has failed. Undefined while that isn't known, as
   * when it is built again. The page counts on it to report no false failure. */
  live: [on?: boolean]
}>()

const body = () => bodyOf(props.outfit.chassis)
const t = computed(() => props.lang === 'fr' ? {
  pad: 'Vue 3D', keys: 'Les flèches font tourner la vue, avec Maj pour de plus grands pas. Origine revient de face. Entrée dit bonjour.',
  hint: 'Glissez ou touchez', angle: 'Angle de vue',
  front: 'Face', side: 'Côté', back: 'Dos', top: 'Dessus', under: 'Dessous',
  spoken: { front: 'De face', right: 'De côté, vers la droite', back: 'De dos', left: 'De côté, vers la gauche', top: 'Vue de dessus', under: 'Vue de dessous' },
  pause: 'Pause', quiet: 'La voix de ' + robots[body()].name + ' est à 0 %. Augmentez-la dans Entraînement, sous Réglages du son.',
} : {
  pad: '3D view', keys: 'Arrow keys turn the view, with Shift for bigger steps. Home returns to the front. Enter says hello.',
  hint: 'Drag or tap', angle: 'Viewing angle',
  front: 'Front', side: 'Side', back: 'Back', top: 'Top', under: 'Under',
  spoken: { front: 'Front view', right: 'Side view, facing right', back: 'Back view', left: 'Side view, facing left', top: 'Seen from above', under: 'Seen from below' },
  pause: 'Pause', quiet: robots[body()].name + '’s voice is at 0%. Raise it in Training, under Sound settings.',
})

const speaker = useSpeaker()
const sound = computed(() => soundWords(props.lang, speaker.status))
// Her voice is all there is to hear here, so a level of zero would look like a fault.
const silent = computed(() => speaker.lit && !speaker.levels.voice)
const paused = ref(readSettings().paused)
const moves = computed(() => !props.reduced)
const animated = computed(() => moves.value && !paused.value)

const id = useId()
const host = ref<HTMLElement>(), pad = ref<HTMLElement>()
const live = ref(false), played = ref(false)
const facing = ref<View>('front'), spoken = ref('')
const stand = turntable()
const voice = createVoice(body)
let pip = performer(voice, Math.random, body)
let scene: WorkshopScene | undefined
/** The stage being built. The work stops as soon as this names another one, or none. */
let making: object | undefined
/** The stage that gets its simpler shaders. It keeps its last picture until they are ready. */
let changing: WorkshopScene | undefined
let stage: { width: number; height: number } | undefined
/** The size of her last picture. */
let sized = ''
let open = true, onScreen = true
let frame = 0, last = 0, busy = false, flung = false
let load = 16, light = false
let gaze: { x: number; y: number; until: number } | undefined

let told: boolean | undefined
function tell(on?: boolean) {
  live.value = !!on
  if (on !== told) emit('live', told = on)
}

/** Brings her stage while the player already uses the page. Until it's ready
 * they see her flat portrait, or the picture of her that stayed. */
async function start() {
  if (scene || making || props.use2d || !open || document.hidden) return
  const mine = making = {}, wanted = () => making === mine
  // Behind her picture she comes back as she was. Otherwise she starts afresh.
  if (!live.value) light = false
  let { outfit } = props
  const made = await openStage({ look: outfit, light, wanted }, stage => {
    if (!live.value) pip = performer(voice, Math.random, body)
    light = stage.light
    outfit = props.outfit
    stage.dress(outfit, false)
    const { clientWidth: width, clientHeight: height } = props.places.scene
    sized = ''
    size(width, height, false, stage)
  })
  if (!wanted()) return made && keepStage(made)
  if (!made) return stop(true)
  made.canvas.addEventListener('webglcontextlost', lost)
  scene = made
  making = undefined
  load = 16
  if (outfit !== props.outfit) {
    scene.dress(props.outfit, false)
    draw(0)
  }
  host.value!.replaceChildren(scene.canvas)
  tell(true)
  // Her place takes its final size with the stage in it.
  await nextTick()
  fit()
  wake()
}
function lost({ target }: Event) { if (target === scene?.canvas) stop(true) }

// While the player is on another page, a picture of her stays in this one. A phone
// needs the memory for the flights, so the kept stage is small.
function leave() {
  // Without her simpler shaders her picture would freeze the page. She leaves once they are ready.
  if (open || !scene || changing === scene) return
  scene.dress(props.outfit, false)
  // The canvas may be empty since the browser last showed it.
  sized = ''
  if (stage) size(stage.width, stage.height)
  const picture = stage && scene.still()
  if (!picture) return stop()
  const old = scene
  scene = undefined
  host.value?.replaceChildren(picture)
  keepStage(old)
}

/** The flat portrait takes over. Her voice still answers each change. */
function flat(failed = false) {
  rest()
  host.value?.replaceChildren()
  tell(failed ? false : undefined)
}

function stop(failed = false) {
  const old = scene
  scene = making = undefined
  flat(failed)
  endStage(old)
  dropStage()
}

function rest() {
  cancelAnimationFrame(frame)
  clearReply()
  frame = last = 0
  hold = gaze = undefined
  busy = flung = false
  stand.release(0, false)
  stand.halt()
}

function fit() {
  const box = host.value
  if (!box?.clientWidth || !box.clientHeight) return
  const { clientWidth: width, clientHeight: height } = box, badge = !!box.closest('.dw-mini')
  if (!badge) stage = { width, height }
  size(width, height, badge)
}

const density = () => light ? 1 : Math.min(2, window.devicePixelRatio)
function size(width: number, height: number, badge = false, on = scene) {
  const next = [width, height, density(), badge].join()
  if (!on || changing === on || next === sized) return
  sized = next
  on.resize(width, height, density(), badge)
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
  const { expression: resting, accessory } = props.outfit
  const look = gaze && performance.now() < gaze.until ? gaze : undefined
  const pose = pip.advance(ms, { resting, accessory, yaw: stand.yaw, spin: stand.spin, look, animated: animated.value })
  busy = on.advance(animated.value ? ms : 0, pose) || !!pip.doing
  on.pose(pose, stand.yaw, stand.pitch)
  on.render()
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
  if (!frame && scene && changing !== scene && open && onScreen && !document.hidden) frame = requestAnimationFrame(tick)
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
    void lighten()
  }
}
async function lighten() {
  const slow = changing = scene
  await slow?.lighten().catch(() => {})
  if (changing === slow) changing = undefined
  if (scene !== slow) return
  if (!open) return leave()
  // Her cards may have left one here while this page was away.
  dropStage()
  fit()
  wake()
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
  saveSettings({ paused: paused.value })
}
function toggleSound() {
  speaker.toggle()
  // The button always gets its chirp, or it would seem broken. In 2D no frame
  // ends her last reaction, so she stays busy with it until the next one.
  if (speaker.on && !greet()) voice.say('boop', 0, false)
}

// In 2D a single still expression answers the sound. Leave the editor's
// picture and radio buttons alone so the player's choice is always there.
const reply = ref('')
let previousFace = '', replyTimer: ReturnType<typeof setTimeout> | undefined
function clearReply() {
  clearTimeout(replyTimer)
  reply.value = ''
}
function answer(gesture: ActName, outfit: Outfit) {
  const first = ['wow', 'listen', 'shine'].includes(gesture) ? 'wow'
    : ['dash', 'admire', 'bare'].includes(gesture) ? 'wink' : 'grin'
  const expression = [first, 'grin', 'wink', 'wow'].find(face => face !== previousFace && face !== outfit.expression)!
  previousFace = expression
  reply.value = globalThis.DDLook.render({ ...outfit, name: '', expression }, outfit.accessory)
  replyTimer = setTimeout(clearReply, 900)
}

watch(() => props.outfit, (outfit, before) => {
  clearReply()
  const { reaction, accessory } = outfit
  // The picture that stands in for her scene has the old look. The flat portrait has the new one.
  if (!scene && live.value && reactionTo(before, outfit)) flat()
  scene?.dress(outfit, animated.value && !!reaction)
  if (reaction) {
    pip.react(reaction, animated.value && live.value)
    if (!live.value && open && pip.doing && before.expression === outfit.expression) answer(pip.doing, outfit)
    if (accessory !== before.accessory && accessory !== 'none' || outfit.badge !== before.badge) {
      voice.chime(live.value && animated.value ? 170 : 0)
    }
  }
  wake()
})
watch(animated, moving => {
  // Finish a half-played change, or it would wait for the next frame forever.
  if (!moving) scene?.dress(props.outfit, false)
  wake()
})
watch(() => props.use2d, use2d => { use2d ? stop() : void start() })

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
  document.addEventListener('visibilitychange', () => {
    // The browser may take an unfinished stage back while nobody looks.
    if (document.hidden) return void (making = undefined)
    void start()
    wake()
  }, options)
  sizes = new ResizeObserver(fit)
  sight = new IntersectionObserver(entries => {
    onScreen = entries[entries.length - 1].isIntersecting
    wake()
  })
  sizes.observe(props.places.portrait)
  sight.observe(props.places.portrait)
  void start()
})
onActivated(() => {
  open = true
  wake()
  // After an earlier failure she gets another try, and nobody knows yet how it ends.
  if (!live.value) tell()
  void start()
})
onDeactivated(() => {
  open = false
  making = undefined
  voice.hush()
  rest()
  // The next page appears first.
  requestAnimationFrame(() => setTimeout(leave))
})
onBeforeUnmount(() => {
  open = false
  listening.abort()
  sizes?.disconnect()
  sight?.disconnect()
  stop()
})
</script>

<template>
  <Teleport :to="places.portrait">
    <div ref="host" class="dw-canvas" />
    <div v-if="!live && reply" class="dw-reply" data-testid="flat-reply" v-html="reply" />
  </Teleport>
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
      <div v-if="live || coming" class="dw-views" :class="{ 'dw-coming': !live }" role="group" :aria-label="t.angle">
        <button v-for="{ key, to, on } in views" :key="key" type="button" :aria-pressed="on" :data-testid="'view-' + key" @click="show(to)">{{ t[key] }}</button>
      </div>
      <button v-if="(live || coming) && moves" type="button" :class="{ 'dw-coming': !live }" :aria-pressed="paused" data-testid="workshop-pause" @click="togglePause">
        <Icon name="pause" />{{ t.pause }}
      </button>
      <button type="button" :aria-pressed="speaker.lit" :data-speaker="speaker.status" :title="sound.title" data-testid="workshop-sound" @click="toggleSound">
        <svg class="dw-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" /><path v-if="speaker.lit" class="dw-waves" d="M15.5 9q2 3 0 6M18.5 6.5q4 5.5 0 11" /><path v-else d="m16 9 5 6m0-6-5 6" />
        </svg>{{ sound.sound }}
      </button>
    </div>
    <p class="dw-sound" role="status">{{ silent ? t.quiet : sound.message }}</p>
    <p class="dw-sr" role="status">{{ spoken }}</p>
  </Teleport>
</template>
