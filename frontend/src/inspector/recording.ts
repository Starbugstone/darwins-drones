import type { Frame, Run } from '../types'
import { inputAt, lookCount, lookRange, sizes } from './layout'

export interface Moment {
  t: number
  hp: number
  memory: number[]
  /** Pip's last answer for each axis, still zero before the first decision. She reads them again. */
  choices: readonly number[]
  /** The power each jet gives now, as its puff shows it. */
  jets: readonly number[]
  /** The 29 inputs at this instant. The ones the sample doesn't hold are undefined. */
  inputs: (number | undefined)[]
  /** Geometric ray lengths before the cavern closing-speed adjustment. */
  distances?: (number | undefined)[]
}

const within = (value: unknown, low: number, high: number) =>
  typeof value === 'number' && value >= low && value <= high
const valid = (values: readonly number[] | undefined, width: number, min: number): values is readonly number[] =>
  values?.length === width && values.every(value => within(value, min, 1))

/**
 * Ray endpoints always describe the physical wall. Caverns can also record the adjusted readings.
 * Speed and the next marker aren't stored. Working them out from other samples would
 * be a guess, so they stay undefined.
 */
function readInputs({ x, y, hp, rays }: Frame, choices: readonly number[]) {
  const inputs = new Array<number | undefined>(sizes.input).fill(undefined)
  if (rays?.length === lookCount) {
    rays.forEach(([endX, endY], index) => {
      const share = Math.hypot(endX! - x, endY! - y) / lookRange(index)!
      // Float32 rounding can put a clear line a hair past its reach. Anything longer isn't a look line.
      if (share <= 1.001) inputs[index] = Math.min(1, share)
    })
  }
  choices.forEach((choice, index) => { inputs[inputAt.jets + index] = choice })
  inputs[inputAt.health] = hp / 100
  return inputs
}

/**
 * The samples that hold every memory value, answer and jet. The reader already ties the
 * flight to this champion, so nothing here is recomputed from the weights.
 */
export function readFlight(run?: Run) {
  const frames = run?.tape.frames ?? []
  const moments: Moment[] = []
  for (const frame of frames) {
    const { t, hp, memory, choices, jets } = frame
    if (t >= 0 && within(hp, 0, 100) && memory?.length === sizes.memory && memory.every(value => within(value, -1, 1)) &&
        valid(choices, sizes.output, -1) && valid(jets, 4, 0)) {
      const inputs = readInputs(frame, choices)
      const moment: Moment = { t, hp, memory, choices, jets, inputs }
      if (Array.isArray(frame.clearance) && frame.clearance.length === lookCount && frame.clearance.every(n => within(n, 0, 1))) {
        moment.distances = inputs.slice(0, lookCount)
        inputs.splice(0, lookCount, ...frame.clearance)
      }
      moments.push(moment)
    }
  }
  if (moments.length < 2) return
  return {
    moments, end: moments.at(-1)!.t, missing: frames.length - moments.length,
    /** Samples with all 22 look lines. */
    sensed: moments.filter(({ inputs }) => inputs.slice(0, lookCount).every(value => value !== undefined)).length,
  }
}

/** The shortest recorded line in a range of inputs. */
export function closest(inputs: Moment['inputs'], start: number, end: number) {
  let found: { index: number, share: number, clear: boolean } | undefined
  for (let index = start; index < end; index++) {
    const share = inputs[index]
    // Rounding leaves a fully clear line just short of 1.
    if (share !== undefined && (!found || share < found.share)) found = { index, share, clear: share > 0.9999 }
  }
  return found
}

/** When the sample before or after this time was taken. Between two samples, back means the one on screen. */
export function neighbour(moments: readonly Moment[], time: number, by: 1 | -1) {
  const found = by > 0 ? moments.find(({ t }) => t > time) : moments.filter(({ t }) => t < time).at(-1)
  return (found ?? (by > 0 ? moments.at(-1) : moments[0]))!.t
}
