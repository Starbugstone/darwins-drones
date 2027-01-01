import { computed, reactive, ref } from 'vue'
import type { Config, Lang } from '../types'
import type { ActName } from '../workshop/performance'
import { cards, inLang, type Card, type Face } from './list'
import { cardName, cardsOf, deal as dealt, ownRewards, place, pullIn, pullOf, type Slots } from './plan'
import { words } from './words'

/** Where the focus goes after a step. */
export type Spot = { card: string } | { slot: number }
interface Hands {
  config: () => Config
  lang: () => Lang
  deal: (slots: Slots) => void
  focus: (spot: Spot) => void
  /** Pip's answer. */
  say: (text: string) => void
  react: (act: ActName) => void
  /** A card has landed in this slot. */
  landed: (slot: number) => void
}

/** Choosing a card and a slot, the same way for a drag, a tap and the keyboard. */
export function useTable({ config, lang, deal, focus, say, react, landed }: Hands) {
  const t = computed(() => words[lang()])
  const slots = computed(() => cardsOf(config()))
  /** The side that a card with two of them shows. In a slot, the plan knows it. */
  const sides = reactive<Record<string, Face['mark']>>({})
  /** The card that the player holds. `from` is its slot, if it lies in one. */
  const picked = ref<{ ref: string; from?: number }>()
  /** An empty slot that waits for a card. */
  const target = ref<number>()
  /** The one card of the hand that Tab reaches. */
  const current = ref(cards[0]!.id)
  const news = ref('')

  /** A screen reader only reads what changes. */
  function announce(text: string) { news.value = news.value === text ? text + '\u00a0' : text }
  const slotOf = (id: string) => slots.value.findIndex(one => place(one)?.card.id === id)
  function refOf(card: Card) {
    const at = slotOf(card.id)
    return at >= 0 ? slots.value[at]! : card.id + (sides[card.id] ?? card.faces[0].mark)
  }
  const nameOf = (ref: string) => cardName(place(ref)!, lang())
  const change = (make: (next: (string | null)[]) => void) => {
    const next = [...slots.value]
    make(next)
    picked.value = target.value = undefined
    deal(next)
    return next
  }

  function pick(ref: string, from: number | undefined, keys: boolean) {
    picked.value = { ref, from }
    target.value = undefined
    if (from === undefined) current.value = place(ref)!.card.id
    announce(t.value.picked(nameOf(ref), keys ? t.value.keys : from === undefined ? t.value.now : t.value.other + ' ' + t.value.take.toLowerCase() + '.'))
    const free = slots.value.indexOf(null)
    if (keys) focus({ slot: from ?? (free < 0 ? 0 : free) })
  }
  function cancel(back: boolean) {
    const held = picked.value, waiting = target.value
    picked.value = target.value = undefined
    if (held) announce(t.value.dropped)
    if (!back) return
    if (held) focus(held.from === undefined ? { card: place(held.ref)!.card.id } : { slot: held.from })
    else if (waiting !== undefined) focus({ slot: waiting })
  }
  /** What a card in a slot really does. A slider with its own value stays as it is, whatever the card says. */
  function truth(ref: string, next: Slots) {
    const { card, face } = place(ref)!, pull = pullOf(ref, next), l = lang(), w = t.value
    const stuck = ownRewards(dealt(config(), next)).some(key => face.moves[key])
    return {
      doubt: stuck || !!pull, said: stuck ? w.stuck : pull ? w.two : inLang(face.say, l), does: stuck ? w.cardEdited : inLang(face.short, l) + '.',
      pulls: pull && w.pull(inLang(card.name, l), inLang(pull.other.card.name, l)) + ' ' + inLang(pull.why, l),
    }
  }
  /** What Pip says and does about the card that she just got. */
  function greet(ref: string, slot: number, next: Slots, old?: string | null) {
    const { doubt, said, does, pulls } = truth(ref, next)
    react(doubt ? 'wonder' : place(ref)!.card.react)
    say(said)
    announce([t.value.laid(nameOf(ref), slot), does, old && t.value.replaced(nameOf(old)), pulls].filter(Boolean).join(' '))
  }
  function lay(ref: string, slot: number, back = true) {
    const from = slotOf(place(ref)!.card.id), old = slots.value[slot]
    if (from === slot) {
      picked.value = target.value = undefined
      if (back) focus({ slot })
      return
    }
    const next = change(next => {
      if (from >= 0) next[from] = old ?? null
      next[slot] = ref
    })
    if (back) focus({ slot })
    landed(slot)
    if (from >= 0) announce(t.value.moved)
    else greet(ref, slot, next, old)
  }
  function takeOut(slot: number, back?: 'card' | 'slot') {
    const ref = slots.value[slot]
    if (!ref) return
    const next = change(next => { next[slot] = null })
    if (back) focus(back === 'card' ? { card: place(ref)!.card.id } : { slot })
    react('glance')
    const text = next.some(Boolean) || ownRewards(config()).length ? t.value.without(inLang(place(ref)!.card.name, lang())) : t.value.empty
    say(text)
    announce(text)
  }

  function tapCard(card: Card, keys: boolean) {
    const at = slotOf(card.id), ref = refOf(card)
    if (at >= 0) return takeOut(at, 'card')
    if (target.value !== undefined) return lay(ref, target.value)
    if (picked.value?.ref === ref) {
      const free = slots.value.indexOf(null)
      return free >= 0 ? lay(ref, free) : announce(t.value.now)
    }
    pick(ref, undefined, keys)
  }
  function tapSlot(slot: number, keys: boolean) {
    const held = picked.value, ref = slots.value[slot]
    if (held) return held.from === slot ? cancel(keys) : lay(held.ref, slot)
    if (ref) return pick(ref, slot, keys)
    if (target.value === slot) return cancel(keys)
    target.value = slot
    announce(t.value.first)
    if (keys) focus({ card: current.value })
  }
  function turn(card: Card, mark: Face['mark']) {
    if (refOf(card) === card.id + mark) return
    const at = slotOf(card.id), ref = card.id + mark, { face } = place(ref)!
    sides[card.id] = mark
    if (picked.value?.ref && place(picked.value.ref)!.card.id === card.id) picked.value = { ...picked.value, ref }
    if (at < 0) return announce(nameOf(ref) + '. ' + inLang(face.short, lang()) + '.')
    const { doubt, said, does, pulls } = truth(ref, change(next => { next[at] = ref }))
    react(doubt ? 'wonder' : mark === '+' ? 'wow' : 'glance')
    say(said)
    announce([nameOf(ref) + '.', does, pulls].filter(Boolean).join(' '))
  }
  /** Her first words on this screen. */
  function hello(wide: boolean) {
    const first = slots.value.find(Boolean)
    say(first ? pullIn(slots.value) ? t.value.two : truth(first, slots.value).said : wide ? t.value.dragWide : t.value.drag)
  }

  return { slots, picked, target, current, news, announce, slotOf, refOf, pick, cancel, lay, takeOut, tapCard, tapSlot, turn, hello }
}
export type Table = ReturnType<typeof useTable>
