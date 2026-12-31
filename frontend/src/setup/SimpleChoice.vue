<script setup lang="ts">
import { computed, useId } from 'vue'
import Icon from '../components/Icon.vue'
import MarkIcon from '../components/MarkIcon.vue'
import type { Config, Lang } from '../types'
import { isEdited, presets } from './config'
import { maxScreens, minScreens, nextUnlock } from './course'
import { labels } from './labels'
import { places, type Place } from './places'

/** Two questions instead of the full plan. Each card only sets values that the plan has too. */
const props = defineProps<{
  config: Config; lang: Lang; name: string; disabled?: boolean
  /** The most screens this bot may fly. Without it, the bot is new and always flies the shortest cave. */
  limit?: number
}>()
const emit = defineEmits<{ place: [style: Place]; goal: [preset: Config['preset']]; length: [screens: number] }>()
const id = useId()
const copy = computed(() => labels[props.lang])
const own = computed(() => isEdited(props.config))
const elsewhere = computed(() => !(props.config.style in places))
const lengths = Array.from({ length: maxScreens - minScreens + 1 }, (_, i) => minScreens + i)
const t = computed(() => props.lang === 'fr' ? {
  why: ['L’entraînement prépare', 'à des grottes qu’elle n’a jamais vues.'], someone: 'votre bot',
  where: 'Où ?', goal: 'Qu’est-ce qui compte le plus ?', long: 'Combien d’écrans ?', screens: 'écrans', locked: 'verrouillé',
  more: 'La longueur suivante s’ouvre à', generations: 'générations.',
  elsewhere: 'Grotte choisie dans le plan complet :', replace: 'Une carte la remplace.',
  own: 'Vous avez réglé vos propres récompenses. Une carte les remplace.',
} : {
  why: ['Practice gets', 'ready for caves she’s never seen.'], someone: 'your bot',
  where: 'Where?', goal: 'What matters most?', long: 'How many screens long?', screens: 'screens', locked: 'locked',
  more: 'The next length opens at', generations: 'generations.',
  elsewhere: 'Cave from the full plan:', replace: 'A card replaces it.',
  own: 'You set your own rewards. A card replaces them.',
})
</script>

<template>
  <div class="choice" :class="{ again: limit }">
    <p v-if="!limit" class="why">{{ t.why[0] }} <bdi>{{ name || t.someone }}</bdi> {{ t.why[1] }}</p>
    <fieldset :disabled>
      <!-- For a returning player the title of the sheet is this question. -->
      <legend :class="{ unseen: limit }">{{ t.where }}</legend>
      <div class="cards">
        <label v-for="(picture, place) in places" :key="place" class="card place">
          <input type="radio" :name="id + '-place'" :value="place" :checked="config.style === place"
            :aria-label="copy.styles[place].name" :aria-describedby="id + '-' + place" @change="emit('place', place)">
          <img :src="picture" alt="" width="420" height="200">
          <span>{{ copy.styles[place].name }}<small :id="id + '-' + place">{{ copy.choice.places[place] }}</small></span>
          <Icon v-if="config.style === place" class="picked" name="check" />
        </label>
      </div>
      <p v-if="elsewhere" class="own" data-testid="choice-elsewhere">{{ t.elsewhere }} <b>{{ copy.styles[config.style].name }}</b>. {{ t.replace }}</p>
    </fieldset>
    <fieldset v-if="limit && config.route" :disabled>
      <legend>{{ t.long }}</legend>
      <div class="lengths">
        <label v-for="n in lengths" :key="n" class="card length">
          <input type="radio" :name="id + '-length'" :value="n" :checked="config.route.screens === n" :disabled="n > limit"
            :aria-label="n + ' ' + t.screens + (n > limit ? ', ' + t.locked : '')" @change="emit('length', n)">
          <span><Icon v-if="n > limit" name="lock" />{{ n }}</span>
        </label>
      </div>
      <p v-if="limit < maxScreens">{{ t.more }} {{ nextUnlock(limit) }} {{ t.generations }}</p>
    </fieldset>
    <fieldset :disabled>
      <legend>{{ t.goal }}</legend>
      <div class="cards goals">
        <label v-for="preset in presets" :key="preset" class="card goal">
          <input type="radio" :name="id + '-goal'" :value="preset" :checked="!own && config.preset === preset"
            :aria-describedby="!own && config.preset === preset ? id + '-sets' : undefined" @change="emit('goal', preset)">
          <MarkIcon v-if="preset === 'balanced'" kind="finish" />
          <MarkIcon v-else-if="preset === 'precision'" kind="checkpoint" :number="1" />
          <svg v-else-if="preset === 'speed'" viewBox="0 0 16 16" aria-hidden="true"><path d="M9.2 1 3.4 9.2h4L6.2 15l6.4-8.6h-4z" fill="#ffc95c" /></svg>
          <svg v-else viewBox="0 0 16 16" aria-hidden="true"><path d="M8 15 1.9 8.7a4 4 0 0 1 0-5.8 4.1 4.1 0 0 1 6.1.4 4.1 4.1 0 0 1 6.1-.4 4 4 0 0 1 0 5.8Z" fill="#ff7c9d" /></svg>
          <span>{{ copy.goals[preset] }}</span>
        </label>
      </div>
      <p :id="id + '-sets'" aria-live="polite" :class="{ own }" data-testid="choice-sets">{{ own ? t.own : copy.choice.sets[config.preset] }}</p>
    </fieldset>
  </div>
</template>

<style scoped>
.choice { container-type: inline-size; }
fieldset { min-width: 0; margin: .7rem 0 0; padding: 0; border: 0; }
fieldset:first-child { margin-top: 0; }
legend { padding: 0; margin: 0 0 .45rem; font: italic 900 1.12rem/1.2 var(--display); }
p { margin: .4rem 0 0; color: var(--muted); font-size: .84rem; line-height: 1.4; text-wrap: pretty; }
.why { margin: 0; }
.unseen { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); }
.own { color: var(--amber); }
.cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
.card {
  position: relative; display: block; min-width: 0; overflow: hidden; border: 2px solid var(--edge); border-radius: .7rem; background: #0a1730;
  font-weight: 800; font-size: .92rem; line-height: 1.25; overflow-wrap: anywhere; cursor: pointer;
}
.card:hover { border-color: #58749a; }
.card:has(:checked) { border-color: var(--cyan); background: #12304d; }
.card:has(:focus-visible) { outline: 3px solid white; outline-offset: 2px; }
.card:has(:disabled) { opacity: .6; cursor: default; }
/* The whole card is the radio button. */
input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: inherit; }
img { display: block; width: 100%; height: 3.7rem; object-fit: cover; object-position: 50% 60%; }
.again img { height: 2rem; }
.place > span { display: block; padding: .3rem .5rem .4rem; }
.place small { display: block; color: var(--amber); font-size: .78rem; font-weight: 700; }
.picked { position: absolute; top: .35rem; right: .35rem; width: 1.5rem; height: 1.5rem; padding: .25rem; border-radius: 50%; background: var(--cyan); color: #06203a; stroke-width: 3.5; }
.goal { display: flex; align-items: center; gap: .45rem; min-height: 2.75rem; padding: .3rem .5rem; }
.goal svg { flex: none; width: 1.35rem; height: 1.35rem; }
.lengths { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: .45rem; }
.length { display: grid; place-items: center; min-height: 2.75rem; }
.length > span { display: flex; align-items: center; gap: .25rem; }
.length svg { width: 1em; height: 1em; }
.length:has(:checked) { color: var(--cyan); }
/* Side by side they leave a returning player's third question on the screen. */
@container (min-width: 20rem) {
  .goals { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .45rem; }
  .goal { flex-direction: column; justify-content: center; gap: .25rem; min-height: 3.8rem; padding: .3rem .15rem; font-size: .79rem; line-height: 1.15; text-align: center; }
}
@container (min-width: 36rem) { .cards { grid-template-columns: repeat(4, minmax(0, 1fr)); } .again img { height: 3.7rem; } }
@media (max-height: 33rem) { img, .again img { height: 2rem; } }
@media (forced-colors: active) {
  .card:has(:checked) { border-color: Highlight; outline: 2px solid Highlight; outline-offset: -4px; }
  .card:has(:disabled) { color: GrayText; opacity: 1; }
  .goal svg path[fill] { fill: CanvasText; }
  .picked { forced-color-adjust: none; background: Highlight; color: HighlightText; }
}
</style>
