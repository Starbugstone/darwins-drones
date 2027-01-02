import type { BotMeta } from '../bot-store'
import { routeLength } from '../setup/course'
import { blocks, dimensions, layout, parameterCount, type Block } from './shape'

export type Champion = Readonly<{
  seed: number
  generation: number
  generations: number
  continued: boolean
  population: number
  rank: 1
  generator: 3 | 4 | 5
  routeSeed: number | null
  /** Generator 5 counts rooms. */
  screens: number
  layout: typeof layout
  inputOrder: 4
  dimensions: typeof dimensions
  parameters: number
  sigma: number
  blocks: readonly Block[]
  weights: readonly number[]
  reference?: Readonly<{ kind: 'first' | 'previous', weights: readonly number[], sigma: number }>
  /** The bot's very first champion. Only a later level has her, and not if the browser ran out of room. */
  first?: Readonly<{ weights: readonly number[], sigma: number }>
}>

function integer(n: number, min: number, max: number) {
  return Number.isInteger(n) && n >= min && n <= max
}

function float32(n: number) {
  return Number.isFinite(n) && Math.fround(n) === n
}

function validPilot({ sigma, weights }: Pick<Champion, 'weights' | 'sigma'>) {
  return float32(sigma) && sigma >= Math.fround(.02) && sigma <= Math.fround(.3) &&
    Array.isArray(weights) && weights.length === parameterCount &&
    weights.every(n => float32(n) && Math.abs(n) <= Math.fround(1e18))
}

function matchesLayout(data: Champion) {
  return data.layout === layout && data.inputOrder === 4 && data.parameters === parameterCount &&
    Array.isArray(data.dimensions) && data.dimensions.length === dimensions.length &&
    dimensions.every((n, i) => data.dimensions[i] === n) &&
    Array.isArray(data.blocks) && data.blocks.length === blocks.length &&
    blocks.every(({ name, rows, cols, w, u, b }, i) => {
      const block = data.blocks[i]
      return block?.name === name && block.rows === rows && block.cols === cols &&
        block.w === w && block.u === u && block.b === b
    })
}

function matchesBot(data: Champion, { seed, generation, total, config, done }: BotMeta) {
  const { population, generations, route } = config
  return integer(seed, 0, 0xffff_ffff) && data.seed === seed &&
    integer(population, 16, 1024) && data.population === population &&
    integer(generations, 1, 100) && data.generations === generations &&
    integer(generation, 1, generations) && data.generation === generation &&
    done === (generation === generations) && Number.isSafeInteger(total) && total >= generation &&
    data.continued === (total > generation) && data.rank === 1 &&
    (route === undefined
      ? data.generator === 3 && data.routeSeed === null && data.screens === 1
      : (route?.version === 4 || route?.version === 5) && data.generator === route.version &&
        integer(route.seed, 1, 0xffff_ffff) && data.routeSeed === route.seed &&
        integer(routeLength(route), 2, 6) && data.screens === routeLength(route))
}

// Rust checks the PIPS bytes. Independently check the worker contract and
// the selected bot's metadata before making any values available to the UI.
export function parseChampion(json: string, bot: BotMeta): Champion | undefined {
  const data: Champion = JSON.parse(json)
  if (!data || !matchesLayout(data) || !matchesBot(data, bot) || !validPilot(data)) return
  const expected = data.continued ? 'previous' : data.generation > 1 ? 'first' : undefined
  if (expected) {
    if (data.reference?.kind !== expected || !validPilot(data.reference)) return
    Object.freeze(data.reference.weights)
    Object.freeze(data.reference)
  } else if (data.reference !== undefined) return
  if (data.first !== undefined) {
    if (!data.continued || !data.first || !validPilot(data.first)) return
    Object.freeze(data.first.weights)
    Object.freeze(data.first)
  }
  Object.freeze(data.weights)
  Object.freeze(data.dimensions)
  data.blocks.forEach(Object.freeze)
  Object.freeze(data.blocks)
  return Object.freeze(data)
}
