<script setup lang="ts">
import { computed, useId } from 'vue'
import type { Lang } from '../guest'
import { useSession } from '../session'
import { unsavedReason } from './unsaved'

const props = defineProps<{ lang: Lang; place: 'dock' | 'results' | 'bots' }>()
const session = useSession()
const id = useId()
// The bot can be selected before its first checkpoint has finished saving.
// Only the Bot panel keeps the invitation during training.
const shown = computed(() => {
  if (import.meta.env.MODE === 'accounts') return false
  const slot = session.guestSlot
  if (slot?.status !== 'occupied' || slot.incompatible || unsavedReason(session)) return false
  const { selected, status } = session.memory
  return status === 'saved' && (selected?.total ?? 0) > 0 && (props.place === 'bots' || !session.active)
})
const t = computed(() => props.lang === 'fr' ? {
  title: 'À quoi servira le compte gratuit ?', here: 'Enregistré dans ce navigateur uniquement.',
  bots: 'Sans compte, vous gardez un seul bot et profitez de tout l’entraînement et de tous les styles de départ.',
  closed: 'Les comptes ne sont pas encore ouverts.', planned: 'À venir',
  benefits: ['Sauvegardes privées sur plusieurs appareils', 'Défis mensuels avec une adresse e-mail vérifiée'],
  link: 'Découvrir le compte gratuit',
} : {
  title: 'Curious about free accounts?', here: 'Saved in this browser only.',
  bots: 'As a guest you get one bot, all training options and every starter look.',
  closed: 'Accounts aren’t open yet.', planned: 'Planned',
  benefits: ['Private saves across devices', 'Monthly challenges with a verified email'],
  link: 'About free accounts',
})
</script>

<template>
  <span v-if="shown && place === 'dock'" class="line" data-testid="account-line">{{ t.here }} {{ t.closed }}
    <RouterLink :to="{ name: 'profile' }">{{ t.link }}</RouterLink></span>
  <section v-else-if="shown" class="invite" :aria-labelledby="id" data-testid="account-invite" :data-place="place">
    <h3 :id>{{ t.title }}</h3>
    <p><b v-if="place === 'results'"><bdi>{{ session.name }}</bdi> · {{ t.here }}</b><template v-else>{{ t.bots }}</template> {{ t.closed }}</p>
    <p v-for="benefit in t.benefits" :key="benefit"><b>{{ t.planned }}</b> · {{ benefit }}</p>
    <RouterLink :to="{ name: 'profile' }">{{ t.link }}</RouterLink>
  </section>
</template>

<style scoped>
.line { display: block; }
.line a { color: var(--cyan); font-weight: 800; }
.invite { position: relative; isolation: isolate; padding: 1.1rem 1.4rem 1.2rem; }
.invite::before {
  content: ''; position: absolute; z-index: -1; inset: 0; background: linear-gradient(100deg, #1b3561, #14284a 70%);
  clip-path: polygon(.9rem 0, 100% 0, calc(100% - .9rem) 100%, 0 100%);
}
h3 { margin: 0; font: italic 900 1.25rem/1.15 var(--display); }
bdi { color: var(--amber); }
p { margin: .45rem 0 .8rem; max-width: 62ch; color: var(--muted); font-size: .86rem; line-height: 1.5; text-wrap: pretty; }
b { color: white; }
.invite a {
  display: inline-flex; align-items: center; min-height: 2.75rem; padding: .4rem 1rem; border: 1px solid #58749a;
  border-radius: .55rem; background: #0d1d38; color: white; font-weight: 800; text-decoration: none;
}
.invite a:hover { background: #22395e; }
</style>
