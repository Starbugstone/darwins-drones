<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef, watch } from 'vue'
import { profile, type Look, type Preferences, type WorkshopContext, type WorkshopPlaces } from '../guest'
import { near, placeOf } from '../shell/sheet'
import { blink, settling } from '../shell/settled'
import { useAccess } from './entitlements'
import RewardShelf from './RewardShelf.vue'
import Turntable from './Turntable.vue'
import { useWardrobe } from './wardrobe'
import { sameAppearance } from '../bot-ui/look'
import { bodyOf, robots, type Chassis } from '../bot-ui/chassis'
import './workshop.css'

const props = defineProps<Preferences & {
  /** The selected bot. A preview never follows the player to another one. */
  bot?: string
  current?: Look
  privateSlot?: boolean
  editable?: boolean
  chassis?: Chassis
  use2d?: boolean
}>()
const emit = defineEmits<{ saved: []; dress: [look: Look]; live: [on?: boolean] }>()
const access = useAccess()
const { outfit, trying, tryOn, celebrate, hooks } = useWardrobe(access)
defineExpose({ celebrate })
const root = ref<HTMLElement>()
const places = shallowRef<WorkshopPlaces>()
const live = ref(false)
/** Whether 3D worked the last time it was tried. */
const works = ref(true), known = ref(false)
const coming = computed(() => !known.value && works.value && !props.use2d)
let mounted: ReturnType<typeof DDWorkshop.mount> | undefined

const t = computed(() => props.lang === 'fr'
  ? { preview: 'Aperçu seulement', off: 'Retirer', name: 'Ce nom est pour votre profil. Il ne renomme pas votre bot.' }
  : { preview: 'Preview only', off: 'Take off', name: 'This name is for your profile. It doesn’t rename your bot.' })

function show(value?: string) {
  tryOn(value)
  // On a phone the shelf sits well below her.
  if (value) places.value?.scene.scrollIntoView({ block: 'nearest', behavior: props.reduced ? 'instant' : 'smooth' })
}
function takeOff() {
  tryOn()
  places.value?.scene.querySelector<HTMLElement>('.dw-pad')?.focus({ preventScroll: true })
}

/** Brings the page's button for the saved look on screen. It can sit under the bar at the bottom.
 * It jumps there. A page that still glides moves the button out from under a quick press, and the click is lost. */
function offer() {
  places.value?.wear.querySelector('button')?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  offered = performance.now()
}
let pressed: { time: number; place: ReturnType<typeof placeOf> } | undefined, offered = -Infinity
/** The jump can bring that button to where the player has just pressed "Save look". The second tap of a double tap would
 * then dress the bot unasked. The button blinks instead, so a player who meant it knows to press again. On a page that
 * froze, someone taps again later than that, before they could see the button. So the half second also counts from the jump.
 * A key or a screen reader presses without a place, and only means the button it is on. */
function onlyMeant(event: MouseEvent) {
  const here = placeOf(event)?.glass, there = pressed?.place?.glass
  if (!here || !there) return
  if (event.timeStamp - pressed!.time >= settling && performance.now() - offered >= settling) return
  if (Math.hypot(here[0] - there[0], here[1] - there[1]) > near) return
  event.stopPropagation()
  blink(places.value?.wear.querySelector('button'))
}

const visibleLook = hooks.shownLook
const context: WorkshopContext = Object.assign(hooks, {
  editable: () => !!props.editable,
  current: props.current && (() => props.current!),
  dress: (look: Look) => { if (props.editable) emit('dress', look) },
  defaultName: () => robots[bodyOf(props.chassis)].name,
  shownLook: (look: Look) => visibleLook(props.chassis ? { ...look, chassis: props.chassis } : look),
  lang: props.lang, large: props.large, reduced: props.reduced,
  // The bot page offers the accepted look at once, so it needs to hear about a save.
  store: Object.assign(Object.create(profile) as typeof profile, {
    read() {
      if (props.privateSlot) return { look: props.current, alias: '', persistent: false }
      return profile.read()
    },
    saveLook(look: Look) {
      if (props.privateSlot) return { ok: false }
      const result = profile.saveLook(look)
      tryOn()
      emit('saved')
      void nextTick(offer)
      return result
    },
  }),
})

onMounted(() => {
  mounted = globalThis.DDWorkshop.mount(root.value!, context)
  places.value = mounted.places
  mounted.places.save.addEventListener('click', event => { pressed = { time: event.timeStamp, place: placeOf(event) } })
  mounted.places.wear.addEventListener('click', onlyMeant, true)
})
onActivated(() => mounted?.refresh(true))
onDeactivated(() => tryOn())
onBeforeUnmount(() => mounted?.destroy())
watch(() => [props.lang, props.large, props.reduced], () => {
  Object.assign(context, { lang: props.lang, large: props.large, reduced: props.reduced })
  mounted?.refresh()
})
watch(access, () => mounted?.refresh(), { deep: true })
watch(() => props.bot, () => { tryOn(); mounted?.refresh(true) }, { flush: 'post' })
watch([() => props.current, () => props.chassis], ([look, body], [before, oldBody]) => {
  // The editor already painted a local pick. Reopening it would cancel Pip's reaction.
  if (look && outfit.value && body === oldBody && look.name === before?.name &&
      sameAppearance(look, { ...outfit.value, name: look.name })) return
  mounted?.refresh()
}, { flush: 'post' })
watch([places, () => props.editable], () => {
  if (!places.value || !props.current) return
  for (const input of places.value.view.querySelectorAll<HTMLInputElement>('.dw-option input, [data-action=undo-look]')) input.disabled = !props.editable
}, { flush: 'post' })
watch(live, on => { if (!on) tryOn() })
watch([places, live, coming, trying], () => {
  const list = places.value?.view.classList
  list?.toggle('dw-live', live.value)
  list?.toggle('dw-stage', live.value || coming.value)
  list?.toggle('dw-trying', !!trying.value)
})
/** Her 3D stage is on show, has failed, or is still on its way. */
function stage(on?: boolean) {
  // Her flat portrait stays a moment longer and fades out over the stage.
  if (on && coming.value && !props.reduced) {
    const { classList } = places.value!.view
    classList.add('dw-arriving')
    setTimeout(() => classList.remove('dw-arriving'), 300)
  }
  live.value = !!on
  known.value = on !== undefined
  works.value = on ?? works.value
  emit('live', on)
}
</script>

<template>
  <div class="dw-studio" :class="{ private: privateSlot }">
    <!-- The page's way back to training. It comes first here, and workshop.css places it. -->
    <slot />
    <div ref="root" />
    <template v-if="places && outfit">
      <Turntable :places :outfit :lang :reduced :use2d :coming @live="stage" />
      <Teleport v-if="places.roster" :to="places.roster"><slot name="roster" /></Teleport>
      <Teleport :to="places.rewards"><RewardShelf :lang :access :live :coming :trying @try-on="show" /></Teleport>
      <Teleport :to="places.nameNote">{{ t.name }}</Teleport>
      <!-- What the page says about the bot, and its button to dress it. Both
           are about the saved look, so they wait while a reward is on trial. -->
      <Teleport :to="places.wearing"><slot v-if="!trying" name="wearing" /></Teleport>
      <Teleport :to="places.wear"><slot v-if="!trying" name="wear" /></Teleport>
      <Teleport v-if="trying" :to="places.scene">
        <div class="dw-preview" data-testid="try-on">
          <svg class="dw-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3" /></svg>
          <span>{{ t.preview }}</span><button type="button" @click="takeOff">{{ t.off }}</button>
        </div>
      </Teleport>
    </template>
  </div>
</template>

<style scoped>
.private :deep(.dw-profile-copy), .private :deep([data-action="save-look"]), .private :deep(.dw-feedback) { display: none; }
</style>
