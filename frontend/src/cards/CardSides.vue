<script setup lang="ts">
import type { Lang } from '../types'
import { inLang, type Face } from './list'
import type { Placed } from './plan'

/** Less or more, for a card with two sides. */
withDefaults(defineProps<{ of: Placed; lang: Lang; tab?: boolean }>(), { tab: true })
const emit = defineEmits<{ turn: [mark: Face['mark']] }>()
</script>

<template>
  <span v-if="of.card.faces.length > 1" class="card-sides" role="group" :aria-label="inLang(of.card.name, lang)">
    <button v-for="face in of.card.faces" :key="face.mark" type="button" :data-side="of.card.id + face.mark" :aria-pressed="of.face === face" :tabindex="tab ? undefined : -1" @click="emit('turn', face.mark)">{{ inLang(face.side!, lang) }}</button>
  </span>
</template>

<style scoped>
.card-sides { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 2px; padding: 2px; border: 1px solid #58749a; border-radius: .55rem; background: #071532; }
button { min-height: 1.9rem; padding: 0 .2rem; border: 0; border-radius: .4rem; background: none; color: var(--muted); font: 800 .8rem/1 var(--body); }
button:hover { color: white; }
button[aria-pressed=true] { background: var(--tone, var(--cyan)); color: #0b1a37; }
@media (forced-colors: active) { button[aria-pressed=true] { outline: 2px solid Highlight; outline-offset: -2px; } }
</style>
