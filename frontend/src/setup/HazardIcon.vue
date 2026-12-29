<script setup lang="ts">
import type { CourseSection } from '../types'

defineProps<{ kind: NonNullable<CourseSection['hazard']> }>()
</script>

<template>
  <svg viewBox="0 0 40 28" fill="none" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
    <g v-if="kind === 'ice'">
      <path d="M2 4 11 2 22 4 33 2 38 5 31 19 27 10 18 26 13 12 8 18Z" fill="#388cd9" stroke="#90eaff" />
      <path d="m2 4 8 3-2 11Zm12 3 10 1-6 18Zm14 0 8-2-5 14Z" fill="#66dfff" />
      <path d="m2 4 9-2 11 2 11-2 5 3-14 3-10-1-4 3Z" fill="#c1f6ff" />
      <path d="m15 8 3 13m11-14 2 7M7 8l1 5" stroke="white" stroke-width="1.5" />
    </g>
    <g v-else-if="kind === 'magma'">
      <path d="m2 25 6-14 6 6 5-13 6 10 6-5 7 16Z" fill="#913943" stroke="#ffab49" stroke-width="1.5" />
      <path d="m2 25 7-11-2 8 8-2 4-16 4 14 8-9-3 10 10 6Z" fill="#ff622e" />
      <path d="m8 25 9-4 2-10 3 9 6-4-3 5 7 4Z" fill="#ffd663" />
      <path d="m15 25 5-6 5 6Z" fill="#fff6b8" />
      <path d="m8 6 1-2m18 2 1-3m8 13 1-1" stroke="#ffd663" stroke-width="2" />
    </g>
    <g v-else-if="kind === 'thorns'">
      <path d="M4 25Q16 22 8 8q11 6 9 11Q23 9 18 2q12 7 6 17 6-9 13-9-7 7-7 15Z" fill="#247d75" stroke="#91ffbe" />
      <path d="m11 23-9-7 10 1m11-1 7-12-8 4m6 15 10-5-7 7" fill="#8affce" />
      <path d="m9 9 2-7 4 6-3 4Zm16 6 5-7 1 7-4 3Zm-9 8 2-8 4 6-2 4Z" fill="#fc7acf" stroke="#ffd4f9" />
    </g>
    <g v-else-if="kind === 'random'" transform="rotate(-14 20 14)">
      <rect x="10" y="4" width="20" height="20" rx="4" stroke="currentColor" stroke-width="2" />
      <path d="M15 9h.1M25 9h.1M20 14h.1M15 19h.1M25 19h.1" stroke="currentColor" stroke-width="3" />
    </g>
    <g v-else stroke="currentColor" stroke-width="2">
      <circle cx="20" cy="14" r="10" />
      <path d="M13 21 27 7" />
    </g>
  </svg>
</template>
