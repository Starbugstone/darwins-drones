<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import grotto from '../../../arcade/art/grotto.svg'
import Icon from '../components/Icon.vue'
import SaveNotice from '../components/SaveNotice.vue'
import Sheet from '../components/Sheet.vue'
import SoundButton from '../components/SoundButton.vue'
import StartLevel from '../components/StartLevel.vue'
import type { Look } from '../guest'
import { useSession } from '../session'
import { idleEscape } from '../shell/escape'
import { useMedia } from '../shell/media'
import type { Page } from '../shell/panel'
import { useSheet } from '../shell/sheet'
import type { Config, Lang } from '../types'
import type { ActName } from '../workshop/performance'
import CardHelp from './CardHelp.vue'
import CardTable from './CardTable.vue'
import Changed from './Changed.vue'
import { inLang } from './list'
import { courseLabel } from './level'
import { cardsOf, place, type Slots } from './plan'
import PipStage from './PipStage.vue'
import { words } from './words'

/** Pip with her cards, or with what they changed. It covers the page, so only one 3D scene runs at a time. */
const props = defineProps<{
  page?: Page; about?: string; config: Config; lang: Lang; look: Look; compact: boolean; reduced: boolean; use2d?: boolean
  disabled: boolean; pendingSetup?: 'seed' | 'budget'; invalidRewards?: boolean
}>()
const emit = defineEmits<{
  close: []; deal: [slots: Slots]; ask: [card: string]; plan: []; cards: []; train: []; openBot: []; fixName: []; fixSetup: []; fixRewards: []
}>()
const session = useSession()
const t = computed(() => words[props.lang])
const heading = ref<HTMLElement>(), root = ref<HTMLElement>()
const pip = ref<InstanceType<typeof PipStage>>(), table = ref<InstanceType<typeof CardTable>>()
const { guard } = useSheet(() => !!props.page, heading, () => 'open-' + props.page)
// The styles use the same sizes.
const wide = useMedia('(min-width: 60.01rem), (min-width: 34rem) and (max-height: 33rem)')

const said = ref('')
const voice = {
  say(text: string) { said.value = text },
  react(act: ActName) { pip.value?.react(act) },
  watchOut(x: number, y: number) { pip.value?.watchOut(x, y) },
  touch() { pip.value?.touch() },
  chime() { pip.value?.chime() },
}
// Each view brings its own first words.
watch(() => props.page, () => { said.value = '' })
function follow(event: PointerEvent) { if (event.pointerType !== 'touch') pip.value?.watchOut(event.clientX, event.clientY) }

const told = computed(() => props.page === 'changed' && session.memory.selected ? session.memory.selected.config : props.config)
const asked = computed(() => {
  const ref = cardsOf(told.value).find(ref => place(ref)?.card.id === props.about)
  return place(ref ?? props.about)
})
const inSlot = computed(() => asked.value ? cardsOf(told.value).indexOf(asked.value.ref) : -1)
let askedFor: string | undefined, then: (() => void) | undefined
watch(() => props.about, async (now, before) => {
  if (now) askedFor = now
  if (now || !before || !props.page) return
  await nextTick()
  const next = then
  then = undefined
  if (next) return next()
  const buttons = root.value?.querySelectorAll<HTMLElement>(`[data-ask="${askedFor}"]`)
  if (buttons) [...buttons].find(button => button.offsetWidth)?.focus({ preventScroll: true })
})
/** The explanation goes first, so the player sees where the card lands. */
function give() {
  const one = asked.value, at = inSlot.value
  if (!one) return
  then = () => {
    const hand = table.value?.table, free = hand?.slots.value.indexOf(null) ?? -1
    if (at >= 0) hand?.takeOut(at, 'card')
    else if (free >= 0) hand?.lay(one.ref, free)
    else hand?.pick(one.ref, undefined, true)
  }
  emit('close')
}
</script>

<template>
  <template v-if="page">
    <section ref="root" class="card-page" role="dialog" aria-labelledby="card-page-title" tabindex="-1" :inert="!!asked" :data-page="page" v-bind="guard"
      @keydown.esc="idleEscape($event) && emit('close')" @pointermove="follow">
      <div class="room" :class="page">
        <img class="grotto" :src="grotto" alt="">
        <header class="head">
          <button type="button" class="sheet-close" :aria-label="t.back" :title="t.back" @click="emit('close')"><Icon name="back" /></button>
          <div class="title">
            <h1 id="card-page-title" ref="heading" tabindex="-1" aria-describedby="card-level">{{ page === 'cards' ? t.title(session.name) : t.result }}</h1>
            <p id="card-level"><span class="unseen">{{ page === 'cards' ? t.goals : t.last }} · </span>{{ courseLabel(told, lang) }}</p>
          </div>
          <SoundButton v-if="!compact" class="sound" :lang />
        </header>
        <SaveNotice :lang class="save" data-testid="sheet-save-notice" @open-bot="emit('openBot')" />
        <div class="cave">
          <PipStage ref="pip" class="hero" :look :label="t.stage" :reduced :use2d />
          <p v-show="said" class="bubble" data-testid="pip-says"><span>{{ said }}</span></p>
        </div>
        <CardTable v-if="page === 'cards'" ref="table" :config :lang :look :wide :reduced :pip="voice" @deal="emit('deal', $event)" @ask="emit('ask', $event)" />
        <Changed v-else class="body" :lang :look :pip="voice" @again="heading?.focus({ preventScroll: true })" @ask="emit('ask', $event)" />
        <footer class="foot page-foot">
          <StartLevel show-lock :lang :disabled :pending-setup :invalid-rewards @train="emit('train')" @fix-name="emit('fixName')" @fix-setup="emit('fixSetup')" @fix-rewards="emit('fixRewards')">
            <button v-if="page === 'cards'" id="cards-plan" type="button" class="quiet" @click="emit('plan')"><Icon name="settings" /><span>{{ t.plan }}</span></button>
            <button v-else id="changed-cards" type="button" class="quiet" @click="emit('cards')">{{ t.toCards }}</button>
          </StartLevel>
        </footer>
      </div>
    </section>
    <div class="card-about">
      <Sheet :open="!!asked" :title="asked ? inLang(asked.card.name, lang) : ''" :lang opener="card-page-title" @close="emit('close')">
        <CardHelp v-if="asked" :of="asked" :lang :look :plan="told" />
        <template v-if="page === 'cards'" #foot><button type="button" class="give" :class="{ out: inSlot >= 0 }" data-testid="card-give" @click="give">{{ inSlot >= 0 ? t.tapOut : t.give }}</button></template>
      </Sheet>
    </div>
  </template>
</template>

<style scoped>
.card-page { position: fixed; z-index: 7; inset: var(--mast) 0 0; container: cards / size; background: var(--deck); }
.card-page:focus { outline: 0; box-shadow: none; }
.room { position: relative; isolation: isolate; display: grid; height: 100%; overflow: hidden auto; background: #070e29; }
.room.cards { grid-template: 'head' auto 'save' auto 'cave' minmax(6.4rem, 1fr) 'slots' auto 'hand' auto 'foot' auto / minmax(0, 1fr); }
.room.changed { grid-template: 'head' auto 'save' auto 'cave' 9.5rem 'body' minmax(8rem, 1fr) 'foot' auto / minmax(0, 1fr); }
.grotto { z-index: -1; grid-row: cave-start / cave-end; grid-column: 1; width: 100%; height: 100%; min-height: 0; object-fit: cover; object-position: 50% 60%; }
.cards .grotto { grid-row-end: slots-end; }
.head { grid-area: head; display: flex; align-items: center; gap: .3rem; min-height: 2.9rem; padding: 0 .75rem 0 .35rem; background: var(--deck); }
.title { flex: 1; min-width: 0; padding-block: .2rem; }
#card-level { margin: .1rem 0 0; color: var(--cyan); font-size: .81rem; line-height: 1.2; }
#card-level .unseen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.head h1 { min-width: 0; margin: 0; font: italic 900 1.35rem/1.15 var(--display); }
.head h1:focus { outline: 0; box-shadow: none; }
.sound { display: inline-flex; align-items: center; gap: .4rem; min-height: 2.5rem; padding: 0 .7rem; border: 1px solid var(--edge); border-radius: .6rem; background: none; color: var(--muted); font-weight: 800; font-size: .86rem; }
.sound:hover { color: white; }
.sound[aria-pressed=true] { color: var(--cyan); }
.save { grid-area: save; }
.cave { grid-area: cave; position: relative; display: grid; align-items: center; min-height: 0; }
.hero { position: absolute; inset: 0 auto 0 0; width: 44%; }
.bubble {
  position: relative; justify-self: start; margin: .3rem .75rem .3rem 43%; padding: .55rem .8rem; border: 1px solid #86dfff80; border-radius: 1rem;
  background: linear-gradient(110deg, #102d51f5, #0a1a36f5); box-shadow: 0 6px 20px #0309218c; pointer-events: none;
}
.bubble::before { content: ''; position: absolute; left: -.5rem; top: calc(50% - .45rem); width: .9rem; height: .9rem; rotate: 45deg; background: #0f2a4d; border: solid #86dfff80; border-width: 0 0 1px 1px; }
.bubble span { display: block; font-weight: 700; font-size: 1rem; line-height: 1.32; text-wrap: balance; }
.body { grid-area: body; }
.foot { grid-area: foot; display: grid; gap: .5rem; padding: .3rem .75rem calc(.75rem + env(safe-area-inset-bottom)); background: var(--deck); }
.changed .foot { padding-top: .7rem; border-top: 1px solid var(--edge); }
.foot :deep(.quiet) svg { color: var(--cyan); }
.give { min-height: 3.1rem; border: 0; border-radius: .6rem; color: #2a1703; background: linear-gradient(#ffdf8d, #ffbd4a); box-shadow: 0 4px #b06a1c, inset 0 1px #fff3cf; font-weight: 800; font-size: 1.08rem; }
.give.out { border: 1px solid #58749a; background: #0d1d38; box-shadow: none; color: #e6f0ff; }

@container cards ((max-height: 39.5rem) and (max-width: 34rem)) or ((max-height: 42rem) and (min-height: 29.6rem) and (min-width: 34rem) and (max-width: 60rem)) {
  .room.cards { grid-template-rows: auto auto minmax(5rem, 1fr) auto auto auto; }
  .head { min-height: 2.75rem; }
  .bubble { padding: .4rem .7rem; }
  .bubble span { font-size: .92rem; }
}
@container cards (max-height: 33rem) and (max-width: 34rem) {
  .room.cards { grid-template-rows: auto auto minmax(4rem, 1fr) auto auto auto; }
  .cards .foot { padding-block: .1rem calc(.38rem + env(safe-area-inset-bottom)); }
}
/* Train keeps its place beside it. */
@container cards (max-width: 23.5rem) or ((max-width: 48rem) and (max-height: 29.5rem)) {
  #cards-plan { flex: none; width: 3.25rem; }
  #cards-plan span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
}
/* Pip and the slots on the left, the rest on the right. */
@media (min-width: 60.01rem), (min-width: 34rem) and (max-height: 33rem) {
  .room { overflow: hidden; }
  .room.cards { grid-template: 'cave head' auto 'cave save' auto 'cave hand' minmax(0, 1fr) 'slots hand' auto 'slots foot' auto / minmax(0, 1fr) clamp(19rem, 46%, 29.5rem); }
  .room.changed { grid-template: 'cave head' auto 'cave save' auto 'cave body' minmax(0, 1fr) 'cave foot' auto / minmax(0, 1fr) clamp(19rem, 46%, 29.5rem); }
  .grotto { grid-row: 1 / -1; }
  :is(.head, .foot) { border-left: 1px solid var(--edge); }
  .body { border-left: 1px solid var(--edge); }
  .foot, .changed .foot { padding-top: .8rem; border-top: 1px solid var(--edge); }
}
@media (min-width: 60.01rem) and (min-height: 33.01rem) {
  .head { min-height: 3.4rem; }
  /* She takes the whole side, and what she says stands beside her face. She grows with the height. */
  .hero { inset: 0; width: 100%; }
  .cave { align-items: start; }
  .bubble { max-width: min(19rem, 100% - 2rem); margin: 0; position: absolute; left: min(50% + max(min(11rem, 15cqw), 28cqh - 4rem), 100% - 15rem); right: 1rem; top: 34%; width: fit-content; padding: .8rem 1rem; translate: 0 -50%; }
  .bubble span { font-size: 1.12rem; }
}
/* No room beside her: it stands above her ears. */
@container cards (max-width: 78rem) and (min-width: 60.01rem) and (min-height: 28rem) {
  .hero { top: 4.2rem; }
  .bubble { left: 50%; right: auto; top: .9rem; width: max-content; max-width: calc(100% - 2rem); translate: -50%; }
  .bubble::before { left: calc(50% - .45rem); top: auto; bottom: -.5rem; border-width: 0 1px 1px 0; }
}
@media (min-width: 34rem) and (max-height: 33rem) {
  .head { min-height: 2.6rem; }
  .head h1 { font-size: 1.1rem; }
  .head .sheet-close { height: 2.6rem; }
  .bubble span { font-size: .88rem; line-height: 1.25; }
  .foot, .changed .foot { padding-block: .4rem calc(.5rem + env(safe-area-inset-bottom)); }
}
/* Two lines of buttons would leave the comparison no room there, and on the narrowest phones. */
@media (max-width: 23.5rem), (min-width: 34rem) and (max-height: 33rem) {
  .changed .foot :deep(.go) { flex-wrap: nowrap; }
  .changed .foot :deep(.quiet) { flex-shrink: 2; padding-inline: .5em; font-size: .9rem; line-height: 1.2; }
}
/* A large screen shows the explanation in the place of the hand. */
@media (min-width: 60.01rem) and (min-height: 33.01rem) {
  .card-about :deep(.sheet) { inset: var(--mast) 0 0 auto; width: clamp(19rem, 46%, 29.5rem); max-height: none; margin: 0; border-top: 0; border-left: 1px solid #527498; border-radius: 0; animation-name: about-in; }
  .card-about :deep(.sheet-body) { flex: 1; padding-inline: 1.2rem; }
  .card-about :deep(.show) { height: 12rem; }
}
@keyframes about-in { from { transform: translateX(2.5rem); opacity: 0; } }
@media (forced-colors: active) { .bubble { border: 1px solid CanvasText; } }
</style>
<style>
:root:has(.card-page) { overflow: hidden; }
</style>
