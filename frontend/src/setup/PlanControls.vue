<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { undoOnEscape } from '../shell/escape'
import type { Lang, RoomPlan, RoutePlan } from '../types'
import { maxScreens, minScreens, newSeed, nextUnlock, parseSeed, routeLength } from './course'
import HazardIcon from './HazardIcon.vue'
import { labels } from './labels'
import { preserveRows, vValidity } from './setupDrafts'

const props = defineProps<{ route: RoutePlan | RoomPlan; limit: number; lang: Lang; canUndo: boolean }>()
const emit = defineEmits<{
  resize: [action: 'add' | 'remove']; reseed: [seed: number]; undo: []
}>()
const copy = computed(() => labels[props.lang].plan)
const length = computed(() => routeLength(props.route))
const unit = computed(() => props.route.version === 5 ? copy.value.rooms : copy.value)
const id = useId()
const field = ref<HTMLInputElement>()
const seedText = defineModel<string>('seedText', { required: true })
const seed = computed(() => parseSeed(seedText.value))
const pending = computed(() => seed.value !== props.route.seed)

function reset() {
  seedText.value = String(props.route.seed)
  field.value?.focus()
}

function apply() {
  if (!seed.value) return
  if (pending.value) emit('reseed', seed.value)
  else seedText.value = String(props.route.seed)
  field.value?.focus()
}
</script>

<template>
  <div class="controls">
    <div class="length" role="group" :aria-describedby="id + '-limit'" :aria-label="unit.screens">
      <button type="button" data-testid="route-remove" :aria-label="unit.remove" :title="unit.remove"
        :disabled="length <= minScreens" @click="emit('resize', 'remove')">−</button>
      <div role="status" data-testid="route-length">
        <strong>{{ length }} {{ unit.screens }}</strong>
        <span class="meter" aria-hidden="true">
          <i v-for="i in maxScreens" :key="i" :class="{ used: i <= length, locked: i > limit }" />
        </span>
      </div>
      <button type="button" data-testid="route-add" :aria-label="unit.add" :title="unit.add"
        :disabled="length >= limit" @click="emit('resize', 'add')">+</button>
    </div>
    <p :id="id + '-limit'" data-testid="route-limit">
      {{ limit }}/{{ maxScreens }} {{ unit.unlocked }}<template v-if="limit < maxScreens">.
        {{ unit.nextUnlock }} {{ nextUnlock(limit) }} {{ copy.total }}</template>.
    </p>

    <label :for="id + '-seed'">{{ copy.seed }}</label>
    <span class="announcement" role="status">{{ copy.seed }} {{ route.seed }}</span>
    <div class="seed">
      <input ref="field" :id="id + '-seed'" v-model="seedText" name="plan-seed" type="text" inputmode="numeric"
        required autocomplete="off" @paste="preserveRows" v-validity="seed ? '' : copy.invalid"
        spellcheck="false" data-testid="route-seed" :aria-invalid="!seed" :aria-describedby="id + '-hint'"
        @keydown.enter.prevent="apply" @keydown.esc="undoOnEscape($event, seedText !== String(route.seed), reset)" />
      <button type="button" data-testid="route-apply" :disabled="!seed || !pending"
        @click="apply">{{ copy.apply }}</button>
      <button v-if="pending" type="button" data-testid="route-revert" @click="reset">{{ copy.revert }}</button>
      <button v-else type="button" class="roll" data-testid="route-reroll" @click="emit('reseed', newSeed(route.seed))">
        <HazardIcon kind="random" />{{ copy.reroll }}
      </button>
    </div>
    <p :id="id + '-hint'" aria-live="polite">
      <template v-if="pending">
        <strong>{{ seed ? copy.pending : copy.invalid }}</strong>
        {{ copy.applied }} {{ route.seed }}.
      </template>
      <template v-else>{{ copy.seedHint }}</template>
      <span v-if="route.picks && seed">{{ ' ' + copy.replace }}</span>
    </p>
    <button v-if="canUndo && !pending" type="button" data-testid="route-undo" @click="emit('undo')">↶ {{ copy.undo }}</button>
  </div>
</template>

<style scoped>
.controls {
  margin-top: .65rem;
  padding-block: .6rem;
  border-block: 1px solid var(--line);
  font-size: .8125rem;
}
.length, .seed { display: grid; align-items: center; gap: .375rem; }
.length { grid-template-columns: 2.75rem minmax(0, 1fr) 2.75rem; text-align: center; }
.length strong { font: italic 900 1.05rem/1.1 var(--display); }
.length button { font-size: 1.4rem; }
.meter { display: flex; gap: 3px; margin: .35rem auto 0; width: min(94%, 9rem); transform: skewX(-15deg); }
.meter i { flex: 1; height: .42rem; border: 1px solid var(--accent); border-radius: 2px; }
.meter .used { background: var(--accent); box-shadow: 0 0 .45rem #55e5ff55; }
.meter .locked {
  border-color: #70849e;
  background: repeating-linear-gradient(120deg, transparent 0 3px, #70849e 3px 4px);
}
p { color: var(--muted); font-size: .75rem; margin: .35rem 0 0; }
p strong, p span { color: var(--notice); }
label { display: block; margin: .5rem 0 .2rem; }
.announcement { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); overflow: hidden; }
.seed { grid-template-columns: minmax(0, 1fr) auto auto; }
button, input {
  min-width: 0;
  min-height: 2.5rem;
  border: 1px solid var(--line);
  border-radius: .5rem;
  background: #132d44;
  padding: .3rem .5rem;
  color: var(--accent);
  font-weight: 800;
}
input {
  width: 100%;
  color: white;
  background: #09172b;
  font: 700 1rem/1.3 ui-monospace, monospace;
}
input[aria-invalid=true] { border-color: var(--notice); }
.roll { display: flex; align-items: center; justify-content: center; gap: .2rem; }
.roll svg { width: 1.6rem; }
p + button { margin-top: .35rem; }
button:enabled:hover { border-color: var(--accent); }
:focus-visible { outline: 2px solid var(--notice); outline-offset: 2px; }
:disabled { opacity: .6; }
@container (max-width: 17.5rem) {
  .seed button { padding-inline: .35rem; }
  .roll svg { display: none; }
}
@container (max-width: 18.5rem) {
  .seed { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  input { grid-column: 1 / -1; }
  .roll svg { display: block; }
}
@media (forced-colors: active) {
  .meter i { border-color: CanvasText; }
  .meter .used { background: CanvasText; }
  .meter .locked { border: 1px dashed GrayText; background: none; }
}
</style>
