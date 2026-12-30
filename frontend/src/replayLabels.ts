import type { Lang } from './types'

// Keep the stage legend and both result cards tied to the recorded generation.
export function replayLabels(lang: Lang, generation: number, inherited = false, earlierReplay = false, pinned = false) {
  const fr = lang === 'fr'
  const previous = fr ? 'Champion précédent' : 'Previous champion'
  const first = fr ? 'Premier champion · Gén. 1' : 'First champion · Gen 1'
  const recorded = fr ? 'Dernier vol enregistré' : 'Last recorded champion'
  const selected = fr ? 'Champion enregistré' : 'Recorded champion'
  const latest = fr ? 'Dernier champion' : 'Latest champion'
  return {
    early: inherited ? previous : first,
    latest: (pinned ? selected : earlierReplay ? recorded : latest) + (fr ? ' · Gén. ' : ' · Gen ') + generation,
  }
}

/** Beside an earlier champion's result, when her own flight is longer than the replay. */
export const stillFlying: Record<Lang, string> = {
  en: 'still flying when the replay ends', fr: 'vole encore quand la rediffusion s’arrête',
}
