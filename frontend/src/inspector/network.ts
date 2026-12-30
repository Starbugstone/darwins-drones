import { startRange, type Matrix } from './layout'

/** Every weight and bias in storage order, or their differences. */
export type Values = Float32Array | Float64Array

interface Link {
  /** Position in the flat weights, starting at zero. */
  index: number
  row: number
  col: number
  value: number
}

export function link(parameters: ArrayLike<number>, { start, cols }: Matrix, row: number, col: number): Link {
  const index = start + row * cols + col
  return { index, row, col, value: parameters[index]! }
}

/** Every weight in a matrix, or only those of one target row or one source column. */
export function links(parameters: ArrayLike<number>, matrix: Matrix, only: { row?: number, col?: number } = {}) {
  const found: Link[] = []
  for (let row = only.row ?? 0; row < (only.row === undefined ? matrix.rows : only.row + 1); row++) {
    for (let col = only.col ?? 0; col < (only.col === undefined ? matrix.cols : only.col + 1); col++) {
      found.push(link(parameters, matrix, row, col))
    }
  }
  return found
}

/** Leaves out zeros, which are common in the difference between two related winners. */
export function strongest<T extends { index: number, value: number }>(found: T[], count: number): T[] {
  return found.filter(({ value }) => value).sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.index - b.index).slice(0, count)
}

export function describe(values: ArrayLike<number>) {
  const count = values.length
  let sum = 0
  let min = Infinity
  let max = -Infinity
  let outside = 0
  for (let i = 0; i < count; i++) {
    const value = values[i]!
    sum += value
    min = Math.min(min, value)
    max = Math.max(max, value)
    if (Math.abs(value) > startRange) outside++
  }
  const mean = sum / count
  let squares = 0
  for (let i = 0; i < count; i++) squares += (values[i]! - mean) ** 2
  return { count, mean, deviation: Math.sqrt(squares / count), min, max, outside }
}

export function compare(current: Float32Array, earlier: Float32Array, [start, end]: [number, number]) {
  let changed = 0
  let total = 0
  for (let i = start; i < end; i++) {
    if (current[i] !== earlier[i]) changed++
    total += Math.abs(current[i]! - earlier[i]!)
  }
  return { changed, mean: total / (end - start) }
}

/** Counts in equal bins from −limit to +limit. The caller chooses a limit that covers every value. */
export function histogram(values: ArrayLike<number>, limit: number, bins: number) {
  const counts = new Array<number>(bins).fill(0)
  for (let i = 0; i < values.length; i++) {
    const bin = Math.floor((values[i]! + limit) / (2 * limit) * bins)
    counts[Math.min(bins - 1, Math.max(0, bin))]!++
  }
  return counts
}

/** Full size for weight marks. The top 1% share it, so one extreme weight cannot shrink all the others. */
export function markScale(parameters: ArrayLike<number>) {
  const sizes = Array.from(parameters, Math.abs).sort((a, b) => a - b)
  // Two related winners can share almost every value.
  return sizes[Math.floor(0.99 * (sizes.length - 1))] || sizes.at(-1) || 1
}

/** Shortest decimal that reads back as the same Float32. */
export function exact(value: number) {
  if (Object.is(value, -0)) return '-0'
  for (let digits = 6; digits < 9; digits++) {
    const text = value.toPrecision(digits)
    if (Math.fround(Number(text)) === value) return String(Number(text))
  }
  return String(Number(value.toPrecision(9)))
}
