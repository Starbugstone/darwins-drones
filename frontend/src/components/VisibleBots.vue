<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../guest'

const visible = defineModel<number>({ required: true })
const props = defineProps<{ lang: Lang; population: number }>()
const label = computed(() => props.lang === 'fr' ? 'Pilotes visibles' : 'Visible pilots')
const single = computed(() => props.lang === 'fr'
  ? 'Un enregistrement à un pilote suit le premier pilote évalué. Dès la génération 2, c’est le champion de la génération précédente.'
  : 'Single-pilot recordings follow the first pilot evaluated. From generation 2, that’s the previous generation’s champion.')
function change(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.value === '') {
    if (event.type === 'change') input.value = String(visible.value)
    return
  }
  visible.value = Math.max(0, Math.min(props.population, Math.trunc(input.valueAsNumber)))
  input.value = String(visible.value)
}
</script>

<template>
  <div class="visible-bots">
    <label for="visible-count">{{ label }}</label>
    <input type="range" min="0" :max="population" :value="visible" :aria-label="label"
      :aria-describedby="visible === 1 ? 'single-pilot' : undefined" @input="change">
    <input id="visible-count" type="number" min="0" :max="population" :value="visible"
      :aria-describedby="visible === 1 ? 'single-pilot' : undefined" @input="change" @change="change">
    <span>/ {{ population }}</span>
    <small v-if="visible === 1" id="single-pilot">{{ single }}</small>
  </div>
</template>

<style scoped>
.visible-bots { display: flex; align-items: center; gap: .5rem; font-size: .84rem; }
label { font-weight: 800; }
span { color: var(--muted); }
small { max-width: 34ch; color: var(--muted); font-size: .75rem; line-height: 1.35; }
input[type=range] { width: 5.5rem; margin: 0; height: 2rem; cursor: pointer; }
input[type=number] {
  width: 3.4rem;
  padding: .3rem;
  min-height: 2.5rem;
  color: var(--cyan);
  font-weight: 800;
  background: #091730;
  border: 1px solid #536e90;
  border-radius: .55rem;
  text-align: center;
}
/* The number stays when the slider has no room beside the timeline. Training.vue gives the timeline its own row below 54rem. */
@media (min-width: 60.01rem) and (min-height: 33.01rem) {
  @container flight (54.01rem <= width <= 58.75rem) { input[type=range] { display: none; } }
}
@container flight (max-width: 42rem) {
  .visible-bots { flex: 1; flex-wrap: wrap; justify-content: flex-end; }
  input[type=range] { display: none; }
  small { flex-basis: 100%; max-width: none; }
}
@container flight (max-width: 21rem) {
  .visible-bots { gap: .32rem; }
  input[type=range] { display: none; }
}
</style>
