import type { Lang, Sample } from '../types'

// Describe only the tracks currently on screen. Training and the comparison
// replay can both be several generations ahead of this recording.
export function groupOrigins(sample: Sample, lang: Lang) {
  const { pilots, tracks, generation } = sample
  const fr = lang === 'fr'
  const round = fr ? `Gén. ${generation}` : `Gen ${generation}`
  const count = tracks.length
  if (!count) return
  // Single-room recordings take the first slots in evaluation order and
  // carry no origin metadata.
  if (!pilots && !('level' in sample) && sample.screenWidth === undefined && sample.checkpoints === undefined && sample.timeLimitMs === undefined) {
    const first = fr
      ? count === 1 ? 'Premier pilote évalué' : `${count} premiers pilotes évalués`
      : count === 1 ? 'First pilot evaluated' : `First ${count} pilots evaluated`
    return `${round} · ${first}`
  }
  if (!pilots || pilots.length !== count) return
  const counts = { unchanged: 0, mutated: 0, fresh: 0 }
  for (const pilot of pilots) counts[pilot.origin]++

  const { unchanged, mutated, fresh } = counts
  const parts = [round]
  if (unchanged) parts.push(fr ? `${unchanged} inchangé${unchanged > 1 ? 's' : ''}` : `${unchanged} unchanged`)
  if (mutated) parts.push(fr ? `${mutated} muté${mutated > 1 ? 's' : ''}` : `${mutated} mutated`)
  if (fresh) parts.push(fr ? `${fresh} nouveau${fresh > 1 ? 'x' : ''}` : `${fresh} fresh`)
  const first = pilots[0]
  if (generation === 1 && first.slot === 0) {
    if (first.origin === 'fresh') parts.push(fr ? 'Inclut le tout premier pilote de ce bot' : 'Includes this bot’s first-ever pilot')
    if (first.origin === 'unchanged') parts.push(fr ? 'Premier pilote hérité du niveau précédent' : 'First pilot inherited from the previous level')
  }
  return parts.join(' · ')
}

// One short line beside the recording. The button for a newer group takes its place.
export function groupNote(lang: Lang, shown: number, visible: number, active: boolean, earlier: boolean) {
  const fr = lang === 'fr'
  const next = fr ? 'Demandé pour le prochain groupe' : 'Requested for next group'
  const later = fr ? 'Au prochain essai' : 'Next run'
  if (shown < visible) return (active ? next : later) + ' · ' + visible
  if (earlier) return fr ? 'Vol d’une génération précédente' : 'Flight from an earlier generation'
}
