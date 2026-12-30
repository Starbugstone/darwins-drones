<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import {
  AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogOverlay, AlertDialogPortal,
  AlertDialogRoot, AlertDialogTitle, AlertDialogTrigger,
} from 'reka-ui'
import type { BotMeta } from '../bot-store'
import type { Lang } from '../guest'
import { useSession } from '../session'
import { canRetrySave, needsReload } from '../bot-ui/memory'
import { useGuestView } from './guestView'
import { lifetimeWords } from './lifetime'

const props = defineProps<{ lang: Lang }>()
const emit = defineEmits<{ released: [] }>()
const session = useSession()
const guest = useGuestView()
// A save this version can't run is set aside, never erased.
const broken = computed(() => session.guestSlot?.incompatible)
const current = computed<BotMeta | undefined>(() => broken.value ?? session.memory.selected)
const target = shallowRef<BotMeta>()
const keep = ref(false)
const busy = ref(false)
const failure = ref<'conflict' | 'failed'>()
const released = ref(false)
// The dialog names one exact save. Any later change to it needs a new look.
const changed = computed(() => {
  const now = current.value, was = target.value
  return !!was && (now?.id !== was.id || now.revision !== was.revision || keep.value !== !!broken.value)
})
const ready = computed(() => !busy.value && !changed.value && !failure.value && session.guestSlot?.canReset)
// Waiting helps only while a level or a save is running. After a failed check or a failed save,
// the player has to act first.
const held = computed(() => {
  const { memory } = session
  if (needsReload(memory)) return 'stuck'
  if (guest.status === 'blocked') return broken.value ? 'wait' : 'check'
  if (canRetrySave(memory)) return memory.issue === 'quota' ? 'full' : 'unsaved'
  return 'wait'
})
const problem = computed(() => failure.value ?? (busy.value || released.value ? undefined
  : changed.value ? 'conflict' : session.guestSlot?.canReset ? undefined : held.value))
const open = computed({
  get: () => !!target.value,
  set: (show: boolean) => {
    if (busy.value) return
    failure.value = undefined
    released.value = false
    target.value = show ? current.value : undefined
    if (show) keep.value = !!broken.value
  },
})
async function release() {
  const bot = target.value
  if (!bot || !ready.value) return
  busy.value = true
  const done = await session.resetGuestBot(bot.id, bot.revision)
  released.value = done
  busy.value = false
  if (!done) { failure.value = session.guestSlot?.resetError ?? 'failed'; return }
  target.value = undefined
  emit('released')
}
// The trigger disappears with the bot, so the panel places the focus instead.
function restoreFocus(event: Event) { if (released.value) event.preventDefault() }
const t = computed(() => props.lang === 'fr' ? {
  summary: 'Repartir avec un nouveau bot', intro: 'Sans compte, vous avez un seul bot. Pour en créer un autre, il faut d’abord effacer celui-ci.', open: 'Effacer ce bot…',
  title: 'Effacer',
  loss: 'Vous perdrez définitivement sa population entraînée, son historique et ses niveaux. Cette action est irréversible.',
  safe: 'Votre profil, le style de l’atelier et vos anciens bots gardés sur cet appareil ne changent pas.',
  cancel: 'Annuler', erase: 'Effacer définitivement', busy: 'Effacement…',
  keepWhy: 'Cette version du jeu ne peut pas utiliser cette sauvegarde. Vous pouvez la laisser de côté et créer un nouveau bot.', keepOpen: 'Garder inactive et recommencer…',
  keepTitle: 'Laisser de côté', keepLoss: 'Cette sauvegarde reste sur cet appareil, inchangée et inactive. Rien n’est effacé.', keepNext: 'Vous pourrez ensuite créer un seul nouveau bot.', keepGo: 'Garder inactive et recommencer', keepBusy: 'Un instant…',
  conflict: 'Ce bot a changé depuis l’ouverture de ce message. Rien n’a été effacé. Fermez, vérifiez-le, puis recommencez.',
  failed: 'Le navigateur n’a pas pu enregistrer ce choix. Fermez ce message et réessayez.',
  wait: 'Indisponible pour le moment. Arrêtez l’entraînement et attendez la fin de la sauvegarde.',
  check: 'Le jeu n’a pas pu vérifier la sauvegarde de ce bot. Attendre ne suffira pas. Choisissez d’abord « Réessayer ».',
  stuck: 'Un autre onglet a modifié ou effacé ce bot. Attendre ne suffira pas. Rechargez d’abord la page. La progression non enregistrée de cet onglet sera perdue.',
  full: 'Le stockage est saturé et les derniers progrès de ce bot ne sont pas sauvegardés. Libérez de l’espace sur cet appareil, puis choisissez « Réessayer la sauvegarde ». Vous pourrez ensuite effacer ce bot. Vous pouvez aussi recharger la page : vous perdrez la progression non enregistrée de cet onglet, mais vous pourrez ensuite effacer la dernière sauvegarde de ce bot, s’il en a une.',
  unsaved: 'Les derniers progrès de ce bot ne sont pas sauvegardés. Choisissez « Réessayer la sauvegarde ». Vous pourrez ensuite effacer ce bot.',
} : {
  summary: 'Start over with a new bot', intro: 'Without an account you have one bot. To start another, you first have to erase this one.', open: 'Erase this bot…',
  title: 'Erase',
  loss: 'You’ll permanently lose its trained population, history and levels. This can’t be undone.',
  safe: 'Your profile, workshop look and older bots kept on this device stay as they are.',
  cancel: 'Cancel', erase: 'Erase permanently', busy: 'Erasing…',
  keepWhy: 'This version of the game can’t use this save. You can set it aside and start a new bot.', keepOpen: 'Keep inactive and start over…',
  keepTitle: 'Set aside', keepLoss: 'This save stays on this device, unchanged and inactive. Nothing is erased.', keepNext: 'You can then start one new bot.', keepGo: 'Keep inactive and start over', keepBusy: 'One moment…',
  conflict: 'This bot changed after you opened this message. Nothing was erased. Close it, check the bot, then try again.',
  failed: 'The browser couldn’t store this choice. Close this message and try again.',
  wait: 'Not available right now. Stop training and wait for the save to finish.',
  check: 'The game couldn’t check this bot’s save. Waiting won’t help. Choose Try again first.',
  stuck: 'Another tab changed or erased this bot. Waiting won’t help. Reload the page first. This tab’s unsaved progress will be lost.',
  full: 'Storage is full and this bot’s latest progress isn’t saved. Free some space on this device, then choose Retry save. You can erase the bot after that. Or reload the page: you’ll lose this tab’s unsaved progress, but you can then erase this bot’s last save, if it has one.',
  unsaved: 'This bot’s latest progress isn’t saved. Choose Retry save. You can erase the bot after that.',
})
</script>

<template>
  <component :is="broken || (open && keep) ? 'div' : 'details'" v-if="current || open" class="over" data-testid="bot-start-over" :data-kind="broken ? 'keep' : 'erase'">
    <summary v-if="!broken && !(open && keep)">{{ t.summary }}</summary>
    <p v-if="broken"><b><bdi>{{ broken.name }}</bdi> #{{ broken.id.slice(-6) }}</b> · {{ t.keepWhy }}</p>
    <p v-else>{{ t.intro }}</p>
    <AlertDialogRoot v-model:open="open">
      <AlertDialogTrigger class="open" :class="{ keep: broken }" :disabled="!session.guestSlot?.canReset" data-testid="bot-release">{{ broken ? t.keepOpen : t.open }}</AlertDialogTrigger>
      <p v-if="!session.guestSlot?.canReset && !open">{{ t[held] }}</p>
      <AlertDialogPortal>
        <AlertDialogOverlay class="release-shade" />
        <AlertDialogContent class="release-dialog" :class="{ keep }" :lang data-testid="release-dialog" @close-auto-focus="restoreFocus">
          <AlertDialogTitle>{{ keep ? t.keepTitle : t.title }} <bdi>{{ target?.name }}</bdi> <code>#{{ target?.id.slice(-6) }}</code></AlertDialogTitle>
          <AlertDialogDescription as="div">
            <p><b>{{ target?.total }} {{ lifetimeWords(target?.total ?? 0, lang) }}.</b> {{ keep ? t.keepLoss : t.loss }}</p>
            <p>{{ keep ? t.keepNext : t.safe }}</p>
          </AlertDialogDescription>
          <p v-if="problem" class="problem" role="alert">{{ t[problem] }}</p>
          <div class="choices">
            <AlertDialogCancel :disabled="busy" data-testid="release-cancel">{{ t.cancel }}</AlertDialogCancel>
            <!-- A plain button. AlertDialogAction would close before the store answers. -->
            <button type="button" class="confirm" :disabled="!ready" data-testid="release-confirm" @click="release">
              {{ busy ? keep ? t.keepBusy : t.busy : keep ? t.keepGo : t.erase }}</button>
          </div>
        </AlertDialogContent>
      </AlertDialogPortal>
    </AlertDialogRoot>
  </component>
</template>

<style scoped>
summary { padding-block: .4rem; color: var(--muted); font-weight: 800; }
p { margin: .3rem 0 .7rem; color: var(--muted); }
.open { min-height: 2.75rem; padding: .4rem 1rem; border: 1px solid var(--rose); border-radius: .5rem; background: none; color: var(--rose); font-weight: 800; }
.open:enabled:hover { background: #3a1f33; }
.open.keep { border-color: var(--cyan); color: var(--cyan); }
.open.keep:enabled:hover { background: #1f4468; }
b { color: white; }
.open:disabled { opacity: .6; }
</style>
