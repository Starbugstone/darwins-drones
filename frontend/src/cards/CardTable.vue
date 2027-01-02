<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Icon from '../components/Icon.vue'
import type { Look } from '../guest'
import type { Config, Lang } from '../types'
import type { ActName } from '../workshop/performance'
import CardArt from './CardArt.vue'
import PartIcon from './PartIcon.vue'
import { useDrag } from './drag'
import { cards, cardsIn, groups, inLang, partNames, parts, type Card, type Part } from './list'
import { balanceOf, cardName, cardRef, slotCount, place, pullIn, pullOf, type Placed, type Slots } from './plan'
import { useTable, type Spot } from './table'
import { cardGoal, words } from './words'

/** The slots and the hand. It has two roots, one for each side of the page. */
const props = defineProps<{
  config: Config; lang: Lang; look: Look; wide: boolean; reduced: boolean
  pip: { say: (text: string) => void; react: (act: ActName) => void; watchOut: (x: number, y: number) => void; touch: () => void; chime: () => void }
}>()
const emit = defineEmits<{ deal: [slots: Slots]; ask: [card: string] }>()
const t = computed(() => words[props.lang])
const slotsRoot = ref<HTMLElement>(), hand = ref<HTMLElement>()
const page = () => slotsRoot.value?.closest<HTMLElement>('.card-page') ?? undefined

async function focus(spot: Spot) {
  await nextTick()
  const found = page()?.querySelector<HTMLElement>('card' in spot ? `[data-card="${spot.card}"] .face` : `[data-slot="${spot.slot}"] > button`)
  found?.focus({ preventScroll: true })
  if ('card' in spot) found?.closest('.card')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
async function landed(slot: number) {
  props.pip.chime()
  await nextTick()
  if (!props.reduced) slotsRoot.value?.querySelector(`[data-slot="${slot}"]`)?.animate?.([{ transform: 'scale(1.14)' }, { transform: 'scale(.96)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' })
}
const table = useTable({
  config: () => props.config, lang: () => props.lang, deal: next => emit('deal', next), focus, landed, say: text => props.pip.say(text), react: act => props.pip.react(act),
})
const { slots, picked, target, current, news } = table

const root = ref<HTMLElement>()
const { dragging, press, stop, justDropped } = useDrag(root, {
  at(element) {
    if (!element.closest('.face, .well')) return
    const item = element.closest<HTMLElement>('[data-card], [data-slot]')
    if (item?.dataset.slot !== undefined) {
      const from = Number(item.dataset.slot), ref = slots.value[from]
      return ref ? { ref, from, item } : undefined
    }
    const card = cards.find(({ id }) => id === item?.dataset.card)
    return card && item && table.slotOf(card.id) < 0 ? { ref: card.id, item } : undefined
  },
  wide: () => props.wide, still: () => props.reduced,
  lifted() {
    table.picked.value = table.target.value = undefined
    props.pip.touch()
  },
  moved: (x, y) => props.pip.watchOut(x, y),
  over: slot => { if (slot !== undefined && slot !== dragging.value?.from) props.pip.react('wow') },
  dropped({ ref, from }, slot) {
    if (slot !== undefined) table.lay(ref, slot, false)
    else if (from !== undefined) table.takeOut(from)
    else table.announce(t.value.dropped)
  },
})
/** A drop can end in a pointer click on what lies under it. A key press is a new choice. */
function mute(event: MouseEvent) {
  if (byKey(event) || !justDropped()) return
  event.stopPropagation()
  event.preventDefault()
}

const byKey = (event: MouseEvent) => !event.detail
const pull = computed(() => pullIn(slots.value))
const heldPull = computed(() => picked.value && picked.value.from === undefined ? pullOf(picked.value.ref, slots.value) : undefined)
const lit = (i: number) => !!dragging.value && dragging.value.from !== i || !!picked.value && picked.value.from !== i
const pullsHere = (ref: string | null) => {
  const lifted = dragging.value?.from === undefined ? dragging.value?.ref : undefined
  return !!ref && (lifted ? pullOf(lifted, slots.value)?.other.ref === ref : !!pullOf(ref, slots.value))
}
const goal = (one: Placed) => cardGoal(one.face, props.config.style, props.lang)
const sides = (one: Placed) => [place(one.card.id)!, place(cardRef(one.card.id, true))!]
function slotLabel(ref: string | null, i: number) {
  const one = place(ref)
  if (!one) return t.value.slot(i) + ', ' + (lit(i) ? t.value.put : t.value.free)
  const other = pullOf(one.ref, slots.value)
  return t.value.slot(i) + (props.lang === 'fr' ? '\u00a0: ' : ': ') + cardName(one, props.lang) + '. ' + goal(one) +
    (other ? '. ' + t.value.pullShort(inLang(other.other.card.name, props.lang)) : '') + (lit(i) ? '. ' + t.value.swap : '')
}
const facing = (card: Card) => place(slots.value[table.slotOf(card.id)] ?? card.id)!

/* The part of the hand in view, for the tabs. */
const shown = ref<Part>('flight')
let asked: { part: Part; until: number } | undefined
function spy() {
  const box = hand.value
  if (!box) return
  if (asked && performance.now() < asked.until) return
  const at = box.getBoundingClientRect(), end = props.wide ? box.scrollTop + box.clientHeight >= box.scrollHeight - 4 : box.scrollLeft + box.clientWidth >= box.scrollWidth - 4
  let here: Part = 'flight'
  for (const part of box.querySelectorAll<HTMLElement>('[data-part]')) {
    const { top, left } = part.getBoundingClientRect()
    if (props.wide ? top - at.top < 60 : left - at.left < at.width * .4) here = part.dataset.part as Part
  }
  shown.value = end && (props.wide ? box.scrollTop : box.scrollLeft) > 0 ? 'control' : here
}
function goTo(part: Part) {
  const box = hand.value, found = box?.querySelector<HTMLElement>(`[data-part="${part}"]`)
  if (!box || !found) return
  asked = { part, until: performance.now() + 900 }
  shown.value = part
  current.value = cardsIn(part)[0]!.id
  const at = box.getBoundingClientRect(), to = found.getBoundingClientRect()
  box.scrollBy({ top: props.wide ? to.top - at.top : 0, left: props.wide ? 0 : to.left - at.left - 8, behavior: props.reduced ? 'auto' : 'smooth' })
}

/** The arrow keys walk through the hand, also up and down where it has rows. */
function step(key: string, id: string) {
  const all = [...hand.value!.querySelectorAll<HTMLElement>('[data-card]')], at = all.findIndex(item => item.dataset.card === id)
  if (key === 'Home') return all[0]
  if (key === 'End') return all.at(-1)
  if (key === 'ArrowLeft' || key === 'ArrowRight') return all[at + (key === 'ArrowLeft' ? -1 : 1)]
  if (!props.wide || key !== 'ArrowUp' && key !== 'ArrowDown') return
  const from = all[at]!.getBoundingClientRect(), way = key === 'ArrowUp' ? -1 : 1
  return all.map(item => ({ item, box: item.getBoundingClientRect() })).filter(({ box }) => (box.top - from.top) * way > 8)
    .sort((a, b) => Math.abs(a.box.top - b.box.top) > 8 ? (a.box.top - b.box.top) * way : Math.abs(a.box.left - from.left) - Math.abs(b.box.left - from.left))[0]?.item
}
/** Escape first lays down what is in hand. With empty hands it leaves the page. A mouse can hold a card while nothing has the focus. */
function escape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || page()?.inert) return
  if (stop()) table.announce(t.value.dropped)
  else if (picked.value || target.value !== undefined) table.cancel(true)
  else return
  event.preventDefault()
  event.stopPropagation()
}
function key(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const item = (event.target as Element).closest<HTMLElement>('[data-card], [data-slot]'), card = item?.dataset.card, slot = item?.dataset.slot === undefined ? undefined : Number(item.dataset.slot)
  const ref = slot === undefined ? undefined : slots.value[slot]
  if (event.key === '?' && (card || ref)) emit('ask', card ?? place(ref)!.card.id)
  else if (slot !== undefined && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) void focus({ slot: (slot + (event.key === 'ArrowLeft' ? slotCount - 1 : 1)) % slotCount })
  else if (slot !== undefined && ref && (event.key === 'Delete' || event.key === 'Backspace')) table.takeOut(slot, 'slot')
  else if (card) {
    const next = step(event.key, card)
    if (!next) return
    current.value = next.dataset.card!
    void focus({ card: current.value })
  } else return
  event.preventDefault()
}

onMounted(() => {
  root.value = page()
  root.value?.addEventListener('pointerdown', press)
  root.value?.addEventListener('click', mute, true)
  root.value?.addEventListener('keydown', key)
  addEventListener('keydown', escape, true)
  for (const type of ['contextmenu', 'dragstart']) root.value?.addEventListener(type, plain)
  table.hello()
  spy()
})
/** A long press on a card lifts it. The browser's own menu and picture drag would get in the way. */
function plain(event: Event) { if (event.type === 'dragstart' || (event.target as Element).closest('[data-card], [data-slot]')) event.preventDefault() }
onBeforeUnmount(() => {
  root.value?.removeEventListener('pointerdown', press)
  root.value?.removeEventListener('click', mute, true)
  root.value?.removeEventListener('keydown', key)
  removeEventListener('keydown', escape, true)
  for (const type of ['contextmenu', 'dragstart']) root.value?.removeEventListener(type, plain)
})
// Turning a phone changes which way a card comes off.
watch(() => props.wide, () => { stop(); void nextTick(spy) })
defineExpose({ table })
</script>

<template>
  <section ref="slotsRoot" class="table" :class="{ dragging, reduced }" :aria-label="t.title(look.name)">
    <ol class="slots">
      <li v-for="(one, i) in slots" :key="i" class="slot" :data-slot="i" :data-ref="one ?? ''"
        :class="{ full: one, lit: lit(i), over: dragging?.over === i, target: target === i, picked: picked?.from === i, pulls: pullsHere(one), lifted: dragging?.from === i }"
        :style="one ? { '--tone': groups[place(one)!.card.group].color } : undefined">
        <button v-if="!one" type="button" class="well" :aria-label="slotLabel(one, i)" @click="table.tapSlot(i, byKey($event))">
          <svg class="paw" aria-hidden="true"><use href="#card-paw" /></svg><em v-if="lit(i) || target === i">{{ i + 1 }}</em>
        </button>
        <template v-else>
          <button type="button" class="face" :aria-label="slotLabel(one, i)" :aria-pressed="picked?.from === i" @click="table.tapSlot(i, byKey($event))">
            <span v-for="side in sides(place(one)!)" :key="side.ref" class="side" :class="{ reversed: side.reversed }"
              :aria-hidden="side.reversed !== place(one)!.reversed">
              <CardArt :of="side" :look /><b>{{ inLang(side.card.name, lang) }}</b>
              <small>{{ goal(side) }}</small>
              <span v-if="!lit(i)" class="strength">{{ side.reversed ? t.flipped : t.normalFace }}</span>
              <em v-else>{{ i + 1 }}</em>
            </span>
          </button>
          <button type="button" class="ask" :data-ask="place(one)!.card.id" :aria-label="t.ask(inLang(place(one)!.card.name, lang))" @click="emit('ask', place(one)!.card.id)">?</button>
          <button type="button" class="cut" :aria-label="t.out(inLang(place(one)!.card.name, lang))" @click="table.takeOut(i, 'slot')"><Icon name="close" /></button>
        </template>
      </li>
    </ol>
    <label v-if="slots.every(Boolean)" class="balance">
      <span>{{ t.balance }}</span>
      <input type="range" min="-2" max="2" step="1" :value="balanceOf(slots)" :aria-valuetext="table.ratio.value"
        @input="table.balance(Number(($event.target as HTMLInputElement).value))">
      <output>{{ table.ratio.value }}</output>
    </label>
    <div class="status" data-testid="cards-status">
      <template v-if="picked">
        <span v-if="heldPull" class="amber"><Icon name="apart" />{{ t.pullShort(inLang(heldPull.other.card.name, lang)) }}.</span>
        <span v-else-if="picked.from === undefined">{{ t.now }}</span>
        <template v-else>
          <button type="button" class="link power" data-testid="flip" :aria-pressed="place(picked.ref)!.reversed"
            @click="table.flip(picked.from!)">{{ place(picked.ref)!.reversed ? t.restore : t.flip }}</button>
        </template>
        <button v-if="picked.from === undefined" type="button" class="link" @click="table.cancel(true)">{{ t.cancel }}</button>
        <button v-else type="button" class="link" @click="table.takeOut(picked.from, 'card')">{{ t.take }}</button>
      </template>
      <template v-else-if="target !== undefined"><span>{{ t.first }}</span><button type="button" class="link" @click="table.cancel(true)">{{ t.cancel }}</button></template>
      <template v-else-if="slots.some(Boolean)">
        <span v-if="pull"><b class="amber"><Icon name="apart" />{{ t.pull(inLang(pull.one.card.name, lang), inLang(pull.other.card.name, lang)) }}</b> {{ inLang(pull.why, lang) }} {{ t.both }}</span>
        <span v-else>{{ t.adjust }}</span>
        <button type="button" class="link" data-testid="clear-cards" @click="table.clear">{{ t.clearCards }}</button>
      </template>
      <span v-else>{{ t.guide }}</span>
    </div>
    <p class="unseen" role="status" aria-live="polite" data-testid="cards-news">{{ news }}</p>
  </section>

  <section class="hand" :class="{ dragging }">
    <nav class="tabs" :aria-label="t.title(look.name)">
      <button v-for="part in partNames" :key="part" type="button" :data-tab="part" :aria-current="shown === part ? 'true' : undefined" @click="goTo(part)"><PartIcon :of="part" /><span>{{ inLang(parts[part].name, lang) }}</span></button>
    </nav>
    <span id="card-how" class="unseen">{{ t.how }}</span>
    <div ref="hand" class="fan" @scroll.passive="spy">
      <section v-for="part in partNames" :key="part" :data-part="part">
        <h2>{{ inLang(parts[part].long, lang) }}</h2>
        <ul>
          <li v-for="card in cardsIn(part)" :key="card.id" class="card" :data-card="card.id" :data-reversed="facing(card).reversed" :style="{ '--tone': groups[card.group].color }"
            :class="{ used: table.slotOf(card.id) >= 0, lifted: dragging?.ref === card.id && dragging.from === undefined,
              picked: picked?.from === undefined && picked?.ref === card.id, pulls: table.slotOf(card.id) < 0 && pullOf(card.id, slots) }"
            @focusin="current = card.id">
            <button type="button" class="face" :tabindex="current === card.id ? 0 : -1" :aria-pressed="picked?.from === undefined && picked?.ref === card.id"
              :aria-describedby="table.slotOf(card.id) < 0 ? 'card-how' : undefined" @click="table.tapCard(card, byKey($event))">
              <CardArt :of="facing(card)" :look /><b>{{ inLang(card.name, lang) }}</b><small>{{ goal(facing(card)) }}</small>
              <span v-if="table.slotOf(card.id) >= 0" class="out"><Icon name="check" /><span class="unseen">{{ t.inSlot }}, </span>{{ t.tapOut }}</span>
            </button>
            <span v-if="table.slotOf(card.id) < 0 && pullOf(card.id, slots)" class="tug" aria-hidden="true"><Icon name="apart" /></span>
            <button type="button" class="ask" :data-ask="card.id" :tabindex="current === card.id ? 0 : -1" :aria-label="t.ask(inLang(card.name, lang))" @click="emit('ask', card.id)">?</button>
          </li>
        </ul>
      </section>
    </div>
  </section>
</template>

<style scoped>
/* At the top of its box, or it would make the page longer than the window. */
.unseen { position: absolute; top: 0; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.link { display: inline-flex; align-items: center; gap: .3rem; min-height: 2.75rem; padding: 0 .2rem; border: 0; background: none; color: var(--cyan); font-weight: 800; }
.link:hover { text-decoration: underline; }
.amber { color: var(--amber); }

/* ---------- The slots ---------- */
.table { position: relative; z-index: 2; grid-area: slots; padding: .4rem .85rem .35rem; }
.slots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .7rem; margin: 0; padding: 0; list-style: none; }
.slot { position: relative; height: 7.7rem; border-radius: .8rem; }
.well {
  position: relative; display: grid; place-items: center; width: 100%; height: 100%; padding: 0; border: 1px solid #7fb9e84d; border-radius: .8rem;
  background: radial-gradient(circle at 50% 42%, #2f6da85c, #0b1c3bb8 68%); box-shadow: inset 0 2px 14px #030a1f99;
}
.paw { width: 2.7rem; height: 2.7rem; fill: #8fd3ff; opacity: .3; }
.well:hover .paw { opacity: .5; }
.slot em { position: absolute; z-index: 2; left: 50%; bottom: .35rem; translate: -50%; padding: .12rem .5rem; border-radius: 1rem; background: var(--cyan); color: #06203a; font: 800 .74rem/1.35 var(--body); white-space: nowrap; }
.slot.lit :is(.well, .side) { border-color: var(--cyan); box-shadow: 0 0 0 1px var(--cyan), 0 0 18px #6de8ff66; }
.slot.lit .paw { opacity: .65; }
.slot.target .well { border-color: var(--amber); box-shadow: 0 0 0 1px var(--amber), 0 0 18px #ffce7566; }
.slot.target em { background: var(--amber); }
.slot.over { scale: 1.05; }
.slot.over :is(.well, .side) { border-color: white; background: #1c5478; box-shadow: 0 0 0 2px white, 0 0 26px var(--cyan); }
.balance { display: flex; justify-content: center; align-items: center; gap: .6rem; font-size: .85rem; font-weight: 700; margin-top: .3rem; }
.balance input { accent-color: var(--cyan); flex: 1; min-width: 4rem; max-width: 14rem; height: 1.65rem; margin: 0; }
.balance output { color: var(--cyan); font-variant-numeric: tabular-nums; }
.status {
  display: flex; flex-wrap: wrap; align-items: center; align-content: center; justify-content: center; gap: 0 .6rem; min-height: 3.5rem; padding-top: .2rem;
  color: #dceafe; font-size: .86rem; line-height: 1.32; text-align: center; text-wrap: balance;
}
.status .link { min-height: 2.1rem; }
.power { padding: .2rem .65rem; border: 1px solid var(--edge); border-radius: .6rem; }
.power[aria-pressed=true] { color: #071532; background: var(--cyan); }
.slot .strength { position: absolute; top: calc(var(--art) - 1.15rem); left: 50%; translate: -50%; border-radius: .4rem; padding: 0 .32rem; font-size: .68rem; line-height: 1.45; color: var(--tone); background: #05142ee6; }
.status svg { width: 1.1em; height: 1.1em; margin-right: .3em; vertical-align: -.2em; }
.status b { font-weight: 800; }

/* ---------- A card ---------- */
.card, .slot { --tone: var(--cyan); }
.card { position: relative; flex: none; width: 8.2rem; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.card .face, .side {
  position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; padding: 0; overflow: hidden; border: 2px solid color-mix(in srgb, var(--tone) 55%, #14264a);
  border-radius: .8rem; background: linear-gradient(#152850, #0b1a37); box-shadow: 0 4px 10px #03092199; line-height: 1.2; text-align: center; cursor: grab;
}
.face .card-art { flex: none; height: 5rem; border-bottom: 2px solid color-mix(in srgb, var(--tone) 55%, #14264a); }
.face b { display: grid; align-content: center; min-height: 2.3rem; padding: .22rem .3rem .05rem; font: 800 .89rem/1.14 var(--body); text-wrap: balance; }
.face small { padding: 0 .35rem .4rem; color: var(--muted); font-size: .75rem; font-weight: 600; line-height: 1.24; text-wrap: balance; }
.card:hover .face { border-color: var(--tone); }
.card.picked .face, .slot.picked .side { border-color: white; box-shadow: 0 0 0 2px white, 0 0 22px var(--tone); }
.card.picked { translate: 0 -.35rem; }
.card.used .face { border-style: dashed; box-shadow: none; cursor: pointer; }
.card.used .face > :not(.out, small) { opacity: .5; }
.card.used .card-art { filter: saturate(.35); }
.out {
  position: absolute; left: 50%; top: 3.05rem; translate: -50%; display: flex; align-items: center; gap: .25rem; padding: .16rem .6rem; border-radius: 1rem;
  background: var(--cyan); color: #06203a; font: 800 .78rem/1.3 var(--body); white-space: nowrap;
}
.lifted > * { opacity: .25; }
.pulls :is(.face, .side) { border-color: var(--amber); }
.tug { position: absolute; z-index: 2; left: .35rem; top: .35rem; display: grid; place-items: center; width: 1.6rem; height: 1.6rem; border-radius: 50%; background: var(--amber); color: #2a1703; pointer-events: none; }
.tug svg { width: 1.05rem; stroke-width: 2.6; }
/* The circle is small, and the button around it isn't. */
.ask, .cut { position: absolute; z-index: 3; top: -.1rem; right: -.1rem; display: grid; place-items: center; width: 2.75rem; height: 2.75rem; padding: 0; border: 0; border-radius: .8rem; background: none; color: white; font: 800 1rem/1 var(--body); }
:is(.ask, .cut)::before { content: ''; position: absolute; z-index: -1; inset: .45rem; border: 1.5px solid #bfe3ff; border-radius: 50%; background: #071532d9; }
:is(.ask, .cut):hover::before { background: #1f5f8a; }
.slot { --art: 4rem; }
.slot .face { display: block; position: relative; width: 100%; height: 100%; padding: 0; border: 0; border-radius: .8rem; background: none; perspective: 38rem; }
.slot .side { position: absolute; inset: 0; backface-visibility: hidden; }
.table:not(.reduced) .side { transition: transform .48s ease-in-out; }
.side[aria-hidden=true] { transform: rotateY(-180deg); pointer-events: none; }
.side.reversed[aria-hidden=true] { transform: rotateY(180deg); }
.slot .side.reversed, .card[data-reversed=true] .face { border-color: #ff6575; background: linear-gradient(#682337, #361528); }
.slot .reversed .strength { background: #951e36; color: white; }
.slot .reversed small, .card[data-reversed=true] small { color: #ffccd2; }
.slot .face .card-art { height: var(--art); }
.slot .face b { min-height: 0; padding-block: .2rem .1rem; font-size: min(.84rem, 3.9cqw); }
.slot small { padding-bottom: .15rem; color: #dceafe; }
.slot :is(.ask, .cut) { top: -.72rem; right: -.62rem; }
.slot .ask { right: auto; left: -.62rem; font-size: .92rem; }
.slot :is(.ask, .cut)::before { inset: .62rem; }
.slot .cut svg { width: .85em; }
.slot.lit .face em { bottom: auto; top: 3rem; }

/* The one in the air. */
.ghost { position: fixed; z-index: 12; min-height: 0; margin: 0; pointer-events: none; }
.ghost .face { box-shadow: 0 18px 34px #020617cc, 0 0 0 2px white; }
.ghost > :is(.ask, .cut, .tug), .ghost em { display: none; }
.dragging, .dragging * { cursor: grabbing !important; }

/* ---------- The hand ---------- */
.hand { position: relative; grid-area: hand; min-width: 0; background: var(--deck); border-top: 1px solid var(--edge); }
.tabs { display: flex; justify-content: space-between; padding: 0 .5rem; overflow-x: auto; scrollbar-width: none; }
.tabs button {
  position: relative; flex: 1 0 auto; display: grid; justify-items: center; align-content: center; gap: .1rem; min-height: 3.1rem; padding: .2rem .35rem;
  border: 0; background: none; color: var(--muted); font: 800 .74rem/1.2 var(--body);
}
.tabs button:hover, .tabs [aria-current] { color: white; }
.tabs [aria-current]::after { content: ''; position: absolute; inset: auto .5rem 0; height: 3px; border-radius: 3px; background: var(--cyan); }
.fan { position: relative; display: flex; gap: .2rem; padding: .65rem .75rem .6rem; overflow: auto hidden; overscroll-behavior-x: contain; scroll-padding-inline: 1rem; scrollbar-width: none; }
.fan section { flex: none; }
.fan section + section { padding-left: .35rem; }
.fan h2 { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); }
.fan ul { display: flex; gap: .55rem; height: 11.3rem; margin: 0; padding: 0 .55rem 0 0; list-style: none; }
.fan section:not(:last-child) ul { border-right: 1px solid var(--edge); }
.fan .face { touch-action: pan-x; }
.slot :is(.face, .well) { touch-action: none; }

/* Pip and the slots on the left, the hand on the right. The same sizes as `wide` in CardPage.vue. */
@media (min-width: 60.01rem), (min-width: 34rem) and (max-height: 33rem) {
  .hand { display: grid; grid-template-rows: auto minmax(0, 1fr); min-height: 0; border-top: 0; border-left: 1px solid var(--edge); }
  .tabs { padding: 0 1rem; border-bottom: 1px solid var(--edge); }
  .tabs button { font-size: .82rem; }
  .fan { display: block; padding: .2rem 1.1rem 1rem; overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: #3a5480 transparent; }
  .fan .face { touch-action: pan-y; }
  .fan h2 { position: static; width: auto; height: auto; margin: .9rem 0 .5rem; clip-path: none; font: italic 900 1.05rem var(--display); }
  .fan section + section { padding: 0; }
  .fan ul, .fan section:not(:last-child) ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(7.4rem, 1fr)); gap: .65rem; height: auto; padding: 0; border: 0; }
  .card { width: auto; min-height: 11.6rem; }
  .card.picked { translate: -.35rem 0; }
}
@media (min-width: 60.01rem) and (min-height: 33.01rem) {
  .table { justify-self: center; width: min(26rem, 100% - 2rem); padding: 0 0 .6rem; }
  .slots { gap: 1rem; }
  .slot { height: 11rem; }
  .slot { --art: 6.1rem; }
  .slot small { font-size: .86rem; }
  .slot .face b { font-size: clamp(.78rem, 1.25cqw, 1rem); }
  .paw { width: 3.8rem; height: 3.8rem; }
  .status { min-height: 3.1rem; font-size: .98rem; }
  .slot.lit .face em { top: 5.3rem; }
}

/* Keep the goals visible even on short screens. */
@container cards ((max-height: 39.5rem) and (max-width: 34rem)) or ((max-height: 42rem) and (min-height: 29.6rem) and (min-width: 34rem) and (max-width: 60rem)) {
  .slot { height: 6.7rem; }
  .slot { --art: 3.3rem; }
  .face .card-art { height: 4.1rem; }
  .fan ul { height: 10.5rem; }
  .fan { padding-block: .5rem; }
  .out { top: 2.2rem; }
  .slot.lit .face em { top: 2rem; }
  .tabs button { min-height: 2.75rem; }
  .status { min-height: 2.5rem; }
}
@container cards ((max-height: 37.5rem) and (max-width: 34rem)) or ((max-height: 38rem) and (min-height: 29.6rem) and (min-width: 34rem) and (max-width: 60rem)) {
  .fan ul { height: 8.9rem; }
  .card .face .card-art { height: 3.5rem; }
  .card .face b { min-height: 2.2rem; }
  .card small { font-size: .71rem; padding-bottom: .1rem; }
}
/* The hand still scrolls. */
@container cards (max-height: 33rem) and (max-width: 34rem) {
  .table { padding-block: .15rem; }
  .tabs { display: none; }
  .fan { padding-block: .25rem; }
  .status { min-height: 1.75rem; }
  .status .link { min-height: 1.5rem; }
}
@container cards (max-width: 21.5rem) {
  .card { width: 7.7rem; }
  .slots { gap: .5rem; }
  .status { gap: 0 .4rem; font-size: .78rem; }
  .tabs { padding: 0 .3rem; }
  .tabs button { padding-inline: .2rem; font-size: .69rem; }
}
/* A phone held sideways has no room for the tabs. The hand shows the names of its parts as it scrolls. */
@media (min-width: 34rem) and (max-height: 33rem) {
  .hand { grid-template-rows: minmax(0, 1fr); }
  .tabs { display: none; }
  .slot { height: 6.4rem; }
  .slot { --art: 3.1rem; }
  .status { min-height: 2.2rem; font-size: .8rem; }
  .slot.lit .face em { top: 1.8rem; }
}
@media (max-width: 33.99rem), (min-width: 34rem) and (max-height: 33rem) {
  .table { padding-inline: .5rem; }
  .slots { gap: .35rem; }
  .slot { height: 6.1rem; --art: 2.9rem; }
  .slot .ask { display: none; }
  .slot .face b { padding: .12rem .1rem .04rem; font-size: clamp(.68rem, 3cqw, .78rem); }
  .slot small { font-size: .7rem; line-height: 1.15; padding-inline: .2rem; }
  .slot .cut { right: -.45rem; top: -.75rem; width: 2.2rem; height: 2.2rem; }
  .slot .cut::before { inset: .38rem; }
  .slot.lit .face em { top: 2rem; }
  .paw { max-width: 80%; }
}
@media (prefers-reduced-motion: no-preference) {
  .slot { transition: scale .12s; }
  .card { transition: translate .12s; }
  .slot.lit:not(.over) > .well { animation: glow 1.1s infinite alternate; }
  @keyframes glow { to { box-shadow: 0 0 0 1px var(--cyan), 0 0 26px #6de8ff99; } }
}
@media (forced-colors: active) {
  .face, .well { border: 1px solid ButtonText; }
  .slot.over > *, .card.picked .face, .slot.picked .face { outline: 3px solid Highlight; }
  .paw { fill: CanvasText; opacity: 1; }
}
</style>
