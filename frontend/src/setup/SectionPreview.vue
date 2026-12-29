<script setup lang="ts">
import { computed, useId } from 'vue'
import type { CourseSection } from '../types'
import { hazardFor } from './course'

const props = defineProps<{ section: CourseSection }>()
const id = useId()
// Illustrate relative clearance and bends. Training draws the actual walls.
const paths = {
  straight: 'M-4 30H124',
  rise: 'M-4 45H5C48 45 72 15 115 15H124',
  dip: 'M-4 16H8C30 16 38 45 60 45S90 16 112 16H124',
  arch: 'M-4 44H8C30 44 38 15 60 15S90 44 112 44H124',
  slalom: 'M-4 30H1C12 30 17 15 30 15C51 15 69 45 90 45C103 45 108 30 119 30H124',
  chimney: 'M-4 45H44Q54 45 57 35L63 25Q66 15 76 15H124',
  drop: 'M-4 15H44Q54 15 57 25L63 35Q66 45 76 45H124',
  random: 'M-4 30H124',
}
const colors = {
  none: ['#373271', '#9474e1', '#e7ccff'],
  ice: ['#174676', '#24a9d8', '#95f6ff'],
  magma: ['#672343', '#e25243', '#ffcd68'],
  thorns: ['#164756', '#29ad86', '#bafc87'],
  random: ['#254267', '#719cd2', '#bcdfff'],
}
const palette = computed(() => colors[hazardFor(props.section)])
const path = computed(() => paths[props.section.shape])
const gap = computed(() => ({ easy: 24, medium: 18, hard: 13, random: 18 })[props.section.difficulty])
</script>

<template>
  <svg aria-hidden="true" viewBox="0 0 120 60" fill="none" stroke-linejoin="round">
    <defs>
      <linearGradient :id="id" x2="0" y2="1">
        <stop :stop-color="palette[0]" />
        <stop offset=".5" :stop-color="palette[1]" />
        <stop offset="1" :stop-color="palette[0]" />
      </linearGradient>
    </defs>
    <path d="M0 0H120V60H0Z" :fill="'url(#' + id + ')'" />
    <path d="M0 0H120V8L99 4 91 17 76 7 61 19 39 5 31 16 14 10 0 21Z
      M0 60H120V43L109 45 104 39 79 56 65 43 46 52 25 36 13 49 0 44Z" fill="#0c123c" opacity=".58" />
    <path d="M0 0H45L29 10 17 5 9 13 0 10ZM80 0H120V13L109 9 106 18 98 3 88 8Z
      M0 60V51L19 55 27 46 43 58 54 53 73 60ZM82 60L98 48 103 54 116 44 120 48V60Z" fill="#0b1533" />
    <path d="M8 60 13 46 18 58 27 52 25 60ZM68 0 77 13 80 0ZM93 60 108 42 110 60Z"
      :fill="palette[1]" />
    <path d="M13 46 15 56 8 60ZM68 0 77 13 74 0ZM108 42 102 57 93 60Z" :fill="palette[2]" opacity=".8" />
    <path :d="path" :stroke="palette[1]" :stroke-width="gap + 10" opacity=".65" />
    <path :d="path" :stroke="palette[2]" :stroke-width="gap + 3" />
    <path :d="path" stroke="#08142e" :stroke-width="gap" />
    <path :d="path" :stroke="palette[1]" :stroke-width="gap - 6" opacity=".2" />
    <path :d="path" stroke="white" stroke-width="2.5" stroke-dasharray="4 6" stroke-linecap="round" />
    <g v-if="section.shape === 'random'">
      <circle cx="60" cy="30" r="20" fill="#0a1831" stroke="white" stroke-width="2" />
      <path d="M53 25a7 7 0 1 1 10 6q-3 1-3 4m0 7v.1" stroke="white" stroke-width="4" stroke-linecap="round" />
    </g>
  </svg>
</template>

<style scoped>
svg { display: block; width: 100%; aspect-ratio: 2; border-radius: .28rem; overflow: hidden; }
</style>
