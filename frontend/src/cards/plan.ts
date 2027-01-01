import { displayMultiplier, effect, multiplier, presets, applyPreset, rewards, terms, usual, valueOf, withValues, type Reward } from '../setup/config'
import { extraPoints, flightSeconds, spread } from '../setup/extras'
import type { Config, Lang } from '../types'
import { cards, inLang, pulls, sliders, type Card, type Face, type Text } from './list'

export const slotCount = 5
export type Slots = readonly (string | null)[]
export const noCards: Slots = Array.from({ length: slotCount }, () => null)

export interface Placed { ref: string; card: Card; face: Face; light: boolean }
export const cardRef = (id: string, light: boolean) => light ? id + ':light' : id
const known = new Map<string, Placed>()
for (const card of cards) {
  // Light halves the extra incentive, rounded to the nearest supported tenth.
  const moves = Object.fromEntries(Object.entries(card.face.moves).map(([key, step]) => [key, Math.round(step * 5) / 10]))
  for (const light of [false, true]) {
    const ref = cardRef(card.id, light)
    known.set(ref, { ref, card, light, face: light ? { ...card.face, moves } : card.face })
  }
}
export const place = (ref: string | null | undefined) => ref ? known.get(ref) : undefined
export const placed = (slots: Slots) => slots.flatMap(ref => place(ref) ?? [])

const tenth = (value: number) => Math.round(value * 10) / 10 || 0

/** What the cards alone make of a reward. The steps of all cards add up. */
export function made(key: Reward, slots: Slots) {
  const { min, max } = multiplier(key)
  return tenth(Math.min(max, Math.max(min, placed(slots).reduce((sum, { face }) => sum + (face.moves[key] ?? 0), usual(key)))))
}

function clean(slots: Slots): Slots {
  const seen = new Set<string>()
  return noCards.map((_, i) => {
    const one = place(slots[i])
    if (!one || seen.has(one.card.id)) return null
    seen.add(one.card.id)
    return one.ref
  })
}

/** Old mixed plans and retired cards keep their exact saved score as manual tuning. */
export function manual(config: Config) {
  const slots = Array.isArray(config.cards) ? clean(config.cards) : noCards
  return config.cards?.length === 0 || !!config.extras?.miss ||
    rewards.some(key => valueOf(config, key) !== made(key, slots))
}

export function cardsOf(config: Config): Slots {
  return !manual(config) && Array.isArray(config.cards) ? clean(config.cards) : noCards
}

export function ownRewards(config: Config): Reward[] {
  return manual(config) ? rewards.filter(key => valueOf(config, key) !== usual(key)) : []
}

/** Earlier versions of the game read only the preset and the eight weights. They get the closest true name for them. */
function named(config: Config): Config {
  const preset = presets.find(name => terms.every(key => config.weights[key] === applyPreset(config, name).weights[key])) ?? 'balanced'
  return { ...config, preset }
}

// Start each deal from the usual score. No previous weight, including a retired extra, can override a card.
export function deal(config: Config, requested: Slots): Config {
  const slots = clean(requested)
  const values = Object.fromEntries(rewards.map(key => [key, made(key, slots)]))
  const { extras: _, ...base } = config
  return named(withValues({ ...base, cards: [...slots] }, values))
}

export function setReward(config: Config, key: Reward, value: number): Config {
  const base = manual(config) ? config : deal(config, noCards)
  return named({ ...withValues(base, { [key]: value }), cards: [] })
}

export function giveBack(config: Config, keys: readonly Reward[]): Config {
  return named({ ...withValues(config, Object.fromEntries(keys.map(key => [key, usual(key)]))), cards: [] })
}

/** The card among these that pulls apart from this one, and why. */
export function pullOf(ref: string, slots: Slots): { other: Placed; why: Text } | undefined {
  const id = place(ref)?.card.id
  for (const [a, b, why] of pulls) {
    const target = a === id ? b : b === id ? a : undefined
    if (!target) continue
    const other = placed(slots).find(one => one.card.id === target)
    if (other) return { other, why }
  }
}
export function pullIn(slots: Slots) {
  for (const one of placed(slots)) {
    const pull = pullOf(one.ref, slots)
    if (pull) return { one, ...pull }
  }
}

const number = (value: number, lang: Lang) => value.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US', { maximumFractionDigits: 2 })
const isExtra = (key: Reward): key is Reward & keyof typeof extraPoints => key in extraPoints
/** Whether a reward pays for each second, change or hop. A longer cave takes longer to fly, so there each counts for less. */
export const spreads = (key: Reward) => isExtra(key) && extraPoints[key].per !== 'flight'
/** What a reward gives or takes at this value, in the engine's own points for a cave of this length. */
export function points(key: Reward, value: number, lang: Lang, route: Config['route']) {
  if (!value) return lang === 'fr' ? 'Aucun point' : 'No points'
  const slider = sliders[key], extra = isExtra(key) ? extraPoints[key] : undefined
  const amount = value * (extra?.points ?? slider.points!) * (spreads(key) ? spread(route) : 1), rooms = route?.version === 5
  // The time has no limit of its own, so the longest flight sets it.
  const limit = extra?.limit ? Math.abs(value) * extra.limit : key === 'time' ? Math.abs(amount) * flightSeconds(route) : 0
  const said = (points: number, about: boolean) => number(about ? Math.round(points) : points, lang)
  const [about, most, flight] = lang === 'fr' ? ['environ', ', ', ' au plus par vol'] : ['about', ', at most ', ' per flight'], close = spreads(key) && rooms, loose = key === 'time' && rooms
  return (close ? about[0].toUpperCase() + about.slice(1) + ' ' : '') + (slider.both || amount > 0 ? '+' : '−') + said(Math.abs(amount), close) + ' ' + inLang(value < 0 && slider.minus || slider.per, lang) +
    (limit ? most + (loose ? about + ' ' : '') + said(limit, loose) + flight : '')
}
export const times = (value: number, lang: Lang) => (value < 0 ? '−' : '') + '×' + displayMultiplier(Math.abs(value), lang)

export const cardName = ({ card, light }: Placed, lang: Lang) =>
  inLang(card.name, lang) + (light ? lang === 'fr' ? ' (léger)' : ' (light)' : '')

/** Whether the costs of one flight can add up to more than the whole way and the finish earn. Trained bots that got such costs
 * on six screens crashed earlier. The card combinations stay below it. */
export function costly(config: Config) {
  const costs = rewards.reduce((sum, key) => {
    const value = valueOf(config, key), extra = isExtra(key) ? extraPoints[key] : undefined
    if (effect(key, value) !== 'penalty') return sum
    if (key === 'damage') return sum + 100 * Math.abs(value * sliders.damage.points!)
    if (key === 'loss') return sum + Math.abs(value * sliders.loss.points!)
    if (key === 'time') return sum + Math.abs(value * sliders.time.points!) * flightSeconds(config.route)
    return extra ? sum + Math.abs(value * (extra.limit ?? extra.points)) : sum
  }, 0)
  return costs > (['progress', 'finish'] as const).reduce((sum, key) => sum + Math.max(1, config.weights[key]) * sliders[key].points!, 0)
}
