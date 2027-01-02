// The shape of Pip's network, in the storage order of engine/neural. A new size is one edit here,
// beside the engine's own. The engine reports its table with every champion, and champion.ts
// rejects any difference.
export const layout = 4
/** Units in each layer: inputs, encoder, memory, decoder and outputs. */
export const dimensions = [29, 24, 32, 12, 2] as const
export const memoryCells = dimensions[2]

export const gates = ['update', 'reset', 'candidate'] as const
export type Gate = typeof gates[number]
export type BlockName = 'encoder' | Gate | 'decoder' | 'output'

/** Offsets into the flat weights. `w` is rows × cols, `u` is rows × rows, `b` has one bias per row. */
export type Block = Readonly<{
  name: BlockName
  rows: number
  cols: number
  w: number
  u: number | null
  b: number
}>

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
export const blocks: readonly Block[] = build()
/** Every weight and bias of one pilot. */
export const parameterCount = blocks.at(-1)!.b + blocks.at(-1)!.rows
