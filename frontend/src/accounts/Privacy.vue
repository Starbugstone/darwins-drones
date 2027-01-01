<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../types'

declare const __PRIVACY__: Record<Lang, string>
const props = defineProps<{ lang: Lang }>()
const lines = computed(() => __PRIVACY__[props.lang].replaceAll('[DOMAIN]', location.hostname).split('\n').filter(line => line && !line.startsWith('| ---')))
</script>

<template>
  <details>
    <summary>{{ lang === 'fr' ? 'Confidentialité · projet en cours de vérification' : 'Privacy · draft under review' }}</summary>
    <template v-for="(line, i) of lines" :key="i">
      <h3 v-if="line.startsWith('#')">{{ line.replace(/^#+ /, '') }}</h3>
      <div v-else-if="line.startsWith('|')">
        <span v-for="(part, j) of line.slice(1, -1).split('|')" :key="j">{{ part }}</span>
      </div>
      <p v-else>{{ line.replace(/^- /, '• ') }}</p>
    </template>
  </details>
</template>

<style scoped>
summary { color: var(--cyan); padding-block: .8rem; }
details { max-width: 76ch; overflow-wrap: anywhere; }
div { display: grid; grid-template-columns: repeat(3, 1fr); gap: .7rem; border-top: 1px solid var(--edge); padding-block: .7rem; }
div:first-of-type, h3 { color: var(--amber); }
@media (max-width: 36rem) { div { grid-template-columns: 1fr; gap: .2rem; } span:first-child { color: var(--cyan); } div:first-of-type { display: none; } }
</style>
