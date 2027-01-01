<script setup lang="ts">
import type { Lang } from '../types'
import { progressOf, type Told } from './changes'

defineProps<{ goal: Told; lang: Lang }>()
const names = {
  en: { better: '↑ Improved', worse: '↓ Slipped', steady: '= Steady', mixed: 'Unclear', missing: 'No comparison', tradeoff: 'Trade-off' },
  fr: { better: '↑ En progrès', worse: '↓ En recul', steady: '= Stable', mixed: 'Incertain', missing: 'Sans comparaison', tradeoff: 'Compromis' },
}
</script>

<template>
  <span :data-progress="progressOf(goal)">{{ names[lang][progressOf(goal)] }}</span>
</template>

<style scoped>
span { display: inline-block; font: 800 .8rem/1.3 var(--body); padding: .18rem .5rem; border-radius: .4rem; background: #203455; color: #d3e2f9; }
[data-progress=better] { background: #0e3c3a; color: #80ffcf; }
[data-progress=worse] { background: #472339; color: #ffacc0; }
[data-progress=steady] { color: var(--cyan); }
[data-progress=tradeoff] { color: var(--amber); }
</style>
