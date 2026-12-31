<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue'
import type { CourseSection, Lang, RoomPlan, RoutePlan } from '../types'
import { arrange, difficulties, hazardFor, hazards, makeRoute, minScreens, routeLength, sectionChoices, shapes, type Action } from './course'
import HazardIcon from './HazardIcon.vue'
import PlanControls from './PlanControls.vue'
import SectionPreview from './SectionPreview.vue'
import { labels } from './labels'

const props = defineProps<{ route: RoutePlan | RoomPlan; sections?: CourseSection[]; lang: Lang; maxScreens: number }>()
const emit = defineEmits<{ change: [route: RoutePlan | RoomPlan, sections?: CourseSection[]] }>()
const seedText = defineModel<string>('seedText', { required: true })
const copy = computed(() => labels[props.lang].plan)
const hazardName = useId() + '-hazard'
const sketch = ref<HTMLDivElement>()
const selected = ref(0)
const length = computed(() => routeLength(props.route))
const index = computed(() => Math.min(selected.value, length.value - 1))
const active = computed(() => props.sections?.[index.value])
const cards = computed(() => sectionChoices(props.route.seed, index.value))
// A moved section keeps its pick number, but its new position has different
// suggestions. Only mark a suggestion as selected if all its fields match.
const original = computed(() => {
  const pick = props.route.picks?.[index.value]
  if (pick !== undefined && cards.value[pick]) return pick
})
const edited = computed(() => {
  if (original.value === undefined || !active.value) return true
  const card = cards.value[original.value]
  return card.shape !== active.value.shape || card.difficulty !== active.value.difficulty ||
    hazardFor(card) !== hazardFor(active.value)
})
const hasRandom = computed(() => props.sections?.some(s =>
  s.shape === 'random' || s.difficulty === 'random' || s.hazard === 'random'))
const previous = shallowRef<{ route: RoutePlan | RoomPlan; sections?: CourseSection[]; position: number; replacedBy: number }>()

watch(() => props.route.seed, seed => {
  if (previous.value?.route.seed !== seed) selected.value = 0
  if (previous.value?.replacedBy !== seed) previous.value = undefined
})
// The simple choice can change the length too. Undo would bring the old one back.
watch(length, () => { previous.value = undefined })
watch(() => !!props.sections, () => {
  selected.value = 0
  previous.value = undefined
})

function reseed(seed: number) {
  previous.value = { route: props.route, sections: props.sections, position: index.value, replacedBy: seed }
  const route = makeRoute(props.route.version, seed, length.value)
  if (!props.sections || route.version === 5) return emit('change', route)
  route.picks = Array(route.screens).fill(0)
  emit('change', route, route.picks.map((_, i) => sectionChoices(seed, i)[0]))
}

function undo() {
  if (!previous.value) return
  const { route, sections, position } = previous.value
  emit('change', route, sections)
  if (sections) void visit(position)
}

function describe(section: CourseSection, position: number, name = copy.value.section) {
  const { shapes, levels, hazard, hazards: names } = copy.value
  return [
    name + ' ' + (position + 1), shapes[section.shape], levels[section.difficulty],
    hazard + ' · ' + names[hazardFor(section)],
  ].join(', ')
}

function replace(section: CourseSection, pick?: number) {
  const { sections: parts, route } = props
  if (!parts || route.version === 5 || !route.picks) return
  previous.value = undefined
  const sections = parts.slice()
  const picks = route.picks.slice()
  sections[index.value] = section
  if (pick !== undefined) picks[index.value] = pick
  emit('change', { ...route, picks }, sections)
}

function edit(key: keyof CourseSection, event: Event) {
  const value = (event.currentTarget as HTMLSelectElement | HTMLInputElement).value
  if (active.value) replace({ ...active.value, [key]: value })
}

async function visit(position: number) {
  selected.value = position
  await nextTick()
  sketch.value?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
}

function adjust(action: Action) {
  const { route, sections } = props
  if (action === 'add' && length.value >= props.maxScreens) return
  if (action === 'remove' && length.value <= minScreens) return
  previous.value = undefined
  if (!sections || route.version === 5) return emit('change', makeRoute(route.version, route.seed, length.value + (action === 'add' ? 1 : -1)))
  const result = arrange(sections, index.value, action, route)
  if (!result) return
  emit('change', { ...route, screens: result.sections.length, picks: result.picks }, result.sections)
  void visit(result.index)
}
</script>

<template>
  <PlanControls v-model:seed-text="seedText" :route :lang :limit="maxScreens" :can-undo="!!previous"
    @resize="adjust" @reseed="reseed" @undo="undo" />
  <div v-if="sections && active" class="planner">
    <div class="heading">
      <div aria-live="polite">
        <strong>{{ copy.section }} {{ index + 1 }} / {{ length }}</strong>
        <span>{{ index === length - 1 ? copy.finish : copy.options }}</span>
      </div>
      <div class="reorder" role="group" :aria-label="copy.reorder">
        <b>{{ copy.reorder }}</b>
        <button type="button" :disabled="index === 0" :aria-label="copy.left" :title="copy.left" @click="adjust('left')">←</button>
        <button type="button" :disabled="index === sections.length - 1" :aria-label="copy.right" :title="copy.right" @click="adjust('right')">→</button>
      </div>
    </div>
    <div ref="sketch" class="sketch" role="group" :aria-label="copy.title">
      <button
        v-for="(section, i) in sections" :key="i" type="button" data-testid="route-section"
        :aria-pressed="index === i" :aria-label="describe(section, i)" :title="describe(section, i)"
        @click="selected = i"
      >
        <b>{{ i + 1 }}<HazardIcon :kind="hazardFor(section)" /></b>
        <SectionPreview class="profile" :section />
        <span>{{ copy.short[section.difficulty] }}</span>
      </button>
    </div>
    <output class="current" :class="{ edited }" aria-atomic="true" data-testid="route-current">
      <span class="origin">
        <strong>{{ edited ? copy.edited : copy.selected }}</strong>
        <span v-if="original !== undefined">{{ edited ? copy.original : copy.option }} {{ original + 1 }}</span>
      </span>
      <span class="caption">
        <b>{{ copy.shapes[active.shape] }}</b>
        <span class="marks">
          <span>{{ copy.levels[active.difficulty] }}</span>
          <span><HazardIcon :kind="hazardFor(active)" />{{ copy.hazards[hazardFor(active)] }}</span>
        </span>
      </span>
    </output>
    <div class="cards" role="group" :aria-label="copy.options + ' · ' + copy.section + ' ' + (index + 1)">
      <button v-for="(card, i) in cards" :key="i" type="button" data-testid="route-choice"
        :aria-pressed="!edited && original === i" :aria-label="describe(card, i, copy.option)" @click="replace(card, i)">
        <SectionPreview :section="card" />
        <span class="caption">
          <b>{{ copy.shapes[card.shape] }}</b>
          <span class="marks">
            <span>
              <span class="bars" aria-hidden="true">
                <i v-for="n in 3" :key="n" :class="{ on: n <= difficulties.indexOf(card.difficulty) + 1 }" />
              </span>
              {{ copy.levels[card.difficulty] }}
            </span>
            <span><HazardIcon :kind="hazardFor(card)" />{{ copy.hazards[hazardFor(card)] }}</span>
          </span>
        </span>
        <span class="tick" aria-hidden="true">{{ !edited && original === i ? '✓' : i + 1 }}</span>
      </button>
    </div>
    <div class="navigation">
      <button type="button" data-testid="route-previous" :disabled="index === 0" @click="visit(index - 1)">
        ← {{ copy.previous }}
      </button>
      <button type="button" data-testid="route-next" :disabled="index === length - 1" @click="visit(index + 1)">
        {{ copy.next }} →
      </button>
    </div>
    <div class="heading tune">
      <strong>{{ copy.adjust }} · {{ copy.section }} {{ index + 1 }}</strong>
      <span v-if="edited">{{ copy.edited }}</span>
    </div>
    <div class="choices">
      <label>
        {{ copy.shape }}
        <select :value="active.shape" @change="edit('shape', $event)">
          <option v-for="shape in shapes" :key="shape" :value="shape">{{ copy.shapes[shape] }}</option>
        </select>
      </label>
      <label>
        {{ copy.difficulty }}
        <select :value="active.difficulty" @change="edit('difficulty', $event)">
          <option v-for="level in difficulties" :key="level" :value="level">{{ copy.levels[level] }}</option>
        </select>
      </label>
    </div>
    <fieldset class="hazards">
      <legend>{{ copy.hazard }}</legend>
      <div>
        <label v-for="kind in hazards" :key="kind">
          <input
            type="radio" :name="hazardName" :value="kind"
            :checked="hazardFor(active) === kind" @change="edit('hazard', $event)"
          />
          <HazardIcon :kind />
          {{ copy.hazards[kind] }}
        </label>
      </div>
    </fieldset>
    <p v-if="hasRandom">{{ copy.redraw }}</p>
  </div>
</template>

<style scoped>
.planner { margin-top: .75rem; font-size: .8125rem; }
.heading { display: flex; align-items: center; justify-content: space-between; gap: .3rem; }
.heading strong { display: block; color: var(--accent); }
.heading span { color: var(--notice); font-size: .75rem; }
.reorder {
  display: flex;
  flex: none;
  align-items: center;
  gap: .25rem;
  color: var(--muted);
  font-size: .75rem;
}
.reorder button { width: 2.5rem; flex: none; font-size: 1.25rem; }
.sketch, .choices, .cards, .navigation { display: grid; gap: .375rem; margin-top: .5rem; }
.sketch { grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: .1875rem; }
.choices, .navigation { grid-template-columns: repeat(2, minmax(0, 1fr)); }
button, select {
  min-width: 0;
  min-height: 2.5rem;
  padding: .25rem .125rem;
  background: #132435;
  color: var(--accent);
  border: 1px solid var(--line);
  border-radius: .45rem;
  font: inherit;
  font-weight: 700;
  overflow-wrap: anywhere;
}
select { display: block; width: 100%; margin-top: .2rem; background: #0a1623; color: inherit; }
.sketch button, .hazards label {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: center;
  align-content: center;
  gap: .125rem;
  font-size: .75rem;
  color: var(--muted);
  background: #0a1623;
}
.sketch button[aria-pressed="true"], .hazards label:has(:checked) {
  background: #123143;
  color: var(--accent);
  border-color: currentColor;
  box-shadow: inset 0 -3px currentColor;
  text-decoration: underline;
}
.sketch button { padding-inline: 0; }
.sketch b { display: flex; align-items: center; gap: .15rem; }
.sketch b svg { width: 1.5rem; height: 1.125rem; }
.profile { max-width: 4rem; }
.current {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: .6rem;
  margin-top: .5rem;
  padding: .35rem .5rem;
  border-left: 3px solid var(--accent);
  border-radius: .35rem;
  background: #103249;
}
.current.edited { background: #342b2b; border-color: var(--notice); }
.origin { padding-right: .6rem; border-right: 1px solid #ffffff47; }
.origin strong { display: block; font-weight: 800; color: var(--accent); }
.edited .origin strong { color: var(--notice); }
.origin span { color: #d3e2f5; font-size: .75rem; }
.cards { gap: .25rem; }
.cards button {
  display: grid;
  grid-template-columns: min(32%, 6.25rem) minmax(0, 1fr) 1.35rem;
  align-items: center;
  gap: .45rem;
  padding: .25rem .45rem .25rem .25rem;
  text-align: left;
  background: linear-gradient(110deg, #162e4b, #0b182c);
  color: #f0f7ff;
}
.cards button[aria-pressed=true] {
  border-color: var(--accent);
  background: linear-gradient(105deg, #154461, #10293f);
  box-shadow: inset 0 0 0 1px var(--accent);
}
.caption b { display: block; font-size: .875rem; font-weight: 800; }
.marks, .marks > span { display: flex; align-items: center; }
.marks { gap: .1rem .5rem; flex-wrap: wrap; font-size: .75rem; color: #d3e2f5; }
.marks > span { gap: .2rem; }
.marks svg { width: 1.4rem; height: 1rem; }
.bars { display: flex; align-items: end; gap: 2px; }
.bars i { width: 3px; height: .35rem; background: #566a82; }
.bars i:nth-child(2) { height: .55rem; }
.bars i:last-child { height: .75rem; }
.bars .on { background: var(--notice); }
.tick { display: grid; place-items: center; border: 1px solid #5b7695; color: var(--muted); border-radius: 50%; aspect-ratio: 1; font-size: .75rem; }
[aria-pressed=true] .tick, .navigation button:last-child:enabled {
  background: var(--accent);
  color: #09172b;
  border-color: var(--accent);
  font-weight: 800;
}
.tune { border-top: 1px solid var(--line); margin-top: .7rem; padding-top: .6rem; }
.hazards { margin: .5rem 0 0; border: 0; padding: 0; min-width: 0; }
.hazards legend { padding: 0; margin-bottom: .2rem; }
.hazards > div {
  display: grid;
  grid-template-columns: 1fr .95fr 1.15fr 1.1fr 1.3fr;
  gap: .1875rem;
}
.hazards label {
  position: relative;
  border: 1px solid var(--line);
  border-radius: .45rem;
  padding: .25rem 0 .375rem;
  font-weight: 700;
}
.hazards svg { width: 2.25rem; height: 1.625rem; }
.hazards input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.hazards label:has(:enabled):hover { border-color: var(--accent); }
.hazards label:has(:disabled) { opacity: .65; }
.hazards input:disabled { opacity: 0; cursor: default; }
@container (max-width: 19rem) {
  .sketch:lang(fr):has(button:nth-child(6)) { grid-auto-flow: row; grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container (max-width: 17rem) {
  .current { gap: .35rem; padding-inline: .35rem; }
  .origin { padding-right: .35rem; }
  .cards button { gap: .3rem; padding-right: .25rem; }
  .marks { column-gap: .35rem; }
}
@container (max-width: 16rem) {
  .sketch:has(button:nth-child(5)) { grid-auto-flow: row; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .hazards > div { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .hazards label { grid-column: span 2; }
  .hazards label:nth-last-child(-n+2) { grid-column: span 3; }
}
@container (max-width: 15rem) {
  .heading { flex-wrap: wrap; }
  .reorder { width: 100%; }
  .reorder b { margin-right: auto; }
  .current { grid-template-columns: minmax(0, 1fr); gap: .12rem; }
  .origin { display: flex; flex-wrap: wrap; justify-content: space-between; border: 0; padding: 0; }
}
:enabled:hover { border-color: var(--accent); }
:focus-visible, .hazards label:has(:focus-visible) { outline: 2px solid var(--notice); outline-offset: 2px; z-index: 1; }
button:disabled, select:disabled { opacity: .65; }
p { margin: .4rem 0 0; color: var(--muted); }
</style>
