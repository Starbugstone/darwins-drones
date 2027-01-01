<script setup lang="ts">
import { computed } from 'vue'
import { useBrainInspection } from '../brain-data'
import { useSession } from '../session'
import { useGuestView } from '../shell/guestView'
import { verified } from '../shell/unsaved'
import type { Lang } from '../types'
import { copy, formats } from './copy'
import NetworkExplorer from './NetworkExplorer.vue'

const props = defineProps<{ lang: Lang, reduced: boolean, open: boolean }>()
const session = useSession()
const guest = useGuestView()
const { state, refresh } = useBrainInspection(() => props.open)
const text = computed(() => copy[props.lang])
const fmt = computed(() => formats(props.lang))
// The reader reports the last write. Don't call it saved once a later check fails.
const ready = computed(() => {
  if (state.value.status !== 'ready') return
  const { storage } = state.value
  return { ...state.value, storage: storage === 'browser' && !verified(session, guest.status) ? 'unverified' as const : storage === 'browser' && session.accountSlot ? 'garage' as const : storage }
})

/** Everything except a champion on screen. Bot memory owns the retry for a save it could not open. */
const message = computed(() => {
  const t = text.value
  const { status } = state.value
  const saved = session.memory.status
  const slot = guest.status
  if (status === 'incompatible') return { title: t.failed, note: t.incompatible }
  if (status === 'error') return { title: t.failed, note: t.unreadable, action: t.retry }
  if (status === 'changed') return { title: t.moved, note: t.movedNote, action: t.read }
  if (status === 'unavailable' && (saved === 'failed' || (slot === 'blocked' && saved !== 'loading'))) {
    return { title: t.failed, note: slot ? t.unopened : t.unopenedLibrary }
  }
  if (status === 'unavailable' && saved !== 'loading') {
    if (session.active) return { title: t.empty, note: t.emptyTraining }
    // A guest picks a saved bot only while the place is free. Once it's taken, this is a moment between two reads.
    if (slot ? slot === 'choose' : session.memory.bots.length) return { title: t.unchosen, note: t.choose }
    if (slot !== 'occupied') return { title: t.empty, note: t.emptyIdle }
  }
  return { title: t.loading }
})
</script>

<template>
  <article v-if="open" class="inspector" :lang aria-labelledby="network-title">
    <!-- Anything the page offers beside the title. The inspector itself only reads. -->
    <div class="top"><h2 id="network-title">{{ text.title }}</h2><slot /></div>
    <template v-if="ready">
      <p class="identity" data-testid="network-identity" :data-bot="ready.bot.id" :data-generation="ready.champion.generation"
        :data-total="ready.bot.total" :data-storage="ready.storage">
        <bdi>{{ ready.bot.name }}</bdi>
        <span>#{{ ready.bot.id.slice(-6) }}</span>
        <span class="tag">{{ ['browser', 'garage'].includes(ready.storage) ? text.champion : text.groups.champion }}</span>
        <span>{{ text.generation(ready.champion.generation, ready.champion.generations) }}</span>
        <span>{{ text.lifetime(ready.bot.total) }}</span>
        <span>{{ text.rank(ready.champion.population) }}</span>
      </p>
      <p class="winner">{{ text.winner }}</p>
    </template>

    <div role="status" data-testid="network-status" :data-state="state.status">
      <div v-if="ready?.newer" class="newer">
        <p>
          {{ ready.newer.total === ready.bot.total ? text.examined : text.newer(fmt.whole(ready.newer.total), fmt.whole(ready.bot.total)) }}
          <template v-if="ready.newer.state === 'failed'">{{ text.newerFailed }}</template>
        </p>
        <!-- Stays focusable while it reads, so keyboard focus is not lost. -->
        <button type="button" :aria-disabled="ready.newer.state === 'loading'" @click="ready.newer.state !== 'loading' && refresh()">
          {{ ready.newer.state === 'loading' ? text.refreshing : text.refresh }}
        </button>
      </div>
      <div v-else-if="!ready" class="message">
        <strong>{{ message.title }}</strong>
        <p v-if="message.note">{{ message.note }}</p>
        <button v-if="message.action" type="button" @click="refresh">{{ message.action }}</button>
      </div>
    </div>

    <NetworkExplorer v-if="ready" :champion="ready.champion" :bot="ready.bot" :storage="ready.storage"
      :comparison="ready.comparison" :lang :reduced />
  </article>
</template>

<style scoped>
.inspector {
  --ink: #f7fbff;
  --deep: #071022;
  --raised: #132544;
  --edge: #6f8bb0;
  --plus: #6de8ff;
  --minus: #ff8ea8;
  --look: #a9c4e6;
  /* Height of the section bar that stays at the top. */
  --nav: 2.75rem;
  container: inspector / inline-size;
  min-width: 0;
  color: var(--muted);
  font: 600 .92rem/1.5 var(--body);
}
/* Low specificity lets each part restyle its own paragraphs and buttons. */
:where(.inspector) :deep(p) { margin: .4rem 0 0; text-wrap: pretty; }
.inspector :deep(.visually-hidden) { position: absolute; width: 1px; height: 1px; margin: 0; clip-path: inset(50%); overflow: hidden; white-space: nowrap; }
.top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem 1.5rem; }
h2 { margin: 0; color: var(--ink); font: italic 900 clamp(1.6rem, 4cqi, 2.3rem)/1.1 var(--display); }
.identity { display: flex; flex-wrap: wrap; gap: .2rem 1.1rem; font-variant-numeric: tabular-nums; }
.identity bdi { color: var(--ink); font-weight: 800; overflow-wrap: anywhere; }
.identity .tag { color: var(--cyan); font-weight: 800; }
.winner { max-width: 78ch; font-size: .86rem; }
.newer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: .6rem 1.2rem;
  margin-top: 1rem;
  padding: .7rem 1rem;
  border: 1px solid #6a5a34;
  border-radius: 14px;
  background: #2b2718;
  color: #ffe6b5;
}
.newer p { margin: 0; flex: 1 1 18rem; }
.message { display: grid; align-content: center; justify-items: start; min-height: 16rem; margin-top: 1.2rem; padding: 2rem clamp(1rem, 4cqi, 3rem); border: 1px solid var(--line); border-radius: 14px; background: var(--deep); }
.message strong { color: var(--ink); font: italic 900 1.35rem/1.2 var(--display); }
.message p { max-width: 60ch; }
.message button { margin-top: 1rem; }
:where(.inspector) :deep(button) {
  min-height: 2.25rem;
  padding: .45rem .85rem;
  border: 1px solid #3c5375;
  border-radius: 6px;
  background: #122541;
  color: var(--ink);
  font: 800 .84rem/1.25 var(--body);
  cursor: pointer;
}
:where(.inspector) :deep(button:hover:where(:not(:disabled, [aria-disabled=true]))) { background: #223b5d; }
@media (pointer: coarse) {
  :where(.inspector) :deep(button) { min-height: 2.75rem; }
}
.inspector :deep(:where(button, summary, .grid, .chart, input, h3):focus-visible) { outline: 3px solid white; outline-offset: 2px; }
.inspector :deep([data-section]) { scroll-margin-top: calc(var(--nav) + 1rem); }
.inspector :deep(.segments) { display: flex; flex-wrap: wrap; gap: .15rem; padding: .2rem; border-radius: 9px; background: var(--deep); }
.inspector :deep(.segments button) { flex: 1 1 auto; border-color: transparent; background: none; color: var(--muted); }
.inspector :deep(.segments [aria-pressed=true]) { color: var(--cyan); background: #193958; border-color: #3d7a99; }
.inspector :deep(summary) { display: flex; align-items: center; min-height: 2.75rem; color: var(--cyan); font-size: .86rem; font-weight: 800; cursor: pointer; }
.inspector :deep(summary::before) { content: "+"; width: 1.2rem; font-size: 1.15rem; }
.inspector :deep(summary::-webkit-details-marker) { display: none; }
.inspector :deep(details[open] > summary::before) { content: "−"; }
@media (forced-colors: active) {
  .inspector :deep(button[aria-pressed=true]) { text-decoration: underline; }
}
</style>
