import type { Lang } from '../guest'
import { verified, type Saves, type Slot } from './unsaved'

const words = {
  en: { local: 'Not saved yet', saving: 'Saving…', saved: 'Saved here', check: 'Check save', tab: 'This tab only', loading: 'Reading…', failed: 'Couldn’t load' },
  fr: { local: 'Pas encore sauvegardé', saving: 'Sauvegarde…', saved: 'Enregistré ici', check: 'Sauvegarde à vérifier', tab: 'Cet onglet uniquement', loading: 'Lecture…', failed: 'Lecture impossible' },
}

/** The short save status beside the bot's name. An earlier write doesn't count as saved once a later check fails. */
export function saveLabel(session: Saves, slot: Slot, lang: Lang) {
  const { status } = session.memory
  const shown = status === 'saved' && !verified(session, slot) ? 'check' : status
  return { text: words[lang][shown], alert: ['tab', 'failed', 'check'].includes(shown) }
}
