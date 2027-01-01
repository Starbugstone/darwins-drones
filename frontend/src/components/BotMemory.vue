<script setup lang="ts">
import { playable } from '../cards/plan'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useSession } from '../session'
import { botName, canRetrySave, needsReload, screensFor } from '../bot-ui/memory'
import type { Lang } from '../types'
import Portrait from '../shell/Portrait.vue'
import { guestLook, portraitLabel } from '../bot-ui/look'
import { modelLabel } from '../bot-ui/chassis'
import AccountInvite from '../shell/AccountInvite.vue'
import BotChooser from '../shell/BotChooser.vue'
import BotLibrary from '../shell/BotLibrary.vue'
import StartOver from '../shell/StartOver.vue'
import { undoOnEscape } from '../shell/escape'
import { useGuestView } from '../shell/guestView'
import { saveLabel } from '../shell/saveLabel'
import { savesStay } from '../shell/unsaved'

const props = defineProps<{ lang: Lang }>()
const emit = defineEmits<{ resume: []; tabOnly: [] }>()
const session = useSession()
const bot = computed(() => session.memory.selected)
const slot = computed(() => session.guestSlot)
const guestPortrait = computed(() => slot.value && bot.value && guestLook(bot.value.name, session.look))
const guest = useGuestView()
const editing = ref(false)
const draft = ref('')
const input = ref<HTMLInputElement>()
const rename = ref<HTMLButtonElement>()
const status = ref<HTMLElement>()
const stuck = computed(() => needsReload(session.memory))
const unsaved = computed(() => session.memory.unsaved ?? [])
const offered = computed(() => slot.value?.tabOnly === 'offered')
defineExpose({
  nameBot,
  showStatus() {
    status.value?.scrollIntoView({ block: 'center' })
    status.value?.focus({ preventScroll: true })
  },
})
// Selecting the text doesn't move focus in every browser.
function nameBot() {
  input.value?.focus()
  input.value?.select()
}
const invalidId = useId()
const value = computed({
  get: () => editing.value ? draft.value : session.draftName,
  set: (name: string) => {
    if (editing.value) draft.value = name
    else session.draftName = name
  },
})
const levelOrigin = computed(() => {
  if (session.active || !bot.value) return session.origin
  return bot.value.total - bot.value.generation
})
const unlocked = computed(() => session.plan && session.maxScreens > screensFor(session.origin))
const legacy = computed(() => session.active
  ? !session.plan?.route
  : bot.value && !bot.value.done && !bot.value.config.route)
const t = computed(() => props.lang === 'fr' ? {
  yours: 'Votre bot', fresh: 'Nouveau bot', archived: (count: number) => count === 1 ? 'Un ancien bot reste sur cet appareil, inchangé.' : count + ' anciens bots restent sur cet appareil, inchangés.',
  retired: 'Les bots qui ont appris à voler avec la gravité ne peuvent plus voler.',
  memoryOnly: 'Ce navigateur ne permet pas la sauvegarde. Votre bot restera dans cet onglet uniquement.',
  unverified: 'Sur cette page, ce navigateur ne peut pas vérifier les sauvegardes, donc le jeu n’en fait aucune. Les bots déjà enregistrés dans ce navigateur n’ont pas changé. Votre bot restera dans cet onglet uniquement. Pour garder un bot, ouvrez le jeu à une adresse qui commence par https://. Si vous avez ouvert un fichier, essayez un autre navigateur.',
  tabOnly: 'Vous jouez sans sauvegarder, car vos sauvegardes n’ont pas pu être ouvertes. Elles n’ont pas changé. Recharger la page relance leur lecture, mais ce bot sera perdu.', playInTab: 'Jouer sans sauvegarder',
  tabOnlyFull: 'Vous jouez sans sauvegarder, car le stockage est saturé. Les bots déjà enregistrés n’ont pas changé. Pour les retrouver, rechargez la page, mais ce bot sera perdu.',
  full: 'Stockage saturé. Il n’y a plus de place pour enregistrer un bot. Aucune sauvegarde n’a changé. Libérez de l’espace sur votre appareil et réessayez, ou jouez sans sauvegarder avec un nouveau bot. Vous perdrez ce bot si vous fermez ou actualisez cet onglet.',
  offered: 'Impossible d’ouvrir les sauvegardes. Le stockage de ce navigateur est peut-être bloqué ou saturé. Rien n’a été modifié. Réessayez, ou jouez sans sauvegarder. Vous perdrez ce bot si vous fermez ou actualisez cet onglet.',
  checking: 'Vérification des sauvegardes…', blocked: 'Impossible de lire les bots de ce navigateur. Rien n’a été modifié. Réessayez avant de commencer.',
  refused: 'Ce bot a peut-être changé dans un autre onglet, ou le navigateur n’a pas pu lire ses sauvegardes.',
  latest: 'Réessayez pour voir ce qui est enregistré maintenant.', kept: 'Réessayez. Cet onglet garde la progression non enregistrée.',
  stuck: 'Un autre onglet a modifié ou effacé ce bot. Rechargez la page pour voir ce qui est enregistré maintenant. La progression non enregistrée de cet onglet sera perdue.', reload: 'Recharger la page', brain: 'Cerveau', screens: 'écrans débloqués', label: 'Nom du bot', edit: 'Renommer', reuse: 'Reprendre le nom',
  apply: 'Valider', cancel: 'Annuler', invalid: 'Choisissez un nom de 1 à 24 caractères sans caractères de contrôle.',
  total: 'Générations au total', first: 'Premier niveau', prior: 'Acquis au départ', seed: 'Graine', training: 'entraînement',
  resume: 'Reprendre ce niveau', left: 'Générations restantes', plan: 'Reprend les réglages enregistrés et conserve le nombre de pilotes visibles.',
  legacy: 'La reprise conserve la grotte d’origine à un seul écran. Le nouveau parcours s’applique au niveau suivant.',
  unlocked: (count: number) => `Ce bot a débloqué des grottes de ${count} écrans. Vous pourrez choisir cette longueur au prochain niveau.`,
  local: 'Sauvegarde locale dès la première génération.', saving: 'Sauvegarde…',
  loading: 'Lecture des sauvegardes…', tab: 'Cet onglet uniquement. Le navigateur n’a pas pu enregistrer la progression. Les sauvegardes précédentes restent intactes.',
  conflict: 'Un autre onglet a modifié ce bot. Cette progression reste dans cet onglet uniquement.',
  quota: 'Stockage saturé. Cette progression reste dans cet onglet uniquement. Pour l’enregistrer, libérez de l’espace sur votre appareil, puis réessayez la sauvegarde.',
  list: 'Impossible de lire la liste des bots enregistrés. Vous pouvez continuer dans cet onglet.',
  retryList: 'Recharger la liste des bots', retrySave: 'Réessayer la sauvegarde', unsaved: 'Non enregistré',
  warning: 'Si vous fermez ou actualisez cet onglet, vous perdrez les modifications non enregistrées. Sur mobile, le navigateur peut fermer l’onglet sans prévenir.',
  missed: 'La dernière championne n’a pas été sauvegardée. Toute sauvegarde précédente reste intacte.',
  failed: 'Impossible de charger ce bot. Réessayez.', retry: 'Réessayer',
  incompatible: 'Cette sauvegarde est incompatible ou endommagée. Elle reste intacte.',
  help: 'Que garde mon bot ?',
  info: 'Chaque bot garde sa propre population, même les pilotes hors écran. Leurs acquis passent au niveau suivant. La mémoire à court terme (GRU) repart de zéro à chaque vol.',
  privacy: 'Les sauvegardes restent dans ce navigateur.', wear: 'Copier le style de l’atelier conserve le nom du bot et ne modifie pas le profil.',
} : {
  yours: 'Your bot', fresh: 'New bot', archived: (count: number) => count === 1 ? 'One older bot stays on this device, unchanged.' : count + ' older bots stay on this device, unchanged.',
  retired: 'Bots that learned to fly with gravity can’t fly any more.',
  memoryOnly: 'This browser doesn’t allow saves. Your bot will stay in this tab only.',
  unverified: 'This browser can’t check saves on this page, so the game makes none. Bots already saved in this browser haven’t changed. Your bot will stay in this tab only. To keep a bot, open the game at an address that starts with https://. If you opened a file, try another browser.',
  tabOnly: 'You’re playing without saving because your saves couldn’t be opened. They haven’t changed. Reloading the page tries them again, but you’ll lose this bot.', playInTab: 'Play without saving',
  tabOnlyFull: 'You’re playing without saving because storage is full. Bots already saved haven’t changed. Reload the page to get back to them, but you’ll lose this bot.',
  full: 'Storage full. There’s no room left to save a bot. No save was changed. Free some space on your device and try again, or play without saving, with a new bot. You’ll lose that bot if you close or reload this tab.',
  offered: 'Couldn’t open your saves. This browser’s storage may be blocked or full. Nothing was changed. Try again, or play without saving. You’ll lose that bot if you close or reload this tab.',
  checking: 'Checking your saves…', blocked: 'Couldn’t read the bots in this browser. Nothing was changed. Try again before you start.',
  refused: 'Another tab may have changed this bot, or the browser couldn’t read its saves.',
  latest: 'Try again to see what’s saved now.', kept: 'Try again. This tab keeps its unsaved progress.',
  stuck: 'Another tab changed or erased this bot. Reload the page to see what’s saved now. This tab’s unsaved progress will be lost.', reload: 'Reload the page', brain: 'Brain', screens: 'screens unlocked', label: 'Bot name', edit: 'Rename', reuse: 'Reuse the name',
  apply: 'Apply', cancel: 'Cancel', invalid: 'Use 1–24 characters without control characters.',
  total: 'Lifetime generations', first: 'First level', prior: 'Generations inherited', seed: 'Seed', training: 'training',
  resume: 'Resume this level', left: 'Generations left', plan: 'Restores the saved settings and keeps your visible count.',
  legacy: 'Resuming keeps the original single-screen cave. The new route applies to the next level.',
  unlocked: (count: number) => `This bot unlocked ${count}-screen caves. You can choose that length for the next level.`,
  local: 'Saves here after the first generation.', saving: 'Saving…',
  loading: 'Reading local saves…', tab: 'This tab only. Browser saving failed. Earlier saves are unchanged.',
  conflict: 'Another tab changed this bot. Your progress stays in this tab only.',
  quota: 'Storage full. Your progress stays in this tab only. To save it, free some space on your device, then retry the save.',
  list: 'Couldn’t read the saved bot list. You can keep training in this tab.',
  retryList: 'Retry loading bots', retrySave: 'Retry save', unsaved: 'Not saved',
  warning: 'If you close or reload this tab, you’ll lose unsaved changes. On mobile, the browser may close the tab without warning.',
  missed: 'The latest champion wasn’t saved. Any previous save is unchanged.',
  failed: 'Couldn’t load this bot. Try again.', retry: 'Try again',
  incompatible: 'This save is incompatible or damaged. It remains unchanged.',
  help: 'What does my bot keep?',
  info: 'Each bot keeps its own population, including pilots off screen. Their learning carries into the next level. Short-term memory (GRU) resets on every flight.',
  privacy: 'Saves stay in this browser.', wear: 'Copying a workshop look keeps this bot’s name and leaves your profile unchanged.',
})
const statusText = computed(() => {
  const { list, issue, status } = session.memory
  if (slot.value?.status === 'checking') return t.value.checking
  if (slot.value?.status === 'blocked') {
    if (slot.value.incompatible) return t.value.incompatible
    if (stuck.value) return t.value.stuck
    if (bot.value) return t.value.refused + ' ' + (unsaved.value.length ? t.value.kept : t.value.latest)
    if (slot.value.full) return t.value.full
    return offered.value ? t.value.offered : t.value.blocked
  }
  if (session.accountSlot && !issue && status === 'local') return props.lang === 'fr' ? 'Au garage dès la première génération.' : 'Saves to your garage after the first generation.'
  if (session.accountSlot && status === 'tab') {
    if (issue === 'quota') return props.lang === 'fr' ? 'Garage plein (100 Mo).' : 'Garage full (100 MB).'
    if (issue === 'conflict') return props.lang === 'fr' ? 'Ce bot a changé. Consultez le garage dans Profil.' : 'This bot changed. Check the garage in Profile.'
    return props.lang === 'fr' ? 'Envoi impossible. Vérifiez la connexion et votre compte dans Profil.' : 'Upload failed. Check your connection and account in Profile.'
  }
  if (list) return list === 'retrying' ? t.value.loading : t.value.list
  if (slot.value?.memoryOnly && !issue) return t.value[slot.value.tabOnly ? slot.value.full ? 'tabOnlyFull' : 'tabOnly' : slot.value.unverified ? 'unverified' : 'memoryOnly']
  if (issue) return t.value[issue]
  return status === 'saved' ? saveLabel(session, guest.status, props.lang).text : t.value[status]
})

function select(id: string) {
  if (id === session.memory.id) return
  editing.value = false
  void session.chooseBot(id)
}

function retry(kind: 'save' | 'list') {
  // The retry button can disappear as soon as the request starts.
  status.value?.focus()
  if (kind === 'save') void session.retrySave()
  else void session.retryList()
}
function reload() { location.reload() }
async function playInTab() {
  if (!await session.playInTab()) return
  await nextTick()
  emit('tabOnly')
}

async function editName() {
  draft.value = bot.value?.name ?? ''
  editing.value = true
  await nextTick()
  nameBot()
}

async function closeEditor(apply: boolean) {
  if (apply && !botName(value.value)) return
  if (apply) session.renameBot(value.value)
  editing.value = false
  await nextTick()
  rename.value?.focus()
}

async function newBot() {
  editing.value = false
  await session.chooseBot('')
  await nextTick()
  nameBot()
}
// The button goes once the names match, so the focus moves to the field.
async function reuseName() {
  session.draftName = session.formerName
  await nextTick()
  nameBot()
}
// Starting a level or erasing the bot ends an unfinished rename.
watch([() => session.active, () => bot.value?.id], () => { editing.value = false })
</script>

<template>
  <BotChooser v-if="guest.status === 'choose'" :lang />
  <section v-else class="memory" data-testid="bot-memory" :data-slot="guest.status" aria-labelledby="memory-title">
    <h3 v-if="session.accountSlot" id="memory-title">
      <RouterLink :to="{ name: 'profile' }">Garage · {{ session.accountSlot }}</RouterLink> · <bdi>{{ session.name }}</bdi>
      · {{ bot && (bot.training !== 'normal' || !playable(bot.config)) ? (lang === 'fr' ? 'Avancé' : 'Advanced') : 'Normal' }}
    </h3>
    <BotLibrary v-else-if="!slot" :lang @select="select" @create="newBot" />
    <h3 v-else id="memory-title">{{ guest.status === 'empty' ? t.fresh : t.yours }}</h3>
    <RouterLink v-if="session.available" to="/workshop" :data-testid="session.bodyLocked ? 'edit-look' : 'choose-body'" class="body-link">
      <span>{{ modelLabel(session.look.chassis, lang) }}</span>
      <span v-if="session.bodyLocked">{{ lang === 'fr' ? 'Modifier le style' : 'Edit look' }} →</span>
      <span v-else>{{ lang === 'fr' ? 'Choisir le châssis' : 'Choose body' }} →</span>
    </RouterLink>
    <div v-if="slot && bot" class="bot" data-testid="bot-current" :data-id="bot.id">
      <!-- Phones hide the dock's portrait, so this one carries the description there. -->
      <Portrait v-if="guestPortrait" :look="guestPortrait" :label="portraitLabel(guestPortrait, lang)" />
      <span><strong><bdi>{{ bot.name }}</bdi></strong> <code>#{{ bot.id.slice(-6) }}</code>
        <small>{{ screensFor(bot.total) }} {{ t.screens }}<em v-if="unsaved.includes(bot.id)"> · {{ t.unsaved }}</em></small></span>
      <RouterLink :to="{ name: 'bot' }" data-testid="bot-inspect">{{ t.brain }}</RouterLink>
    </div>
    <div v-if="bot && !editing" class="row wear">
      <button ref="rename" data-testid="bot-rename" :disabled="session.active || !session.available" @click="editName">{{ t.edit }}</button>
      <slot />
    </div>

    <template v-if="editing || (slot ? guest.status === 'empty' && !bot : !session.memory.id && session.memory.status !== 'loading')">
      <label class="row">
        <span>{{ t.label }}</span>
        <input ref="input" v-model="value" type="text" dir="auto" data-testid="bot-name" autocomplete="off"
          :aria-invalid="!botName(value)" :aria-describedby="botName(value) ? undefined : invalidId" :disabled="session.active"
          @keydown.enter.prevent="editing && closeEditor(true)" @keydown.esc="undoOnEscape($event, editing, () => closeEditor(false))">
      </label>
      <p v-if="!botName(value)" :id="invalidId" role="alert">{{ t.invalid }}</p>
      <!-- A level keeps the name it started with, so this waits like the field above it. -->
      <button v-if="!editing && !session.active && session.formerName && botName(value) !== session.formerName" type="button" class="reuse" data-testid="bot-reuse-name"
        @click="reuseName">{{ t.reuse }} <bdi>{{ session.formerName }}</bdi></button>
      <div v-if="editing" class="row">
        <button data-testid="bot-apply" :disabled="!botName(value)" @click="closeEditor(true)">{{ t.apply }}</button>
        <button @click="closeEditor(false)">{{ t.cancel }}</button>
      </div>
    </template>

    <div class="row counts">
      <span v-if="session.memory.status !== 'loading' && (bot || guest.status !== 'blocked' && !session.memory.id)" data-testid="bot-total"
        :data-max-screens="session.maxScreens">{{ t.total }} · <b>{{ bot?.total ?? 0 }}</b></span>
      <span ref="status" class="status" tabindex="-1" data-testid="bot-status" :data-state="session.memory.status"
        :role="guest.status === 'blocked' || !slot?.memoryOnly && ['failed', 'tab'].includes(session.memory.status) ? 'alert' : session.active ? undefined : 'status'">
        {{ statusText }}
      </span>
    </div>
    <button v-if="stuck" type="button" class="recover" data-testid="guest-reload" @click="reload">{{ t.reload }}</button>
    <button v-else-if="guest.status === 'blocked' && !slot?.incompatible" type="button" class="recover" data-testid="guest-retry" @click="retry('list')">{{ t.retry }}</button>
    <button v-if="offered" type="button" data-testid="guest-tab-only" @click="playInTab">{{ t.playInTab }}</button>
    <p v-if="unsaved.length && !stuck" role="alert" data-testid="bot-unsaved">{{ t.warning }}</p>
    <button v-if="!slot && session.memory.list" type="button" class="recover" data-testid="bot-retry-list"
      :disabled="session.memory.list === 'retrying'" @click="retry('list')">{{ t.retryList }}</button>
    <button v-if="bot && guest.status !== 'blocked' && canRetrySave(session.memory) && !session.incompatibleSave" type="button"
      class="recover" data-testid="bot-retry-save" :disabled="session.memory.list === 'retrying'"
      @click="retry('save')">{{ t.retrySave }}</button>
    <p v-if="session.checkpointMissed" role="alert">{{ t.missed }}</p>
    <p v-if="unlocked" role="status" data-testid="bot-unlock">{{ t.unlocked(session.maxScreens) }}</p>
    <button v-if="!slot && session.memory.status === 'failed'" @click="session.chooseBot(session.memory.id)">{{ t.retry }}</button>
    <p v-if="bot || session.active" data-testid="bot-origin">
      {{ levelOrigin ? t.prior + ' · ' + levelOrigin : t.first }}
      · {{ t.seed }} {{ session.active ? session.seed : bot?.seed }} ({{ t.training }})
    </p>
    <template v-if="bot && !bot.done && playable(bot.config) && !session.active && !editing && !session.incompatibleSave">
      <button class="recover" data-testid="bot-resume" :disabled="!session.canStart" @click="emit('resume')">{{ t.resume }}</button>
      <p>{{ t.left }} · {{ bot.config.generations - bot.generation }}<br>{{ t.plan }}</p>
    </template>
    <p v-if="legacy && !session.incompatibleSave" data-testid="bot-legacy">{{ t.legacy }}</p>
    <StartOver v-if="slot" place="panel" :lang />
    <details>
      <summary>{{ t.help }}</summary>
      <p>{{ t.info }}</p><p>{{ slot && savesStay(session, guest.status) ? t.privacy + ' ' + t.wear : t.wear }}</p>
    </details>
    <p v-if="slot?.archived && (bot || slot.retired && guest.status === 'empty')" data-testid="bots-archived">{{ t.archived(slot.archived) }}{{ slot.retired ? ' ' + t.retired : '' }}</p>
    <BotChooser v-if="guest.status === 'empty' && !bot && slot?.choices.length" optional :lang class="older" />
    <AccountInvite v-if="slot" place="bots" :lang class="more" />
  </section>
</template>

<style scoped>
.body-link { display: flex; flex-wrap: wrap; gap: .3rem .8rem; align-items: center; justify-content: space-between; min-height: 2.75rem; font-weight: 800; }
.body-link span:first-child { color: white; }
.memory {
  display: grid;
  gap: .45rem;
  grid-template-columns: minmax(0, 1fr);
  margin-bottom: 1rem;
  padding-bottom: .85rem;
  border-bottom: 1px solid var(--line);
  overflow-wrap: anywhere;
  font-size: .82rem;
}
.row { display: flex; align-items: center; gap: .45rem; }
.heading, .counts { justify-content: space-between; flex-wrap: wrap; }
h3 { margin: 0; font: italic 900 1.05rem var(--display); }
input, select, button {
  min-height: 2.4rem;
  padding: .38rem .5rem;
  background: #0a162b;
  border: 1px solid #49637d;
  border-radius: .5rem;
  font-weight: 750;
}
input, select { flex: 1 1 5rem; min-width: 0; font-size: .93rem; }
input[aria-invalid=true] { border-color: var(--amber); }
button { color: var(--cyan); background: #152f48; }
button:enabled:hover { border-color: var(--cyan); }
:disabled { opacity: .7; }
.recover { border-color: var(--cyan); min-height: 2.75rem; }
p, .counts { color: var(--muted); margin: 0; }
b { color: white; font-variant-numeric: tabular-nums; }
.status, summary { color: var(--cyan); }
[role=alert] { color: var(--amber); }
summary { font-weight: 800; padding-block: .2rem; }
details p { margin-top: .5rem; }
.memory { border: 0; margin: 0; padding: 0; gap: .6rem; font-size: .84rem; }
h3 { font-size: 1.15rem; }
.bot { --portrait: 4.6rem; display: flex; align-items: center; gap: .9rem; }
.bot > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.bot strong { color: var(--amber); font: italic 900 1.6rem/1.15 var(--display); }
.bot code { color: var(--muted); font: 600 .82rem var(--body); }
.bot small { display: block; margin-top: .15rem; color: var(--muted); font-size: .84rem; }
.bot em { color: var(--amber); font-style: normal; }
.bot a { display: inline-flex; align-items: center; min-height: 2.5rem; padding: .3rem .9rem; border: 1px solid #49637d; border-radius: .5rem; color: var(--cyan); font-weight: 800; text-decoration: none; }
.bot a:hover { background: #1f4468; color: white; }
.more { margin-top: 1rem; }
.reuse { justify-self: start; }
.older { margin-top: 1.2rem; padding-top: 1.2rem; border-top: 1px solid var(--edge); }
.wear { flex-wrap: wrap; margin-top: .5rem; }
.wear button, .wear :slotted(button) { min-height: 2.5rem; padding: .4rem .9rem; border: 1px solid #49637d; border-radius: .5rem; background: #152f48; color: var(--cyan); font-weight: 750; display: inline-flex; align-items: center; justify-content: center; gap: .4rem; }
</style>
