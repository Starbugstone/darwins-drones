<script setup lang="ts">
import type { Lang } from '../types'

/** The one thing that holds a new level back, and the way to it. */
defineProps<{ lang: Lang; nameless: boolean; pendingSetup?: 'seed' | 'budget'; invalidRewards?: boolean }>()
const emit = defineEmits<{ name: []; setup: []; rewards: [] }>()
const t = {
  en: { name: 'Fix the bot’s name', setup: { seed: 'Review plan seed', budget: 'Review training budget' }, rewards: 'Fix reward values before starting' },
  fr: { name: 'Corriger le nom du bot', setup: { seed: 'Vérifier la graine du plan', budget: 'Vérifier le budget d’entraînement' }, rewards: 'Corriger les récompenses avant de démarrer' },
}
</script>

<template>
  <button v-if="nameless" type="button" class="fix" data-testid="fix-name" @click="emit('name')">{{ t[lang].name }}</button>
  <button v-else-if="pendingSetup" type="button" class="fix" data-testid="fix-setup" :data-pending="pendingSetup" @click="emit('setup')">{{ t[lang].setup[pendingSetup] }}</button>
  <button v-else-if="invalidRewards" type="button" class="fix" @click="emit('rewards')">{{ t[lang].rewards }}</button>
</template>
