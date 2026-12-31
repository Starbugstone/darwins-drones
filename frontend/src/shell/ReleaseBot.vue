<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import {
  AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogOverlay, AlertDialogPortal,
  AlertDialogRoot, AlertDialogTitle,
} from 'reka-ui'
import type { BotMeta } from '../bot-store'
import type { Lang } from '../guest'
import { useSession } from '../session'
import { asking, useFreshStart } from './freshStart'
import { lifetimeWords } from './lifetime'

const props = defineProps<{ lang: Lang }>()
const emit = defineEmits<{ released: [] }>()
const session = useSession()
const { broken, current, why } = useFreshStart(() => props.lang)
const target = shallowRef<BotMeta>()
const keep = ref(false)
const busy = ref(false)
const failure = ref<'conflict' | 'failed'>()
const released = ref(false)
let opener: HTMLElement | undefined
// The dialog names one exact save. Any later change to it needs a new look.
const changed = computed(() => {
  const now = current.value, was = target.value
  return !!was && (now?.id !== was.id || now.revision !== was.revision || keep.value !== !!broken.value)
})
const ready = computed(() => !busy.value && !changed.value && !failure.value && session.guestSlot?.canReset)
const problem = computed(() => failure.value ? t.value[failure.value] : busy.value || released.value ? undefined
  : changed.value ? t.value.conflict : why.value)
const cancelButton = ref<InstanceType<typeof AlertDialogCancel>>()
const warning = ref<HTMLElement>()
// The player may have scrolled past it before pressing Erase.
watch(warning, shown => shown?.scrollIntoView({ block: 'nearest' }))
watch(asking, button => {
  if (!button) return
  opener = button
  failure.value = undefined
  released.value = false
  target.value = current.value
  keep.value = !!broken.value
}, { flush: 'sync' })
const open = computed({
  get: () => !!target.value,
  set: (show: boolean) => { if (!show && !busy.value) close() },
})
function close() { target.value = asking.value = undefined }
async function release() {
  const bot = target.value
  if (!bot || !ready.value) return
  busy.value = true
  const done = await session.resetGuestBot(bot.id, bot.revision)
  released.value = done
  busy.value = false
  if (!done) {
    failure.value = session.guestSlot?.resetError ?? 'failed'
    // Erase stays off now, so the focus goes to the one button left.
    await nextTick()
    cancelButton.value?.$el.focus({ preventScroll: true })
    return
  }
  close()
  emit('released')
}
// Once the bot has gone, the page moves on to the new one's name.
function restoreFocus(event: Event) {
  event.preventDefault()
  if (released.value) return
  // Turning a tablet meanwhile builds that button again.
  const button = opener && !opener.isConnected ? document.getElementById(opener.id) : opener
  button?.focus()
  // If the bot changed meanwhile, that button can be gone or off.
  if (!button || document.activeElement !== button) document.getElementById('content')?.focus({ preventScroll: true })
}
const t = computed(() => props.lang === 'fr' ? {
  title: 'Repartir de zéro avec un cerveau vierge ?', about: 'Vous allez effacer',
  lose: 'Vous perdez', loss: 'définitivement tous les pilotes entraînés, les résultats de tous les niveaux et les écrans débloqués.',
  stay: 'Vous gardez', safe: 'votre profil, le style enregistré dans l’atelier, vos réglages d’affichage et les anciens bots de cet appareil.',
  next: 'Le nouveau bot commence avec des cerveaux aléatoires, ainsi que le style et le plan par défaut. Vous choisirez ensuite son nom, et vous pourrez reprendre le même.',
  cancel: 'Annuler', erase: 'Effacer et repartir de zéro', busy: 'Effacement…',
  keepTitle: 'Laisser de côté', keepLoss: 'Cette sauvegarde reste sur cet appareil, inchangée et inactive. Rien n’est effacé.', keepNext: 'Vous pourrez ensuite créer un seul nouveau bot.', keepGo: 'Garder inactive et recommencer', keepBusy: 'Un instant…',
  conflict: 'Ce bot a changé depuis l’ouverture de ce message. Rien n’a été effacé. Fermez, vérifiez-le, puis recommencez.',
  failed: 'Le navigateur n’a pas pu enregistrer ce choix. Fermez ce message et réessayez.',
} : {
  title: 'Start fresh with a blank brain?', about: 'You’re about to erase',
  lose: 'You lose', loss: 'every trained pilot, the results of all levels and the unlocked screens, for good.',
  stay: 'You keep', safe: 'your profile, the look saved in the Workshop, your display settings and any older bots on this device.',
  next: 'The new bot starts with random brains, the default look and the default plan. You choose its name next, and you can use the same one again.',
  cancel: 'Cancel', erase: 'Erase and start fresh', busy: 'Erasing…',
  keepTitle: 'Set aside', keepLoss: 'This save stays on this device, unchanged and inactive. Nothing is erased.', keepNext: 'You can then start one new bot.', keepGo: 'Keep inactive and start over', keepBusy: 'One moment…',
  conflict: 'This bot changed after you opened this message. Nothing was erased. Close it, check the bot, then try again.',
  failed: 'The browser couldn’t store this choice. Close this message and try again.',
})
</script>

<template>
  <AlertDialogRoot v-model:open="open">
    <AlertDialogPortal>
      <AlertDialogOverlay class="release-shade" />
      <AlertDialogContent class="release-dialog" :class="{ keep }" :lang data-testid="release-dialog" @close-auto-focus="restoreFocus">
        <AlertDialogTitle v-if="keep">{{ t.keepTitle }} <bdi>{{ target?.name }}</bdi> <code>#{{ target?.id.slice(-6) }}</code></AlertDialogTitle>
        <AlertDialogTitle v-else>{{ t.title }}</AlertDialogTitle>
        <!-- Above the text, because the buttons can cover its end. -->
        <p v-if="problem" ref="warning" class="problem" role="alert">{{ problem }}</p>
        <AlertDialogDescription as="div">
          <template v-if="keep">
            <p><b>{{ target?.total }} {{ lifetimeWords(target?.total ?? 0, lang) }}.</b> {{ t.keepLoss }}</p>
            <p>{{ t.keepNext }}</p>
          </template>
          <template v-else>
            <p>{{ t.about }} <b><bdi>{{ target?.name }}</bdi></b> <code>#{{ target?.id.slice(-6) }}</code> ({{ target?.total }} {{ lifetimeWords(target?.total ?? 0, lang) }}).</p>
            <p><b>{{ t.lose }}</b> {{ t.loss }}</p>
            <p><b>{{ t.stay }}</b> {{ t.safe }}</p>
            <p>{{ t.next }}</p>
          </template>
        </AlertDialogDescription>
        <div class="choices">
          <AlertDialogCancel ref="cancelButton" :disabled="busy" data-testid="release-cancel">{{ t.cancel }}</AlertDialogCancel>
          <!-- A plain button. AlertDialogAction would close before the store answers. -->
          <button type="button" class="confirm" :disabled="!ready" data-testid="release-confirm" @click="release">
            {{ busy ? keep ? t.keepBusy : t.busy : keep ? t.keepGo : t.erase }}</button>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>
