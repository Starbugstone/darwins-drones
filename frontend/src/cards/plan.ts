import { displayMultiplier, presets, applyPreset, rewards, terms, usual, valueOf, withValues, type Reward } from '../setup/config'
import { extraPoints, flightSeconds, spread } from '../setup/extras'
import type { Config, Lang } from '../types'
import { cards, inLang, pulls, sliders, type Card, type Face, type Text } from './list'

export const slotCount = 2
export type Slots = readonly (string | null)[]
export const noCards: Slots = [null, null]

export interface Placed { ref: string; card: Card; face: Face; reversed: boolean; divisor: number }
export const cardRef = (id: string, reversed = false, divisor = 1) =>
  id + (reversed ? ':flip' : '') + (divisor > 1 ? ':' + divisor : '')

const known = new Map<string, Placed>()
for (const card of cards) {
  for (const reversed of [false, true]) for (const divisor of [1, 2, 3]) {
    const ref = cardRef(card.id, reversed, divisor)
    const moves = Object.fromEntries(Object.entries(card.face.moves).map(([key, step]) => [key, (reversed ? -step : step) / divisor]))
    const face: Face = reversed ? {
      ...card.face, moves, short: card.reverse, say: card.reverse, pays: card.reverse, learn: card.reverse,
      you: card.reverse, want: card.face.want === 1 ? -1 : 1, trick: undefined,
    } : { ...card.face, moves }
    known.set(ref, { ref, card, reversed, divisor, face })
  }
}
export const place = (ref: string | null | undefined) => ref ? known.get(ref) : undefined
export const placed = (slots: Slots) => slots.flatMap(ref => place(ref) ?? [])
export const balanceOf = (slots: Slots) => (place(slots[0])?.divisor ?? 1) - (place(slots[1])?.divisor ?? 1)

// At most one card is attenuated. A lone card always has its full value.
function clean(slots: Slots): Slots {
  const first = place(slots[0]), second = place(slots[1])
  const pair = first && second && first.card.id !== second.card.id
  const ref = (one: Placed) => cardRef(one.card.id, one.reversed, pair && Math.min(first.divisor, second.divisor) === 1 ? one.divisor : 1)
  return [first ? ref(first) : null, second && (!first || pair) ? ref(second) : null]
}

export function made(key: Reward, slots: Slots) {
  return placed(clean(slots)).reduce((sum, { face }) => sum + (face.moves[key] ?? 0), 0)
}

/** Rebuild the score, including zeros, before it reaches the worker. */
export function deal(config: Config, requested: Slots): Config {
  const slots = clean(requested)
  const { extras: _, ...base } = config
  return withValues({ ...base, preset: 'balanced', cards: [...slots], weights: { ...base.weights, spin: 0 } },
    Object.fromEntries(rewards.map(key => [key, made(key, slots)])))
}

/** Historical free tuning remains readable. It never becomes a new card plan implicitly. */
export function manual(config: Config) {
  if (!Array.isArray(config.cards) || config.cards.length !== slotCount || config.weights.spin !== 0) return true
  const slots = clean(config.cards)
  return slots.some((ref, i) => ref !== config.cards![i]) ||
    Object.keys(config.extras ?? {}).some(key => !rewards.includes(key as Reward)) ||
    rewards.some(key => valueOf(config, key) !== made(key, slots))
}

export function cardsOf(config: Config): Slots {
  return manual(config) ? noCards : clean(config.cards!)
}

export function playable(config: Config) {
  return placed(cardsOf(config)).some(one => !one.face.gate || config.style !== 'starter')
}

export function ownRewards(config: Config): Reward[] {
  return manual(config) ? rewards.filter(key => valueOf(config, key) !== usual(key)) : []
}

/** Earlier versions of the game read only the preset and the eight weights. They get the closest true name for them. */
function named(config: Config): Config {
  const preset = presets.find(name => terms.every(key => config.weights[key] === applyPreset(config, name).weights[key])) ?? 'balanced'
  return { ...config, preset }
}

export function setReward(config: Config, key: Reward, value: number): Config {
  const base = manual(config) ? config : applyPreset(deal(config, noCards), 'balanced')
  return named({ ...withValues(base, { [key]: value }), cards: [] })
}

export function giveBack(config: Config, keys: readonly Reward[]): Config {
  return named({ ...withValues(config, Object.fromEntries(keys.map(key => [key, usual(key)]))), cards: [] })
}

/** The card among these that pulls apart from this one, and why. */
export function pullOf(ref: string, slots: Slots): { other: Placed; why: Text } | undefined {
  if (place(ref)?.reversed) return
  const id = place(ref)?.card.id
  for (const [a, b, why] of pulls) {
    const target = a === id ? b : b === id ? a : undefined
    if (!target) continue
    const other = placed(slots).find(one => one.card.id === target)
    if (other && !other.reversed) return { other, why }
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
  // A custom course can be all short halls, all long hairpins, or change between flights.
  // Show the bounds from 9 to 18 seconds per room instead of the vertical preset's estimate.
  const custom = rooms && route.plan
  const range = custom && spreads(key)
  const seconds = custom ? 18 * route.rooms : flightSeconds(route)
  // The time has no limit of its own, so the longest flight sets it.
  const limit = extra?.limit ? Math.abs(value) * extra.limit : key === 'time' ? Math.abs(amount) * seconds : 0
  const said = (points: number, about: boolean) => number(about ? Math.round(points) : points, lang)
  const [about, most, flight] = lang === 'fr' ? ['environ', ', ', ' au plus par vol'] : ['about', ', at most ', ' per flight'], close = spreads(key) && rooms, loose = key === 'time' && rooms && !custom
  const price = range ? [seconds, seconds / 2].map(time =>
    said(Math.abs(value * extra!.points * 18 / time), true)).join('–') : said(Math.abs(amount), close)
  return (close ? about[0].toUpperCase() + about.slice(1) + ' ' : '') + (slider.both || amount > 0 ? '+' : '−') + price + ' ' + inLang(value < 0 && slider.minus || slider.per, lang) +
    (limit ? most + (loose ? about + ' ' : '') + said(limit, loose) + flight : '')
}
export const times = (value: number, lang: Lang) => (value < 0 ? '−' : '') + '×' + displayMultiplier(Math.abs(value), lang)

export const cardName = ({ card, reversed, divisor }: Placed, lang: Lang) =>
  inLang(card.name, lang) + (reversed ? lang === 'fr' ? ' (inversée)' : ' (reversed)' : '') +
  (divisor === 2 ? ' ½' : divisor === 3 ? ' ⅓' : '')

/** The effect always belongs to the selected face, including a reversed card. */
export function scoringHint(one: Placed, lang: Lang) {
  if (one.card.id === 'far') return (one.reversed ? '− ' : '+ ') + 'Distance'
  if (one.card.id === 'safe') return (one.reversed ? '+ ' : '− ') + (lang === 'fr' ? 'Dégâts' : 'Damage')
  return inLang(one.face.short, lang)
}
