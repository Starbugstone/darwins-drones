<script setup lang="ts">
const paths = {
  training: 'M12 2 3 21l9-4 9 4z M12 11v6',
  workshop: 'M13 5a5 5 0 0 1 6-2l-4 4 2 2 4-4a5 5 0 0 1-6 7L6 21a2 2 0 0 1-3-3l9-9q-.6-2 1-4Z',
  profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21q0-6 8-6t8 6',
  settings: 'M3 7h3m5 0h10M3 17h10m5 0h3 M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0 M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
  close: 'M5 5l14 14m0-14L5 19',
  pause: 'M6 4h3v16H6z M15 4h3v16h-3z',
  play: 'M6 4l13 8-13 8z',
  restart: 'M3 11a9 9 0 1 1 1 6M3 4v7h7',
  rays: 'M3 15a9 9 0 0 1 18 0 M7 15a5 5 0 1 1 10 0 M12 18v-5l4-6 M10 19h4',
  trail: 'M3 17q2-9 9-9h8 M6 20q2-7 8-7h4 M4 7l1-1m4-2h1m5-1h1',
  hidden: 'M2 2l20 20 M4 8l-2 4q6 9 14 6M8 6q9-3 14 6l-2 4 M9 10a3 3 0 0 0 5 5',
  cave: 'm2 19 6-13 4 7 4-10 6 16z M8 19l3-6 4 6',
  check: 'm4 12 5 5L20 6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  back: 'M15 4 7 12l8 8',
  next: 'M9 4l8 8-8 8',
  pencil: 'M4 20l1-5L16 4l4 4L9 19z M13 7l4 4',
  apart: 'M10 12H2m4-4-4 4 4 4 M14 12h8m-4-4 4 4-4 4',
  lock: 'M6 11h12v9H6z M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11',
  results: 'M5 21V4h13l-3 4.5 3 4.5H5',
  brain: 'M12 6a3 3 0 0 0-5.6-1.5A3.2 3.2 0 0 0 4 9.6a3.4 3.4 0 0 0 0 4.9 3.4 3.4 0 0 0 3.3 4.7A3 3 0 0 0 12 18zm0 0a3 3 0 0 1 5.6-1.5A3.2 3.2 0 0 1 20 9.6a3.4 3.4 0 0 1 0 4.9 3.4 3.4 0 0 1-3.3 4.7A3 3 0 0 1 12 18z M7.5 9.5q2 0 2 2.5m7-2.5q-2 0-2 2.5',
}
defineProps<{ name: keyof typeof paths }>()
</script>

<template>
  <svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"
    stroke-linejoin="round" stroke-linecap="round" :fill="name === 'pause' || name === 'play' ? 'currentColor' : 'none'">
    <path :d="paths[name]" />
  </svg>
</template>

<style scoped>
svg { width: 1.28em; height: 1.28em; flex: none; }
</style>
