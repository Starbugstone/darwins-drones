import type { Comparison, Run, Sample, Stats } from '../types'
import type { Champion } from './champion'
import { validComparison, validFlown } from './comparison'
import { dimensions } from './shape'

/** A saved champion flown again on its own caves. It follows from the save alone, so it survives a reload. */
export interface Replay {
  generation: number
  /** The champion as `latest`, beside the winner it is compared with. */
  comparison: Comparison
  /** The 31 inputs at each decision of `comparison.latest`, 30 per second. */
  inputs: number[][]
  /** The bot's very first champion in the same caves, when a later level still has her. */
  firstChampion?: { run: Run, stats: Stats }
  /** Pilots of generation 1. A later level no longer has them. */
  first?: Sample
  /** Pilots of this generation: the champion first, then from the best training score to the lowest. */
  current: Sample
}

function group(sample: Sample | undefined, generation: number) {
  return sample?.generation === generation && [sample.length, sample.height, sample.finish].every(Number.isFinite) &&
    Array.isArray(sample.roof) && Array.isArray(sample.floor) && !!sample.tracks?.length &&
    sample.tracks.every(track => track.length > 0 && track.every(pose => pose.every(Number.isFinite)))
}

export function parseReplay(json: string, champion: Champion): Replay | undefined {
  const data: Replay = JSON.parse(json)
  if (data?.generation !== champion.generation || !validComparison(data.comparison) || !group(data.current, data.generation)) return
  if (champion.continued ? data.first !== undefined : !group(data.first, 1)) return
  const { firstChampion } = data
  if (champion.first ? !firstChampion || !validFlown(firstChampion.run, firstChampion.stats) : firstChampion !== undefined) return
  const inputs = Array.isArray(data.inputs) && data.inputs.length > 0 && data.inputs.every(values =>
    values.length === dimensions[0] && values.every(value => Math.abs(value) <= 1))
  return inputs ? data : undefined
}
