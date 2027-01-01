<script setup lang="ts">
import { computed, useId } from 'vue'
import type { Lang } from '../guest'
import { grantFor, noAccounts, rewards, type Access } from './entitlements'

const props = defineProps<{
  lang: Lang
  access: Access
  /** The turntable is running, so there is somewhere to try things on. */
  live: boolean
  /** It's on its way. The buttons that need it keep their room until then. */
  coming?: boolean
  trying?: string
}>()
defineEmits<{ tryOn: [value?: string] }>()
const id = useId()

const t = computed(() => props.lang === 'fr' ? {
  title: 'Récompenses', locked: 'Verrouillée', later: 'Pas encore disponible', yours: 'À vous',
  aims: { goggles: 'Arrivée franchie en championnat', laurel: 'Haut du classement en championnat' } as Record<string, string>,
  only: 'L’essai est un simple aperçu. Il ne peut être ni enregistré ni porté en vol.',
  on: 'Essayer', off: 'Retirer', trying: 'à l’essai. Aperçu seulement, votre style ne change pas.',
  note: {
    closed: 'Personne ne peut encore les obtenir. Elles demanderont un compte gratuit. Les comptes ne sont pas encore ouverts, et jouer en invité ne compte pas.',
    guest: 'Personne ne peut encore les obtenir. Elles demanderont un compte gratuit, et jouer en invité ne compte pas.',
    guestBot: 'Votre bot invité est ouvert et ne porte que les styles de départ. Les récompenses sont réservées aux bots privés.',
    checking: 'Vérification de vos récompenses…',
    unavailable: 'Impossible de vérifier vos récompenses pour le moment. Les styles de départ restent disponibles, et votre style enregistré ne change pas.',
    ready: '',
  },
} : {
  title: 'Rewards', locked: 'Locked', later: 'Not available yet', yours: 'Yours',
  aims: { goggles: 'Championship finish', laurel: 'High championship placing' } as Record<string, string>,
  only: 'Trying one on is only a preview. It can’t be saved or worn in flight.',
  on: 'Try on', off: 'Take off', trying: 'on trial. Preview only, your look hasn’t changed.',
  note: {
    closed: 'Nobody can earn these yet. They will need a free account. Accounts aren’t open yet, and guest play doesn’t count towards them.',
    guest: 'Nobody can earn these yet. They will need a free account, and guest play doesn’t count towards them.',
    guestBot: 'Your guest bot is open, and it wears starter looks only. Rewards are for private bots.',
    checking: 'Checking your rewards…',
    unavailable: 'Your rewards can’t be checked right now. Starter looks still work, and your saved look doesn’t change.',
    ready: '',
  },
})

const standing = computed(() => {
  const { account, entitlements } = props.access
  if (!account) return props.access === noAccounts && import.meta.env.MODE !== 'accounts' ? 'closed' : 'guest'
  // Signed in, but playing with the guest's bot. Nothing is being checked.
  if (entitlements.status === 'guest') return 'guestBot'
  // An answer about someone else means this user's own is still on its way.
  return entitlements.account === account ? entitlements.status : 'checking'
})

const workshop = globalThis.DDWorkshop
const cards = computed(() => rewards.map(reward => {
  const { value } = reward
  const grant = grantFor(props.access, reward)
  const waiting = standing.value === 'checking' || standing.value === 'unavailable'
  return {
    value, art: workshop.artwork(reward.slot, value), name: workshop.label(props.lang, value),
    state: grant ? 'owned' : waiting ? standing.value : 'locked',
    // What a championship reward will be for. Nothing is decided for the scarf.
    kind: grant ? t.value.yours : t.value.aims[value] ?? t.value.locked,
    detail: grant ? '' : t.value.later,
  }
}))
</script>

<template>
  <section class="dw-shelf" :aria-labelledby="id" :data-standing="standing" data-testid="rewards">
    <h2 :id class="dw-label">
      <svg class="dw-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" /></svg>{{ t.title }}
    </h2>
    <p class="dw-note">{{ t.note[standing] }}<template v-if="(live || coming) && cards.some(card => card.state !== 'owned')">{{ ' ' + t.only }}</template></p>
    <ul>
      <li v-for="card in cards" :key="card.value" :data-testid="'reward-' + card.value" :data-state="card.state">
        <span class="dw-picture">
          <!-- Fixed drawings from workshop.js, never saved text. -->
          <span class="dw-prize" v-html="card.art" />
          <svg v-if="card.state !== 'owned'" class="dw-icon dw-lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3" /></svg>
        </span>
        <div><strong>{{ card.name }}</strong><small><b>{{ card.kind }}</b><template v-if="card.detail">. {{ card.detail }}</template></small></div>
        <button v-if="(live || coming) && card.state !== 'owned'" type="button" :class="{ 'dw-coming': !live }" :data-testid="'try-' + card.value"
          @click="$emit('tryOn', trying === card.value ? undefined : card.value)">
          {{ trying === card.value ? t.off : t.on }}<span class="dw-sr">{{ ' ' + card.name }}</span>
        </button>
      </li>
    </ul>
    <p class="dw-sr" role="status">{{ trying ? workshop.label(lang, trying) + ' ' + t.trying : '' }}</p>
  </section>
</template>
