import type { BotMeta } from '../bot-store'

// Layout 2. Offsets count scalar parameters, including the biases.
const blocks = [
  { name: 'encoder',   rows: 24, cols: 31, w: 0,    u: null, b: 744 },
  { name: 'update',    rows: 16, cols: 24, w: 768,  u: 1152, b: 1408 },
  { name: 'reset',     rows: 16, cols: 24, w: 1424, u: 1808, b: 2064 },
  { name: 'candidate', rows: 16, cols: 24, w: 2080, u: 2464, b: 2720 },
  { name: 'decoder',   rows: 12, cols: 16, w: 2736, u: null, b: 2928 },
  { name: 'output',    rows: 4,  cols: 12, w: 2940, u: null, b: 2988 },
] as const
const dimensions = [31, 24, 16, 12, 4] as const

export type Block = Readonly<{
  name: typeof blocks[number]['name']
  rows: number
  cols: number
  w: number
  u: number | null
  b: number
}>

export type Champion = Readonly<{
  seed: number
  generation: number
  generations: number
  continued: boolean
  population: number
  rank: 1
  generator: 3 | 4
  routeSeed: number | null
  screens: number
  layout: 2
  inputOrder: 2
  dimensions: typeof dimensions
  parameters: 2992
  sigma: number
  blocks: readonly Block[]
  weights: readonly number[]
  reference?: Readonly<{ kind: 'first' | 'previous', weights: readonly number[], sigma: number }>
}>

function integer(n: number, min: number, max: number) {
  return Number.isInteger(n) && n >= min && n <= max
}

function float32(n: number) {
  return Number.isFinite(n) && Math.fround(n) === n
}

function validPilot({ sigma, weights }: Pick<Champion, 'weights' | 'sigma'>) {
  return float32(sigma) && sigma >= Math.fround(.02) && sigma <= Math.fround(.3) &&
    Array.isArray(weights) && weights.length === 2992 &&
    weights.every(n => float32(n) && Math.abs(n) <= Math.fround(1e18))
}

function matchesLayout(data: Champion) {
  return data.layout === 2 && data.inputOrder === 2 && data.parameters === 2992 &&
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
      : route?.version === 4 && data.generator === 4 &&
        integer(route.seed, 1, 0xffff_ffff) && data.routeSeed === route.seed &&
        integer(route.screens, 2, 6) && data.screens === route.screens)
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
  Object.freeze(data.weights)
  Object.freeze(data.dimensions)
  data.blocks.forEach(Object.freeze)
  Object.freeze(data.blocks)
  return Object.freeze(data)
}
