import { displayMultiplier, effect, multiplier, presets, applyPreset, rewards, terms, usual, valueOf, withValues, type Reward } from '../setup/config'
import { extraPoints, flightSeconds, spread } from '../setup/extras'
import type { Config, Lang } from '../types'
import { cards, inLang, pulls, sliders, type Card, type Face, type Text } from './list'

/** Always three. None has to be filled. */
export const slotCount = 3
/** What lies in the slots, by the names that a plan stores, such as 'calm' or 'up+'. */
export type Slots = readonly (string | null)[]
export const noCards: Slots = Array.from({ length: slotCount }, () => null)

export interface Placed { ref: string; card: Card; face: Face }
const known = new Map<string, Placed>(cards.flatMap(card => card.faces.map(face => [card.id + face.mark, { ref: card.id + face.mark, card, face }] as const)))
export const place = (ref: string | null | undefined) => ref ? known.get(ref) : undefined
export const placed = (slots: Slots) => slots.flatMap(ref => place(ref) ?? [])

const tenth = (value: number) => Math.round(value * 10) / 10 || 0

/** What the cards alone make of a reward. The steps of all cards add up. */
export function made(key: Reward, slots: Slots) {
  const { min, max } = multiplier(key)
  return tenth(Math.min(max, Math.max(min, placed(slots).reduce((sum, { face }) => sum + (face.moves[key] ?? 0), usual(key)))))
}
export const setBy = (key: Reward, slots: Slots) => placed(slots).filter(({ face }) => face.moves[key])

/** The cards of a plan. One from before the cards has none, so what differs from the usual rewards is the player's own. */
export function cardsOf(config: Config): Slots {
  if (!Array.isArray(config.cards)) return noCards
  // A card that no longer ships leaves its slot. Its values stay, as the player's own.
  const seen = new Set<Card>()
  return noCards.map((_, i) => {
    const found = place(config.cards![i])
    if (!found || seen.has(found.card)) return null
    seen.add(found.card)
    return found.ref
  })
}

/** The rewards that the player set by hand: the ones that differ from what the cards make of them. */
export function ownRewards(config: Config): Reward[] {
  const slots = cardsOf(config)
  return rewards.filter(key => valueOf(config, key) !== made(key, slots))
}

/** Earlier versions of the game read only the preset and the eight weights. They get the closest true name for them. */
function named(config: Config): Config {
  const preset = presets.find(name => terms.every(key => config.weights[key] === applyPreset(config, name).weights[key])) ?? 'balanced'
  return { ...config, preset }
}

/** Puts these cards in the slots. A value set by hand stays until the player takes it back. */
export function deal(config: Config, slots: Slots): Config {
  const own = ownRewards(config)
  const values = Object.fromEntries(rewards.filter(key => !own.includes(key)).map(key => [key, made(key, slots)]))
  return named({ ...withValues(config, values), cards: [...slots] })
}

export function setReward(config: Config, key: Reward, value: number): Config {
  return named({ ...withValues(config, { [key]: value }), cards: [...cardsOf(config)] })
}

/** Gives these rewards back to the cards. */
export function giveBack(config: Config, keys: readonly Reward[]): Config {
  const slots = cardsOf(config)
  return named({ ...withValues(config, Object.fromEntries(keys.map(key => [key, made(key, slots)]))), cards: [...slots] })
}

/** The card among these that pulls apart from this one, and why. */
export function pullOf(ref: string, slots: Slots): { other: Placed; why: Text } | undefined {
  for (const [a, b, why] of pulls) {
    const other = a === ref ? b : b === ref ? a : undefined
    if (other && slots.includes(other)) return { other: place(other)!, why }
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

/** "Left jet: more", or just the name of a card with one side. */
export function cardName({ card, face }: Pick<Placed, 'card' | 'face'>, lang: Lang) {
  const name = inLang(card.name, lang)
  return face.side ? name + (lang === 'fr' ? '\u00a0: ' : ': ') + inLang(face.side, lang).toLowerCase() : name
}

/** Whether the costs of one flight can add up to more than the whole way and the finish earn. Trained bots that got such costs
 * on six screens crashed earlier. No three cards come near it. */
export function costly(config: Config) {
  const costs = rewards.reduce((sum, key) => {
    const value = valueOf(config, key), extra = isExtra(key) ? extraPoints[key] : undefined
    if (effect(key, value) !== 'penalty') return sum
    if (key === 'time') return sum + Math.abs(value * sliders.time.points!) * flightSeconds(config.route)
    return extra ? sum + Math.abs(value * (extra.limit ?? extra.points)) : sum
  }, 0)
  return costs > (['progress', 'finish'] as const).reduce((sum, key) => sum + Math.max(1, config.weights[key]) * sliders[key].points!, 0)
}
