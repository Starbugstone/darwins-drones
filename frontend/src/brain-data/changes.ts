import type { Changes, Measured } from '../types'

const caves = 16
const techniques = ['impact', 'speed', 'launch', 'glide', 'turn', 'clean', 'fast'] as const
const shares = ['progress'] as const
const amounts = [
  'gates', 'gateCount', 'missed', 'back', 'lost', 'time', 'near', 'still',
  'up', 'down', 'left', 'right', 'jumpy', 'bobs',
] as const
const optional = ['middle', 'detour', 'high'] as const

type Fields = Record<string, unknown>
const isObject = (value: unknown): value is Fields => !!value && typeof value === 'object' && !Array.isArray(value)
const isAmount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0

function isMeasured(value: unknown): value is Measured {
  return isObject(value) && typeof value.finished === 'boolean' &&
    shares.every(key => isAmount(value[key]) && Number(value[key]) <= 1) &&
    techniques.every(key => value[key] === undefined || isAmount(value[key]) && Number(value[key]) <= 1.000001) &&
    amounts.every(key => isAmount(value[key])) &&
    optional.every(key => value[key] === null || isAmount(value[key]))
}

const isFlights = (value: unknown) => Array.isArray(value) && value.length === caves && value.every(isMeasured)

/** Nothing if the engine's reply isn't what this page expects. */
export function parseChanges(json: string): Changes | undefined {
  const value: unknown = JSON.parse(json)
  if (!isObject(value) || !['previous', 'first', 'none'].includes(String(value.from)) ||
      !isFlights(value.before) || !isFlights(value.after) ||
      !isObject(value.earned) || !Object.values(value.earned).every(Number.isFinite)) return
  return value as unknown as Changes
}
