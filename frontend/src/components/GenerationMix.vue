<script setup lang="ts">
import { computed } from 'vue'
import { generationMix } from '../bot-ui/generation'
import type { Lang } from '../types'

const props = defineProps<{ lang: Lang; population: number; parents: boolean; cards: string }>()
const mix = computed(() => generationMix(props.population, props.parents))
const fr = computed(() => props.lang === 'fr')
</script>

<template>
  <div class="mix" data-testid="generation-mix">
    <div class="budget">{{ population }} {{ fr ? 'pilotes · 3 vols chacun' : 'pilots · 3 flights each' }} <b>{{ cards }}</b></div>
    <strong>{{ parents
      ? fr ? 'Les meilleurs transmettent des variantes' : 'Top scorers pass on variations'
      : fr ? 'Les pilotes commencent au hasard' : 'Pilots start with random brains' }}</strong>
    <div class="bar" aria-hidden="true">
      <i v-if="mix.kept" class="kept" :style="{ flex: mix.kept }" />
      <i v-if="mix.variants" :style="{ flex: mix.variants }" />
      <i class="fresh" :style="{ flex: mix.fresh }" />
    </div>
    <div class="counts">
      <span v-if="mix.kept" class="kept">{{ mix.kept }} {{ fr ? mix.kept === 1 ? 'conservé' : 'conservés' : 'kept' }}</span>
      <span v-if="mix.variants">{{ mix.variants }} {{ fr ? 'variantes' : 'variations' }}</span>
      <span class="fresh">{{ mix.fresh }} {{ fr ? mix.fresh === 1 ? 'nouveau' : 'nouveaux' : 'fresh' }}</span>
    </div>
  </div>
</template>

<style scoped>
.mix { display: grid; gap: .28rem; min-width: 0; font-size: .82rem; font-weight: 800; }
.budget { color: var(--muted); font-weight: 600; }
.budget b { margin-inline-start: .4em; color: var(--plus); }
strong { font: italic 900 1.08rem/1.2 var(--display); }
.bar, .counts { display: flex; justify-content: space-between; gap: .2rem; color: var(--cyan); }
i { height: .7rem; background: currentColor; border-radius: .2rem; }
.kept { color: var(--amber); }
.fresh { color: var(--plus); }
@media (forced-colors: active) { i { border: 1px solid CanvasText; } }
</style>
