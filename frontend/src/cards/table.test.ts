import { expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { defaultConfig, type Lang } from '../types'
import { cards, inLang } from './list'
import { cardsOf, deal, setReward, type Slots } from './plan'
import { useTable, type Spot } from './table'
import { chooseCourse, courses } from '../setup/course'
import { courseHint, courseLabel } from './level'
import { words } from './words'

const t = words.en
function table(start: Slots = [], lang: Lang = 'en') {
  const config = ref(deal(defaultConfig(), start)), focused: Spot[] = [], said: string[] = [], react = vi.fn(), landed = vi.fn()
  const hands = useTable({
    config: () => config.value, lang: () => lang, deal: next => { config.value = deal(config.value, next) },
    focus: spot => { focused.push(spot) }, say: text => { said.push(text) }, react, landed,
  })
  return { ...hands, config, focused, said, react, landed, card: (id: string) => cards.find(card => card.id === id)!, now: () => cardsOf(config.value) }
}

it('lays a card with two taps, in either order, and takes it out with one', () => {
  const page = table()
  page.tapCard(page.card('aim'), false)
  expect(page.picked.value).toEqual({ ref: 'aim', from: undefined })
  expect(page.now()).toEqual([null, null, null, null, null])
  page.tapSlot(1, false)
  expect(page.now()).toEqual([null, 'aim', null, null, null])
  expect(page.said).toEqual(['Right in the middle, like a dart!'])
  expect(page.react).toHaveBeenLastCalledWith('admire')
  expect(page.landed).toHaveBeenLastCalledWith(1)
  // An empty slot first, then its card.
  page.tapSlot(2, false)
  expect(page.target.value).toBe(2)
  page.tapCard(page.card('distance'), false)
  expect(page.now()).toEqual([null, 'aim', 'distance', null, null])
  expect([page.picked.value, page.target.value]).toEqual([undefined, undefined])
  // A card that lies in a slot has only one thing to do in the hand.
  page.tapCard(page.card('aim'), false)
  expect(page.now()).toEqual([null, null, 'distance', null, null])
  expect(page.said.at(-1)).toBe('Okay, without “Aim for the middle”.')
  page.takeOut(2)
  expect(page.said.at(-1)).toBe(t.empty)
})

it('lays the same card with a second tap while a slot is free', () => {
  const page = table(['distance'])
  page.tapCard(page.card('aim'), false)
  page.tapCard(page.card('aim'), false)
  expect(page.now()).toEqual(['distance', 'aim', null, null, null])
  const full = table(['distance', 'calm', 'far', 'flag', 'safe'])
  full.tapCard(full.card('aim'), false)
  full.tapCard(full.card('aim'), false)
  // It could mean any of the five, so it stays in the hand.
  expect(full.now()).toEqual(['distance', 'calm', 'far', 'flag', 'safe'])
  expect(full.picked.value).toBeTruthy()
  full.tapSlot(0, false)
  expect(full.now()).toEqual(['aim', 'calm', 'far', 'flag', 'safe'])
  expect(full.news.value).toContain('Keep your distance is back in your hand.')
})

it('moves a card between slots and swaps two of them, without greeting them again', () => {
  const page = table(['aim', 'distance'])
  page.tapSlot(0, false)
  expect(page.picked.value).toEqual({ ref: 'aim', from: 0 })
  page.tapSlot(1, false)
  expect(page.now()).toEqual(['distance', 'aim', null, null, null])
  page.lay('distance', 2)
  expect(page.now()).toEqual([null, 'aim', 'distance', null, null])
  expect(page.said).toEqual([])
  expect(page.news.value.trim()).toBe(t.moved)
  // On its own slot a card just goes down again.
  page.tapSlot(1, false)
  page.tapSlot(1, false)
  expect([page.now(), page.picked.value]).toEqual([[null, 'aim', 'distance', null, null], undefined])
})

it('leads the keyboard from the card to a slot and back', () => {
  const page = table(['aim'])
  page.tapCard(page.card('distance'), true)
  expect(page.focused).toEqual([{ slot: 1 }])
  expect(page.news.value).toContain(t.keys)
  page.cancel(true)
  expect(page.focused.at(-1)).toEqual({ card: 'distance' })
  expect(page.news.value).toBe(t.dropped)
  page.tapCard(page.card('distance'), true)
  page.tapSlot(1, true)
  expect(page.now()).toEqual(['aim', 'distance', null, null, null])
  expect(page.focused.at(-1)).toEqual({ slot: 1 })
  // A free slot leads to the hand, to the card where the player was.
  page.tapSlot(2, true)
  expect(page.focused.at(-1)).toEqual({ card: 'distance' })
  page.takeOut(1, 'slot')
  expect(page.focused.at(-1)).toEqual({ slot: 1 })
  const full = table(['aim', 'distance', 'far', 'flag', 'safe'])
  full.tapCard(full.card('calm'), true)
  expect(full.focused).toEqual([{ slot: 0 }])
})

it('lets her wonder about two cards that pull apart, and takes both all the same', () => {
  const page = table(['quick'])
  page.lay('safe', 1)
  expect(page.now()).toEqual(['quick', 'safe', null, null, null])
  expect(page.react).toHaveBeenLastCalledWith('wonder')
  expect(page.said.at(-1)).toBe(t.two)
  expect(page.news.value).toContain('pull apart.')
  page.strength(1, true)
  expect(page.now()).toEqual(['quick', 'safe:light', null, null, null])
  expect(page.config.value.weights.damage).toBe(2)
  page.lay('safe:light', 2)
  expect(page.now()).toEqual(['quick', null, 'safe:light', null, null])
  page.strength(2, false)
  expect(page.config.value.weights.damage).toBe(3)
  page.clear()
  expect(page.now()).toEqual([null, null, null, null, null])
  expect(page.config.value.weights).toEqual(defaultConfig().weights)
})

it('tells a screen reader the same thing twice, if it happens twice', () => {
  const page = table()
  page.announce(t.dropped)
  const once = page.news.value
  page.announce(t.dropped)
  expect(page.news.value).not.toBe(once)
  expect(page.news.value.trim()).toBe(t.dropped)
})

it.each(['en', 'fr'] as const)('switches from manual tuning on placement, never on a cancelled pick, in %s', lang => {
  const page = table([], lang)
  page.config.value = setReward(page.config.value, 'time', 2)
  page.tapCard(page.card('quick'), false)
  page.cancel(false)
  expect(page.config.value.weights.time).toBe(2)
  page.lay('quick', 4)
  expect(page.config.value.weights.time).toBe(10)
  expect(page.news.value).toContain(words[lang].laid(inLang(page.card('quick').name, lang), 4))
  page.takeOut(4)
  expect(page.said.at(-1)).toBe(words[lang].empty)
})

it.each(['en', 'fr'] as const)('suggests a goal for the selected level without changing the plan in %s', lang => {
  const page = table(['calm:light', 'safe'], lang)
  for (const course of courses) {
    const plan = chooseCourse(page.config.value, course)
    page.config.value = plan
    page.hello()
    const hint = courseHint(plan, lang)
    expect(page.said.at(-1)).toBe(hint)
    expect(cards.some(card => hint.includes(inLang(card.name, lang)))).toBe(true)
    expect(courseLabel(plan, lang)).toContain('2 ')
    expect(page.now()).toEqual(['calm:light', 'safe', null, null, null])
    expect(page.config.value.extras).toEqual({ jumpy: .5 })
  }
})

it('offers Light for hard hits and notices a goal that is already in play', () => {
  const plan = chooseCourse(defaultConfig(), 'random')
  expect(courseHint(plan, 'en')).toContain('on Light')
  expect(courseHint(plan, 'fr')).toContain('sur Léger')
  expect(courseHint(deal(plan, ['safe:light']), 'en')).toContain('is in a slot')
  expect(courseHint(deal(plan, ['safe']), 'fr')).toContain('déjà en jeu')
})
