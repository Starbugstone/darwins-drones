import type { Config, Extra, Lang, Weights } from '../types'

export const presets = ['balanced', 'speed', 'safety', 'precision'] as const

const balanced: Weights = {
  finish: 1, progress: 1, checkpoint: 1, health: 1,
  time: 1, damage: 1, spin: 1, loss: 1,
}
export type Term = Exclude<keyof Weights, 'spin'>
/** The rewards that every plan has. */
export const terms = Object.keys(balanced).filter(key => key !== 'spin') as Term[]
/** Rewards for how she flies. They are off until a card or the player turns them on. "miss" has no slider: bots haven't learned to turn back to a missed gate yet. */
export const extras = ['centre', 'near', 'idle', 'detour', 'up', 'down', 'left', 'right', 'jumpy', 'height', 'dance', 'impact', 'speed', 'launch', 'glide', 'turn', 'clean', 'fast'] as const satisfies readonly Extra[]
export type Reward = Term | typeof extras[number]
/** Everything a player can tune. */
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

const adjustments: Record<Config['preset'], Partial<Weights>> = {
  balanced: {},
  speed: { time: 2, progress: 1.5 },
  safety: { health: 2, damage: 2, loss: 1.5 },
  precision: { checkpoint: 2 },
}

export function applyPreset(config: Config, preset: Config['preset']): Config {
  return { ...config, preset, weights: { ...balanced, ...adjustments[preset] } }
}

export const budgets = {
  population: { min: 16, max: 1024, step: 1 },
  generations: { min: 1, max: 100, step: 1 },
}
/** One second costs little, so time may count more than the others. */
export const multiplier = (key: Reward) => ({ min: -3, max: key === 'time' ? 10 : 3, step: 0.1 })

export function displayMultiplier(value: number, lang: Lang) {
  return lang === 'fr' ? String(value).replace('.', ',') : String(value)
}

export function toggleSign(text: string) {
  const raw = text.trim()
  return /^[-−]/.test(raw) ? raw.slice(1) : '-' + raw.replace(/^\+/, '')
}

// Keep incomplete input local while typing. Resolve it on blur before leaving the field.
export function readNumber(
  value: number,
  { min, max, step }: ReturnType<typeof multiplier>,
  commit: boolean,
): number | undefined {
  if (!Number.isFinite(value)) return undefined
  const scale = 1 / step
  const rounded = Math.round(value * scale) / scale
  const bounded = Math.min(max, Math.max(min, rounded))
  // Keep the minus sign while the player is still entering e.g. -0.5.
  if (!commit && (bounded !== value || Object.is(value, -0))) return undefined
  return bounded === 0 ? 0 : bounded
}

// Read the whole text before the browser can drop a comma or the sign of -0.
// Extra decimal places are only safe when they leave the exact tenth unchanged.
export function readMultiplier(key: Reward, raw: string, commit: boolean): number | undefined {
  const text = raw.trim().replace(/^−/, '-').replace(',', '.')
  const value = Number(text), { min, max } = multiplier(key)
  if (!/^[+-]?(?:\d+|\d*\.\d0*)$/.test(text) || value < min || value > max || (!commit && Object.is(value, -0))) return
  return value === 0 ? 0 : value
}

export function stepMultiplier(key: Reward, value: number, direction: -1 | 1) {
  const { min, max, step } = multiplier(key)
  const scale = 1 / step
  const ticks = Math.round(value * scale) + direction
  return Math.max(min, Math.min(max, ticks / scale))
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
