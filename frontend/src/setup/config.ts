import type { Config, Extra, Weights } from '../types'

const balanced: Weights = {
  finish: 1, progress: 1, checkpoint: 1, health: 1,
  time: 1, damage: 1, spin: 1, loss: 1,
}
export type Term = Exclude<keyof Weights, 'spin'>
/** The rewards that every plan has. */
export const terms = Object.keys(balanced).filter(key => key !== 'spin') as Term[]
/** Rewards for how she flies. They are off until a card or the player turns them on. "miss" has no card: bots haven't learned to turn back to a missed gate yet. */
export const extras = ['centre', 'near', 'idle', 'detour', 'up', 'down', 'left', 'right', 'jumpy', 'height', 'dance', 'impact', 'speed', 'launch', 'glide', 'turn', 'clean', 'fast'] as const satisfies readonly Extra[]
export type Reward = Term | typeof extras[number]
/** Terms the cards can change. */
export const rewards: readonly Reward[] = [...terms, ...extras]

const isTerm = (key: Reward): key is Term => key in balanced
export const usual = (key: Reward) => isTerm(key) ? balanced[key] : 0
export const valueOf = ({ weights, extras }: Pick<Config, 'weights' | 'extras'>, key: Reward) => isTerm(key) ? weights[key] : extras?.[key] ?? 0

/** The same plan with these values. Rewards that are off leave no trace in it. */
export function withValues(config: Config, values: Partial<Record<Reward, number>>): Config {
  const weights = { ...config.weights }, more: Config['extras'] = { ...config.extras }
  for (const key of rewards) {
    const value = values[key]
    if (value === undefined) continue
    if (isTerm(key)) weights[key] = value
    else if (value) more[key] = value
    else delete more[key]
  }
  const { extras: _, ...next } = { ...config, weights }
  return Object.keys(more).length ? { ...next, extras: more } : next
}

export const budgets = {
  population: { min: 16, max: 1024 },
  generations: { min: 1, max: 100 },
}

// Above zero, these deduct points in the game's score.
const penalties: Reward[] = ['time', 'damage', 'loss', 'near', 'idle', 'detour', 'jumpy', 'impact', 'turn']

export function effect(key: Reward, value: number) {
  if (value === 0) return 'off'
  // The lower half pays as well as the upper one.
  return key !== 'height' && penalties.includes(key) === (value > 0) ? 'penalty' : 'reward'
}

export function warnings(config: Pick<Config, 'weights' | 'extras'>) {
  const flags: ('noScore' | 'route' | 'survival' | 'delay')[] = [], { weights } = config
  if (rewards.every(key => valueOf(config, key) === 0)) flags.push('noScore')
  if (weights.finish * weights.progress < 0 || weights.finish * weights.checkpoint < 0 ||
      weights.progress * weights.checkpoint < 0) {
    flags.push('route')
  }
  if (weights.health * weights.damage < 0 || weights.health * weights.loss < 0 ||
      weights.damage * weights.loss < 0) {
    flags.push('survival')
  }
  if (weights.time < 0) flags.push('delay')
  return flags
}
