import type { Config, Lang, Weights } from '../types'

export const presets = ['balanced', 'speed', 'safety', 'precision'] as const

const balanced: Weights = {
  finish: 1, progress: 1, checkpoint: 1, health: 1,
  time: 1, damage: 1, spin: 1, loss: 1,
}
export type Term = Exclude<keyof Weights, 'spin'>
/** The rewards a player can tune. */
export const terms = Object.keys(balanced).filter(key => key !== 'spin') as Term[]

const adjustments: Record<Config['preset'], Partial<Weights>> = {
  balanced: {},
  speed: { time: 2, progress: 1.5 },
  safety: { health: 2, damage: 2, loss: 1.5 },
  precision: { checkpoint: 2 },
}

export function applyPreset(config: Config, preset: Config['preset']): Config {
  return { ...config, preset, weights: { ...balanced, ...adjustments[preset] } }
}

export function isEdited(config: Config): boolean {
  const { weights } = applyPreset(config, config.preset)
  return terms.some(key => config.weights[key] !== weights[key])
}

/** Who gave a reward its value, if it isn't the usual one: the goal that the player picked, or the player. */
export function changedBy({ preset, weights }: Config, key: Term): 'goal' | 'player' | undefined {
  const goal = { ...balanced, ...adjustments[preset] }[key]
  if (weights[key] !== goal) return 'player'
  if (goal !== balanced[key]) return 'goal'
}

export const budgets = {
  population: { min: 16, max: 1024, step: 1 },
  generations: { min: 1, max: 100, step: 1 },
}
export const multiplier = { min: -3, max: 3, step: 0.1 }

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
  { min, max, step }: typeof multiplier,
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
export function editMultiplier(config: Config, key: Term, raw: string, commit: boolean) {
  const text = raw.trim().replace(/^−/, '-').replace(',', '.')
  const value = Number(text)
  if (!/^[+-]?(?:\d+|\d*\.\d0*)$/.test(text) || value < multiplier.min || value > multiplier.max ||
      (!commit && Object.is(value, -0))) {
    return { text: raw, valid: false, config }
  }
  const next = value === 0 ? 0 : value
  return {
    text: commit ? String(next) : raw,
    valid: true,
    config: next === config.weights[key] ? config : { ...config, weights: { ...config.weights, [key]: next } },
  }
}

export function stepMultiplier(value: number, direction: -1 | 1) {
  const { min, max, step } = multiplier
  const scale = 1 / step
  const ticks = Math.round(value * scale) + direction
  return Math.max(min, Math.min(max, ticks / scale))
}

// These three terms already deduct points in the game's score.
const penalties: Term[] = ['time', 'damage', 'loss']

export function effect(key: Term, value: number) {
  if (value === 0) return 'off'
  return penalties.includes(key) === (value > 0) ? 'penalty' : 'reward'
}

export function warnings(weights: Weights) {
  const flags: ('noScore' | 'route' | 'survival' | 'delay')[] = []
  if (terms.every(key => weights[key] === 0)) flags.push('noScore')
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
