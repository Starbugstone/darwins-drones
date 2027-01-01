import { expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { defaultConfig, type Lang } from '../types'
import { cards, inLang, pulls } from './list'
import { cardsOf, deal, place, setReward, type Slots } from './plan'
import { useTable, type Spot } from './table'
import { words } from './words'

const t = words.en
function table(start: Slots = [], lang: Lang = 'en') {
  const config = ref(deal(defaultConfig(), [0, 1, 2].map(i => start[i] ?? null))), focused: Spot[] = [], said: string[] = [], react = vi.fn(), landed = vi.fn()
  const hands = useTable({
    config: () => config.value, lang: () => lang, deal: next => { config.value = deal(config.value, next) },
    focus: spot => { focused.push(spot) }, say: text => { said.push(text) }, react, landed,
  })
  return { ...hands, config, focused, said, react, landed, card: (id: string) => cards.find(card => card.id === id)!, now: () => cardsOf(config.value) }
}

it('lays a card with two taps, in either order, and takes it out with one', () => {
  const page = table()
  page.tapCard(page.card('middle'), false)
  expect(page.picked.value).toEqual({ ref: 'middle', from: undefined })
  expect(page.now()).toEqual([null, null, null])
  page.tapSlot(1, false)
  expect(page.now()).toEqual([null, 'middle', null])
  expect(page.said).toEqual(['Right in the middle, like a dart!'])
  expect(page.react).toHaveBeenLastCalledWith('admire')
  expect(page.landed).toHaveBeenLastCalledWith(1)
  // An empty slot first, then its card.
  page.tapSlot(2, false)
  expect(page.target.value).toBe(2)
  page.tapCard(page.card('distance'), false)
  expect(page.now()).toEqual([null, 'middle', 'distance'])
  expect([page.picked.value, page.target.value]).toEqual([undefined, undefined])
  // A card that lies in a slot has only one thing to do in the hand.
  page.tapCard(page.card('middle'), false)
  expect(page.now()).toEqual([null, null, 'distance'])
  expect(page.said.at(-1)).toBe('Okay, without “Through the middle”.')
  page.takeOut(2)
  expect(page.said.at(-1)).toBe(t.empty)
})

it('lays the same card with a second tap while a slot is free', () => {
  const page = table(['distance'])
  page.tapCard(page.card('middle'), false)
  page.tapCard(page.card('middle'), false)
  expect(page.now()).toEqual(['distance', 'middle', null])
  const full = table(['distance', 'calm', 'rest'])
  full.tapCard(full.card('middle'), false)
  full.tapCard(full.card('middle'), false)
  // It could mean any of the three, so it stays in the hand.
  expect(full.now()).toEqual(['distance', 'calm', 'rest'])
  expect(full.picked.value).toBeTruthy()
  full.tapSlot(0, false)
  expect(full.now()).toEqual(['middle', 'calm', 'rest'])
  expect(full.news.value).toContain('Keep your distance is back in your hand.')
})

it('moves a card between slots and swaps two of them, without greeting them again', () => {
  const page = table(['middle', 'distance'])
  page.tapSlot(0, false)
  expect(page.picked.value).toEqual({ ref: 'middle', from: 0 })
  page.tapSlot(1, false)
  expect(page.now()).toEqual(['distance', 'middle', null])
  page.lay('distance', 2)
  expect(page.now()).toEqual([null, 'middle', 'distance'])
  expect(page.said).toEqual([])
  expect(page.news.value.trim()).toBe(t.moved)
  // On its own slot a card just goes down again.
  page.tapSlot(1, false)
  page.tapSlot(1, false)
  expect([page.now(), page.picked.value]).toEqual([[null, 'middle', 'distance'], undefined])
})

it('leads the keyboard from the card to a slot and back', () => {
  const page = table(['middle'])
  page.tapCard(page.card('distance'), true)
  expect(page.focused).toEqual([{ slot: 1 }])
  expect(page.news.value).toContain(t.keys)
  page.cancel(true)
  expect(page.focused.at(-1)).toEqual({ card: 'distance' })
  expect(page.news.value).toBe(t.dropped)
  page.tapCard(page.card('distance'), true)
  page.tapSlot(1, true)
  expect(page.now()).toEqual(['middle', 'distance', null])
  expect(page.focused.at(-1)).toEqual({ slot: 1 })
  // A free slot leads to the hand, to the card where the player was.
  page.tapSlot(2, true)
  expect(page.focused.at(-1)).toEqual({ card: 'distance' })
  page.takeOut(1, 'slot')
  expect(page.focused.at(-1)).toEqual({ slot: 1 })
  const full = table(['middle', 'distance', 'rest'])
  full.tapCard(full.card('calm'), true)
  expect(full.focused).toEqual([{ slot: 0 }])
})

it('turns a card in the hand and in a slot, and remembers its side', () => {
  const page = table(), up = page.card('up')
  expect(page.refOf(up)).toBe('up-')
  page.turn(up, '+')
  expect(page.refOf(up)).toBe('up+')
  expect(page.said).toEqual([])
  page.tapCard(up, false)
  page.turn(up, '-')
  expect(page.picked.value?.ref).toBe('up-')
  page.tapSlot(0, false)
  expect(page.now()).toEqual(['up-', null, null])
  page.turn(up, '+')
  expect(page.now()).toEqual(['up+', null, null])
  expect(page.react).toHaveBeenLastCalledWith('wow')
  expect(page.said.at(-1)).toBe(inLang(up.faces[1]!.say, 'en'))
  const { length } = page.said
  page.turn(up, '+')
  expect(page.said).toHaveLength(length)
  page.takeOut(0)
  expect(page.refOf(up)).toBe('up+')
})

it('lets her wonder about two cards that pull apart, and takes both all the same', () => {
  const page = table(['quick'])
  page.lay('lazy', 1)
  expect(page.now()).toEqual(['quick', 'lazy', null])
  expect(page.react).toHaveBeenLastCalledWith('wonder')
  expect(page.said.at(-1)).toBe(t.two)
  expect(page.news.value).toContain('pull apart.')
  page.hello(false)
  expect(page.said.at(-1)).toBe(t.two)
})

it('tells a screen reader the same thing twice, if it happens twice', () => {
  const page = table()
  page.announce(t.dropped)
  const once = page.news.value
  page.announce(t.dropped)
  expect(page.news.value).not.toBe(once)
  expect(page.news.value.trim()).toBe(t.dropped)
})

it('speaks of the usual rewards only if nothing else counts', () => {
  const page = table(['middle'])
  page.config.value = setReward(page.config.value, 'finish', 2)
  page.takeOut(0)
  expect(page.said).toEqual([t.without('Through the middle')])
  page.config.value = deal(defaultConfig(), ['middle', null, null])
  page.takeOut(0)
  expect(page.said.at(-1)).toBe(t.empty)
})

it.each(['en', 'fr'] as const)('says so when a slider keeps its own value, and never that the player moved it, in %s', lang => {
  const page = table([], lang), w = words[lang]
  // An old goal made the time count twice. The card changes nothing about that.
  page.config.value = setReward(page.config.value, 'time', 2)
  page.lay('quick', 0)
  expect(page.config.value.weights.time).toBe(2)
  expect([page.said.at(-1), page.react.mock.lastCall]).toEqual([w.stuck, ['wonder']])
  expect(page.news.value).toBe(w.laid(inLang(page.card('quick').name, lang), 0) + ' ' + w.cardEdited)
  expect([w.cardEdited, w.yours, w.edited, w.hands(2)].join()).not.toMatch(/you\b|yourself|by hand|vous|à la main/i)
  // Turning a card in its slot tells the same.
  page.config.value = setReward(page.config.value, 'up', 2)
  page.lay('up-', 1)
  page.turn(page.card('up'), '+')
  expect([page.said.at(-1), page.react.mock.lastCall]).toEqual([w.stuck, ['wonder']])
  expect(page.news.value).toContain(w.cardEdited)
})

it('tells a screen reader that two cards pull apart, also after turning one', () => {
  const [a, b] = pulls.find(([a, b]) => [a, b].some(ref => place(ref)!.card.faces.length > 1))!, two = place(a)!.card.faces.length > 1 ? a : b, other = two === a ? b : a
  const { card, face } = place(two)!, back = card.faces.find(one => one !== face)!, page = table([other, card.id + back.mark])
  page.turn(card, face.mark)
  expect(page.said.at(-1)).toBe(t.two)
  expect(page.news.value).toContain(t.pull(inLang(card.name, 'en'), inLang(place(other)!.card.name, 'en')))
})
