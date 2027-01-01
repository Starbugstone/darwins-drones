<script setup lang="ts">
import { computed } from 'vue'
import { courseLabel } from '../cards/level'
import { cardName, cardsOf, placed } from '../cards/plan'
import { useSession } from '../session'
import type { Config, Lang } from '../types'

const props = defineProps<{ lang: Lang; disabled?: boolean }>()
const session = useSession()
const count = computed(() => session.memorySlots.filter(Boolean).length)
const choices = computed(() => session.earlier.map(({ total, config }) => ({
  total, course: courseLabel(config, props.lang), cards: names(config),
})))
const selected = computed(() => session.memorySlots.map(id => choices.value.find(plan => plan.total === id)))
function names(config: Config) {
  return placed(cardsOf(config)).map(card => cardName(card, props.lang)).join(' + ')
}
function choose(index: number, event: Event) {
  session.memorySlots[index] = Number((event.target as HTMLSelectElement).value) || null
}
const t = computed(() => props.lang === 'fr' ? {
  title: 'Souvenirs d’entraînement', slot: 'Souvenir', empty: 'Aucun', gen: 'Gén.',
  intro: 'Les 3 vols se font ici. Choisissez un ancien niveau pour continuer à le travailler avec ses cartes.',
  on: '2 vols ici et 1 sur un ancien parcours avec ses cartes. Les 3 scores comptent.',
  once: 'Une seule génération. Seul le premier souvenir sera utilisé.',
  both: 'Les souvenirs alternent à chaque génération, en commençant par le premier.',
  remove: 'Retirer', exam: 'L’examen porte sur le parcours actuel.',
} : {
  title: 'Training memories', slot: 'Memory', empty: 'None', gen: 'Gen.',
  intro: 'All 3 flights are here. Pick an earlier level to keep practising it with its original cards.',
  on: '2 flights here and 1 on an earlier course with its own cards. All 3 scores count.',
  once: 'With one generation, only the first memory gets a turn.',
  both: 'The memories take turns each generation, starting with the first.',
  remove: 'Remove', exam: 'Only the current course counts in the exam.',
})
</script>

<template>
  <fieldset v-if="choices.length && (!session.active || count)" class="memories" :disabled="disabled || session.active" data-testid="training-memories">
    <legend>{{ t.title }} <small>{{ count }}/2</small></legend>
    <p aria-live="polite">{{ count ? t.on : t.intro }} {{ count === 2 ? session.config.generations === 1 ? t.once : t.both : '' }}</p>
    <div v-for="(plan, i) in selected" :key="i" class="slot">
      <label>
        <span>{{ i + 1 }}</span>
        <select :value="plan?.total ?? 0" :aria-label="t.slot + ' ' + (i + 1)" :data-testid="'memory-' + i" @change="choose(i, $event)">
          <option value="0">{{ t.empty }}</option>
          <option v-for="item in choices.filter(one => one.total !== session.memorySlots[1 - i])" :key="item.total" :value="item.total">
            {{ item.course }} · {{ t.gen }} {{ item.total }}{{ item.total === plan?.total ? '' : ' · ' + item.cards }}
          </option>
        </select>
      </label>
      <p v-if="plan"><b>{{ plan.cards }}</b>
        <button type="button" :aria-label="t.remove + ' · ' + t.slot + ' ' + (i + 1)" @click="session.memorySlots[i] = null">{{ t.remove }}</button>
      </p>
    </div>
    <p v-if="count">{{ t.exam }}</p>
  </fieldset>
</template>

<style scoped>
.memories { min-width: 0; margin: .9rem 0 0; padding: 0; border: 0; font-size: .85rem; color-scheme: dark; }
legend { padding: 0; font: italic 900 1.1rem/1.3 var(--display); }
small, b, span { color: var(--cyan); }
p { margin: .35rem 0 0; color: var(--muted); line-height: 1.45; text-wrap: pretty; }
.slot { margin-top: .45rem; }
label, .slot p { display: flex; align-items: center; gap: .55rem; }
span { font-weight: 900; }
select { min-width: 0; width: 100%; min-height: 2.75rem; border-radius: .55rem; border: 1px solid #58749a; background: #0a1730; color: white; padding: .4rem; font-weight: 750; text-overflow: ellipsis; }
.slot p { margin: 0 0 0 1.1rem; justify-content: space-between; }
button { min-height: 2.5rem; border: 0; padding: 0 .25rem; background: none; color: var(--amber); text-decoration: underline; }
:is(button, select):focus-visible { outline: 2px solid white; outline-offset: 2px; }
</style>
