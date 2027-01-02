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
  expect(page.now()).toEqual([null, null])
  page.tapSlot(1, false)
  expect(page.now()).toEqual([null, 'aim'])
  expect(page.said).toEqual(['Aim for the centre of each gate'])
  expect(page.react).toHaveBeenLastCalledWith('admire')
  expect(page.landed).toHaveBeenLastCalledWith(1)
  // An empty slot first, then its card.
  page.tapSlot(0, false)
  expect(page.target.value).toBe(0)
  page.tapCard(page.card('distance'), false)
  expect(page.now()).toEqual(['distance', 'aim'])
  expect([page.picked.value, page.target.value]).toEqual([undefined, undefined])
  // A card that lies in a slot has only one thing to do in the hand.
  page.tapCard(page.card('aim'), false)
  expect(page.now()).toEqual(['distance', null])
  expect(page.said.at(-1)).toBe('Okay, without “Bullseye”.')
  page.takeOut(0)
  expect(page.said.at(-1)).toBe(t.empty)
})

it('explains the new goal on each flip and restores the original goal on flipping back', () => {
  const page = table(['turn:2', 'far'])
  for (const [ref, goal] of [['turn:flip:2', 'Make sharp turns'], ['turn:2', 'Make gentle turns']]) {
    page.flip(0)
    expect(page.now()).toEqual([ref, 'far'])
    expect(page.said.at(-1)).toBe(goal)
    expect(page.news.value).toContain(goal)
  }
})

it('lays the same card with a second tap while a slot is free', () => {
  const page = table(['distance'])
  page.tapCard(page.card('aim'), false)
  page.tapCard(page.card('aim'), false)
  expect(page.now()).toEqual(['distance', 'aim'])
  const full = table(['distance', 'calm'])
  full.tapCard(full.card('aim'), false)
  full.tapCard(full.card('aim'), false)
  // It could mean either slot, so it stays in the hand.
  expect(full.now()).toEqual(['distance', 'calm'])
  expect(full.picked.value).toBeTruthy()
  full.tapSlot(0, false)
  expect(full.now()).toEqual(['aim', 'calm'])
  expect(full.news.value).toContain('Personal Space is back in your hand.')
})

it('moves a card between slots and swaps two of them, without greeting them again', () => {
  const page = table(['aim', 'distance'])
  page.tapSlot(0, false)
  expect(page.picked.value).toEqual({ ref: 'aim', from: 0 })
  page.tapSlot(1, false)
  expect(page.now()).toEqual(['distance', 'aim'])
  expect(page.now()).toEqual(['distance', 'aim'])
  expect(page.said).toEqual([])
  expect(page.news.value.trim()).toBe(t.moved)
  // On its own slot a card just goes down again.
  page.tapSlot(1, false)
  page.tapSlot(1, false)
  expect([page.now(), page.picked.value]).toEqual([['distance', 'aim'], undefined])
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
  expect(page.now()).toEqual(['aim', 'distance'])
  expect(page.focused.at(-1)).toEqual({ slot: 1 })
  // A free slot leads to the hand, to the card where the player was.
  page.takeOut(1)
  page.tapSlot(1, true)
  expect(page.focused.at(-1)).toEqual({ card: 'distance' })
  page.cancel(true)
  expect(page.focused.at(-1)).toEqual({ slot: 1 })
  const full = table(['aim', 'distance'])
  full.tapCard(full.card('calm'), true)
  expect(full.focused).toEqual([{ slot: 0 }])
})

it('lets her wonder about two cards that pull apart, and takes both all the same', () => {
  const page = table(['quick'])
  page.lay('safe', 1)
  expect(page.now()).toEqual(['quick', 'safe'])
  expect(page.react).toHaveBeenLastCalledWith('wonder')
  expect(page.said.at(-1)).toBe(t.two)
  expect(page.news.value).toContain('pull apart.')
  page.balance(-1)
  expect(page.now()).toEqual(['quick', 'safe:2'])
  expect(page.config.value.weights.damage).toBe(1.5)
  page.flip(1)
  expect(page.config.value.weights.damage).toBe(-1.5)
  page.balance(2)
  expect(page.config.value.weights.time).toBe(1)
  expect(page.config.value.weights.damage).toBe(-3)
  page.takeOut(1)
  expect(page.config.value.weights.time).toBe(3)
  page.clear()
  expect(page.now()).toEqual([null, null])
  expect(Object.values(page.config.value.weights)).toEqual(Array(8).fill(0))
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
  page.lay('quick', 1)
  expect(page.config.value.weights.time).toBe(3)
  expect(page.news.value).toContain(words[lang].laid(inLang(page.card('quick').name, lang), 1))
  page.takeOut(1)
  expect(page.said.at(-1)).toBe(words[lang].empty)
})

it.each(['en', 'fr'] as const)('suggests a goal for the selected level without changing the plan in %s', lang => {
  const page = table(['calm:2', 'safe'], lang)
  for (const course of courses) {
    const plan = chooseCourse(page.config.value, course)
    page.config.value = plan
    page.hello()
    const hint = courseHint(plan, lang)
    expect(page.said.at(-1)).toBe(hint)
    expect(cards.some(card => hint.includes(inLang(card.name, lang)))).toBe(true)
    expect(courseLabel(plan, lang)).toContain('2 ')
    expect(page.now()).toEqual(['calm:2', 'safe'])
    expect(page.config.value.extras).toEqual({ jumpy: .5 })
  }
})

it.each([[-2, 3, 1], [-1, 3, 1.5], [0, 3, 3], [1, 1.5, 3], [2, 1, 3]])(
  'sets the relative strength at position %i without changing either sign', (at, time, damage) => {
    const page = table(['quick:flip', 'safe'])
    page.balance(at)
    expect(page.config.value.weights).toMatchObject({ time: -time, damage })
    expect(page.ratio.value).toBe((1 + Math.max(0, -at)) + ' ∶ ' + (1 + Math.max(0, at)))
  })
