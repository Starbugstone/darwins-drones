import type { Lang } from '../types'
import type { SpeakerStatus } from './speaker'

const words = {
  en: {
    sound: 'Sound', enable: 'Enable sound', mute: 'Mute sound',
    waiting: 'Sound is on. It starts when you click, tap or press a key.',
    interrupted: 'Sound interrupted. It comes back when you click, tap or press a key.',
    unavailable: 'Sound unavailable. Select Sound to try again.',
  },
  fr: {
    sound: 'Son', enable: 'Activer le son', mute: 'Couper le son',
    waiting: 'Le son est activé. Il démarre dès que vous cliquez, touchez l’écran ou appuyez sur une touche.',
    interrupted: 'Son interrompu. Il revient dès que vous cliquez, touchez l’écran ou appuyez sur une touche.',
    unavailable: 'Son indisponible. Sélectionnez Son pour réessayer.',
  },
}

/** The sound buttons in flight and in the Workshop are the same switch, so they say the same. */
export function soundWords(lang: Lang, status: SpeakerStatus) {
  const t = words[lang]
  return {
    sound: t.sound,
    title: status === 'on' ? t.mute : status === 'waiting' ? t.waiting : t.enable,
    message: status === 'interrupted' || status === 'unavailable' ? t[status] : '',
  }
}
