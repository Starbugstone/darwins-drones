<script setup lang="ts">
import { computed } from 'vue'
import type { defaultCamera } from '../playback'
import type { Lang } from '../types'
import VisibleBots from './VisibleBots.vue'

/** What a larger screen shows under and in the cave. Small screens keep it one tap away. */
const props = defineProps<{ lang: Lang; reduced: boolean; name: string; sections: number; population: number; comparable: boolean }>()
const comparing = defineModel<boolean>('comparing', { required: true })
const camera = defineModel<ReturnType<typeof defaultCamera>>('camera', { required: true })
const speed = defineModel<number>('speed', { required: true })
const trails = defineModel<boolean>('trails', { required: true })
const rays = defineModel<boolean>('rays', { required: true })
const visible = defineModel<number>('visible', { required: true })

const t = computed(() => props.lang === 'fr' ? {
  views: 'Vue du vol', group: 'Groupe', compare: 'Comparer', wait: 'La comparaison s’ouvre dès que deux vols sont prêts.',
  camera: 'Caméra', close: 'Suivre ', screen: 'Un écran à la fois', whole: 'Toute la grotte',
  speed: 'Vitesse de lecture', show: 'Afficher', trails: 'Tracés', rays: 'Capteurs', effects: 'Effets animés', about: 'À propos de ce vol',
} : {
  views: 'Flight view', group: 'Group', compare: 'Compare', wait: 'Compare opens once two flights are ready.',
  camera: 'Camera', close: 'Follow ', screen: 'One screen at a time', whole: 'Whole cave',
  speed: 'Playback speed', show: 'Show', trails: 'Trails', rays: 'Sensors', effects: 'Animated effects', about: 'About this flight',
})
const views = computed(() => [
  { id: 'close', label: t.value.close + props.name, follow: true, full: false },
  // A cave with one section is whole as it is.
  ...props.sections > 1 ? [{ id: 'screen', label: t.value.screen, follow: false, full: false }] : [],
  { id: 'whole', label: t.value.whole, follow: false, full: true },
])
const view = computed(() => camera.value.follow ? 'close' : camera.value.full || props.sections === 1 ? 'whole' : 'screen')
</script>

<template>
  <div class="options">
    <h3 id="flight-views">{{ t.views }}</h3>
    <div class="choice" role="group" aria-labelledby="flight-views">
      <button type="button" :aria-pressed="!comparing" @click="comparing = false">{{ t.group }}</button>
      <button type="button" :aria-pressed="comparing" :disabled="!comparable" data-testid="compare" @click="comparing = true">{{ t.compare }}</button>
    </div>
    <p v-if="!comparable">{{ t.wait }}</p>
    <div class="newest"><slot name="newest" /></div>

    <h3 id="flight-camera">{{ t.camera }}</h3>
    <div class="choice" role="group" aria-labelledby="flight-camera">
      <button v-for="{ id, label, follow, full } in views" :key="id" type="button" :data-view="id" :aria-pressed="view === id"
        @click="camera = { ...camera, follow, full }">{{ label }}</button>
    </div>

    <h3 id="flight-speed">{{ t.speed }}</h3>
    <div class="choice" role="group" aria-labelledby="flight-speed">
      <button v-for="rate in [0.25, 0.5, 1, 2]" :key="rate" type="button" :data-speed="rate" :aria-pressed="speed === rate" @click="speed = rate">{{ rate.toLocaleString(lang) }}×</button>
    </div>

    <h3>{{ t.show }}</h3>
    <!-- Paths and beams are recorded for the two flights in Compare only. -->
    <template v-if="comparing">
      <label><input v-model="trails" type="checkbox">{{ t.trails }}</label>
      <label><input v-model="rays" type="checkbox">{{ t.rays }}</label>
    </template>
    <VisibleBots v-else v-model="visible" :population :lang />
    <label v-if="!reduced"><input :checked="camera.effects" type="checkbox" @change="camera = { ...camera, effects: !camera.effects }">{{ t.effects }}</label>

    <template v-if="$slots.about"><h3>{{ t.about }}</h3><div class="about"><slot name="about" /></div></template>
  </div>
</template>

<style scoped>
h3:first-child { margin-top: .1rem; }
.choice { display: flex; flex-wrap: wrap; gap: .4rem; }
.choice button {
  flex: 1 1 auto; min-height: 2.75rem; padding: .35rem .7rem; border: 1px solid var(--edge); border-radius: .5rem; background: #0a1730; color: var(--muted);
  font-size: .88rem; font-weight: 800; line-height: 1.2;
}
.choice button:hover:not(:disabled) { color: white; background: #1a2f51; }
.choice button[aria-pressed=true] { color: var(--cyan); background: #15304f; border-color: #3d7a99; }
.choice button:disabled { opacity: .55; }
p, .about { margin: .5rem 0 0; color: var(--muted); font-size: .84rem; line-height: 1.45; }
.newest:not(:empty) { margin-top: .5rem; }
.options > label { display: flex; align-items: center; gap: .62rem; min-height: 2.75rem; font-weight: 700; cursor: pointer; }
.options > label input { flex: none; width: 1.25rem; height: 1.25rem; margin: 0; }
.about { display: grid; gap: .5rem; margin: 0; }
.about :slotted(b) { color: white; }
</style>
