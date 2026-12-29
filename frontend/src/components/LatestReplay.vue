<script setup lang="ts">
import { ref } from 'vue'
import type { Lang } from '../types'

defineProps<{ generation?: number, lang: Lang }>()
const emit = defineEmits<{ load: [] }>()
const focused = ref(false)
</script>

<template>
  <!-- Keep keyboard focus here after loading, until the player tabs away. -->
  <button v-if="generation || focused" type="button" data-testid="load-latest-replay"
    :data-generation="generation" :aria-disabled="!generation"
    @focus="focused = true" @blur="focused = false" @click="generation && emit('load')">
    <template v-if="generation">
      {{ lang === 'fr' ? 'Charger la dernière rediffusion · Gén.' : 'Load latest replay · Gen' }} {{ generation }}
    </template>
    <template v-else>{{ lang === 'fr' ? 'Dernière rediffusion chargée' : 'Latest replay loaded' }}</template>
  </button>
</template>

<style scoped>
button {
  min-height: 2.75rem;
  margin-left: auto;
  color: var(--cyan);
  overflow-wrap: anywhere;
}
button[aria-disabled=true] { color: var(--muted); cursor: default; }
</style>
