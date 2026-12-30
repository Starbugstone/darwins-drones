import { latestValidation, results } from '../activity/measurements'
import type { BotMeta } from '../bot-store'
import type { Champion } from '../brain-data'
import type { Comparison } from '../types'

export type Pilot = 'here' | 'first' | 'previous' | 'starting'
export interface Test {
  key: 'tests' | 'validation'
  trials: number
  counts: { who: Pilot, finished: number, trials: number }[]
}

/** Finish counts for this exact champion. An earlier pilot's count on the same caves comes along when there is one. */
export function championTests(bot: Readonly<BotMeta>, champion: Champion, comparison?: Comparison): Test[] {
  const found: Test[] = []
  const latest = comparison && results(comparison.latestStats)
  const early = comparison && results(comparison.earlyStats)
  if (latest && early) {
    const counts: Test['counts'] = [{ who: 'here', ...latest }]
    // On a fresh level's first generation both sides of the comparison are the same pilot.
    if (champion.continued) counts.push({ who: 'previous', ...early })
    else if (champion.generation > 1) counts.push({ who: 'first', ...early })
    found.push({ key: 'tests', trials: latest.trials, counts })
  }
  const batch = latestValidation(bot.history)
  if (batch?.generation === champion.generation) found.push({
    key: 'validation', trials: batch.latest.trials,
    counts: [{ who: 'here', ...batch.latest }, { who: 'first', ...batch.early }, { who: 'starting', ...batch.initial }],
  })
  return found
}
