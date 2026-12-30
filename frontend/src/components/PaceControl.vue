<script setup lang="ts">
import { computed, useId } from 'vue'
import type { Lang, Pace } from '../types'

const props = defineProps<{ lang: Lang; pace: Pace; compact?: boolean }>()
const emit = defineEmits<{ change: [pace: Pace] }>()
const hintId = useId()
const selected = computed({
  get: () => props.pace,
  set: (pace: Pace) => emit('change', pace),
})
const t = computed(() => props.lang === 'fr' ? {
  label: props.compact ? 'Rythme' : 'Rythme d’entraînement',
  options: { eco: 'Éco', balanced: 'Équilibré', performance: 'Performance', maximum: 'Maximum' },
  hint: 'Réglez la charge de l’appareil sans changer le nombre de pilotes. Le mode Maximum coupe l’affichage en direct.',
} : {
  label: props.compact ? 'Pace' : 'Training pace',
  options: { eco: 'Eco', balanced: 'Balanced', performance: 'Performance', maximum: 'Maximum' },
  hint: 'Adjust device load without changing the pilot count. Maximum turns off live graphics.',
})
</script>

<template>
  <div class="pace-control" :class="{ compact }" :title="compact ? t.hint : undefined" :lang>
    <label>
      {{ t.label }}
      <select v-model="selected" :aria-describedby="hintId">
        <option v-for="(name, value) in t.options" :key="value" :value>{{ name }}</option>
      </select>
    </label>
    <p :id="hintId" :class="{ 'visually-hidden': compact }">{{ t.hint }}</p>
  </div>
</template>

<style scoped>
.pace-control { flex: 1 1 19rem; min-width: 0; overflow-wrap: anywhere; font-size: .85rem; }
label { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem .55rem; font-weight: 800; }
select {
  min-width: 0;
  min-height: 2.75rem;
  padding: .35rem .55rem;
  color: var(--cyan);
  background: #091730;
  border: 1px solid #627d9e;
  border-radius: .55rem;
}
select:hover { border-color: var(--cyan); }
p { margin: .35rem 0 0; color: var(--muted); font-size: .8125rem; line-height: 1.4; }
@container flight (max-width: 42rem) {
  .pace-control { flex-basis: 100%; }
  select { flex: 1 1 auto; }
}
.compact { flex: none; }
.compact label { display: grid; gap: .1rem; color: var(--muted); font-size: .78rem; }
.compact select { min-height: 2.4rem; font-size: .84rem; border-color: #3f5a83; background: #0d1d38; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
