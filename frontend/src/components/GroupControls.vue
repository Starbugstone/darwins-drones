<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../types'

const props = defineProps<{
  lang: Lang; pilot: number; rank?: number; switched: boolean; canWatchLeader: boolean; canSwitch: boolean; reduced: boolean; autoSwitch: boolean
}>()
const pinned = defineModel<boolean>('pinned', { required: true })
defineEmits<{ watchLeader: []; nextPilot: [] }>()
const fr = computed(() => props.lang === 'fr')
const pin = computed(() => fr.value ? `Épingler le pilote ${props.pilot}` : `Pin pilot #${props.pilot}`)
const next = computed(() => fr.value ? 'Suivre le pilote suivant' : 'Watch next pilot')
const leader = computed(() => fr.value ? 'Suivre la tête' : 'Watch leader')
const following = computed(() => fr.value ? `Pilote ${props.pilot} · ${props.rank}${props.rank === 1 ? 'er' : 'e'}`
  : `Following #${props.pilot} · ${props.rank}${['th', 'st', 'nd', 'rd'][props.rank ?? 0] ?? 'th'}`)
</script>

<template>
  <div class="watch" :data-pilot="pilot">
    <button v-if="autoSwitch && !reduced" type="button" class="pin" :title="pin" :aria-label="pin"
      :aria-pressed="pinned" @click="pinned = !pinned">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14 3l7 7-3 1-4 4-1 5-9-9 5-1 4-4zM9 15l-6 6" />
      </svg>#{{ pilot }}
    </button>
    <span v-else>#{{ pilot }}</span>
    <button type="button" :title="next" :aria-label="next" :aria-disabled="!canSwitch" @click="canSwitch && $emit('nextPilot')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l9 7-9 7zM18 5v14" /></svg>
    </button>
    <button type="button" :title="leader" :aria-label="leader" :aria-disabled="!canWatchLeader" @click="canWatchLeader && $emit('watchLeader')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V4c6-4 10 4 16 0v10c-6 4-10-4-16 0" /></svg>
    </button>
    <span role="status">{{ switched ? following : '' }}</span>
  </div>
</template>

<style scoped>
.watch {
  display: flex;
  align-items: center;
  border-radius: .65rem;
  border: 1px solid #86dfff45;
  background: #06132dc9;
  color: #dceafe;
  font: 800 .78rem/1.2 var(--body);
  font-variant-numeric: tabular-nums;
}
.watch > * {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .36em;
  min-width: 2rem;
  min-height: 2rem;
  padding: 0 .45rem;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
}
button { pointer-events: auto; cursor: pointer; border-radius: .55rem; }
button[aria-disabled=true] { opacity: .48; cursor: default; }
button:hover:not([aria-disabled=true]), button[aria-pressed=true] { background: #124963; color: var(--cyan); }
button:focus-visible { outline: 2px solid #ffce75; }
svg { width: 1.25em; height: 1.25em; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; }
[aria-pressed=true] svg { fill: currentColor; }
.watch [role=status] { position: absolute; clip-path: inset(50%); }
@media (pointer: coarse) { button { min-width: 2.5rem; min-height: 2.5rem; } }
</style>
