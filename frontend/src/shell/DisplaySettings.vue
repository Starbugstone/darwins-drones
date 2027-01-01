<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../guest'
import type { StageRenderer } from '../stage/stage'

const large = defineModel<boolean>('large', { required: true })
const reduced = defineModel<boolean>('reduced', { required: true })
const autoSwitch = defineModel<boolean>('autoSwitch', { required: true })
const health = defineModel<boolean>('health', { required: true })
const use2d = defineModel<boolean>('use2d', { required: true })
const props = defineProps<{ lang: Lang; renderer?: StageRenderer | 'starting' }>()
const t = computed(() => props.lang === 'fr' ? {
  auto: 'Changer de pilote automatiquement',
  large: 'Agrandir le texte', reduced: 'Réduire les animations', health: 'Afficher la barre de vie',
  use2d: 'Utiliser le rendu 2D', graphicsHint: 'À essayer si la lecture est saccadée.',
  webgl: 'WebGL 2 actif.', canvas: 'Rendu 2D actif.', fallback: 'WebGL indisponible. Rendu 2D actif.', off: 'Aucune scène active.',
} : {
  auto: 'Switch pilots automatically',
  large: 'Larger text', reduced: 'Reduced motion', health: 'Show health bar',
  use2d: 'Use 2D graphics', graphicsHint: 'Try this if playback stutters.',
  webgl: 'WebGL 2 active.', canvas: '2D graphics active.', fallback: 'WebGL unavailable. Using 2D graphics.', off: 'No active scene.',
})
const graphicsStatus = computed(() => {
  if (!props.renderer) return t.value.off
  if (props.renderer === 'webgl2') return t.value.webgl
  // While 3D starts, a flat picture is on show and nothing has failed.
  return use2d.value || props.renderer === 'starting' ? t.value.canvas : t.value.fallback
})
</script>

<template>
  <label><input v-model="large" type="checkbox">{{ t.large }}</label>
  <label><input v-model="reduced" type="checkbox">{{ t.reduced }}</label>
  <label v-if="!reduced"><input v-model="autoSwitch" type="checkbox" data-testid="auto-switch">{{ t.auto }}</label>
  <label><input v-model="health" type="checkbox" data-testid="show-health">{{ t.health }}</label>
  <label>
    <input v-model="use2d" type="checkbox" data-testid="use-2d" aria-describedby="graphics-hint graphics-status">
    {{ t.use2d }}
  </label>
  <div class="graphics-info">
    <p id="graphics-hint">{{ t.graphicsHint }}</p>
    <p id="graphics-status" role="status" data-testid="graphics-status" :data-renderer="renderer ?? 'off'">{{ graphicsStatus }}</p>
  </div>
</template>
