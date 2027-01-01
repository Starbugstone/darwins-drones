<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../types'

const props = defineProps<{
  lang: Lang; pilot: number; rank?: number; switched: boolean; offer: boolean; reduced: boolean; autoSwitch: boolean
}>()
const pinned = defineModel<boolean>('pinned', { required: true })
defineEmits<{ watchLeader: [] }>()
const fr = computed(() => props.lang === 'fr')
const pin = computed(() => fr.value ? `Épingler le pilote ${props.pilot}` : `Pin pilot #${props.pilot}`)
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
    <button v-if="offer" type="button" class="leader" @click="$emit('watchLeader')">
      {{ fr ? 'Suivre la tête' : 'Watch leader' }} <span aria-hidden="true">→</span>
    </button>
    <Transition v-else :css="!reduced" name="notice">
      <span v-if="switched" role="status">{{ following }}</span>
    </Transition>
  </div>
</template>

<style scoped>
.watch {
  position: absolute;
  top: calc(10px + clamp(56px, 8.5cqi, 68px));
  left: 9px;
  max-width: calc(100% - 18px);
  display: flex;
  gap: .38rem;
  align-items: center;
  font: 800 .8rem/1.2 var(--body);
  font-variant-numeric: tabular-nums;
}
.watch > * {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .36em;
  min-height: 2.25rem;
  padding: .38em .7em;
  border-radius: .8rem;
  border: 1px solid #86dfff80;
  background: #06132ded;
  color: #ebf8ff;
  font: inherit;
}
button { cursor: pointer; }
button:hover, button[aria-pressed=true] { background: #124963; border-color: var(--cyan); color: var(--cyan); }
button:focus-visible { outline: 3px solid #ffce75; outline-offset: 2px; }
svg { width: 1.15em; height: 1.15em; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; }
[aria-pressed=true] svg { fill: currentColor; }
.watch .leader { color: #ffdd90; border-color: #ffce75; }
.notice-leave-active { transition: opacity .25s; }
.notice-leave-to { opacity: 0; }
</style>
