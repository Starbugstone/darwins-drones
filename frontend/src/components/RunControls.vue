<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import type { Config } from '../types'
import type { Lang } from '../guest'
import { useSession } from '../session'
import { canRetrySave, needsReload } from '../bot-ui/memory'
import { inProgress } from '../performance/throughput'
import Icon from './Icon.vue'
import { useGuestView } from '../shell/guestView'
import StartOver from '../shell/StartOver.vue'
import { unsavedReason } from '../shell/unsaved'

const props = defineProps<{
  config: Config
  lang: Lang
  comparing: boolean
  invalidRewards?: boolean
  /** The Bot panel beside the cave explains a failed save in full, so the notice steps aside.
      On phones the panel is further down the page, so the notice stays. */
  botOpen?: boolean
  pendingSetup?: 'seed' | 'budget'
}>()
const emit = defineEmits<{ compare: []; fixName: []; fixRewards: []; fixSetup: []; recover: []; openBot: [] }>()
const session = useSession()
const guest = useGuestView()
const slot = computed(() => guest.status)
const broken = computed(() => session.guestSlot?.incompatible)
/** A bot whose brain has an older shape. The fresh one has its name and look until it is saved. A failed start has more urgent news. */
const before = computed(() => slot.value === 'empty' && !session.active && session.phase !== 'failed' ? session.guestSlot?.before : undefined)
const stuck = computed(() => needsReload(session.memory))
const primary = ref<HTMLButtonElement>()
const again = ref<HTMLButtonElement>()
const resume = ref<HTMLButtonElement>()
const actions = ref<HTMLElement>()
const heading = ref<HTMLElement>()
const noticeId = useId()
// Next level replaces an unfinished one, so focus never lands there while the level can still be resumed.
const focus = () => (resume.value ?? primary.value ?? again.value)?.focus({ preventScroll: true })
defineExpose({ focus })
const t = computed(() => props.lang === 'fr' ? {
  choose: 'Choisissez votre bot', chooseWhy: 'Sans compte, vous entraînez un seul bot. Les autres restent sur cet appareil.',
  blocked: 'Sauvegardes illisibles', blockedWhy: 'Réessayez avant de commencer. Aucune sauvegarde n’a changé.',
  offeredWhy: 'Aucune sauvegarde n’a changé. Réessayez, ou jouez sans sauvegarder. Vous perdrez ce bot si vous fermez ou actualisez cet onglet.', tabOnly: 'Jouer sans sauvegarder',
  full: 'Stockage saturé', fullWhy: 'Aucune sauvegarde n’a changé. Libérez de l’espace et réessayez, ou jouez sans sauvegarder. Vous perdrez ce bot si vous fermez ou actualisez cet onglet.',
  refused: 'Sauvegarde à vérifier', refusedWhy: 'Ce bot a peut-être changé dans un autre onglet, ou le navigateur n’a pas pu lire ses sauvegardes.',
  latest: 'Réessayez pour voir ce qui est enregistré maintenant.', kept: 'Réessayez. Cet onglet garde la progression non enregistrée.',
  broken: 'Sauvegarde inutilisable', stuck: 'Bot modifié ailleurs', stuckWhy: 'Un autre onglet a modifié ou effacé ce bot. Rechargez la page pour voir ce qui est enregistré maintenant. La progression non enregistrée de cet onglet sera perdue.',
  unsaved: {
    tab: 'La sauvegarde a échoué. La progression reste dans cet onglet uniquement.', quota: 'Stockage saturé. La progression reste dans cet onglet uniquement.',
    conflict: 'Un autre onglet a modifié ce bot. Votre progression reste dans cet onglet uniquement.', missed: 'La dernière génération n’est pas sauvegardée.',
    memoryOnly: 'Ce navigateur ne permet pas la sauvegarde. Votre bot reste dans cet onglet uniquement.',
    unverified: 'Ce navigateur ne peut pas sauvegarder de bots depuis cette page. Votre bot reste dans cet onglet uniquement.',
    tabOnly: 'Vous jouez sans sauvegarder. Votre bot reste dans cet onglet uniquement.',
  }, risk: 'Si vous fermez ou actualisez cet onglet, vous la perdrez.', riskBot: 'Si vous fermez ou actualisez cet onglet, vous le perdrez.', openBot: 'Ouvrir Bot', reload: 'Recharger',
  ready: 'Entraînez', suffix: '', nameless: 'Entraînez votre bot', returning: 'Continuer avec', running: 'Entraînement', paused: 'En pause',
  fixName: 'Corriger le nom du bot',
  fixSetup: { seed: 'Vérifier la graine du plan', budget: 'Vérifier le budget d’entraînement' },
  fixRewards: 'Corriger les récompenses avant de démarrer',
  done: 'Entraînement terminé', cancelled: 'Entraînement arrêté', failed: 'Entraînement interrompu',
  compare: 'Comparer les vols', start: 'Démarrer', pause: 'Pause', resume: 'Reprendre', cancel: 'Arrêter', again: 'Nouvel essai', next: 'Niveau suivant', retry: 'Réessayer',
  // The bot's name comes first in these four.
  grown: ' a maintenant une plus grande mémoire, donc son entraînement repart de zéro. Son nom et son look ne changent pas. L’ancien bot reste sur cet appareil, inchangé.',
  onward: ' garde ses acquis : le niveau suivant part de ses pilotes entraînés, avec vos réglages actuels.',
  resuming: ' garde ses acquis. La reprise continue ce niveau après la dernière génération terminée.',
  onwardMissed: ' a perdu sa dernière génération. Le niveau suivant part de la dernière qui a été gardée, avec vos réglages actuels.',
  resumingMissed: ' a perdu sa dernière génération. La reprise continue ce niveau après la dernière qui a été gardée.',
  fresh: ' part de zéro, avec des cerveaux aléatoires.', unnamed: 'Votre bot',
  overwrite: 'La première génération sauvegardée remplace définitivement les pilotes actuels.',
  lost: 'Dès la première sauvegarde du nouveau niveau, les pilotes actuels seront perdus.',
  retrySave: 'La première génération remplace la population de cet onglet. Le jeu peut réessayer la sauvegarde automatiquement. La première sauvegarde du nouveau niveau remplace la population enregistrée de ce bot, s’il en a une. L’historique ne garde que les résultats enregistrés.',
  tab: 'La première génération remplace la population dans cet onglet uniquement. La sauvegarde reste intacte. L’historique ne permet pas de retrouver la progression non enregistrée.',
  recover: 'Pour continuer ce niveau, choisissez « Reprendre ce niveau ».', continue: 'Reprendre ce niveau',
  interrupted: 'Un nouveau niveau remplacera la sauvegarde après une génération. Vous pouvez aussi reprendre ce niveau.',
  intro: 'Comparez ensuite les champions dans une grotte inédite.',
  chamber: 'Les pilotes visent chaque point de contrôle lumineux dans l’ordre, puis l’arrivée. La hauteur des portes varie selon la salle.',
  starter: 'Pour cet échauffement, les portes occupent toute la hauteur de la grotte. Même les débutants peuvent finir.',
  loading: 'Préparation de la première grotte…', pilots: 'pilotes évalués', generation: 'Génération',
  complete: 'générations terminées', replace: 'Un nouvel essai part de zéro, avec des cerveaux aléatoires, et remplace ces résultats.', seed: 'Graine', training: 'entraînement',
  incompatible: 'Cette sauvegarde est incompatible avec les règles de cette version du jeu. Elle reste intacte.',
  unusable: 'La sauvegarde est endommagée ou provient d’une version incompatible. Elle n’a pas été modifiée.',
  keep: 'Vous pouvez la garder et créer un nouveau bot dans l’onglet Bot.', other: 'Choisissez un autre bot ou créez-en un dans l’onglet Bot.',
  failure: 'Vérifiez que votre navigateur accepte WebAssembly et les workers, puis réessayez.',
} : {
  choose: 'Choose your bot', chooseWhy: 'Without an account you train one bot. The others stay on this device.',
  blocked: 'Couldn’t read your saves', blockedWhy: 'Try again before you start. No save was changed.',
  offeredWhy: 'No save was changed. Try again, or play without saving. You’ll lose that bot if you close or reload this tab.', tabOnly: 'Play without saving',
  full: 'Storage full', fullWhy: 'No save was changed. Free some space and try again, or play without saving. You’ll lose that bot if you close or reload this tab.',
  refused: 'Couldn’t check this save', refusedWhy: 'Another tab may have changed this bot, or the browser couldn’t read its saves.',
  latest: 'Try again to see what’s saved now.', kept: 'Try again. This tab keeps its unsaved progress.',
  broken: 'This save can’t be used', stuck: 'Changed in another tab', stuckWhy: 'Another tab changed or erased this bot. Reload the page to see what’s saved now. This tab’s unsaved progress will be lost.',
  unsaved: {
    tab: 'Saving failed. Your progress stays in this tab only.', quota: 'Storage full. Your progress stays in this tab only.',
    conflict: 'Another tab changed this bot. Your progress stays in this tab only.', missed: 'The latest generation isn’t saved.',
    memoryOnly: 'This browser doesn’t allow saves. Your bot stays in this tab only.',
    unverified: 'This browser can’t save bots from this page. Your bot stays in this tab only.',
    tabOnly: 'You’re playing without saving. Your bot stays in this tab only.',
  }, risk: 'If you close or reload this tab, you’ll lose it.', riskBot: 'If you close or reload this tab, you’ll lose it.', openBot: 'Open Bot', reload: 'Reload',
  ready: 'Teach', suffix: 'to fly', nameless: 'Teach your bot to fly', returning: 'Continue with', running: 'Training', paused: 'Training paused',
  fixName: 'Fix the bot’s name',
  fixSetup: { seed: 'Review plan seed', budget: 'Review training budget' },
  fixRewards: 'Fix reward values before starting',
  done: 'Training complete', cancelled: 'Training stopped', failed: 'Training interrupted',
  compare: 'Compare flights', start: 'Start training', pause: 'Pause training', resume: 'Resume', cancel: 'Stop', again: 'New run', next: 'Next level', retry: 'Try again',
  grown: ' has a bigger memory now, so her training starts from zero. Her name and look are the same. The old bot stays on this device, unchanged.',
  onward: '’s pilots keep what they’ve learned. Next level continues from them with your current settings.',
  resuming: '’s pilots keep what they’ve learned. Resuming continues this level from the last complete generation.',
  onwardMissed: '’s latest generation is lost. Next level continues from the last one that was kept, with your current settings.',
  resumingMissed: '’s latest generation is lost. Resuming continues this level from the last one that was kept.',
  fresh: ' starts fresh, with random brains.', unnamed: 'Your bot',
  overwrite: 'The first saved generation replaces the current pilots for good.',
  lost: 'Once a new level saves, you can’t get the current pilots back.',
  retrySave: 'The first generation replaces this tab’s population. The game may retry saving automatically. The first successful save of the new level replaces this bot’s stored population, if any. History keeps saved results only.',
  tab: 'The first generation replaces the population in this tab only. Any existing save stays unchanged. History can’t restore unsaved progress.',
  recover: 'To continue this level, choose Resume this level.', continue: 'Resume this level',
  interrupted: 'A new level replaces this save after one generation. You can also resume this level.',
  intro: 'Then compare the champions in an unseen cave.',
  chamber: 'Pilots aim for each glowing checkpoint in order, then the finish. Gate heights vary by chamber.',
  starter: 'This warm-up has full-height gates. Even untrained pilots can finish.',
  loading: 'Preparing the first cave…', pilots: 'pilots evaluated', generation: 'Generation',
  complete: 'generations complete', replace: 'A new run starts fresh, with random brains, and replaces these results.', seed: 'Seed', training: 'training',
  incompatible: 'This save is incompatible with this version’s game rules. It remains unchanged.',
  unusable: 'The save is damaged or comes from an incompatible version. It hasn’t been changed.',
  keep: 'You can keep it and start a new bot from the Bot tab.', other: 'Choose another bot or start a new one in the Bot tab.',
  failure: 'Check that your browser allows WebAssembly and workers, then try again.',
})
const offerComparison = computed(() => !props.comparing && !session.active && !!session.snapshot?.comparison)
// An interrupted level is the likeliest thing to continue, so it takes the main button.
const interrupted = computed(() => !session.active && session.canStart && !session.incompatibleSave && !!session.memory.selected && !session.memory.selected.done)
// A new bot can't start until its name is valid. The field may be in a closed panel.
const nameless = computed(() => !session.active && !session.name)
const blocked = computed(() => !session.canStart || !!props.pendingSetup || !!props.invalidRewards)
const introduction = computed(() => {
  const style = props.config.style
  const hint = style === 'chamber' || style === 'starter' ? t.value[style] : t.value.intro
  return hint
})
const action = computed(() => !session.active && session.memory.selected ? 'next' : ({
  ready: 'start', running: 'pause', paused: 'resume', cancelled: 'again', done: 'again', failed: 'retry',
} as const)[session.phase])
const nextLevel = computed(() => {
  const memory = session.memory
  const saved = memory.selected
  if (!saved || session.active || session.incompatibleSave) return
  const recovery = saved.done ? '' : t.value.recover
  // What the next flights build on. It never promises better ones: caves and rewards can change.
  const missed = session.checkpointMissed
  const from = saved.done ? missed ? t.value.onwardMissed : t.value.onward : missed ? t.value.resumingMissed : t.value.resuming
  // An outstanding retry still has the unsaved copy until the write commits.
  if (canRetrySave(memory) || (memory.status === 'saving' && memory.unsaved?.includes(saved.id))) {
    return { from, warning: t.value.retrySave, recovery }
  }
  if (memory.status === 'tab') return { from, warning: t.value.tab, recovery }
  if (!saved.done && session.phase !== 'failed') {
    // The loss comes first, so a small screen never cuts it off.
    return { from, warning: t.value.interrupted, recovery: t.value.lost }
  }
  return { from, warning: t.value.overwrite, recovery }
})
// Progress that only this tab holds. The panel with the details may be closed or behind another tab.
const unsaved = computed(() => unsavedReason(session))
// Once training has stopped, a missed generation is gone whatever the player does with the tab.
const risk = computed(() => session.guestSlot?.memoryOnly ? t.value.riskBot : unsaved.value === 'missed' && !session.active ? '' : t.value.risk)
const offered = computed(() => session.guestSlot?.tabOnly === 'offered')
// A bot was already open, so the last check failed. The library doesn't say whether another tab
// saved first or the read failed, and trying again only opens the stored copy if nothing is unsaved.
const held = computed(() => {
  const w = t.value
  // The browser reports a failed checksum and an older format the same way.
  if (broken.value) return { title: w.broken, why: w.unusable + ' ' + w.keep }
  if (stuck.value) return { title: w.stuck, why: w.stuckWhy }
  if (session.memory.selected) return { title: w.refused, why: w.refusedWhy + ' ' + (session.memory.unsaved?.length ? w.kept : w.latest) }
  if (session.guestSlot?.full) return { title: w.full, why: w.fullWhy }
  return { title: w.blocked, why: offered.value ? w.offeredWhy : w.blockedWhy }
})
const completed = computed(() => session.snapshot?.generation ?? 0)
const total = computed(() => session.plan?.generations ?? props.config.generations)
const population = computed(() => session.plan?.population ?? props.config.population)
const measured = computed(() => inProgress(session.snapshot))
const progress = computed(() => Math.min(total.value, completed.value + measured.value / population.value))

async function run() {
  if (session.phase === 'running') session.pause()
  else if (session.phase === 'paused') session.resume()
  else if (!blocked.value) {
    await session.start(props.config)
    await nextTick()
    // The button is disabled during the check and gone if the start is refused.
    if (document.activeElement === document.body) focus()
  }
}
async function reopen() {
  if (stuck.value) return location.reload()
  await session.retryList()
  await nextTick()
  ;(again.value ?? primary.value)?.focus()
}
async function playInTab() {
  await session.playInTab()
  await nextTick()
  focus()
}
// The last save can hold the buttons back for a moment after Stop. Focus waits on the heading, then moves to Resume.
let stopping = false
async function cancel() {
  session.cancel()
  await nextTick()
  stopping = !session.canStart
  if (stopping || (!resume.value && primary.value?.disabled)) heading.value?.focus({ preventScroll: true })
  else focus()
}
watch(() => session.canStart, ready => {
  if (!ready || !stopping) return
  stopping = false
  if (document.activeElement === heading.value) focus()
}, { flush: 'post' })
// A level can end just as the player presses Pause, which then becomes Next level. Move on to the result instead.
watch(() => session.phase, async phase => {
  if (phase !== 'done' || !actions.value?.contains(document.activeElement)) return
  await nextTick()
  heading.value?.focus({ preventScroll: true })
})
</script>

<template>
  <div class="run-controls">
    <div class="notices">
    <p v-if="unsaved && !botOpen && !(slot === 'blocked' && (stuck || broken))" class="notice" data-tone="alert" data-testid="save-notice" :data-reason="unsaved">
      <span role="alert">{{ t.unsaved[unsaved] }} {{ risk }}</span>
      <button type="button" @click="emit('openBot')">{{ t.openBot }}</button>
    </p>
    <p v-if="before" class="notice" data-tone="info" data-testid="bot-reset"><span><bdi>{{ before.name }}</bdi>{{ t.grown }}</span></p>
    <p v-if="slot !== 'choose' && slot !== 'blocked' && !before && !session.active && (session.phase !== 'ready' || nextLevel || session.incompatibleSave)" class="notice" :data-tone="session.incompatibleSave || session.phase === 'failed' ? 'alert' : nextLevel ? 'warning' : 'info'">
      <span v-if="session.incompatibleSave" role="alert">{{ t.incompatible }} {{ session.guestSlot ? t.keep : t.other }}</span>
      <template v-else>
        <span v-if="session.phase === 'failed'" role="alert">{{ t.failure }} {{ session.error }}</span>
        <span v-if="nextLevel" :id="noticeId" data-testid="next-level-notice" aria-live="polite" aria-atomic="true">
          <span class="more"><bdi>{{ session.name }}</bdi>{{ nextLevel.from }}</span> <strong>{{ nextLevel.warning }}</strong> {{ nextLevel.recovery }}
        </span>
        <template v-else-if="session.phase !== 'failed'">{{ t.replace }}</template>
        <!-- Outside the live text, and away from the buttons that start a flight. -->
        <StartOver v-if="nextLevel && session.guestSlot" place="dock" :lang class="more" />
      </template>
    </p>
    </div>
    <div class="dock" data-testid="dock" :data-phase="session.phase" :data-generation="completed">
      <progress v-if="session.active" :value="progress" :max="total" :aria-label="t.complete" />
      <div class="openers"><slot /></div>
      <div v-if="slot === 'choose'" class="pod"><div class="report"><h1>{{ t.choose }}</h1><p>{{ t.chooseWhy }}</p></div></div>
      <div v-else-if="slot === 'blocked' && !session.active" class="pod">
        <div class="report">
          <h1>{{ held.title }}</h1>
          <p>{{ held.why }}</p>
        </div>
        <div v-if="!broken" class="actions">
          <button v-if="offered" type="button" class="quiet" data-testid="dock-tab-only" @click="playInTab">{{ t.tabOnly }}</button>
          <button ref="again" type="button" class="launch" data-testid="dock-retry" @click="reopen"><Icon name="restart" />{{ stuck ? t.reload : t.retry }}</button>
        </div>
      </div>
      <div v-else class="pod">
        <div class="report">
          <h1 ref="heading" tabindex="-1" :aria-live="session.phase === 'ready' ? 'off' : 'polite'" aria-atomic="true">
            <template v-if="session.phase === 'ready' && nameless">{{ t.nameless }}</template>
            <template v-else-if="session.phase === 'ready'">
              {{ session.memory.selected ? t.returning : t.ready }} <bdi>{{ session.name }}</bdi>
              {{ session.memory.selected ? '' : t.suffix }}
            </template>
            <template v-else-if="session.active">{{ t[session.phase] }} · <bdi>{{ session.name }}</bdi></template>
            <template v-else>{{ t[session.phase] }}</template>
          </h1>
          <p v-if="session.active && !session.snapshot">{{ t.loading }}</p>
          <p v-else-if="session.active" class="count">
            <b data-testid="dock-generation">{{ t.generation }} {{ Math.min(completed + 1, total) }}/{{ total }}</b>
            <span>{{ measured }}/{{ population }} {{ t.pilots }}</span>
          </p>
          <p v-else-if="session.phase !== 'ready'" :class="{ told: nextLevel }">{{ completed }}/{{ total }} {{ t.complete }} · <span data-testid="run-seed" :data-seed="session.seed">{{ t.seed }} {{ session.seed }} ({{ t.training }})</span></p>
          <!-- Nothing is known about the bot until the saves have been read. -->
          <p v-else-if="!session.memory.selected && session.memory.status !== 'loading'"><bdi>{{ session.name || t.unnamed }}</bdi>{{ t.fresh }}<span class="hint">{{ ' ' + introduction }}</span></p>
          <slot name="after" />
        </div>
        <slot name="pace" />
        <div ref="actions" class="actions">
          <button v-if="interrupted" ref="resume" class="launch" type="button" data-testid="dock-resume" @click="emit('recover')"><Icon name="play" />{{ t.continue }}</button>
          <button v-if="offerComparison" type="button" :class="interrupted ? 'quiet' : 'launch'" @click="emit('compare')">
            <Icon name="play" />{{ t.compare }}
          </button>
          <button v-if="nameless" type="button" class="fix" data-testid="fix-name" @click="emit('fixName')">{{ t.fixName }}</button>
          <button v-else-if="pendingSetup && !session.active" type="button" class="fix"
            data-testid="fix-setup" :data-pending="pendingSetup" @click="emit('fixSetup')">
            {{ t.fixSetup[pendingSetup] }}
          </button>
          <button v-else-if="invalidRewards && !session.active" type="button" class="fix" @click="emit('fixRewards')">
            {{ t.fixRewards }}
          </button>
          <button v-if="session.active" class="quiet" type="button" @click="cancel">{{ t.cancel }}</button>
          <button ref="primary" type="button" :class="offerComparison || interrupted ? 'quiet' : session.phase === 'running' ? 'hold' : 'launch'" data-testid="training-action"
            :data-state="session.memory.status" :aria-describedby="nextLevel ? noticeId : undefined"
            :disabled="!session.active && blocked" @click="run">
            <Icon :name="action === 'pause' ? 'pause' : action === 'again' || action === 'retry' ? 'restart' : 'play'" />
            {{ t[action] }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.run-controls { display: contents; }
.notices { grid-area: notice; }
.notice {
  margin: 0; padding: .5rem 1.25rem; font-size: .84rem; line-height: 1.45;
  color: var(--muted); background: #0f1f3a; text-wrap: pretty;
}
.notice strong { color: var(--amber); }
.notice[data-tone=alert] { color: #ffd0b0; background: #33202f; }
.notice + .notice { border-top: 1px solid var(--edge); }
.notice button { min-height: 2rem; margin-left: .4rem; padding: .2rem .7rem; border-color: currentColor; border-radius: .4rem; background: none; color: inherit; }
.dock {
  grid-area: dock; position: relative; display: grid; grid-template-columns: minmax(0, auto) minmax(0, 1fr);
  background: var(--deck);
}
progress { position: absolute; inset: 0 0 auto; width: 100%; height: .4rem; z-index: 2; appearance: none; border: 0; background: #223455; }
progress::-webkit-progress-bar { background: #223455; }
progress::-webkit-progress-value { background: linear-gradient(90deg, #2fb4da, var(--cyan)); }
progress::-moz-progress-bar { background: var(--cyan); }
[data-phase=paused] progress::-webkit-progress-value { background: var(--amber); }
/* A minimum on the dock itself would let its grid row cut taller content off. */
.openers { display: flex; align-items: stretch; min-height: 5.75rem; }
.pod {
  position: relative; isolation: isolate; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: .5rem 1.1rem;
  padding: .75rem 1.25rem .75rem 3rem; min-width: 0;
}
.pod::before {
  content: ''; position: absolute; z-index: -1; inset: 0; background: linear-gradient(100deg, #1b3561, #14284a 60%);
  clip-path: polygon(1.6rem 0, 100% 0, 100% 100%, 0 100%);
}
/* The buttons take their own row before they squeeze the report. */
.report { flex: 1 1 12rem; min-width: 0; overflow-wrap: anywhere; }
h1 { margin: 0; font: italic 900 1.42rem/1.1 var(--display); text-wrap: balance; }
h1:focus { outline: none; box-shadow: none; }
bdi { color: var(--amber); }
:is(.notice, .report p) bdi { color: white; }
.report p, .report :slotted(.line) { margin: .3rem 0 0; color: var(--muted); font-size: .84rem; line-height: 1.35; }
/* Explanations only. Warnings stay on every screen: RunControls.test.ts reads this rule. */
@media (max-width: 30rem) { .hint { display: none; } }
.count { display: flex; flex-wrap: wrap; gap: 0 .8rem; font-variant-numeric: tabular-nums; }
.count b { color: white; }
.actions { flex: 0 1 auto; display: flex; align-items: center; gap: .65rem; flex-wrap: wrap; justify-content: flex-end; min-width: 0; }
button {
  display: inline-flex; align-items: center; justify-content: center; gap: .55em; min-height: 3.25rem; max-width: 100%;
  padding: .55em 1.25em; font-weight: 800; border-radius: .6rem; border: 1px solid transparent;
}
.launch {
  color: #2a1703; background: linear-gradient(#ffdf8d, #ffbd4a); box-shadow: 0 4px #b06a1c, inset 0 1px #fff3cf;
  font-size: 1.1rem; min-height: 3.5rem; transform: translateY(-2px);
}
.launch:enabled:hover { background: linear-gradient(#ffeab0, #ffcb68); }
.launch:enabled:active { transform: translateY(2px); box-shadow: 0 0 #b06a1c; }
.hold { color: #06203a; background: #8be9ff; box-shadow: 0 4px #2b87a5; }
.quiet, .fix { color: #e6f0ff; background: #0d1d38; border-color: #58749a; }
.quiet:enabled:hover { background: #22395e; }
.fix { color: var(--amber); border-color: currentColor; }
button:disabled { opacity: .55; box-shadow: none; }

/* The tabs keep room for their usual results from the start. Otherwise the buttons can wrap when results arrive, and the cave shrinks. */
@media (min-width: 60.01rem) and (min-height: 33.01rem) { .dock { grid-template-columns: minmax(36rem, auto) minmax(0, 1fr); } }
@media (min-width: 60.01rem) and (max-width: 68rem) and (min-height: 33.01rem) { .dock { grid-template-columns: minmax(24.5rem, auto) minmax(0, 1fr); } }
@media (min-width: 60.01rem) and (max-width: 84rem) and (min-height: 33.01rem) { .report { flex-basis: 9rem; } }
@media (min-width: 60.01rem) and (max-width: 84rem) {
  .actions:has(> :nth-child(2)) svg { display: none; }
  .actions:has(> :nth-child(2)) button { padding-inline: .8em; }
}
@media (max-width: 76rem) { h1 { font-size: 1.2rem; } }
@media (max-width: 60rem) and (min-height: 33.01rem), (max-width: 33.99rem) {
  .openers { display: none; }
  .notice { padding-inline: 1rem; }
  .dock { grid-template-columns: minmax(0, 1fr); position: sticky; bottom: 0; z-index: 5; box-shadow: 0 -10px 24px #04091acc; padding-bottom: env(safe-area-inset-bottom); }
  .pod { gap: .55rem .8rem; padding: .8rem 1rem .85rem; }
  .pod::before { clip-path: none; }
  .report { flex-basis: 100%; }
  .report p { margin-top: .1rem; }
  .actions { flex: 1 1 100%; flex-wrap: wrap; }
  .actions button { flex: 1 1 auto; padding-inline: .8em; }
  .launch { min-height: 3.25rem; }
  .actions:has(> :nth-child(3)) .launch { flex-basis: 100%; }
}
@media (max-width: 30rem) {
  .actions { gap: .6rem .5rem; }
  .actions button { padding-inline: .6em; font-size: .97rem; }
  .actions:has(> :nth-child(2)) svg { display: none; }
}
/* Larger French labels don't fit side by side, and three stacked buttons would cover the mini-map and camera. Let them wrap instead. */
@media (max-width: 33.99rem) {
  :root[data-large] .actions:has(> :nth-child(3)) button:not(.launch) { flex: 1 1 7rem; min-height: 48px; padding: .3em .4em; font-size: .88rem; line-height: 1.2; }
}
/* These lines would push the cave or its controls under the dock. The Bot panel has the same button. */
@media (max-width: 33.99rem) and (max-height: 44rem) { .notice .more { display: none; } }
@media (max-width: 33.99rem) and (max-height: 52rem) { :root[data-large] .notice .more { display: none; } }
/* On a very short phone three stacked buttons would hide the flight. */
@media (max-width: 33.99rem) and (max-height: 42rem) {
  .told { display: none; }
  .actions:has(> :nth-child(3)) button:not(.launch) { flex: 1 1 8rem; min-height: 2.75rem; padding: .3em .4em; font-size: .88rem; line-height: 1.2; }
  /* With Larger text they would still cover the camera buttons. Resume says that training stopped, so only its title is hidden from view. */
  :root[data-large] .notice { padding-block: .35rem; line-height: 1.3; }
  /* So would the line about accounts. The Results and Bot tabs say more about them. */
  :root[data-large] .report :slotted(.line) { display: none; }
  :root[data-large] .pod:has(.actions > :nth-child(3)) { row-gap: 0; padding-block: .4rem .5rem; }
  :root[data-large] .pod:has(.actions > :nth-child(3)) h1 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  :root[data-large] .actions:has(> :nth-child(3)) { gap: .4rem; }
  :root[data-large] .actions:has(> :nth-child(3)) .launch { min-height: 48px; padding-block: .3em; }
  :root[data-large] .actions:has(> :nth-child(3)) button:not(.launch) { flex-basis: 7rem; min-height: 44px; padding: .2em .4em; line-height: 1.15; }
}
/* Held sideways, a dock under the cave would cover the flight. The warning and the buttons stay beside it instead. */
@media (min-width: 34rem) and (max-height: 33rem) {
  .run-controls {
    container: run / size; grid-area: run; position: sticky; top: 0; align-self: start; display: flex; flex-direction: column;
    height: calc(100dvh - var(--mast)); overflow-y: auto; background: var(--deck);
  }
  .openers, .hint, .notice .more { display: none; }
  .notice { padding: .45rem .75rem; font-size: .78rem; line-height: 1.35; }
  .dock { flex: 1 0 auto; grid-template-columns: minmax(0, 1fr); }
  .pod { flex-flow: column; align-items: stretch; justify-content: space-between; gap: .5rem; padding: .7rem .75rem .75rem; }
  .pod::before { clip-path: none; }
  .report, .actions { flex: none; }
  h1 { font-size: 1.15rem; }
  .report p { font-size: .8rem; }
  .actions { gap: .5rem; }
  .actions button { flex: 1 1 5.4rem; min-height: 2.75rem; padding-inline: .5em; }
  .actions:has(> :nth-child(2)) svg { display: none; }
  .actions:has(> :nth-child(2)) button { font-size: .88rem; line-height: 1.2; }
  .actions .launch, .fix { flex-basis: 100%; }
}
/* This column has a fixed height, so everything in it tightens before the last button leaves the screen. Larger text counts here too. */
@container run (max-width: 16rem) or (max-height: 18.5rem) { .told { display: none; } }
@container run (max-height: 18.5rem) {
  .notice { padding-block: .35rem; line-height: 1.3; }
  .pod { gap: .35rem; padding-block: .5rem; }
  .actions { gap: .4rem; }
  .actions button, .actions .launch { min-height: 44px; padding-block: .25em; line-height: 1.15; }
}
@container run (max-height: 15.2rem) {
  .report h1 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .pod { gap: 0; padding-block: .3rem .4rem; }
}
@media (forced-colors: active) {
  button { border-color: ButtonText; }
  progress { border: 1px solid CanvasText; background: Canvas; forced-color-adjust: none; }
  progress::-webkit-progress-bar { background: Canvas; }
  progress::-webkit-progress-value, [data-phase=paused] progress::-webkit-progress-value { background: CanvasText; }
  progress::-moz-progress-bar { background: CanvasText; }
}
</style>
