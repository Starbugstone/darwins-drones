<script setup lang="ts">
import { useId } from 'vue'
import type { RoomCard } from '../types'

defineProps<{ kind: RoomCard['kind'] }>()
const id = useId()
const exit = { passage: 16, hall: 24, 'shaft-up': 10, 'shaft-down': 40, 'hook-up': 8, 'hook-down': 42, zigzag: 8, cavern: 25 }
const paths = {
  passage: 'M-4 32H12L31 15L56 30L80 16H104',
  hall: 'M-4 24H12Q30 -2 48 24T85 24H104',
  'shaft-up': 'M-4 40H45V10H104',
  'shaft-down': 'M-4 10H45V40H104',
  'hook-up': 'M-4 42H67V25H32V8H104',
  'hook-down': 'M-4 8H67V25H32V42H104',
  zigzag: 'M-4 42H74L25 8H104',
  cavern: 'M-4 25H16L34 11L61 37L84 25H104',
}
</script>

<template>
  <svg viewBox="0 0 100 50" aria-hidden="true">
    <defs>
      <linearGradient :id="id" x2="0" y2="1">
        <stop stop-color="#387da5" /><stop offset="1" stop-color="#214270" />
      </linearGradient>
    </defs>
    <path d="M0 0H100V50H0Z" fill="#0c1a32" />
    <path d="M0 0H41L18 16 26 38 0 50ZM100 0V50H53L78 35 73 18Z" fill="#192d50" />
    <path d="M0 0 25 0 0 18M100 50 77 50 100 32" fill="#25436a" />
    <g v-if="kind !== 'random'" stroke-linejoin="round" fill="none">
      <g v-if="kind === 'cavern'">
        <path d="M-1 18 14 17 26 2 72 3 88 17 101 18V32L87 33 72 48 28 47 14 33 -1 32Z" :fill="'url(#' + id + ')'" stroke="#6cbed9" />
        <path d="M24 28 36 20 44 31 39 40 27 38ZM54 12 70 9 75 17 68 27 59 24Z" fill="#0c1a32" stroke="#90bad8" />
      </g>
      <g v-else>
        <path :d="paths[kind]" stroke="#69acce" stroke-width="14" />
        <path :d="paths[kind]" :stroke="'url(#' + id + ')'" stroke-width="11.5" />
      </g>
      <path :d="paths[kind]" stroke="#c8f6ff" stroke-width="1.6" stroke-dasharray="3 3" />
      <path :d="'M87 ' + exit[kind] + 'm-3 -4 9 4 -9 4z'" fill="#ffda82" />
    </g>
    <g v-else transform="rotate(-12 50 25)">
      <rect x="31" y="6" width="38" height="38" rx="8" fill="#40366d" stroke="#c1abff" stroke-width="2" />
      <path d="M43 20C43 10 59 11 57 20 56 24 50 24 50 29M50 35v.2" stroke="#ffda82" stroke-width="4" fill="none" stroke-linecap="round" />
    </g>
  </svg>
</template>
