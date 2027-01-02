import { blocks, type BlockName } from '../brain-data/shape'

// The network of engine/neural, for the picture on this page only. Training and flights never use it.
export interface Thought {
  inputs: readonly number[]
  encoder: number[]
  memory: number[]
  decoder: number[]
  /** The network's answers, from −1 to +1, for horizontal and vertical thrust. */
  answers: number[]
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))

export function think(weights: ArrayLike<number>, inputs: readonly number[], notes: readonly number[]): Thought {
  function layer(name: BlockName, from: readonly number[], squeeze: (x: number) => number, old: readonly number[] = []) {
    const { rows, cols, w, u, b } = blocks.find(block => block.name === name)!
    return Array.from({ length: rows }, (_, row) => {
      let sum = weights[b + row]!
      for (let col = 0; col < cols; col++) sum += weights[w + row * cols + col]! * from[col]!
      if (u !== null) for (let col = 0; col < rows; col++) sum += weights[u + row * rows + col]! * old[col]!
      return squeeze(sum)
    })
  }
  const encoder = layer('encoder', inputs, Math.tanh)
  const keep = layer('update', encoder, sigmoid, notes)
  const reset = layer('reset', encoder, sigmoid, notes)
  const idea = layer('candidate', encoder, Math.tanh, notes.map((note, i) => note * reset[i]!))
  const memory = notes.map((note, i) => keep[i]! * note + (1 - keep[i]!) * idea[i]!)
  const decoder = layer('decoder', memory, Math.tanh)
  return { inputs, encoder, memory, decoder, answers: layer('output', decoder, value => Math.tanh(value / 2)) }
}

export const blank = (): number[] => new Array(blocks.find(({ name }) => name === 'update')!.rows).fill(0)

/** Every thought of one flight. Memory starts blank, as in the game. */
export function flightOfThought(weights: ArrayLike<number>, inputs: readonly (readonly number[])[]): Thought[] {
  let notes = blank()
  return inputs.map(seen => {
    const thought = think(weights, seen, notes)
    notes = thought.memory
    return thought
  })
}

/** Requested up, down, left and right powers before the chassis smooths them. */
export function powers([x = 0, y = 0]: readonly number[]) {
  return [y, -y, -x, x].map(value => Math.max(0, (value - .05) / .95))
}
