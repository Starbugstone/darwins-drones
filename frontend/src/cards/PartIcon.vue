<script setup lang="ts">
import { flag } from './art'
import type { Part } from './list'

defineProps<{ of: Part }>()
const icons: Record<Part, readonly [box: string, inside: string]> = {
  flight: ['-7 -38 32 42', flag(0, 0)],
  jets: ['-6 -34 112 68', '<path d="M0-7Q34-11 60-25V25Q34 11 0 7Z" fill="#b9a4ff"/><circle cx="68" cy="-11" r="17" fill="#b9a4ff"/><circle cx="68" cy="13" r="16" fill="#b9a4ff"/><circle cx="86" cy="0" r="18" fill="#b9a4ff"/>'],
  fun: ['-8 -8 16 16', '<path d="M0-7Q1-1 7 0 1 1 0 7-1 1-7 0-1-1 0-7z" fill="#7affcf"/>'],
}
</script>

<template><svg class="part-icon" :viewBox="icons[of][0]" aria-hidden="true" v-html="icons[of][1]" /></template>

<style scoped>.part-icon { width: 1.45rem; height: 1.35rem; flex: none; forced-color-adjust: none; }</style>
