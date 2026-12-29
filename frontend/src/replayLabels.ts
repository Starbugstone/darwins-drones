import type { Lang } from './types'

// Keep the stage legend and both result cards tied to the recorded generation.
export function replayLabels(lang: Lang, generation: number, inherited = false, earlierReplay = false) {
  const fr = lang === 'fr'
  const previous = fr ? 'Champion précédent' : 'Previous champion'
  const first = fr ? 'Premier champion · Gén. 1' : 'First champion · Gen 1'
  const recorded = fr ? 'Dernier vol enregistré' : 'Last recorded champion'
  const latest = fr ? 'Dernier champion' : 'Latest champion'
  return {
    early: inherited ? previous : first,
    latest: (earlierReplay ? recorded : latest) + (fr ? ' · Gén. ' : ' · Gen ') + generation,
  }
}
