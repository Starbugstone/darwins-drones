<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Lang } from '../types'

// `last` is the highest generation this level can reach.
const props = defineProps<{ group?: boolean, generation?: number, last?: number, lang: Lang }>()
const emit = defineEmits<{ load: [] }>()
const focused = ref(false)
const words = computed(() => props.lang === 'fr'
  ? props.group ? { load: 'Voir le dernier groupe · Gén.', loaded: 'Dernier groupe affiché' }
    : { load: 'Charger la dernière rediffusion · Gén.', loaded: 'Dernière rediffusion chargée' }
  : props.group ? { load: 'Show latest group · Gen', loaded: 'Latest group shown' }
    : { load: 'Load latest replay · Gen', loaded: 'Latest replay loaded' })
</script>

<template>
  <div class="newest">
    <!-- Keep keyboard focus here after loading, until the player tabs away. -->
    <button v-if="generation || focused" type="button" :data-testid="group ? 'show-latest-group' : 'load-latest-replay'"
      :data-generation="generation" :aria-disabled="!generation"
      @focus="focused = true" @blur="focused = false" @click="generation && emit('load')">
      {{ generation ? words.load + ' ' + generation : words.loaded }}
    </button>
    <slot v-else />
    <span v-if="last" class="room" aria-hidden="true">{{ words.load + ' ' + last }}</span>
  </div>
</template>

<style scoped>
/* On phones the row wraps, so the action or the note takes its natural place. */
.newest { display: contents; }
.room { display: none; }
button, .room {
  margin-left: auto; padding: .4rem .75rem; border: 1px solid var(--edge); border-radius: .45rem;
  font-weight: 800; font-variant-numeric: tabular-nums;
}
button { min-height: 2.75rem; color: var(--cyan); background: none; overflow-wrap: anywhere; }
button[aria-disabled=true] { color: var(--muted); cursor: default; }
button:not([aria-disabled=true]):hover { color: white; background: #1a2f51; }
/* The hidden copy keeps room for the longest label of the level, so nothing beside it moves. */
@media (min-width: 60.01rem) and (min-height: 33.01rem) {
  .newest { display: grid; align-items: center; justify-items: end; text-align: right; }
  .newest > *, :slotted(span) { grid-area: 1 / 1; }
  :slotted(span) { width: 0; min-width: 100%; }
  button { min-height: 2rem; white-space: nowrap; }
  .room { display: block; visibility: hidden; white-space: nowrap; }
}
@media (min-width: 60.01rem) and (min-height: 33.01rem) and (any-pointer: coarse) { button { min-height: 2.75rem; } }
</style>
