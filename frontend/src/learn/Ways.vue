<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../types'
import { copy } from './copy'
import Rich from './Rich'

const props = defineProps<{ lang: Lang }>()
const t = computed(() => copy[props.lang].ways)
const ways = computed(() => [
  { title: t.value.trying, loop: t.value.tryingLoop, picture: t.value.tryingPicture, text: t.value.tryingText, soft: t.value.tryingSoft, colour: '#ffc95c' },
  { title: t.value.answers, loop: t.value.answersLoop, picture: t.value.answersPicture, text: t.value.answersText, soft: t.value.answersSoft, colour: '#6de8ff' },
])
const places = [[66, 40], [254, 40], [160, 118]] as const
</script>

<template>
  <div class="two">
    <div v-for="(way, i) in ways" :key="i" class="box">
      <h3>{{ way.title }}</h3>
      <svg viewBox="0 0 320 145" role="img" :aria-label="way.picture">
        <defs><marker :id="'learn-arrow-' + i" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8Z" :fill="way.colour" /></marker></defs>
        <path v-for="d in ['M136 40H181', 'M256 62Q256 100 242 114', 'M84 116Q64 100 62 68']" :key="d" :d fill="none" :stroke="way.colour" stroke-width="2.5" :marker-end="`url(#learn-arrow-${i})`" />
        <g v-for="(name, k) in way.loop" :key="name">
          <rect :x="places[k]![0] - (k === 2 ? 74 : 66)" :y="places[k]![1] - 20" :width="k === 2 ? 148 : 132" height="40" rx="10" fill="#132b50" />
          <text :x="places[k]![0]" :y="places[k]![1] + 4">{{ name }}</text>
        </g>
      </svg>
      <p><Rich :text="way.text" /></p>
      <p class="soft">{{ way.soft }}</p>
    </div>
  </div>
  <p>{{ t.end }}</p>
</template>

<style scoped>
svg { width: 100%; max-width: 21rem; margin: auto; }
text { font: 700 13.5px var(--body); fill: white; text-anchor: middle; }
@media (forced-colors: active) { svg { forced-color-adjust: none; background: #0a1730; } }
</style>
