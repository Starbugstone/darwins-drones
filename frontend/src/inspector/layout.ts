// Network layout 2, in the storage order of engine/neural. The engine reports
// the same table with every champion, and readChampion rejects any difference.
export const dimensions = [31, 24, 16, 12, 4] as const
export const parameterCount = 2992
/** Every weight and bias of a fresh pilot starts between −0.35 and +0.35. */
export const startRange = 0.35

export const layers = ['input', 'encoder', 'memory', 'decoder', 'output'] as const
export type Layer = typeof layers[number]
export const sizes: Record<Layer, number> = { input: 31, encoder: 24, memory: 16, decoder: 12, output: 4 }

export const gates = ['update', 'reset', 'candidate'] as const
export type Gate = typeof gates[number]
export type BlockName = 'encoder' | Gate | 'decoder' | 'output'

/** Offsets into the flat weights. `w` is rows × cols, `u` is rows × rows, `b` has one bias per row. */
export interface Block {
  name: BlockName
  rows: number
  cols: number
  w: number
  u: number | null
  b: number
}

function build(): Block[] {
  const [inputs, encoded, hidden, decoded, outputs] = dimensions
  let next = 0
  const block = (name: BlockName, rows: number, cols: number, recurrent = false): Block => {
    const w = next
    const u = recurrent ? w + rows * cols : null
    const b = (u ?? w) + rows * (recurrent ? rows : cols)
    next = b + rows
    return { name, rows, cols, w, u, b }
  }
  return [
    block('encoder', encoded, inputs),
    ...gates.map(gate => block(gate, hidden, encoded, true)),
    block('decoder', decoded, hidden),
    block('output', outputs, decoded),
  ]
}
export const blocks = build()

export function blockOf(name: BlockName) {
  return blocks.find(block => block.name === name)!
}

export function blockRange({ w, b, rows }: Block): [start: number, end: number] {
  return [w, b + rows]
}

export interface Unit {
  layer: Layer
  index: number
}

/** What the player has opened. Without an index, the whole layer. */
export type Target = Unit | { layer: Layer, index?: undefined }

export function isUnit(target?: Target): target is Unit {
  return target?.index !== undefined
}

/** One weight matrix, read as rows (targets) by columns (sources). */
export interface Matrix {
  block: BlockName
  part: 'w' | 'u'
  from: Layer
  to: Layer
  rows: number
  cols: number
  start: number
}

export function matrix(name: BlockName, part: 'w' | 'u' = 'w'): Matrix {
  const block = blockOf(name)
  const gate = (gates as readonly string[]).includes(name)
  const to: Layer = gate ? 'memory' : name as Layer
  const recurrent = part === 'u' && block.u !== null
  const from = recurrent ? 'memory' : layers[layers.indexOf(to) - 1]!
  return {
    block: name, part: recurrent ? 'u' : 'w', from, to,
    rows: block.rows, cols: recurrent ? block.rows : block.cols, start: recurrent ? block.u! : block.w,
  }
}

/** Matrices feeding a layer. Memory has three gates, so only the chosen one counts. */
export function incoming(layer: Layer, gate: Gate): Matrix[] {
  if (layer === 'input') return []
  if (layer === 'memory') return [matrix(gate), matrix(gate, 'u')]
  return [matrix(layer)]
}

/** The matrix that reads a layer next. */
export function outgoing(layer: Layer, gate: Gate): Matrix | undefined {
  if (layer === 'input') return matrix('encoder')
  if (layer === 'encoder') return matrix(gate)
  if (layer === 'memory') return matrix('decoder')
  if (layer === 'decoder') return matrix('output')
}

export function biasIndex(unit: Unit, gate: Gate): number | undefined {
  if (unit.layer === 'input') return
  return blockOf(unit.layer === 'memory' ? gate : unit.layer).b + unit.index
}

export type InputGroup = 'short' | 'long' | 'motion' | 'marker' | 'jets' | 'health'

export function inputGroup(index: number): InputGroup {
  if (index < 16) return 'short'
  if (index < 22) return 'long'
  if (index < 24) return 'motion'
  if (index < 26) return 'marker'
  return index < 30 ? 'jets' : 'health'
}

/** Inputs 0 to 21 are look lines. */
export const lookCount = 22
/** Positions of the other inputs that a recorded sample also holds. */
export const inputAt = { jets: 26, health: 30 } as const

/** The four outputs, named after the way each one pushes Pip. */
export const pushes = ['up', 'down', 'left', 'right'] as const

/** How far a look line reaches, in cave units. */
export function lookRange(index: number): number | undefined {
  if (index < 16) return 20
  if (index < lookCount) return 60
}

/** Degrees counterclockwise from the right of the screen. Undefined for the nine readings that are not look lines. */
export function lookAngle(index: number): number | undefined {
  if (index < 16) return index * 22.5
  if (index < 22) return -37.5 + (index - 16) * 15
}
