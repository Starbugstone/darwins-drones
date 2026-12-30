<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef, watch } from 'vue'
import { profile, type Look, type Preferences, type WorkshopContext, type WorkshopPlaces } from '../guest'
import { useAccess } from './entitlements'
import RewardShelf from './RewardShelf.vue'
import Turntable from './Turntable.vue'
import { useWardrobe } from './wardrobe'
import './workshop.css'

const props = withDefaults(defineProps<Preferences & {
  /** The selected bot. A preview never follows the player to another one. */
  bot?: string
  use2d?: boolean
  effects?: boolean
}>(), { effects: true })
const emit = defineEmits<{ saved: []; live: [on: boolean] }>()
const access = useAccess()
const { outfit, trying, tryOn, celebrate, hooks } = useWardrobe(access)
defineExpose({ celebrate })
const root = ref<HTMLElement>()
const places = shallowRef<WorkshopPlaces>()
const live = ref(false)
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

/** Brings the page's button for the saved look on screen. It can sit under the bar at the bottom. */
function offer() {
  places.value?.wear.querySelector('button')?.scrollIntoView({ block: 'nearest', behavior: props.reduced ? 'instant' : 'smooth' })
}

const context: WorkshopContext = Object.assign(hooks, {
  lang: props.lang, large: props.large, reduced: props.reduced,
  // The bot page offers the accepted look at once, so it needs to hear about a save.
  store: Object.assign(Object.create(profile) as typeof profile, {
    saveLook(look: Look) {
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
})
onActivated(() => mounted?.refresh())
onDeactivated(() => tryOn())
onBeforeUnmount(() => mounted?.destroy())
watch(() => [props.lang, props.large, props.reduced], () => {
  Object.assign(context, { lang: props.lang, large: props.large, reduced: props.reduced })
  mounted?.refresh()
})
watch(access, () => mounted?.refresh(), { deep: true })
watch(() => props.bot, () => tryOn())
watch(live, on => { if (!on) tryOn() })
watch([places, live, trying], () => {
  places.value?.view.classList.toggle('dw-live', live.value)
  places.value?.view.classList.toggle('dw-trying', !!trying.value)
})
</script>

<template>
  <div class="dw-studio">
    <!-- The page's way back to training. It comes first here, and workshop.css places it. -->
    <slot />
    <div ref="root" />
    <template v-if="places && outfit">
      <Turntable :places :outfit :lang :reduced :effects :use2d @live="live = $event; emit('live', $event)" />
      <Teleport :to="places.rewards"><RewardShelf :lang :access :live :trying @try-on="show" /></Teleport>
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
