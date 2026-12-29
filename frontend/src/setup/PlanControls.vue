<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import type { Lang, RoutePlan } from '../types'
import { maxScreens, minScreens, newSeed, parseSeed } from './course'
import HazardIcon from './HazardIcon.vue'
import { labels } from './labels'

const props = defineProps<{ route: RoutePlan; limit: number; lang: Lang; canUndo: boolean }>()
const emit = defineEmits<{
  resize: [action: 'add' | 'remove']; reseed: [seed: number]; undo: []
}>()
const copy = computed(() => labels[props.lang].plan)
const id = useId()
const input = ref(String(props.route.seed))
const seed = computed(() => parseSeed(input.value))
const unlockAt = computed(() => (props.limit - minScreens + 1) * 5)

function reset() { input.value = String(props.route.seed) }
watch(() => props.route.seed, reset)

function apply() {
  if (seed.value && seed.value !== props.route.seed) emit('reseed', seed.value)
}
</script>

<template>
  <div class="controls">
    <div class="length" role="group" :aria-describedby="id + '-limit'" :aria-label="copy.screens">
      <button type="button" data-testid="route-remove" :aria-label="copy.remove" :title="copy.remove"
        :disabled="route.screens <= minScreens" @click="emit('resize', 'remove')">−</button>
      <div role="status" data-testid="route-length">
        <strong>{{ route.screens }} {{ copy.screens }}</strong>
        <span class="meter" aria-hidden="true">
          <i v-for="i in maxScreens" :key="i" :class="{ used: i <= route.screens, locked: i > limit }" />
        </span>
      </div>
      <button type="button" data-testid="route-add" :aria-label="copy.add" :title="copy.add"
        :disabled="route.screens >= limit" @click="emit('resize', 'add')">+</button>
    </div>
    <p :id="id + '-limit'" data-testid="route-limit">
      {{ limit }}/{{ maxScreens }} {{ copy.unlocked }}<template v-if="limit < maxScreens">.
        {{ copy.nextUnlock }} {{ unlockAt }} {{ copy.total }}</template>.
    </p>

    <label :for="id + '-seed'">{{ copy.seed }}</label>
    <span class="announcement" role="status">{{ copy.seed }} {{ route.seed }}</span>
    <div class="seed">
      <input :id="id + '-seed'" v-model="input" type="text" inputmode="numeric" autocomplete="off"
        spellcheck="false" data-testid="route-seed" :aria-invalid="!seed" :aria-describedby="id + '-hint'"
        @keydown.enter.prevent="apply" @keydown.esc.prevent="reset" />
      <button type="button" data-testid="route-apply" :disabled="!seed || seed === route.seed"
        @click="apply">{{ copy.apply }}</button>
      <button type="button" class="roll" data-testid="route-reroll" @click="emit('reseed', newSeed(route.seed))">
        <HazardIcon kind="random" />{{ copy.reroll }}
      </button>
    </div>
    <p :id="id + '-hint'" aria-live="polite">
      <strong v-if="!seed">{{ copy.invalid }}</strong>
      <template v-else>
        {{ copy.seedHint }}
        <span v-if="route.picks">{{ copy.replace }}</span>
      </template>
    </p>
    <button v-if="canUndo" type="button" data-testid="route-undo" @click="emit('undo')">↶ {{ copy.undo }}</button>
  </div>
</template>

<style scoped>
.controls {
  margin-top: .65rem;
  padding-block: .6rem;
  border-block: 1px solid var(--line);
  font-size: .8125rem;
  container-type: inline-size;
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
@container (max-width: 15.75rem) {
  .seed { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  input { grid-column: 1 / -1; }
  .roll svg { display: block; }
}
</style>
