import type { Lang } from '../guest'
import { verified, type Saves, type Slot } from './unsaved'

const words = {
  en: { local: 'Not saved yet', saving: 'Saving…', saved: 'Saved here', check: 'Check save', tab: 'This tab only', loading: 'Reading…', failed: 'Couldn’t load' },
  fr: { local: 'Pas encore sauvegardé', saving: 'Sauvegarde…', saved: 'Enregistré ici', check: 'Sauvegarde à vérifier', tab: 'Cet onglet uniquement', loading: 'Lecture…', failed: 'Lecture impossible' },
}

/** The short save status beside the bot's name. An earlier write doesn't count as saved once a later check fails. */
export function saveLabel(session: Saves & { accountSlot?: number }, slot: Slot, lang: Lang) {
  const { status } = session.memory
  const shown = status === 'saved' && !verified(session, slot) ? 'check' : status
  if (session.accountSlot && shown === 'saved') return { text: lang === 'fr' ? 'Au garage' : 'Saved in garage', alert: false }
  return { text: words[lang][shown], alert: ['tab', 'failed', 'check'].includes(shown) }
}
