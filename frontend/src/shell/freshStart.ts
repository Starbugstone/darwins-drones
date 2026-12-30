import { computed, ref, shallowRef } from 'vue'
import type { BotMeta } from '../bot-store'
import type { Lang } from '../guest'
import { canRetrySave, needsReload } from '../bot-ui/memory'
import { useSession } from '../session'
import { useGuestView } from './guestView'

/** The button that asked to start over. One dialog in App.vue answers them all, so every page has the same question and rules. */
export const asking = shallowRef<HTMLElement>()
/** Set when a bot has gone, until Training has put the player on the new one's name. */
export const naming = ref(false)

const reasons = {
  en: {
    wait: 'Not available right now. Stop training and wait for the save to finish.',
    check: 'The game couldn’t check this bot’s save. Waiting won’t help. Choose Try again first.',
    stuck: 'Another tab changed or erased this bot. Waiting won’t help. Reload the page first. This tab’s unsaved progress will be lost.',
    full: 'Storage is full and this bot’s latest progress isn’t saved. Free some space on this device, then choose Retry save. You can erase the bot after that. Or reload the page: you’ll lose this tab’s unsaved progress, but you can then erase this bot’s last save, if it has one.',
    unsaved: 'This bot’s latest progress isn’t saved. Choose Retry save. You can erase the bot after that.',
  },
  fr: {
    wait: 'Indisponible pour le moment. Arrêtez l’entraînement et attendez la fin de la sauvegarde.',
    check: 'Le jeu n’a pas pu vérifier la sauvegarde de ce bot. Attendre ne suffira pas. Choisissez d’abord « Réessayer ».',
    stuck: 'Un autre onglet a modifié ou effacé ce bot. Attendre ne suffira pas. Rechargez d’abord la page. La progression non enregistrée de cet onglet sera perdue.',
    full: 'Le stockage est saturé et les derniers progrès de ce bot ne sont pas sauvegardés. Libérez de l’espace sur cet appareil, puis choisissez « Réessayer la sauvegarde ». Vous pourrez ensuite effacer ce bot. Vous pouvez aussi recharger la page : vous perdrez la progression non enregistrée de cet onglet, mais vous pourrez ensuite effacer la dernière sauvegarde de ce bot, s’il en a une.',
    unsaved: 'Les derniers progrès de ce bot ne sont pas sauvegardés. Choisissez « Réessayer la sauvegarde ». Vous pourrez ensuite effacer ce bot.',
  },
}

/** Which bot starting over concerns, and why it can't be erased now. */
export function useFreshStart(lang: () => Lang) {
  const session = useSession()
  const guest = useGuestView()
  // A save this version can't run is set aside, never erased.
  const broken = computed(() => session.guestSlot?.incompatible)
  const current = computed<BotMeta | undefined>(() => broken.value ?? session.memory.selected)
  // Waiting helps only while a level or a save is running. After a failed check or a failed save,
  // the player has to act first.
  const held = computed(() => {
    const { memory } = session
    if (session.guestSlot?.canReset) return
    if (needsReload(memory)) return 'stuck'
    if (guest.status === 'blocked') return broken.value ? 'wait' : 'check'
    if (canRetrySave(memory)) return memory.issue === 'quota' ? 'full' : 'unsaved'
    return 'wait'
  })
  const why = computed(() => held.value && reasons[lang()][held.value])
  return { broken, current, why }
}
