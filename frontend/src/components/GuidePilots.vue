<script setup lang="ts">
import type { Lang, Look } from '../guest'
import Portrait from '../shell/Portrait.vue'

defineProps<{ step: number; lang: Lang; look: Look }>()
</script>

<template>
  <div class="pilots" role="img" :aria-label="(lang === 'fr' ? [
    'Chaque carte indique ce qui rapporte des points.', 'Plusieurs pilotes prennent des chemins différents.',
    'Les meilleurs pilotes passent à la génération suivante sans changer.',
    'Un meilleur score donne plus de chances d’être copié. De petits changements du cerveau modifient parfois le vol.',
  ] : [
    'Cards decide what earns points.', 'Different pilots fly different paths.',
    'The highest scorers enter the next generation unchanged.',
    'Higher scores make copies more likely. Small changes to their brains can change how they steer.',
  ])[step - 1]">
    <div v-if="step <= 2" class="paths">
      <svg viewBox="0 0 160 60"><path d="M2 32 Q62 -3 140 11" /><path d="M2 32 Q56 12 96 37 T150 46" /><path d="M2 32 Q35 65 74 40" stroke="#cfacff" /></svg>
      <Portrait :look style="left: 80%; top: -5%" /><Portrait :look style="left: 85%; bottom: -3%" /><Portrait :look style="left: 36%; bottom: 3%" />
    </div>
    <template v-else-if="step === 3">
      <div v-for="(score, i) of [100, 89, 61, 43, 21]" :key="score" class="rank" :style="{ opacity: i < 2 ? 1 : .95 - i * .14 }">
        <span v-if="i < 2" class="crown" />
        <Portrait :look />
        <i><b :style="{ width: score + '%' }" /></i>
      </div>
    </template>
    <template v-else>
      <div v-for="parent of [1, 2]" :key="parent" class="family">
        <span class="rank"><span class="crown" /><Portrait :look /></span>
        <div class="paths">
          <svg viewBox="0 0 160 60">
            <path :d="parent === 1 ? 'M0 30 Q55 -2 140 12 M0 30 Q65 58 140 49' : 'M0 30 Q40 17 90 40 T140 47'" />
            <path :d="parent === 1 ? 'M0 30 Q58 18 140 30' : 'M0 30 Q45 0 90 30 T140 33'" />
          </svg>
          <Portrait v-if="parent === 1" :look style="right: 0; top: -10%" /><Portrait :look style="right: 0; bottom: -10%" />
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.pilots, .family { display: flex; justify-content: center; align-items: center; }
.pilots { --size: clamp(2rem, 11cqw, 3.2rem); height: calc(var(--size) + 1.6rem); gap: min(4cqw, 1.5rem); }
.rank { display: grid; position: relative; justify-items: center; --portrait: var(--size); gap: .15rem; }
.portrait { transform: scaleX(-1); }
.crown { position: absolute; width: 43%; aspect-ratio: 1.4; right: 0; top: -.5rem; rotate: 16deg; background: var(--amber); clip-path: polygon(0 10%,32% 45%,50% 0,68% 45%,100% 10%,86% 100%,14% 100%); }
.rank i { width: 100%; background: #42567a; }
.rank b, .rank i { display: block; height: .35rem; border-radius: .5rem; }
.rank b { background: var(--amber); }
.paths { position: relative; width: calc(3.75 * var(--size)); height: calc(var(--size) + 1rem); }
.paths svg { width: 100%; height: 100%; overflow: visible; fill: none; stroke: var(--cyan); stroke-width: 2.5; }
.paths path:nth-child(2) { stroke: var(--amber); stroke-dasharray: 6 5; }
.paths .portrait { position: absolute; --portrait: calc(var(--size) * .68); }
.family .paths { width: min(32cqw, 10rem); }
.family .paths svg { position: absolute; top: 10%; height: 80%; }
</style>
