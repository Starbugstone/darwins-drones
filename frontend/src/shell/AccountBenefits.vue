<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../guest'
import { useSession } from '../session'
import { useGuestView } from './guestView'
import { trainingLink } from './panel'
import Portrait from './Portrait.vue'
import { savesStay, unsavedReason } from './unsaved'

const props = defineProps<{ lang: Lang }>()
const session = useSession()
const guest = useGuestView()
const unsaved = computed(() => unsavedReason(session))
const risk = computed(() => {
  switch (unsaved.value) {
    case 'memoryOnly': case 'unverified': case 'tabOnly': return t.value[unsaved.value]
    // Once training has stopped, a missed generation is gone whatever the player does with the tab.
    case 'missed': return session.active ? t.value.atRisk : t.value.missed
    default: return t.value.atRisk
  }
})
// The Bot panel owns every way to recover a save that couldn't be opened or checked.
const blocked = computed(() => guest.status === 'blocked')
const t = computed(() => props.lang === 'fr' ? {
  title: 'Le compte gratuit',
  closed: 'Les comptes ne sont pas encore ouverts.', kept: 'Vos sauvegardes restent dans ce navigateur.',
  check: 'Vérifiez votre sauvegarde dans le panneau Bot avant de continuer.',
  memoryOnly: 'Ce navigateur ne permet pas la sauvegarde. Votre bot reste dans cet onglet uniquement. Si vous fermez ou actualisez cet onglet, vous le perdrez.',
  unverified: 'Ce navigateur ne peut pas sauvegarder de bots depuis cette page. Votre bot reste dans cet onglet uniquement. Si vous fermez ou actualisez cet onglet, vous le perdrez.',
  tabOnly: 'Vous jouez sans sauvegarder. Votre bot reste dans cet onglet uniquement. Si vous fermez ou actualisez cet onglet, vous le perdrez.',
  atRisk: 'Vos derniers progrès ne sont pas sauvegardés. Si vous fermez ou actualisez cet onglet, vous les perdrez.',
  missed: 'La dernière génération n’est pas sauvegardée.', openBot: 'Ouvrir Bot',
  free: 'Le jeu reste gratuit. L’entraînement ne demande pas de compte.', train: 'Continuer l’entraînement',
  soon: 'Prévu',
  saves: { title: 'Sauvegardes privées sur plusieurs appareils',
    text: 'Avec un compte gratuit, vous pourrez commencer un entraînement sur votre ordinateur et le poursuivre sur votre téléphone.' },
  race: { title: 'Un nouveau défi chaque mois',
    text: 'Les joueurs inscrits s’affronteront dans une même grotte inédite, plus longue et plus difficile qu’à l’entraînement. Le meilleur temps l’emporte.',
    facts: ['5 essais par jour, meilleur temps retenu', 'Adresse e-mail à vérifier'] },
} : {
  title: 'Free accounts',
  closed: 'Accounts aren’t open yet.', kept: 'Your saves stay in this browser.',
  check: 'Check your save in the Bot panel before continuing.',
  memoryOnly: 'This browser doesn’t allow saves. Your bot stays in this tab only. If you close or reload this tab, you’ll lose it.',
  unverified: 'This browser can’t save bots from this page. Your bot stays in this tab only. If you close or reload this tab, you’ll lose it.',
  tabOnly: 'You’re playing without saving. Your bot stays in this tab only. If you close or reload this tab, you’ll lose it.',
  atRisk: 'Your latest progress isn’t saved. If you close or reload this tab, you’ll lose it.',
  missed: 'The latest generation isn’t saved.', openBot: 'Open Bot',
  free: 'The game stays free. Training never needs an account.', train: 'Keep training',
  soon: 'Planned',
  saves: { title: 'Private saves across devices',
    text: 'A free account will let you start training on your computer and pick up where you left off on your phone.' },
  race: { title: 'A new challenge every month',
    text: 'Players with an account will race the same unseen cave, longer and harder than any in training. The fastest finish wins.',
    facts: ['5 attempts a day, best one counts', 'Needs a verified email'] },
})
</script>

<template>
  <section class="benefits" aria-labelledby="account-title" data-testid="account-benefits">
    <div class="lead">
      <h2 id="account-title">{{ t.title }}</h2>
      <p>{{ t.closed }} <template v-if="savesStay(session, guest.status)">{{ t.kept }}</template><template v-else-if="blocked && !unsaved">{{ t.check }}</template></p>
      <p v-if="unsaved" class="risk" data-testid="profile-unsaved" :data-reason="unsaved">{{ risk }}</p>
      <RouterLink v-if="unsaved || blocked" :to="{ name: 'training', query: { panel: 'bot' } }">{{ t.openBot }}</RouterLink>
      <RouterLink v-else :to="trainingLink">{{ t.train }}</RouterLink>
      <p class="free">{{ t.free }}</p>
    </div>
    <article>
      <div class="art" aria-hidden="true">
        <svg viewBox="0 0 320 130"><path d="M62 16h138a7 7 0 0 1 7 7v78H55V23a7 7 0 0 1 7-7Z" /><path d="M37 101h188l-9 12H46Z" /><rect x="244" y="34" width="48" height="84" rx="8" /><path class="trace" d="M170 58C204 34 226 40 246 62" /></svg>
        <Portrait :look="session.look" class="big" /><Portrait :look="session.look" class="small" />
      </div>
      <h3>{{ t.saves.title }} <em>{{ t.soon }}</em></h3>
      <p>{{ t.saves.text }}</p>
    </article>
    <article>
      <div class="art" aria-hidden="true">
        <svg viewBox="0 0 320 130"><path class="floor" d="M14 108H306" /><path v-for="x in [52, 106, 160, 214]" :key="x" class="gate" :d="`M${x} 26V104M${x - 8} 26h16M${x - 8} 104h16`" /><path class="end" d="M272 20V104M281 20V104" /></svg>
        <Portrait :look="session.look" class="racer" />
      </div>
      <h3>{{ t.race.title }} <em>{{ t.soon }}</em></h3>
      <p>{{ t.race.text }}</p>
      <ul><li v-for="fact in t.race.facts" :key="fact">{{ fact }}</li></ul>
    </article>
  </section>
</template>

<style scoped>
.benefits { display: grid; grid-template-columns: minmax(15rem, 1fr) minmax(0, 1.15fr) minmax(0, 1.15fr); gap: 1.5rem 2.5rem; padding: 1.6rem 0 2rem; border-bottom: 1px solid var(--edge); }
h2 { margin: 0; font: italic 900 clamp(1.7rem, 3.2vw, 2.3rem)/1.05 var(--display); text-wrap: balance; }
h3 { margin: .9rem 0 0; font: italic 900 1.2rem/1.2 var(--display); }
p { margin: .5rem 0 0; color: var(--muted); font-size: .92rem; line-height: 1.5; text-wrap: pretty; }
.lead > p:first-of-type { margin-top: .8rem; color: #dce9ff; }
.lead .risk { color: var(--amber); }
.lead .free { margin-top: 1.1rem; font-size: .84rem; }
.lead > a { display: inline-flex; align-items: center; gap: .5rem; min-height: 2.85rem; margin-top: 1rem; padding: .4rem 1.1rem; border: 1px solid #58749a; border-radius: .55rem; background: #0d1d38; color: white; font-weight: 800; text-decoration: none; }
.lead > a:hover { background: #22395e; }
em { display: inline-block; margin-left: .35rem; padding: .16rem .55rem; border-radius: .25rem; transform: skewX(-12deg); background: #2a3e62; color: #d5e2f7; font: 800 .72rem var(--body); vertical-align: .15em; white-space: nowrap; }
ul { display: flex; flex-wrap: wrap; gap: .3rem 1.1rem; margin: .75rem 0 0; padding: 0; list-style: none; font-size: .84rem; color: #dce9ff; }
li::before { content: ''; display: inline-block; width: .42rem; height: .42rem; margin-right: .5rem; background: var(--cyan); transform: rotate(45deg) translateY(-.1rem); }
.art { position: relative; aspect-ratio: 320 / 130; max-width: 24rem; background: radial-gradient(ellipse at 50% 60%, #21488288, transparent 68%); }
.art svg { width: 100%; height: 100%; overflow: visible; fill: #0f2140; stroke: #5f80b0; stroke-width: 2; }
.art .portrait { position: absolute; height: auto; aspect-ratio: 1; }
.big { width: 21%; left: 28%; top: 21%; }
.small { width: 12.5%; left: 77.5%; top: 44%; }
.racer { width: 20%; left: 31.5%; top: 24%; }
.trace { fill: none; stroke: var(--cyan); stroke-width: 3; stroke-dasharray: 2 7; stroke-linecap: round; }
.floor { stroke: #36547f; stroke-width: 4; stroke-linecap: round; }
.gate { stroke: var(--cyan); stroke-width: 3; stroke-linecap: round; }
.art .end { stroke: var(--gold); stroke-width: 9; stroke-dasharray: 9 9; }
@media (max-width: 60rem) { .benefits { grid-template-columns: 1fr 1fr; } .lead { grid-column: 1 / -1; } }
@media (max-width: 40rem) {
  .benefits { grid-template-columns: minmax(0, 1fr); gap: 1.6rem; padding-top: 1rem; }
  .art { max-width: 17rem; }
  article h3 { margin-top: .4rem; }
}
</style>
