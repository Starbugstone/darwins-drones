<script setup lang="ts">
import TrainingMemories from '../setup/TrainingMemories.vue'
import { computed } from 'vue'
import type { Look } from '../guest'
import { useSession } from '../session'
import SimpleChoice from '../setup/SimpleChoice.vue'
import type { Place } from '../setup/places'
import type { Config, Lang } from '../types'
import SaveNotice from './SaveNotice.vue'
import Sheet from './Sheet.vue'
import StartLevel from './StartLevel.vue'

/** Where to fly next and her cards, then the button that starts it. The price of a new level stands above that button. */
const props = defineProps<{
  open: boolean; config: Config; lang: Lang; look?: Look; disabled: boolean; pendingSetup?: 'seed' | 'budget'; invalidRewards?: boolean
}>()
const emit = defineEmits<{
  build: []; close: []; train: []; plan: []; cards: []; openBot: []; fixName: []; fixSetup: []; fixRewards: []
  place: [place: Place]; length: [length: number]
}>()
const session = useSession()
const returning = computed(() => !!session.memory.selected)
const t = computed(() => props.lang === 'fr' ? {
  first: 'Plan d’entraînement', again: 'Où aller ensuite ?',
} : {
  first: 'Training plan', again: 'Where next?',
})
</script>

<template>
  <Sheet :open :title="returning ? t.again : t.first" :lang opener="open-plan" @close="emit('close')">
    <SaveNotice :lang data-testid="sheet-save-notice" class="edge" @open-bot="emit('openBot')" />
    <TrainingMemories v-if="returning" compact :config :lang :disabled />
    <SimpleChoice :pending-seed="pendingSetup === 'seed'" :config :lang :look :disabled :name="session.name" :limit="returning ? session.maxScreens : undefined"
      @build="emit('build')" @place="emit('place', $event)" @length="emit('length', $event)" @cards="emit('cards')" />
    <template #foot>
      <slot v-if="!returning" name="body" />
      <StartLevel :lang :disabled :pending-setup :invalid-rewards @train="emit('train')" @fix-name="emit('fixName')" @fix-setup="emit('fixSetup')" @fix-rewards="emit('fixRewards')" />
      <button id="open-full-plan" type="button" class="all" aria-haspopup="dialog" @click="emit('plan')">
        <span>{{ config.population }} {{ lang === 'fr' ? 'pilotes' : 'pilots' }} · {{ config.generations }} {{ lang === 'fr' ? 'générations' : 'generations' }}<br>
          {{ lang === 'fr' ? '3 vols par pilote' : '3 flights per pilot' }}</span>
        {{ lang === 'fr' ? 'Plan complet' : 'Full plan' }} ›
      </button>
    </template>
  </Sheet>
</template>

<style scoped>
.all span { text-align: left; color: var(--muted); font-size: .84rem; }
.all { display: flex; width: 100%; gap: .6rem; justify-content: space-between; align-items: center; padding: .4rem .7rem; border: 1px solid var(--line); border-radius: .65rem; background: #102441; color: var(--cyan); font-weight: 800; font-size: .92rem; }
.all:hover { text-decoration: underline; }
@media (min-width: 34rem) and (max-height: 33rem) {
  :slotted(.body-choice) { grid-column: 1 / -1; }
  .all { max-width: 19rem; }
}
</style>
