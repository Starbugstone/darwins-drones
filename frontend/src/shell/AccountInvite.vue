<script setup lang="ts">
import { computed, useId } from 'vue'
import type { Lang } from '../guest'
import { useSession } from '../session'
import { unsavedReason } from './unsaved'

// Accounts aren't open. Every version says so and links to what one will add.
const props = defineProps<{ lang: Lang; place: 'dock' | 'results' | 'bots' }>()
const session = useSession()
const id = useId()
// Earned by a complete saved generation, and never shown while pilots train.
// In the bot panel it answers where New bot went, so it stays with the bot.
// It promises that a guest keeps the bot, so it waits until nothing is at risk.
const shown = computed(() => {
  const slot = session.guestSlot
  if (slot?.status !== 'occupied' || slot.incompatible || !session.memory.selected || unsavedReason(session)) return false
  return props.place === 'bots' || (!session.active && session.memory.status === 'saved')
})
const t = computed(() => props.lang === 'fr' ? {
  go: 'Emmenez', further: 'plus loin', here: 'Enregistré dans ce navigateur uniquement.', more: 'Envie d’un autre bot ?',
  results: 'Un compte gratuit permettra de le retrouver sur vos autres appareils et de l’inscrire aux défis mensuels, une fois votre adresse e-mail vérifiée. Les comptes ne sont pas encore ouverts.',
  bots: 'Sans compte, vous gardez un seul bot, avec tout l’entraînement et tous les styles de départ. Un compte gratuit permettra d’en entraîner plusieurs et de les retrouver sur vos autres appareils. Les comptes ne sont pas encore ouverts.',
  link: 'Découvrir le futur compte',
} : {
  go: 'Take', further: 'further', here: 'Saved in this browser only.', more: 'Want another bot?',
  results: 'A free account will let you open it on your other devices and, once your email is verified, enter it in monthly challenges. Accounts aren’t open yet.',
  bots: 'Without an account you keep one bot, with all the training and all the starter looks. A free account will let you train several and open them on your other devices. Accounts aren’t open yet.',
  link: 'See what an account will add',
})
</script>

<template>
  <span v-if="shown && place === 'dock'" class="line" data-testid="account-line">{{ t.here }}
    <RouterLink :to="{ name: 'profile' }">{{ t.link }}</RouterLink></span>
  <section v-else-if="shown" class="invite" :aria-labelledby="id" data-testid="account-invite" :data-place="place">
    <h3 :id><template v-if="place === 'bots'">{{ t.more }}</template>
      <template v-else>{{ t.go }} <bdi>{{ session.name }}</bdi> {{ t.further }}</template></h3>
    <p><b v-if="place === 'results'">{{ t.here }}</b> {{ t[place as 'results' | 'bots'] }}</p>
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
