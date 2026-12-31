import { computed } from 'vue'
import { useSession } from '../session'
import type { Lang } from '../types'
import { canRetrySave } from './memory'

const words = {
  en: {
    // The bot's name comes first in these four.
    onward: '’s pilots keep what they’ve learned. Next level continues from them with your current settings.',
    resuming: '’s pilots keep what they’ve learned. Resuming continues this level from the last complete generation.',
    onwardMissed: '’s latest generation is lost. Next level continues from the last one that was kept, with your current settings.',
    resumingMissed: '’s latest generation is lost. Resuming continues this level from the last one that was kept.',
    overwrite: 'The first saved generation replaces the current pilots for good.',
    lost: 'Once a new level saves, you can’t get the current pilots back.',
    retrySave: 'The first generation replaces this tab’s population. The game may retry saving automatically. The first successful save of the new level replaces this bot’s stored population, if any. History keeps saved results only.',
    tab: 'The first generation replaces the population in this tab only. Any existing save stays unchanged. History can’t restore unsaved progress.',
    recover: 'To continue this level, choose Resume this level.',
    interrupted: 'A new level replaces this save after one generation. You can also resume this level.',
  },
  fr: {
    onward: ' garde ses acquis : le niveau suivant part de ses pilotes entraînés, avec vos réglages actuels.',
    resuming: ' garde ses acquis. La reprise continue ce niveau après la dernière génération terminée.',
    onwardMissed: ' a perdu sa dernière génération. Le niveau suivant part de la dernière qui a été gardée, avec vos réglages actuels.',
    resumingMissed: ' a perdu sa dernière génération. La reprise continue ce niveau après la dernière qui a été gardée.',
    overwrite: 'La première génération sauvegardée remplace définitivement les pilotes actuels.',
    lost: 'Dès la première sauvegarde du nouveau niveau, les pilotes actuels seront perdus.',
    retrySave: 'La première génération remplace la population de cet onglet. Le jeu peut réessayer la sauvegarde automatiquement. La première sauvegarde du nouveau niveau remplace la population enregistrée de ce bot, s’il en a une. L’historique ne garde que les résultats enregistrés.',
    tab: 'La première génération remplace la population dans cet onglet uniquement. La sauvegarde reste intacte. L’historique ne permet pas de retrouver la progression non enregistrée.',
    recover: 'Pour continuer ce niveau, choisissez « Reprendre ce niveau ».',
    interrupted: 'Un nouveau niveau remplacera la sauvegarde après une génération. Vous pouvez aussi reprendre ce niveau.',
  },
}

/** What the next level builds on and what it replaces. Undefined while a level runs and for a bot without one. */
export function useNextLevel(lang: () => Lang) {
  const session = useSession()
  return computed(() => {
    const t = words[lang()], memory = session.memory, saved = memory.selected
    if (!saved || session.active || session.incompatibleSave) return
    const recovery = saved.done ? '' : t.recover
    // What the next flights build on. It never promises better ones: caves and rewards can change.
    const missed = session.checkpointMissed
    const from = saved.done ? missed ? t.onwardMissed : t.onward : missed ? t.resumingMissed : t.resuming
    const level = { from, missed, recovery, settled: false }
    // An outstanding retry still has the unsaved copy until the write commits.
    if (canRetrySave(memory) || (memory.status === 'saving' && memory.unsaved?.includes(saved.id))) return { ...level, warning: t.retrySave }
    if (memory.status === 'tab') return { ...level, warning: t.tab }
    // The loss comes first, so a small screen never cuts it off.
    if (!saved.done && session.phase !== 'failed') return { ...level, warning: t.interrupted, recovery: t.lost }
    // Settled: the level is finished and kept, so replacing it is simply how Next level works.
    return { ...level, warning: t.overwrite, settled: saved.done && !missed && session.phase !== 'failed' }
  })
}
