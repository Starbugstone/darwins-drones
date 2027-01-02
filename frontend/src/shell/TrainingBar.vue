<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../types'
import Icon from '../components/Icon.vue'
import { useSession } from '../session'
import { trainingLink } from './panel'

// Keep the return link in the page flow so the neural map stays clear.
// The Workshop moves it when it would cover Pip or her buttons.
const props = defineProps<{ lang: Lang }>()
const session = useSession()
const total = computed(() => session.plan?.generations ?? 0)
const generation = computed(() => session.snapshot?.generation ?? 0)
const t = computed(() => props.lang === 'fr'
  ? { back: 'Retour à l’entraînement', generation: 'Génération', paused: 'En pause' }
  : { back: 'Back to training', generation: 'Generation', paused: 'Paused' })
</script>

<template>
  <RouterLink :to="trainingLink" class="training-bar" data-testid="back-to-training" :data-phase="session.phase">
    <Icon name="training" /><b>{{ t.back }}</b>
    <span v-if="session.active">{{ session.phase === 'paused' ? t.paused + ' · ' : '' }}{{ t.generation }} {{ Math.min(generation + 1, total) }}/{{ total }}</span>
    <i v-if="session.active" aria-hidden="true" :style="{ width: 100 * generation / total + '%' }" />
  </RouterLink>
</template>

<style scoped>
.training-bar {
  position: relative; z-index: 5; display: flex; align-items: center; gap: .6rem; min-height: 3.25rem; margin-top: 2rem;
  padding: .3rem 1.1rem env(safe-area-inset-bottom); border: 1px solid var(--edge); border-bottom: 0; border-radius: .7rem .7rem 0 0;
  background: linear-gradient(100deg, #1b3561, #14284a 60%); box-shadow: 0 -10px 24px #04091acc; color: var(--gold); text-decoration: none; overflow: hidden;
}
.training-bar.corner { position: sticky; bottom: 0; }
@media (max-width: 60rem), (max-height: 33rem) {
  .training-bar { position: sticky; bottom: 0; }
}
.training-bar:hover { background: #22406f; }
.training-bar:focus-visible { outline-offset: -4px; box-shadow: none; }
b { font: italic 900 1.08rem/1.2 var(--display); }
span { margin-left: auto; color: white; font-size: .86rem; font-weight: 700; font-variant-numeric: tabular-nums; text-align: right; }
[data-phase=paused] span { color: var(--amber); }
i { position: absolute; inset: 0 auto auto 0; height: .25rem; background: var(--cyan); }
[data-phase=paused] i { background: var(--amber); }
/* Side by side, French words in larger text don't fit a small phone. The generation gets a line of its own there. */
@media (max-width: 30rem) {
  .training-bar { display: grid; grid-template-columns: auto minmax(0, 1fr); align-content: center; row-gap: 0; }
  span { grid-column: 1 / -1; }
}
/* As wide as the page, it hides or shows a whole row. In a corner it would hide a value beside its name. */
@media (min-width: 60rem) { .corner { width: max-content; padding-right: 1.4rem; } .corner span { margin-left: 1rem; } }
@media (forced-colors: active) {
  /* Without its gradient, the page would show through. */
  .training-bar { background: Canvas; }
  i, [data-phase=paused] i { background: CanvasText; }
}
</style>
