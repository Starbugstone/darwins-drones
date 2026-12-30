<script setup lang="ts">
import { computed, onDeactivated, ref } from 'vue'
import { PopoverRoot, PopoverTrigger, PopoverContent, PopoverClose, PopoverPortal } from 'reka-ui'
import type { Lang } from '../types'
import type { FlightSound } from '../sound'
import { channels } from '../sound/mixer'
import Icon from './Icon.vue'

const props = defineProps<{ lang: Lang; sound: FlightSound }>()
const emit = defineEmits<{ open: [value: boolean] }>()
const open = ref(false)
function show(value: boolean) {
  open.value = value
  emit('open', value)
}
onDeactivated(() => { if (open.value) show(false) })

const t = computed(() => props.lang === 'fr' ? {
  sound: 'Son', enable: 'Activer le son', mute: 'Couper le son', mixer: 'Réglages du son', close: 'Fermer',
  unavailable: 'Son indisponible. Réessayez en activant le son.',
  interrupted: 'Son interrompu. Sélectionnez Son pour le réactiver.',
  voice: 'Voix de Pip', impacts: 'Chocs', gates: 'Points de contrôle et arrivée',
  engine: 'Moteur en mode Suivre', cave: 'Ambiance de la grotte',
  visit: 'Le son des vols est toujours coupé quand vous ouvrez ou actualisez le jeu. Ce navigateur garde vos volumes s’il autorise la sauvegarde.',
} : {
  sound: 'Sound', enable: 'Enable sound', mute: 'Mute sound', mixer: 'Sound settings', close: 'Close',
  unavailable: 'Sound unavailable. Enable sound to try again.',
  interrupted: 'Sound interrupted. Select Sound to turn it back on.',
  voice: 'Pip’s voice', impacts: 'Impacts', gates: 'Checkpoints and finish',
  engine: 'Engine in Follow view', cave: 'Cave ambience',
  visit: 'Flight sound starts off each time you open or reload the game. This browser keeps your volumes if it allows saves.',
})
const on = computed(() => props.sound.enabled.value)
const status = computed(() => props.sound.status.value)
</script>

<template>
  <div class="sound" :lang>
    <button class="speaker" type="button" :aria-pressed="on" :aria-busy="status === 'starting'" :title="on ? t.mute : t.enable"
      @click="sound.toggle">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 9h4l5-5v16l-5-5H3z" />
        <path v-if="on" d="M16 8q3 4 0 8m3-11q6 7 0 14" />
        <path v-else d="m16 9 6 6m0-6-6 6" />
      </svg>
      {{ t.sound }}
    </button>
    <PopoverRoot :open @update:open="show">
      <PopoverTrigger class="mix" :title="t.mixer" :aria-label="t.mixer"><Icon name="settings" /></PopoverTrigger>
      <PopoverPortal>
        <PopoverContent class="preferences volume" align="end" :side-offset="10" :collision-padding="12"
          :aria-label="t.mixer" :lang>
          <div class="u-flex u-items-center u-justify-between">
            <strong>{{ t.mixer }}</strong>
            <PopoverClose :aria-label="t.close" class="display-button"><Icon name="close" /></PopoverClose>
          </div>
          <p>{{ t.visit }}</p>
          <label v-for="channel in channels" :key="channel">
            <span>{{ t[channel] }}</span>
            <span aria-hidden="true">{{ sound.levels[channel] }}%</span>
            <input type="range" min="0" max="100" :value="sound.levels[channel]"
              :aria-valuetext="sound.levels[channel] + '%'"
              @input="sound.setLevel(channel, ($event.target as HTMLInputElement).valueAsNumber)">
          </label>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
    <span role="status">{{ status === 'unavailable' || status === 'interrupted' ? t[status] : '' }}</span>
  </div>
</template>

<style scoped>
.sound { display: flex; flex-wrap: wrap; align-items: center; }
.sound button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.75rem;
  min-width: 2.75rem;
  padding: .5rem;
  gap: .45rem;
  background: #122541;
  color: var(--muted);
  border: 1px solid #3c5375;
  font-size: .88rem;
  font-weight: 800;
}
.speaker { border-radius: .6rem 0 0 .6rem; }
.speaker svg { width: 1.3em; height: 1.3em; }
.sound .mix { border-radius: 0 .6rem .6rem 0; border-left: none; }
.sound button:hover { color: white; background: #223b5d; }
.sound button:is([aria-pressed=true], [data-state=open]) { color: var(--cyan); background: #193958; }
.sound [role=status]:not(:empty) { width: 100%; color: var(--amber); font-size: .85rem; }
.volume p { margin: .3rem 0 0; color: var(--muted); font-size: .85rem; line-height: 1.4; }
.volume label { display: grid; grid-template-columns: 1fr auto; gap: .5rem .6rem; margin-top: .55rem; font-size: .9rem; }
.volume label span + span { color: var(--cyan); font-variant-numeric: tabular-nums; }
.volume input { grid-column: 1 / -1; width: 100%; min-width: 0; height: 2.75rem; cursor: pointer; }
</style>
