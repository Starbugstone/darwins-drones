<script setup lang="ts">
import { playable } from '../cards/plan'
import { computed, nextTick, ref, useId, watch } from 'vue'
import type { Config } from '../types'
import type { Lang } from '../guest'
import { useSession } from '../session'
import { needsReload } from '../bot-ui/memory'
import { useNextLevel } from '../bot-ui/nextLevel'
import { inProgress } from '../performance/throughput'
import Icon from './Icon.vue'
import SaveNotice from './SaveNotice.vue'
import StartFix from './StartFix.vue'
import { useGuestView } from '../shell/guestView'
import StartOver from '../shell/StartOver.vue'
import { useBottomBar } from '../shell/bottomBar'
import { useMoreInside } from '../shell/media'
import { blink, useSettled, useSurelySettled } from '../shell/settled'

const props = defineProps<{
  config: Config
  lang: Lang
  comparing: boolean
  invalidRewards?: boolean
  /** The Bot panel beside the cave explains a failed save in full, so the notice steps aside. */
  botOpen?: boolean
  /** One thing at a time, for small screens. The details are in the sheets that the last row opens. */
  compact?: boolean
  simple?: boolean
  prepared?: boolean
  tested?: boolean
  pendingSetup?: 'seed' | 'budget'
}>()
const emit = defineEmits<{ compare: []; choose: []; fixName: []; fixRewards: []; fixSetup: []; recover: []; openBot: [] }>()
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
const root = ref<HTMLElement>()
const dock = ref<HTMLElement>()
useBottomBar(dock)
// Held sideways, the buttons have a column of their own, which scrolls when it's too short for them.
const more = useMoreInside(root)
const heading = ref<HTMLElement>()
const noticeId = useId()
// Next level replaces an unfinished one, so focus never lands there while the level can still be resumed.
const focus = () => (resume.value ?? primary.value ?? again.value)?.focus({ preventScroll: true })
/** From the press until the save has been checked. The level gets the plan from before, so nothing may seem to change it. */
const starting = ref(false)
defineExpose({ focus, start, starting })
const t = computed(() => props.lang === 'fr' ? {
  choose: 'Choisissez votre bot', pick: 'Choisir un bot', chooseWhy: 'Sans compte, vous entraînez un seul bot. Les autres restent sur cet appareil.',
  blocked: 'Sauvegardes illisibles', blockedWhy: 'Réessayez avant de commencer. Aucune sauvegarde n’a changé.',
  offeredWhy: 'Aucune sauvegarde n’a changé. Réessayez, ou jouez sans sauvegarder. Vous perdrez ce bot si vous fermez ou actualisez cet onglet.', tabOnly: 'Jouer sans sauvegarder',
  full: 'Stockage saturé', fullWhy: 'Aucune sauvegarde n’a changé. Libérez de l’espace et réessayez, ou jouez sans sauvegarder. Vous perdrez ce bot si vous fermez ou actualisez cet onglet.',
  refused: 'Sauvegarde à vérifier', refusedWhy: 'Ce bot a peut-être changé dans un autre onglet, ou le navigateur n’a pas pu lire ses sauvegardes.',
  latest: 'Réessayez pour voir ce qui est enregistré maintenant.', kept: 'Réessayez. Cet onglet garde la progression non enregistrée.',
  broken: 'Sauvegarde inutilisable', stuck: 'Bot modifié ailleurs', stuckWhy: 'Un autre onglet a modifié ou effacé ce bot. Rechargez la page pour voir ce qui est enregistré maintenant. La progression non enregistrée de cet onglet sera perdue.',
  openBot: 'Ouvrir Bot', reload: 'Recharger', details: 'Détails', halted: 'En pause',
  ready: 'Entraînez', suffix: '', nameless: 'Entraînez votre bot', returning: 'Continuer avec', running: 'Entraînement', paused: 'En pause',
  done: 'Entraînement terminé', cancelled: 'Entraînement arrêté', failed: 'Entraînement interrompu',
  compare: 'Comparer les vols', start: 'Démarrer', pause: 'Pause', resume: 'Reprendre', cancel: 'Arrêter', again: 'Nouvel essai', next: 'Niveau suivant', retry: 'Réessayer',
  newControls: ' a maintenant deux commandes de vol. Son entraînement repart de zéro. Son nom et son look ne changent pas. L’ancien bot reste sur cet appareil, inchangé.',
  fresh: ' part de zéro, avec des cerveaux aléatoires.', unnamed: 'Votre bot',
  continue: 'Reprendre ce niveau',
  intro: 'Comparez ensuite les champions dans une grotte inédite.',
  chamber: 'Les pilotes visent chaque point de contrôle lumineux dans l’ordre, puis l’arrivée. La hauteur des portes varie selon la salle.',
  starter: 'Pour cet échauffement, les portes occupent toute la hauteur de la grotte. Même les débutants peuvent finir.',
  loading: 'Préparation de la première grotte…', pilots: 'pilotes évalués', generation: 'Génération',
  exam: 'Examen final', candidates: 'pilotes', examines: (pilots: number, caves: number) => `ses ${pilots} meilleurs pilotes volent dans ${caves} nouvelles grottes`,
  passed: (finishes: number, caves: number) => `${finishes} ${finishes < 2 ? 'grotte réussie' : 'grottes réussies'} sur ${caves}`,
  complete: 'générations terminées', replace: 'Un nouvel essai part de zéro, avec des cerveaux aléatoires, et remplace ces résultats.', seed: 'Graine', training: 'entraînement',
  incompatible: 'Cette sauvegarde est incompatible avec les règles de cette version du jeu. Elle reste intacte.',
  unusable: 'La sauvegarde est endommagée ou provient d’une version incompatible. Elle n’a pas été modifiée.',
  keep: 'Ouvrez « Bot » pour la garder et créer un nouveau bot.', other: 'Ouvrez « Bot » pour en choisir un autre ou en créer un.',
  failure: 'Vérifiez que votre navigateur accepte WebAssembly et les workers, puis réessayez.',
} : {
  choose: 'Choose your bot', pick: 'Choose a bot', chooseWhy: 'Without an account you train one bot. The others stay on this device.',
  blocked: 'Couldn’t read your saves', blockedWhy: 'Try again before you start. No save was changed.',
  offeredWhy: 'No save was changed. Try again, or play without saving. You’ll lose that bot if you close or reload this tab.', tabOnly: 'Play without saving',
  full: 'Storage full', fullWhy: 'No save was changed. Free some space and try again, or play without saving. You’ll lose that bot if you close or reload this tab.',
  refused: 'Couldn’t check this save', refusedWhy: 'Another tab may have changed this bot, or the browser couldn’t read its saves.',
  latest: 'Try again to see what’s saved now.', kept: 'Try again. This tab keeps its unsaved progress.',
  broken: 'This save can’t be used', stuck: 'Changed in another tab', stuckWhy: 'Another tab changed or erased this bot. Reload the page to see what’s saved now. This tab’s unsaved progress will be lost.',
  openBot: 'Open Bot', reload: 'Reload', details: 'Details', halted: 'Paused',
  ready: 'Teach', suffix: 'to fly', nameless: 'Teach your bot to fly', returning: 'Continue with', running: 'Training', paused: 'Training paused',
  done: 'Training complete', cancelled: 'Training stopped', failed: 'Training interrupted',
  compare: 'Compare flights', start: 'Start training', pause: 'Pause training', resume: 'Resume', cancel: 'Stop', again: 'New run', next: 'Next level', retry: 'Try again',
  newControls: ' now steers with two controls, so her training starts from zero. Her name and look are the same. The old bot stays on this device, unchanged.',
  fresh: ' starts fresh, with random brains.', unnamed: 'Your bot',
  continue: 'Resume this level',
  intro: 'Then compare the champions in an unseen cave.',
  chamber: 'Pilots aim for each glowing checkpoint in order, then the finish. Gate heights vary by chamber.',
  starter: 'This warm-up has full-height gates. Even untrained pilots can finish.',
  loading: 'Preparing the first cave…', pilots: 'pilots evaluated', generation: 'Generation',
  exam: 'Final exam', candidates: 'pilots', examines: (pilots: number, caves: number) => `her ${pilots} best pilots fly ${caves} new caves`,
  passed: (finishes: number, caves: number) => `${finishes} of ${caves} caves finished`,
  complete: 'generations complete', replace: 'A new run starts fresh, with random brains, and replaces these results.', seed: 'Seed', training: 'training',
  incompatible: 'This save is incompatible with this version’s game rules. It remains unchanged.',
  unusable: 'The save is damaged or comes from an incompatible version. It hasn’t been changed.',
  keep: 'Open Bot to keep it and start a new one.', other: 'Open Bot to choose another or start a new one.',
  failure: 'Check that your browser allows WebAssembly and workers, then try again.',
})
const offerComparison = computed(() => !props.comparing && !session.active && !!session.snapshot?.comparison)
// An interrupted level is the likeliest thing to continue, so it takes the main button.
const interrupted = computed(() => !session.active && session.canStart && !session.incompatibleSave && !!session.memory.selected && !session.memory.selected.done && playable(session.memory.selected.config))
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
const nextLevel = useNextLevel(() => props.lang)
// The choice puts the replacement warning right above Train.
const asks = computed(() => (props.compact || props.simple) && action.value === 'next')
// Asking needs nothing but a bot that can fly and a sound plan. Only the answer has to wait for a save.
const waiting = computed(() => asks.value ? !session.available || !!props.pendingSetup || !!props.invalidRewards : blocked.value)
const quiet = computed(() => asks.value && !!nextLevel.value?.settled)
// The first tap of all. The button itself says what it does, so the title stays out of sight.
const first = computed(() => session.phase === 'ready' && !session.memory.selected)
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
/** Under way while the level is active, and a result once it has ended. */
const exam = computed(() => session.snapshot?.exam)
const colon = computed(() => props.lang === 'fr' ? '\u00a0: ' : ': ')
/** Said once when the exam starts and once when it has a result. */
const said = computed(() => {
  const it = exam.value, w = t.value
  if (!it || session.phase !== 'done' && !session.active) return ''
  if (session.active) return w.exam + colon.value + w.examines(it.pilots, it.caves)
  return it.finishes === undefined ? '' : w.exam + colon.value + w.passed(it.finishes, it.caves)
})
const progress = computed(() => session.active && exam.value ? { value: exam.value.flown, max: exam.value.pilots, 'aria-label': t.value.exam }
  : { value: Math.min(total.value, completed.value + measured.value / population.value), max: total.value, 'aria-label': t.value.complete })

// Next level, Resume this level and Stop can appear right where the player has just tapped. A level that was stopped can be
// resumed. But a new one replaces the pilots for good, and a resumed one replaces the rewards that were set for the next.
// The first save fills the bot's slot while it trains. That moves no button. On a phone Next level can be pressed while a save
// is on its way, so its place counts from the start.
const layout = () => session.active || session.canStart || slot.value === 'blocked' || asks.value && session.available
  ? [session.active || slot.value, session.phase, offered.value, offerComparison.value, interrupted.value, asks.value].join() : ''
const settled = useSettled(layout), sure = useSurelySettled(layout), ready = () => session.active ? settled() : sure()
// Compare can be pressed as soon as a level ends. The others may still be off then, until the last save is done.
const compared = useSettled(() => 'compare ' + offerComparison.value)
/** Whether a press may start a level. After one that came too early the button blinks, so the player knows to press again. */
function starts(event: Event) {
  const now = sure()
  if (!now) blink(event.currentTarget as HTMLElement)
  return now
}
// A second tap on Train can land on Results when the choice closes.
function guardDoors(event: MouseEvent) {
  if (!event.detail || settled()) return
  event.preventDefault()
  event.stopPropagation()
}
async function run(event: Event) {
  if (session.active ? !settled() : !starts(event)) return
  if (session.phase === 'running') session.pause()
  else if (session.phase === 'paused') session.resume()
  else if (asks.value) emit('choose')
  else await start()
}
async function start() {
  if (session.active || blocked.value) return
  starting.value = true
  try {
    await session.start(props.config)
  } finally {
    starting.value = false
  }
  await nextTick()
  // The button is disabled during the check and gone if the start is refused.
  if (document.activeElement === document.body) focus()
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
  <div ref="root" class="run-controls" :class="{ compact, more, simple, first, tested }">
    <div class="notices">
    <slot name="guide" />
    <SaveNotice v-if="!botOpen && !(slot === 'blocked' && (stuck || broken))" :lang @open-bot="emit('openBot')" />
    <p v-if="before" class="notice" data-tone="info" data-testid="bot-reset"><span><bdi>{{ before.name }}</bdi>{{ t.newControls }}</span></p>
    <p v-if="slot !== 'choose' && slot !== 'blocked' && !before && !quiet && !session.active && (session.phase !== 'ready' || nextLevel || session.incompatibleSave)" class="notice" :data-tone="session.incompatibleSave || session.phase === 'failed' ? 'alert' : nextLevel ? 'warning' : 'info'">
      <template v-if="session.incompatibleSave">
        <span role="alert">{{ t.incompatible }} {{ session.guestSlot ? t.keep : t.other }}</span>
        <!-- A large screen has the bot's own button right below. -->
        <button v-if="compact" type="button" class="open-bot" data-testid="notice-bot" @click="emit('openBot')">{{ t.openBot }}</button>
      </template>
      <template v-else>
        <span v-if="session.phase === 'failed'" role="alert">{{ t.failure }} {{ session.error }}</span>
        <span v-if="nextLevel" :id="noticeId" data-testid="next-level-notice" aria-live="polite" aria-atomic="true">
          <!-- On small screens the Bot sheet says what a bot keeps. A loss is news, so it's said on all. -->
          <span v-if="!compact || nextLevel.missed"><bdi>{{ session.name }}</bdi>{{ nextLevel.from }}</span> <strong>{{ nextLevel.warning }}</strong> {{ nextLevel.recovery }}
        </span>
        <template v-else-if="session.phase !== 'failed'">{{ t.replace }}</template>
        <!-- Outside the live text, and away from the buttons that start a flight. -->
        <StartOver v-if="!compact && nextLevel && session.guestSlot" place="dock" :lang />
      </template>
    </p>
    </div>
    <div ref="dock" class="dock" data-testid="dock" :data-phase="session.phase" :data-generation="completed">
      <progress v-if="session.active && !compact" v-bind="progress" />
      <div v-if="!compact" class="openers"><slot /></div>
      <div v-if="slot === 'choose'" class="pod">
        <div class="report"><h1>{{ t.choose }}</h1><p>{{ t.chooseWhy }}</p></div>
        <div v-if="compact" class="actions"><button type="button" class="launch" data-testid="dock-choose" @click="emit('openBot')">{{ t.pick }}</button></div>
      </div>
      <div v-else-if="slot === 'blocked' && !session.active" class="pod">
        <div class="report">
          <h1>{{ held.title }}</h1>
          <p>{{ held.why }}</p>
        </div>
        <div v-if="!broken" class="actions">
          <button v-if="offered" type="button" class="quiet" data-testid="dock-tab-only" @click="settled() && playInTab()">{{ t.tabOnly }}</button>
          <button ref="again" type="button" class="launch" data-testid="dock-retry" @click="reopen"><Icon name="restart" />{{ stuck ? t.reload : t.retry }}</button>
        </div>
        <div v-else-if="compact" class="actions"><button type="button" class="launch" data-testid="dock-bot" @click="emit('openBot')">{{ t.openBot }}</button></div>
      </div>
      <div v-else class="pod">
        <div class="report">
          <div class="title">
            <h1 ref="heading" tabindex="-1" :class="{ unseen: (compact || simple) && (first || session.active) || tested || prepared && first, told: comparing }" :aria-live="session.phase === 'ready' ? 'off' : 'polite'" aria-atomic="true">
              <template v-if="session.phase === 'ready' && nameless">{{ t.nameless }}</template>
              <template v-else-if="session.phase === 'ready'">
                {{ session.memory.selected ? t.returning : t.ready }} <bdi>{{ session.name }}</bdi>
                {{ session.memory.selected ? '' : t.suffix }}
              </template>
              <template v-else-if="session.active">{{ t[session.phase] }} · <bdi>{{ session.name }}</bdi></template>
              <template v-else>{{ t[session.phase] }}</template>
            </h1>
            <slot name="news" />
          </div>
          <span class="unseen" role="status" data-testid="exam-said">{{ said }}</span>
          <slot v-if="(compact || simple) && first" name="plan" />
          <p v-if="session.active && !session.snapshot">{{ t.loading }}</p>
          <p v-else-if="session.active && exam" class="count" data-testid="exam">
            <!-- A small screen has no room for the sentence. A screen reader still says it. -->
            <template v-if="compact"><b>{{ session.phase === 'paused' ? t.halted + ' · ' + t.exam : t.exam + ' · ' + exam.pilots + ' ' + t.candidates }}</b><progress v-bind="progress" /></template>
            <span v-else><b>{{ t.exam + colon }}</b>{{ t.examines(exam.pilots, exam.caves) }}</span>
          </p>
          <p v-else-if="session.active" class="count">
            <b data-testid="dock-generation">{{ compact && session.phase === 'paused' ? t.halted + ' · ' : '' }}{{ t.generation }} {{ Math.min(completed + 1, total) }}/{{ total }}</b>
            <progress v-if="compact" v-bind="progress" />
            <span v-else>{{ measured }}/{{ population }} {{ t.pilots }}</span>
          </p>
          <p v-else-if="session.phase !== 'ready' && !compact && !tested">{{ completed }}/{{ total }} {{ t.complete }} · <span data-testid="run-seed" :data-seed="session.seed">{{ t.seed }} {{ session.seed }} ({{ t.training }})</span></p>
          <!-- Nothing is known about the bot until the saves have been read. -->
          <p v-else-if="!simple && !prepared && first && session.memory.status !== 'loading'"><bdi>{{ session.name || t.unnamed }}</bdi>{{ t.fresh }}<span class="hint">{{ ' ' + introduction }}</span></p>
          <!-- A phone keeps it under Results. One more line here would shrink the cave when training ends. -->
          <p v-if="!compact && !tested && session.phase === 'done' && exam?.finishes !== undefined" data-testid="exam-result">{{ t.exam + colon + t.passed(exam.finishes, exam.caves) }}</p>
          <slot name="after" />
        </div>
        <slot name="pace" />
        <!-- A press that comes too soon leaves the focus where it was. A key held down presses again and again, whatever button has the focus by then. -->
        <div ref="actions" class="actions" @mousedown="ready() || $event.preventDefault()" @keydown.enter="$event.repeat && $event.preventDefault()">
          <slot v-if="first && simple" name="body" />
          <button v-if="interrupted" ref="resume" class="launch" type="button" data-testid="dock-resume" @click="starts($event) && emit('recover')"><Icon name="play" />{{ t.continue }}</button>
          <button v-if="offerComparison" type="button" :class="interrupted || tested ? 'quiet' : 'launch'" @click="compared() && emit('compare')">
            <Icon name="play" />{{ t.compare }}
          </button>
          <StartFix v-if="!session.active" :lang :nameless :pending-setup :invalid-rewards @name="emit('fixName')" @setup="emit('fixSetup')" @rewards="emit('fixRewards')" />
          <!-- Beside Pause on a small screen, a thumb could stop the training by mistake. -->
          <button v-if="session.active && (!compact || session.phase === 'paused')" class="quiet" type="button" data-testid="training-stop" @click="settled() && cancel()">{{ t.cancel }}</button>
          <button ref="primary" type="button" :class="offerComparison && !tested || interrupted ? 'quiet' : session.phase === 'running' ? 'hold' : 'launch'" data-testid="training-action"
            :data-state="session.memory.status" :aria-describedby="nextLevel && !quiet ? noticeId : undefined" :aria-haspopup="asks ? 'dialog' : undefined"
            :disabled="!session.active && waiting" @click="run">
            <Icon :name="action === 'pause' ? 'pause' : action === 'again' || action === 'retry' ? 'restart' : 'play'" />
            <span v-if="(compact || simple || prepared) && action === 'start' && !nameless">{{ t.ready }} <bdi>{{ session.name }}</bdi> {{ t.suffix }}</span><template v-else-if="simple && asks">{{ lang === 'fr' ? 'Modifier le plan' : 'Change plan' }}</template><template v-else>{{ t[action] }}</template>
          </button>
        </div>
      </div>
      <nav v-if="compact && !first && slot !== 'choose'" class="doors" @click.capture="guardDoors" :aria-label="t.details"><slot name="doors" /></nav>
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
.notice:has(.open-bot) { display: flex; align-items: center; gap: .4rem .6rem; }
.notice .open-bot { flex: none; min-height: 2.75rem; padding: .2rem .7rem; border-color: currentColor; border-radius: .4rem; background: none; color: inherit; }
.notice + .notice { border-top: 1px solid var(--edge); }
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
/* What to read next stands beside the heading while there's room. */
.title { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem 1rem; }
.compact .title { column-gap: .5rem; }
h1 { margin: 0; font: italic 900 1.42rem/1.1 var(--display); text-wrap: balance; }
h1:focus { outline: none; box-shadow: none; }
bdi { color: var(--amber); }
:is(.notice, .report p) bdi { color: white; }
.report p, .report :slotted(.line) { margin: .3rem 0 0; color: var(--muted); font-size: .84rem; line-height: 1.35; }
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

/* Small screens: the state, one big button and the doors to the details. */
.compact .notice { padding: .5rem .75rem; line-height: 1.4; }
.compact .dock { grid-template-columns: minmax(0, 1fr); padding-bottom: env(safe-area-inset-bottom); }
.compact .pod { display: grid; grid-template-columns: minmax(0, 1fr); gap: .55rem; padding: .6rem .75rem .65rem; }
.compact .pod::before { content: none; }
/* Out of sight, for screen readers. The line below it or the button says the same. */
.unseen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.compact .report p { margin-top: .4rem; }
.compact h1 + p { margin-top: .1rem; }
/* As tall as the title that takes its place when training ends, so the cave keeps its size. */
.compact h1:not(.unseen), .compact .report .count { min-height: 1.6rem; }
.compact .report .count { align-items: center; margin: 0; gap: .3rem .75rem; font-size: .88rem; }
.compact .count b { white-space: nowrap; }
/* In large text on the narrowest phones it moves to a line of its own. */
.compact progress { position: static; flex: 1; width: auto; min-width: 2.5rem; height: .5rem; overflow: hidden; border-radius: 1rem; }
[data-phase=paused] .count b { color: var(--amber); }
/* Explanations only. Warnings stay on every screen: RunControls.test.ts reads this rule. */
@media (max-width: 30rem) { .hint { display: none; } }
.compact .actions { gap: .6rem .5rem; }
.compact .actions button { flex: 1 1 auto; padding-inline: .7em; }
.compact .actions .launch, .compact .actions .hold { flex-grow: 2; min-height: 3.25rem; }
.launch bdi { color: inherit; }
.compact .actions:has(> :nth-child(3)) .launch { flex-basis: 100%; }
/* A player's first choice, and later the doors. Both are as tall, so nothing moves when training starts. */
.doors { display: flex; flex-wrap: wrap; gap: .5rem; padding: 0 .75rem .75rem; }
.doors:empty { display: none; }
@media (max-width: 30rem) { .compact .actions:has(> :nth-child(2)) svg { display: none; } }

/* Upright, the action stays under the thumb, also when a small screen or larger text makes the page scroll. */
@media (max-width: 60rem) and (min-height: 33.01rem), (max-width: 33.99rem) {
  .dock { position: sticky; bottom: 0; z-index: 5; border-top: 1px solid var(--edge); }
  /* The page goes on under the buttons. A fade and an arrow say so. */
  .goes-on .dock::before { content: ''; position: absolute; inset: auto 0 100%; height: 2.2rem; background: linear-gradient(transparent, var(--void) 85%); pointer-events: none; }
  .goes-on .dock::after {
    content: ''; position: absolute; bottom: calc(100% + .5rem); right: 1.8rem; width: .6rem; height: .6rem;
    border: solid var(--cyan); border-width: 0 3px 3px 0; transform: rotate(45deg); pointer-events: none;
  }
}
/* Two results and the buttons say that the level is over. A very short screen needs the title's line for the results,
   and so does a taller one with a warning in larger text. */
@media (max-width: 33.99rem) and (max-height: 42rem) { .compact h1.told { position: absolute; width: 1px; height: 1px; min-height: 0; overflow: hidden; clip-path: inset(50%); } }
@media (max-width: 33.99rem) and (max-height: 52rem) {
  :root[data-large] .notices:has(.notice) ~ .dock h1.told { position: absolute; width: 1px; height: 1px; min-height: 0; overflow: hidden; clip-path: inset(50%); }
}
/* Beside what changed, a narrow phone has no room for a title that the buttons repeat. */
@media (max-width: 24rem) { .compact .title:has(> button) h1 { position: absolute; width: 1px; height: 1px; min-height: 0; overflow: hidden; clip-path: inset(50%); } }
/* On a very short phone stacked buttons would hide the flight. */
@media (max-width: 33.99rem) and (max-height: 42rem) {
  .compact .actions:has(> :nth-child(2)):not(:has(> :nth-child(3))) button { flex: 1 1 min(7.5rem, 46%); padding-inline: .4em; font-size: .95rem; line-height: 1.15; }
  .compact .pod { padding-block: .45rem; }
  .doors { padding-bottom: .4rem; }
  .compact .actions:has(> :nth-child(3)) button:not(.launch) { flex: 1 1 min(7rem, 46%); min-height: 2.75rem; padding: .3em .4em; font-size: .88rem; line-height: 1.2; }
  :root[data-large] .notice { padding-block: .35rem; line-height: 1.3; }
  :root[data-large] .compact .pod { gap: .4rem; padding-block: .4rem; }
}
/* Held sideways, a dock under the cave would cover the flight. The warning and the buttons stay beside it instead. */
@media (min-width: 34rem) and (max-height: 33rem) {
  .run-controls {
    container: run / size; grid-area: run; position: sticky; top: 0; align-self: start; display: flex; flex-direction: column;
    height: calc(100dvh - var(--mast)); overflow-y: auto; background: var(--deck);
  }
  .compact .notice { padding: .45rem .75rem; font-size: .78rem; line-height: 1.35; }
  .hint { display: none; }
  .dock { flex: 1 0 auto; grid-template-rows: minmax(0, 1fr) auto; }
  .compact .pod { align-content: space-between; padding-bottom: .5rem; }
  h1 { font-size: 1.15rem; }
  .report p { font-size: .8rem; }
  .compact .actions { gap: .5rem; }
  .compact .actions button { flex: 1 1 5.4rem; min-height: 2.75rem; padding-inline: .5em; }
  .compact .actions:has(> :nth-child(2)) svg { display: none; }
  .compact .actions:has(> :nth-child(2)) button { font-size: .88rem; line-height: 1.2; }
  .compact .actions .launch, .compact .actions .hold, .compact .actions .fix { flex-basis: 100%; min-height: 3rem; }
  .compact .report .count { font-size: .82rem; gap: .3rem .5rem; }
  .compact progress { min-width: 1.5rem; }
  .doors { gap: .35rem; padding: 0 .75rem .6rem; }
  .more::after {
    content: ''; position: sticky; bottom: .6rem; flex: none; align-self: flex-end; width: .6rem; height: .6rem; margin: -1.2rem 1rem .6rem 0;
    border: solid var(--cyan); border-width: 0 3px 3px 0; transform: rotate(45deg); pointer-events: none;
  }
}
/* The buttons say that the level is over, so what changed can take the title's line. */
@container run (max-height: 26rem) { .title:has(> button) h1 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
/* This column has a fixed height, so everything in it tightens before the last button leaves the screen. Larger text counts here too. */
@container run (max-height: 20rem) {
  .compact .notice { padding-block: .35rem; line-height: 1.3; }
  .compact .pod { gap: .35rem; padding-block: .4rem; }
  .compact .actions { gap: .4rem; }
  .compact .actions button, .compact .actions .launch, .compact .actions .hold { min-height: 44px; padding-block: .25em; line-height: 1.15; }
  .doors { padding-bottom: .35rem; }
}
/* The buttons say the same as the title. What changed is at the top of Results too. */
@container run (max-height: 17.5rem) {
  .title :slotted(button) { display: none; }
  .report h1 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .compact .pod { gap: .2rem; padding-block: .3rem; }
}
@media (forced-colors: active) {
  button { border-color: ButtonText; }
  .goes-on .dock::before { background: none; }
  progress { border: 1px solid CanvasText; background: Canvas; forced-color-adjust: none; }
  progress::-webkit-progress-bar { background: Canvas; }
  progress::-webkit-progress-value, [data-phase=paused] progress::-webkit-progress-value { background: CanvasText; }
  progress::-moz-progress-bar { background: CanvasText; }
}

.simple.first .actions { display: grid; justify-content: stretch; gap: .45rem; }
.simple.first .actions .launch { margin-top: .15rem; }
.simple:not(.compact) .dock { grid-template-columns: auto minmax(0, 1fr); align-items: center; padding: 1rem 1.25rem; gap: 1rem; }
.simple:not(.compact) .openers { display: grid; min-height: 0; gap: .15rem; }
.simple:not(.compact) .pod { padding: 0; }
.simple .pod::before { content: none; }
.simple .report:has(.count) { display: grid; grid-template-columns: minmax(0, 1fr); gap: .35rem; }
.simple .count b { font: italic 900 1.25rem/1.2 var(--display); white-space: normal; }
.simple.compact .count b { font-size: 1.04rem; }
.simple .count { align-items: center; }
.simple .report { min-width: 0; }
.simple.tested .title { margin-bottom: .4rem; }
.simple.tested:not(.compact) .actions { display: grid; justify-content: stretch; }
@media (min-width: 78rem) {
  .simple:not(.compact) .report:has(.count):has(.mix) { grid-template-columns: auto 1fr; gap: 1.4rem; align-items: center; }
  .simple .report:has(.mix) .title { position: absolute; }
  .simple .report:has(.mix) .count { display: grid; }
}
/* The guide ends with its own button for the same test. */
.compact.tested .notices:has(.first-training) ~ .dock .title { margin-bottom: 0; }
.compact.tested .notices:has(.first-training) ~ .dock .title :slotted(button) { display: none; }
/* The same What changed action stays in Results. Keep both replay outcomes above the dock. */
@media (max-height: 42rem) and (max-width: 33.99rem) {
  .compact.tested .title:has(.told) { margin-bottom: 0; }
  .compact.tested .title:has(.told) :slotted(button) { display: none; }
}
@media (max-height: 42rem), (max-width: 22rem) {
  .simple.compact .pod { gap: .35rem; }
  .simple.compact .doors { padding-bottom: .4rem; }
}
.run-controls:not(.compact) .dock:has(.openers:empty) { grid-template-columns: minmax(0,1fr); border-top: 1px solid var(--edge); }
.openers:empty { display: none; }
.openers:empty + .pod { padding: .9rem 1rem; display: grid; grid-template-columns: minmax(0,1fr); gap: .65rem; }
.openers:empty + .pod::before { content: none; }
.openers:empty + .pod .actions button { flex: 1 1 auto; padding-inline: .5em; overflow-wrap: anywhere; }
.openers:empty + .pod .report h1 { font-size: 1.08rem; }
.openers:empty + .pod .report p { font-size: .8rem; }
</style>
