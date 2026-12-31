<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../types'
import { useSpeaker } from '../sound/speaker'
import { soundWords } from '../sound/words'

/** The one switch for the whole game, wherever it's shown. */
const props = defineProps<{ lang: Lang }>()
const speaker = useSpeaker()
const words = computed(() => soundWords(props.lang, speaker.status))
</script>

<template>
  <button type="button" :aria-pressed="speaker.lit" :data-speaker="speaker.status" :title="words.title"
    @click="speaker.toggle()">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 9h4l5-5v16l-5-5H3z" />
      <path v-if="speaker.lit" class="waves" d="M16 8q3 4 0 8m3-11q6 7 0 14" />
      <path v-else d="m16 9 6 6m0-6-6 6" />
    </svg>
    <span>{{ words.sound }}</span>
  </button>
</template>

<style scoped>
svg { width: 1.3em; height: 1.3em; flex: none; }
[data-speaker=waiting] .waves { opacity: .5; }
</style>
