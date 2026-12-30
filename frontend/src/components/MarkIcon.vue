<script setup lang="ts">
import type { FlightMark } from '../flightMarks'

defineProps<{ kind: FlightMark['kind'], number?: number }>()
// Three rows of four squares, like the flag in the cave.
const checks = Array.from({ length: 12 }, (_, i) => ({ x: 3.6 + 2.9 * (i % 4), y: 1 + 2.9 * Math.floor(i / 4), dark: (i + Math.floor(i / 4)) % 2 === 1 }))
</script>

<template>
  <svg viewBox="0 0 16 16" aria-hidden="true" :data-mark="kind">
    <template v-if="kind === 'checkpoint'">
      <path class="paper line" d="M.7 5.2 3.2.7h9.6l2.5 4.5-2 6.6L8 15.3l-5.3-3.5Z" fill="#124467" stroke="#6de8ff" stroke-width="1.3" stroke-linejoin="round" />
      <text x="8" y="11.2" text-anchor="middle">{{ number }}</text>
    </template>
    <template v-else-if="kind === 'finish'">
      <path class="ink" d="M2.2.6h1.7v14.8H2.2Z" fill="#fff5ce" />
      <rect v-for="({ x, y, dark }, i) in checks" :key="i" :class="dark ? 'ink' : 'paper edge'" :x :y width="2.95" height="2.95" :fill="dark ? '#7a3a1c' : '#ffe494'" />
    </template>
    <template v-else-if="kind === 'impact'">
      <path class="ink" d="M8 15 1.9 8.7a4 4 0 0 1 0-5.8 4.1 4.1 0 0 1 6.1.4 4.1 4.1 0 0 1 6.1-.4 4 4 0 0 1 0 5.8Z" fill="#ff7c9d" />
      <path class="cut" d="M4.4 7.4h7.2" stroke="#2b0a1a" stroke-width="2.3" />
    </template>
    <path v-else class="line" d="M2.4 2.4l11.2 11.2m0-11.2L2.4 13.6" fill="none" stroke="#ff7c9d" stroke-width="3.6" stroke-linecap="round" />
  </svg>
</template>

<style scoped>
svg { display: block; flex: none; width: 1em; height: 1em; overflow: visible; forced-color-adjust: none; }
text { fill: #f0ffff; font: 900 10.5px var(--display); }
/* The game's colours are made for its dark deck and fade on a light high-contrast theme. */
@media (forced-colors: active) {
  .ink, text { fill: CanvasText; }
  .paper { fill: Canvas; }
  .line { stroke: CanvasText; }
  .cut { stroke: Canvas; }
  .edge { stroke: CanvasText; stroke-width: .4; }
}
</style>
