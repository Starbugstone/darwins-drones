<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../types'
import { channels } from '../sound/mixer'
import { useSpeaker } from '../sound/speaker'
import { bodyOf, robots, type Chassis } from '../bot-ui/chassis'

const props = defineProps<{ lang: Lang; chassis?: Chassis }>()
const speaker = useSpeaker()
const voice = computed(() => robots[bodyOf(props.chassis)].name)
const t = computed(() => props.lang === 'fr' ? {
  voice: 'Voix de ' + voice.value, impacts: 'Chocs', gates: 'Points de contrôle et arrivée',
  engine: 'Moteur en mode Suivre', cave: 'Ambiance de la grotte',
  visit: 'Le bouton Son vaut pour tout le jeu, atelier compris. Ce navigateur retient votre choix et vos volumes s’il autorise la sauvegarde.',
} : {
  voice: voice.value + '’s voice', impacts: 'Impacts', gates: 'Checkpoints and finish',
  engine: 'Engine in Follow view', cave: 'Cave ambience',
  visit: 'The Sound button covers the whole game, including the Workshop. This browser remembers your choice and your volumes if it allows saves.',
})
</script>

<template>
  <div class="volume">
    <p>{{ t.visit }}</p>
    <label v-for="channel in channels" :key="channel">
      <span>{{ t[channel] }}</span>
      <span aria-hidden="true">{{ speaker.levels[channel] }}%</span>
      <input type="range" min="0" max="100" :value="speaker.levels[channel]"
        :aria-valuetext="speaker.levels[channel] + '%'"
        @input="speaker.setLevel(channel, ($event.target as HTMLInputElement).valueAsNumber)">
    </label>
  </div>
</template>

<style scoped>
.volume p { margin: .3rem 0 0; color: var(--muted); font-size: .85rem; line-height: 1.4; }
.volume label { display: grid; grid-template-columns: 1fr auto; gap: .5rem .6rem; min-height: 3rem; margin-top: .55rem; font-size: .9rem; cursor: pointer; }
.volume label span + span { color: var(--cyan); font-variant-numeric: tabular-nums; }
.volume input { grid-column: 1 / -1; width: 100%; min-width: 0; height: 2.75rem; margin: 0; cursor: pointer; }
</style>
