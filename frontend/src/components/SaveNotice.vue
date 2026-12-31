<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../guest'
import { useSession } from '../session'
import { unsavedReason } from '../shell/unsaved'

/** Progress that only this tab holds, wherever the player is looking. */
const props = defineProps<{ lang: Lang }>()
const emit = defineEmits<{ openBot: [] }>()
const session = useSession()
const unsaved = computed(() => unsavedReason(session))
const t = computed(() => props.lang === 'fr' ? {
  tab: 'La sauvegarde a échoué. La progression reste dans cet onglet uniquement.', quota: 'Stockage saturé. La progression reste dans cet onglet uniquement.',
  conflict: 'Un autre onglet a modifié ce bot. Votre progression reste dans cet onglet uniquement.', missed: 'La dernière génération n’est pas sauvegardée.',
  memoryOnly: 'Ce navigateur ne permet pas la sauvegarde. Votre bot reste dans cet onglet uniquement.',
  unverified: 'Ce navigateur ne peut pas sauvegarder de bots depuis cette page. Votre bot reste dans cet onglet uniquement.',
  tabOnly: 'Vous jouez sans sauvegarder. Votre bot reste dans cet onglet uniquement.',
  risk: 'Si vous fermez ou actualisez cet onglet, vous la perdrez.', riskBot: 'Si vous fermez ou actualisez cet onglet, vous le perdrez.', openBot: 'Ouvrir Bot',
} : {
  tab: 'Saving failed. Your progress stays in this tab only.', quota: 'Storage full. Your progress stays in this tab only.',
  conflict: 'Another tab changed this bot. Your progress stays in this tab only.', missed: 'The latest generation isn’t saved.',
  memoryOnly: 'This browser doesn’t allow saves. Your bot stays in this tab only.',
  unverified: 'This browser can’t save bots from this page. Your bot stays in this tab only.',
  tabOnly: 'You’re playing without saving. Your bot stays in this tab only.',
  risk: 'If you close or reload this tab, you’ll lose it.', riskBot: 'If you close or reload this tab, you’ll lose it.', openBot: 'Open Bot',
})
// Once training has stopped, a missed generation is gone whatever the player does with the tab.
const risk = computed(() => session.guestSlot?.memoryOnly ? t.value.riskBot : unsaved.value === 'missed' && !session.active ? '' : t.value.risk)
</script>

<template>
  <p v-if="unsaved" class="notice" data-tone="alert" data-testid="save-notice" :data-reason="unsaved">
    <span role="alert">{{ t[unsaved] }} {{ risk }}</span>
    <button type="button" @click="emit('openBot')">{{ t.openBot }}</button>
  </p>
</template>

<style scoped>
.notice { display: flex; align-items: center; gap: .4rem .6rem; margin: 0; padding: .5rem 1.25rem; color: #ffd0b0; background: #33202f; font-size: .84rem; line-height: 1.45; text-wrap: pretty; }
button {
  flex: none; min-height: 2rem; padding: .2rem .7rem; border: 1px solid currentColor; border-radius: .4rem; background: none; color: inherit; font-weight: 800;
}
@media (pointer: coarse) { button { min-height: 2.75rem; } }
</style>
