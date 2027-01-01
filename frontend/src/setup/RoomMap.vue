<script setup lang="ts">
import { computed, useId } from 'vue'
import type { Example } from './roomPreview'
import type { Lang } from '../types'
import { names } from './roomBuilder'

const props = defineProps<{ level: Example; example: number; index: number; zoom: boolean; lang: Lang }>()
const id = useId()
const room = computed(() => props.level.rooms[props.index])
const bounds = computed(() => {
  const { x0, x1, y0, y1 } = room.value
  return props.zoom ? [x0 - 6, -y1 - 4, x1 - x0 + 12, y1 - y0 + 8] : [0, -props.level.size[1], ...props.level.size]
})
// Keep arrows legible on a long route. The gate bands stay at their real size.
const arrow = computed(() => Math.max(1, bounds.value[2] / 210, bounds.value[3] / 100))
const contour = computed(() => props.level.rings.map(ring => 'M' + ring.join('L') + 'Z').join(''))
const paint = { ice: '#9bf6ff', magma: '#ff672d', thorns: '#ff80bd' }
const label = computed(() => props.level.rooms.map(({ kind }) => names[props.lang][kind]).join(' → '))
</script>

<template>
  <svg :viewBox="bounds.join(' ')" data-testid="room-preview" :data-example="example" role="img" :aria-label="label">
    <defs>
      <linearGradient :id="id + 'water'" x2=".35" y2="1">
        <stop stop-color="#234971" /><stop offset="1" stop-color="#21637b" />
      </linearGradient>
      <clipPath :id="id + 'clip'"><path :d="contour" clip-rule="evenodd" /></clipPath>
    </defs>
    <g transform="scale(1 -1)">
      <path :d="contour" stroke="#284461" stroke-width="3.6" fill="none" stroke-linejoin="round" />
      <path :d="contour" :fill="'url(#' + id + 'water)'" fill-rule="evenodd" stroke="#90b5d3" stroke-width=".55" />
      <g :clip-path="'url(#' + id + 'clip)'">
        <rect :x="room.x0" :y="room.y0" :width="room.x1-room.x0" :height="room.y1-room.y0" fill="#47f8ff" opacity=".23" />
        <polyline :points="level.path.join(' ')" fill="none" stroke="#edffff" stroke-width="1.35" stroke-dasharray="3 4" vector-effect="non-scaling-stroke" />
      </g>
      <polygon v-for="danger in level.hazards" :key="danger.room" :points="danger.shape.join(' ')" :fill="paint[danger.kind]"
        :data-hazard-kind="danger.kind" stroke="white" stroke-width=".75" vector-effect="non-scaling-stroke" />
      <circle :cx="level.start[0]" :cy="level.start[1]" r="1.25" fill="#fff" stroke="#7affcf" stroke-width=".6" />
      <g v-for="({ a, b, dir, span }, i) in level.gates" :key="i" :data-gate="i"
        :color="i === level.gates.length - 1 ? '#ffce75' : '#7bffff'">
        <polyline :points="span.join(' ')" stroke="#0c213f" stroke-width=".9" />
        <line :x1="a[0]" :y1="a[1]" :x2="b[0]" :y2="b[1]" stroke="currentColor" stroke-width="1" />
        <path :transform="'translate(' + [(a[0]+b[0])/2, (a[1]+b[1])/2] + ') rotate(' + Math.atan2(dir[1], dir[0]) * 180 / Math.PI + ') scale(' + arrow + ')'"
          d="M-1.6 2 2.5 0 -1.6 -2Z" fill="currentColor" stroke="#132443" stroke-width=".5" />
      </g>
    </g>
  </svg>
</template>

<style scoped>
svg { width: 100%; height: 100%; display: block; }
</style>
