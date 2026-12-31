<script setup lang="ts">
import { computed, useId } from 'vue'
import { useNextLevel } from '../bot-ui/nextLevel'
import { useSession } from '../session'
import SimpleChoice from '../setup/SimpleChoice.vue'
import type { Place } from '../setup/places'
import type { Config, Lang } from '../types'
import Icon from './Icon.vue'
import SaveNotice from './SaveNotice.vue'
import Sheet from './Sheet.vue'
import StartFix from './StartFix.vue'

/** Where to fly next and what counts, then the button that starts it. The price of a new level stands above that button. */
const props = defineProps<{
  open: boolean; config: Config; lang: Lang; disabled: boolean; pendingSetup?: 'seed' | 'budget'; invalidRewards?: boolean
}>()
const emit = defineEmits<{
  close: []; train: []; plan: []; openBot: []; fixName: []; fixSetup: []; fixRewards: []
  place: [style: Place]; goal: [preset: Config['preset']]; length: [screens: number]
}>()
const session = useSession()
const noticeId = useId()
const next = useNextLevel(() => props.lang)
const returning = computed(() => !!session.memory.selected)
const blocked = computed(() => props.disabled || !session.canStart || !session.name || !!props.pendingSetup || !!props.invalidRewards)
/** A level that ended before its first save left results, but no pilots. */
const over = computed(() => !returning.value && ['done', 'cancelled'].includes(session.phase))
const t = computed(() => props.lang === 'fr' ? {
  first: 'On s’entraîne !', again: 'Où aller ensuite ?', teach: ['Entraînez', ''], start: 'Démarrer', train: 'Entraîner', plan: 'Plan complet : tous les réglages',
  replace: 'Un nouvel essai part de zéro, avec des cerveaux aléatoires, et remplace ces résultats.',
} : {
  first: 'Let’s practise!', again: 'Where next?', teach: ['Teach', 'to fly'], start: 'Start training', train: 'Train', plan: 'Full plan: every setting',
  replace: 'A new run starts fresh, with random brains, and replaces these results.',
})
</script>

<template>
  <Sheet :open :title="returning ? t.again : t.first" :lang opener="open-plan" @close="emit('close')">
    <SaveNotice :lang data-testid="sheet-save-notice" class="edge" @open-bot="emit('openBot')" />
    <SimpleChoice :config :lang :disabled :unfinished="invalidRewards" :name="session.name" :limit="returning ? session.maxScreens : undefined"
      @place="emit('place', $event)" @goal="emit('goal', $event)" @length="emit('length', $event)" />
    <template #foot>
      <p v-if="next" :id="noticeId" class="price" data-testid="next-level-notice" aria-live="polite" aria-atomic="true">
        <span v-if="next.missed"><bdi>{{ session.name }}</bdi>{{ next.from }}</span> <strong>{{ next.warning }}</strong> {{ next.recovery }}
      </p>
      <p v-else-if="over" :id="noticeId" class="price">{{ t.replace }}</p>
      <div class="go">
        <StartFix :lang :nameless="!session.name" :pending-setup :invalid-rewards @name="emit('fixName')" @setup="emit('fixSetup')" @rewards="emit('fixRewards')" />
        <button type="button" class="train" data-testid="choice-train" :disabled="blocked" :aria-describedby="next || over ? noticeId : undefined" @click="emit('train')">
          <Icon name="play" />
          <template v-if="returning || over">{{ t.train }}</template>
          <template v-else-if="!session.name">{{ t.start }}</template>
          <span v-else>{{ t.teach[0] }} <bdi>{{ session.name }}</bdi> {{ t.teach[1] }}</span>
        </button>
      </div>
      <button id="open-full-plan" type="button" class="all" aria-haspopup="dialog" @click="emit('plan')">{{ t.plan }}</button>
    </template>
  </Sheet>
</template>

<style scoped>
.price { margin: 0; color: var(--muted); font-size: .84rem; line-height: 1.4; text-wrap: pretty; }
.price strong { color: var(--amber); }
.price bdi { color: white; }
.go { display: flex; flex-wrap: wrap; gap: .6rem .5rem; }
.go > * {
  flex: 1 1 auto; display: inline-flex; align-items: center; justify-content: center; gap: .55em; min-height: 3.25rem; max-width: 100%;
  padding: .55em .7em; border: 1px solid transparent; border-radius: .6rem; font-weight: 800; overflow-wrap: anywhere;
}
.train { flex-grow: 2; color: #2a1703; background: linear-gradient(#ffdf8d, #ffbd4a); box-shadow: 0 4px #b06a1c, inset 0 1px #fff3cf; font-size: 1.1rem; }
.train:enabled:hover { background: linear-gradient(#ffeab0, #ffcb68); }
.train:disabled { opacity: .55; box-shadow: none; }
.fix { color: var(--amber); background: #0d1d38; border-color: currentColor; }
.all { justify-self: center; min-height: 2.5rem; padding: .3rem .8rem; border: 0; background: none; color: var(--cyan); font-weight: 800; font-size: .92rem; }
.all:hover { text-decoration: underline; }
@media (min-width: 34rem) and (max-height: 33rem) {
  .price { font-size: .78rem; line-height: 1.3; }
  .go > * { min-height: 2.75rem; padding-block: .25em; }
}
@media (forced-colors: active) { .go > * { border-color: ButtonText; } }
</style>
