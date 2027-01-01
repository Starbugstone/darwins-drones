<script setup lang="ts">
import { computed, useId } from 'vue'
import { useNextLevel } from '../bot-ui/nextLevel'
import { useSession } from '../session'
import type { Lang } from '../types'
import Icon from './Icon.vue'
import StartFix from './StartFix.vue'

/** The button that starts a level, with what the level replaces above it. `brief` keeps a price that every Next level has
 * for screen readers, where the room is needed for something else. The slot goes before the button. */
const props = defineProps<{ lang: Lang; disabled: boolean; pendingSetup?: 'seed' | 'budget'; invalidRewards?: boolean; brief?: boolean }>()
const emit = defineEmits<{ train: []; fixName: []; fixSetup: []; fixRewards: [] }>()
const session = useSession()
const noticeId = useId()
const next = useNextLevel(() => props.lang)
const returning = computed(() => !!session.memory.selected)
const blocked = computed(() => props.disabled || !session.canStart || !session.name || !!props.pendingSetup || !!props.invalidRewards)
/** A level that ended before its first save left results, but no pilots. */
const over = computed(() => !returning.value && ['done', 'cancelled'].includes(session.phase))
const t = computed(() => props.lang === 'fr' ? {
  teach: ['Entraînez', ''], start: 'Démarrer', train: 'Entraîner',
  replace: 'Un nouvel essai part de zéro, avec des cerveaux aléatoires, et remplace ces résultats.',
} : {
  teach: ['Teach', 'to fly'], start: 'Start training', train: 'Train',
  replace: 'A new run starts fresh, with random brains, and replaces these results.',
})
</script>

<template>
  <p v-if="next" :id="noticeId" class="price" :class="{ unseen: brief && next.settled }" data-testid="next-level-notice" aria-live="polite" aria-atomic="true">
    <span v-if="next.missed"><bdi>{{ session.name }}</bdi>{{ next.from }}</span> <strong>{{ next.warning }}</strong> {{ next.recovery }}
  </p>
  <p v-else-if="over" :id="noticeId" class="price">{{ t.replace }}</p>
  <div class="go">
    <slot />
    <StartFix :lang :nameless="!session.name" :pending-setup :invalid-rewards @name="emit('fixName')" @setup="emit('fixSetup')" @rewards="emit('fixRewards')" />
    <button type="button" class="train" data-testid="choice-train" :disabled="blocked" :aria-describedby="next || over ? noticeId : undefined" @click="emit('train')">
      <Icon name="play" />
      <template v-if="returning || over">{{ t.train }}</template>
      <template v-else-if="!session.name">{{ t.start }}</template>
      <span v-else>{{ t.teach[0] }} <bdi>{{ session.name }}</bdi> {{ t.teach[1] }}</span>
    </button>
  </div>
</template>

<style scoped>
.price { margin: 0; color: var(--muted); font-size: .84rem; line-height: 1.4; text-wrap: pretty; }
.price strong { color: var(--amber); }
.price bdi { color: white; }
.unseen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.go { display: flex; flex-wrap: wrap; gap: .6rem .5rem; }
.go > :deep(*) {
  flex: 1 1 auto; display: inline-flex; align-items: center; justify-content: center; gap: .55em; min-height: 3.25rem; max-width: 100%;
  padding: .55em .7em; border: 1px solid transparent; border-radius: .6rem; font-weight: 800; overflow-wrap: anywhere;
}
.go > .train { flex-grow: 2; color: #2a1703; background: linear-gradient(#ffdf8d, #ffbd4a); box-shadow: 0 4px #b06a1c, inset 0 1px #fff3cf; font-size: 1.1rem; }
.train:enabled:hover { background: linear-gradient(#ffeab0, #ffcb68); }
.train:disabled { opacity: .55; box-shadow: none; }
.go > :deep(.fix) { color: var(--amber); background: #0d1d38; border-color: currentColor; }
.go > :deep(.quiet) { color: #e6f0ff; background: #0d1d38; border-color: #58749a; }
.go > :deep(.quiet:hover) { background: #22395e; }
@media (min-width: 34rem) and (max-height: 33rem) {
  .price { font-size: .78rem; line-height: 1.3; }
  .go > :deep(*) { min-height: 2.75rem; padding-block: .25em; }
}
@media (forced-colors: active) { .go > :deep(*) { border-color: ButtonText; } }
</style>
