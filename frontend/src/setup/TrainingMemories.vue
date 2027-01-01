<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { courseLabel } from '../cards/level'
import { cardName, cardsOf, placed } from '../cards/plan'
import Icon from '../components/Icon.vue'
import { undoOnEscape } from '../shell/escape'
import { useSession } from '../session'
import type { Config, Lang } from '../types'
import { courseOf, type CourseName } from './course'
import { blueprint, names } from './roomBuilder'
import RoomArt from './RoomArt.vue'
import FlightStrip from './FlightStrip.vue'
import { places } from './places'

const props = defineProps<{ lang: Lang; config: Config; compact?: boolean; disabled?: boolean }>()
const session = useSession()
const pictures: Partial<Record<CourseName, string>> = places
const choices = computed(() => session.earlier.map(({ total, config }) => ({
  rooms: blueprint(config.route) ? config.route.plan : undefined,
  total, course: courseOf(config), label: courseLabel(config, props.lang),
  cards: placed(cardsOf(config)).map(card => cardName(card, props.lang)).join(' + '),
})))
const selected = computed(() => session.memorySlots.map(id => choices.value.find(plan => plan.total === id)))
const memories = computed(() => selected.value.filter(plan => !!plan))
const expanded = ref(false)
const editing = ref<number>()
const id = useId()
const slots = ref<HTMLElement>()
const library = ref<HTMLElement>()
async function toggle(index: number) {
  editing.value = editing.value === index ? undefined : index
  await nextTick()
  library.value?.querySelector('button')?.focus()
}
const available = computed(() => choices.value.filter(one => !session.memorySlots.includes(one.total)))
const alternate = computed(() => memories.value.length === 2 && props.config.generations > 1)
const second = ref(false)
const generation = computed(() => Math.min((session.snapshot?.generation ?? 0) + 1, props.config.generations))
const preview = computed(() => {
  if (!alternate.value) return memories.value[0]
  return memories.value[session.active ? (generation.value - 1) % 2 : Number(second.value)]
})
const showFlights = computed(() => !props.compact || expanded.value || memories.value.length > 0)
watch([() => session.memory.id, () => session.active, () => props.disabled], () => { editing.value = undefined })
watch([() => session.memorySlots[0], () => session.memorySlots[1], () => session.active, alternate], () => { second.value = false })
function choose(index: number, total: number | null) {
  session.memorySlots[index] = total
  closePicker(index)
}
function closePicker(index: number) {
  editing.value = undefined
  nextTick(() => {
    const slot = slots.value?.children[index]
    slot?.querySelector<HTMLButtonElement>('.pick')?.focus()
  })
}
function cancel(event: KeyboardEvent) {
  const index = editing.value
  if (index !== undefined) undoOnEscape(event, true, () => closePicker(index))
}
const t = computed(() => props.lang === 'fr' ? {
  title: 'Souvenirs d’entraînement', slot: 'Souvenir', add: 'Ajouter', preview: ['1ʳᵉ génération', '2ᵉ génération'], gen: 'Gén.',
  intro: 'Choisissez un ancien niveau pour le retravailler au troisième vol avec ses cartes.',
  here: '3 vols par pilote', on: 'Le troisième vol reprend les cartes du souvenir. Les trois scores comptent.',
  once: 'Une seule génération. Seul le premier souvenir sera utilisé.',
  both: 'Les souvenirs alternent à chaque génération.', remove: 'Retirer', exam: 'Examen sur le parcours actuel uniquement.',
  more: 'Entraînez-vous sur un autre niveau pour ajouter un deuxième souvenir.',
} : {
  title: 'Training memories', slot: 'Memory', add: 'Add memory', preview: ['1st generation', '2nd generation'], gen: 'Gen.',
  intro: 'Pick an earlier level to practise it with its own cards on flight 3.',
  here: '3 flights per pilot', on: 'Flight 3 uses the memory’s cards. All three scores count.',
  once: 'With just one generation, only the first memory gets a turn.',
  both: 'Memories alternate each generation.', remove: 'Remove', exam: 'The exam uses only the current course.',
  more: 'Train another level to add a second memory.',
})
</script>

<template>
  <fieldset class="memories" :class="{ compact }" :disabled="disabled || session.active" data-testid="training-memories" @keydown.esc="cancel">
    <legend v-if="showFlights">{{ t.here }}</legend>
    <div v-if="showFlights" aria-live="polite">
      <FlightStrip :lang :current="courseOf(config)" :memory="preview?.course" />
    </div>
    <div v-if="alternate" class="alternate">
      <span>{{ t.both }}</span>
      <b v-if="session.active">{{ t.gen }} {{ generation }}</b>
      <template v-else>
        <button v-for="(label, i) in t.preview" :key="i" type="button" :aria-pressed="second === (i === 1)"
          @click="second = i === 1">{{ label }}</button>
      </template>
    </div>
    <template v-if="choices.length && (!session.active || memories.length)">
      <button v-if="compact" type="button" class="expand" data-testid="expand-memories"
        :aria-expanded="expanded" @click="expanded = !expanded; editing = undefined">
        <Icon name="brain" /> {{ t.title }} {{ memories.length }}/2 <Icon :name="expanded ? 'close' : 'next'" />
      </button>
      <h3 v-else>{{ t.title }} <small>{{ memories.length }}/2</small></h3>
      <template v-if="!compact || expanded">
        <p>{{ memories.length ? t.on : t.intro }}</p>
        <div ref="slots" class="slots">
          <div v-for="(plan, i) in selected" :key="i" class="slot" :class="{ preview: plan && preview === plan }">
            <button type="button" class="pick" :data-testid="'memory-' + i" :aria-expanded="editing === i"
              :aria-disabled="!available.length" :aria-controls="editing === i ? id : undefined"
              @click="available.length && toggle(i)">
              <template v-if="plan">
                <img v-if="pictures[plan.course]" :src="pictures[plan.course]" alt="">
                <RoomArt v-else-if="plan.rooms" :kind="plan.rooms[0].kind" />
                <Icon v-else name="cave" />
                <b>{{ plan.label }}</b><span>{{ lang === 'fr' ? 'Sauvegarde' : 'Saved' }} · {{ t.gen }} {{ plan.total }}</span>
                <strong>{{ plan.cards }}</strong>
                <span v-if="preview === plan" class="third">{{ lang === 'fr' ? 'Vol 3' : 'Flight 3' }}</span>
              </template>
              <template v-else><span class="plus">+</span>{{ t.add }} {{ i + 1 }}</template>
            </button>
            <button v-if="plan" type="button" class="remove" :aria-label="t.remove + ' · ' + t.slot + ' ' + (i + 1)"
              :data-testid="'remove-memory-' + i" @click="choose(i, null)">{{ t.remove }}</button>
          </div>
        </div>
        <div v-if="editing !== undefined" :id ref="library" class="library">
          <b>{{ t.slot }} {{ editing + 1 }}</b>
          <button v-for="one in available" :key="one.total" type="button" :data-plan="one.total" @click="choose(editing, one.total)">
            <img v-if="pictures[one.course]" :src="pictures[one.course]" alt="">
            <RoomArt v-else-if="one.rooms" :kind="one.rooms[0].kind" />
            <Icon v-else name="cave" />
            <span>{{ one.label }} · {{ t.gen }} {{ one.total }}
              <span v-if="one.rooms" class="sequence">{{ one.rooms.map(card => names[lang][card.kind]).join(' → ') }}</span>
              <strong>{{ one.cards }}</strong>
            </span>
          </button>
        </div>
        <p v-if="!available.length && memories.length === 1">{{ t.more }}</p>
      </template>
      <p v-if="memories.length === 2 && !alternate">{{ t.once }}</p>
      <p v-if="memories.length && (!compact || expanded)">{{ t.exam }}</p>
    </template>
  </fieldset>
</template>

<style scoped>
.memories { min-width: 0; padding: 0; margin: .8rem 0; border: 0; font-size: .85rem; }
.compact { margin-top: 0; }
.expand { display: flex; width: 100%; gap: .45rem; align-items: center; margin-top: .5rem; color: var(--cyan); text-align: left; }
.expand svg { width: 1.25rem; height: 1.25rem; flex: none; }
.expand svg:last-child { margin-left: auto; }
legend, h3 { margin: 0 0 .45rem; padding: 0; font: italic 900 1.07rem/1.2 var(--display); }
h3 { margin: .75rem 0 0; }
small, strong, .plus { color: var(--cyan); }
p, .alternate { color: var(--muted); line-height: 1.35; margin: .3rem 0; text-wrap: pretty; }
.slots { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: .45rem; margin-top: .5rem; }
.slot { display: flex; flex-direction: column; }
button { min-height: 2.75rem; background: #0e2341; color: white; border-radius: .65rem; border: 1px solid #53749b; padding: .4rem; overflow-wrap: anywhere; font-weight: 750; }
button:enabled:not([aria-disabled=true]):hover, [aria-expanded=true], [aria-pressed=true] { border-color: var(--cyan); background: #143759; color: var(--cyan); }
button:focus-visible { outline: 2px solid white; outline-offset: 2px; }
.pick { display: flex; flex-direction: column; align-items: center; flex: 1; padding: .4rem .3rem; overflow: hidden; }
.preview .pick { border-color: var(--amber); }
.third { display: block; color: var(--amber); padding-top: .18rem; }
.pick[aria-disabled=true] { cursor: default; }
.pick:has(.plus) { display: block; border-style: dashed; }
.pick[aria-disabled=true]:has(.plus) { opacity: .6; }
.plus { font-size: 1.15rem; vertical-align: middle; margin-right: .25rem; }
.pick img, .pick svg { display: block; width: calc(100% + .6rem); margin: -.4rem -.3rem .35rem; height: 2.5rem; object-fit: cover; }
.pick b, strong { display: block; }
.pick b + span { font-size: .8rem; color: var(--muted); }
strong { margin-top: .2rem; }
.remove { border: 0; background: none; color: var(--amber); text-decoration: underline; }
.sequence { display: block; color: var(--muted); font-size: .79rem; }
.library { display: grid; gap: .4rem; margin-top: .4rem; }
.library button, .alternate { display: flex; gap: .5rem; align-items: center; text-align: left; }
.library img, .library svg { flex: none; border-radius: .4rem; width: 24%; height: 3rem; object-fit: cover; }
.alternate { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: .3rem; }
.alternate span { grid-column: 1 / -1; }
</style>
