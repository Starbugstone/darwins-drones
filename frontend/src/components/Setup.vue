<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue'
import CardSlots from '../cards/CardSlots.vue'
import { playable, deal, type Slots } from '../cards/plan'
import { words } from '../cards/words'
import type { Look } from '../guest'
import { defaultConfig, type Config, type Lang, type RoomPlan, type RoutePlan } from '../types'
import {
  budgets, warnings,
} from '../setup/config'
import { blueprint, describeRoom, roomSummary, startRooms, type Blueprint } from '../setup/roomBuilder'
import Icon from './Icon.vue'
import CoursePlanner from '../setup/CoursePlanner.vue'
import {
  chooseCourse, chooseLength, courseOf, courses, makeRoute, minScreens, normalizePlan, roomCourse, routeLength, screenLimit, validCourse, type CourseName,
} from '../setup/course'
import { labels } from '../setup/labels'
import { parseBudget, preserveRows, useSetupDrafts, vValidity, type BudgetKey } from '../setup/setupDrafts'
import { undoOnEscape } from '../shell/escape'

const props = withDefaults(defineProps<{
  modelValue: Config; lang: Lang; disabled: boolean; maxScreens?: number; name?: string; look?: Look
}>(), { maxScreens: 2 })
const emit = defineEmits<{ 'update:modelValue': [config: Config]; cards: []; build: [route: Blueprint] }>()
const id = useId()
const copy = computed(() => labels[props.lang])
const alerts = computed(() => warnings(props.modelValue))
const defaults = defaultConfig()
const trial = { population: 32, generations: 3 }

const limit = computed(() => screenLimit(props.maxScreens))
// Show the next editable draft without writing it back when a bot loads.
// During a session the player sees the saved plan exactly as it was loaded.
const course = computed(() => {
  const config = props.modelValue
  if (props.disabled || (config.route && routeLength(config.route) <= limit.value)) return config
  return normalizePlan(config, limit.value)
})
const picked = computed(() => courseOf(props.modelValue))
const draft = shallowRef<Config>()
const rooms = computed(() => blueprint(course.value.route) ? course.value.route : undefined)
const previousRooms = shallowRef<Blueprint>()
let restoreRooms = false
const { seedText, budgetText, pendingSetup, editBudget, reset } = useSetupDrafts(course)

function build() {
  const { route } = course.value
  if (!props.disabled && pendingSetup.value !== 'seed' && route) {
    emit('build', rooms.value ?? previousRooms.value ?? startRooms(route.seed))
  }
}
function applyRooms(route: Blueprint, waypoints = course.value.waypoints ?? true) {
  if (props.disabled || route.rooms > limit.value) return
  const config = course.value
  if (config.route?.version === 4 && config.style === 'custom') draft.value = config
  if (config.route && !rooms.value) lengths[config.route.version] = routeLength(config.route)
  previousRooms.value = route
  seedText.value = String(route.seed)
  update(roomCourse({ ...config, route, waypoints }, route.plan))
}
watch(() => course.value.route?.seed, () => {
  if (!rooms.value && draft.value?.route?.seed !== course.value.route?.seed) draft.value = undefined
})

// Screens and rooms are counted apart, so neither choice changes the other's length.
const lengths = { 4: minScreens, 5: minScreens }

function selectCourse(name: CourseName) {
  const config = course.value, { route } = config
  // Custom returns to the editor the player last used. Build always opens rooms.
  if (config.style === 'custom') restoreRooms = !!rooms.value
  if (rooms.value) previousRooms.value = rooms.value
  else if (config.style === 'custom') draft.value = config
  if (name === 'custom' && !rooms.value && restoreRooms && previousRooms.value) return applyRooms(previousRooms.value)
  if (!route) return update(chooseCourse(config, name))
  if (!rooms.value) lengths[route.version] = routeLength(route)
  const version = name === 'vertical' ? 5 : 4
  const own = name === 'custom' && draft.value?.route?.version === 4 ? draft.value.route : undefined
  // Another cave can have been made shorter since. The player's own one comes back whole.
  const length = Math.min(limit.value, Math.max(lengths[version], own?.screens ?? 0))
  update(chooseCourse({ ...config, route: makeRoute(version, own?.seed ?? route.seed, length) }, name, draft.value?.sections, own?.picks))
}

function selectLength(screens: number) {
  update(chooseLength(course.value, screens))
}

function changeRoute(route: RoutePlan | RoomPlan, sections?: Config['sections']) {
  const next = { ...course.value, route }
  if (sections) next.sections = sections
  update(next)
}

function update(config: Config) {
  if (!props.disabled && config.route && routeLength(config.route) <= limit.value && validCourse(config)) {
    emit('update:modelValue', config)
  }
}

const panel = ref<HTMLFieldSetElement>()
const plannerKey = ref(0)
const restored = ref(false)
watch(() => props.disabled, disabled => { if (!disabled) restored.value = false })

function focusPendingSetup() {
  const selector = pendingSetup.value === 'seed' ? 'input[name="plan-seed"]' : '.budget input[data-pending]'
  panel.value?.querySelector<HTMLInputElement>(selector)?.focus()
}

function clearSetupDrafts() {
  // Resuming can replace a draft with a saved plan that has the same seed.
  reset()
  draft.value = undefined
  previousRooms.value = undefined
  plannerKey.value++
  restored.value = true
}

function setBudget({ population, generations }: Pick<Config, BudgetKey>) {
  budgetText.value = {}
  update({ ...course.value, population, generations })
}

function budgetValue(key: BudgetKey) {
  const raw = budgetText.value[key]
  return raw === undefined ? course.value[key] : parseBudget(key, raw)
}

function enterBudget(event: Event, key: BudgetKey) {
  if (props.disabled) return
  const input = event.currentTarget as HTMLInputElement
  const current = course.value
  const config = editBudget(key, input.value, event.type !== 'input')
  if (config !== current) update(config)
}

function revertBudget(key: BudgetKey) {
  delete budgetText.value[key]
}

function stepBudget(key: BudgetKey, direction: -1 | 1) {
  const value = budgetValue(key)
  if (value === undefined) return
  const { min, max } = budgets[key]
  const next = Math.min(max, Math.max(min, value + direction))
  revertBudget(key)
  update({ ...course.value, [key]: next })
}

const cardWords = computed(() => words[props.lang])
const rewardMode = ref<HTMLElement>()
const invalidRewards = computed(() => !playable(course.value))
async function showRewards() {
  await nextTick()
  rewardMode.value?.scrollIntoView({ block: 'start' })
}
function dealCards(next: Slots) {
  update(deal(course.value, next))
}

defineExpose({
  invalidRewards, showRewards, pendingSetup, focusPendingSetup, clearSetupDrafts,
  course, selectCourse, dealCards, selectLength, build, applyRooms,
})
</script>

<template>
  <fieldset ref="panel" class="setup" :lang="lang" :disabled="disabled">
    <fieldset :aria-describedby="id + '-course-hint'">
      <legend>{{ copy.style }}</legend>
      <div class="options courses">
        <label v-for="name in courses" :key="name">
          <input
            type="radio" :name="id + '-style'" :value="name" :checked="picked === name"
            :aria-label="copy.styles[name].name"
            :aria-describedby="name in copy.intro ? id + '-' + name : undefined"
            @change="selectCourse(name)"
          />
          <span>
            {{ copy.styles[name].name }}
            <span v-if="name === 'chamber' || name === 'starter' || name === 'vertical'" :id="id + '-' + name" class="intro">
              {{ copy.intro[name] }}
            </span>
          </span>
        </label>
        <button type="button" class="build" data-testid="build-cave" aria-haspopup="dialog" :disabled="pendingSetup === 'seed'" @click="build">
          <Icon name="cave" /> {{ lang === 'fr' ? 'Construire une grotte' : 'Build a cave' }}
        </button>
      </div>
      <p :id="id + '-course-hint'" aria-live="polite">
        {{ picked === 'starter' ? copy.gates.fullHeight : course.route?.version === 5 ? copy.gates.arrows : copy.gates.bands }}
        <span v-if="!rooms" class="course-hint">{{ copy.styles[picked].hint }}</span>
      </p>
      <p v-if="restored && disabled && course.route" role="status" class="course-hint">
        {{ copy.plan.restored }} {{ course.route.seed }}.
      </p>
      <template v-if="rooms">
        <p data-testid="route-length">{{ roomSummary(rooms.plan, lang) }} · {{ copy.plan.seed }} {{ rooms.seed }}</p>
        <ol><li v-for="(card, i) of rooms.plan" :key="i">{{ describeRoom(card, lang) }}</li></ol>
        <button type="button" @click="selectCourse('custom')">{{ lang === 'fr' ? 'Utiliser les tracés par écran' : 'Use the screen paths' }}</button>
      </template>
      <CoursePlanner v-else-if="course.route" :key="plannerKey" v-model:seed-text="seedText"
        :route="course.route" :sections="course.sections"
        :max-screens="limit" :lang @change="changeRoute" />
      <p v-else>{{ copy.plan.legacy }}</p>
    </fieldset>

    <fieldset ref="rewardMode">
      <legend>{{ cardWords.mode }}</legend>
      <p>{{ cardWords.guide }}</p>
      <div class="goals">
        <CardSlots id="plan-cards" :config="course" :lang :look @open="emit('cards')" />
      </div>
    </fieldset>
    <slot />
    <div class="budget">
      <label v-for="(bounds, key) in budgets" :key="key">
        {{ copy[key] }}
        <input
          type="text" inputmode="numeric" role="spinbutton" autocomplete="off" required
          :aria-label="copy[key]" :aria-describedby="id + key + '-bounds'"
          :aria-valuemin="bounds.min" :aria-valuemax="bounds.max" :aria-valuenow="budgetValue(key)"
          :value="budgetText[key] ?? modelValue[key]" :data-pending="budgetText[key] !== undefined ? '' : undefined"
          :aria-invalid="budgetValue(key) === undefined"
          v-validity="budgetValue(key) === undefined ? copy.wholeNumber + ' (' + bounds.min + '–' + bounds.max + ').' : ''"
          @paste="preserveRows" @input="enterBudget($event, key)" @blur="enterBudget($event, key)"
          @keydown.enter.prevent="enterBudget($event, key)" @keydown.esc="undoOnEscape($event, budgetText[key] !== undefined, () => revertBudget(key))"
          @keydown.up.exact.prevent="stepBudget(key, 1)" @keydown.down.exact.prevent="stepBudget(key, -1)"
        />
        <span :id="id + key + '-bounds'" aria-live="polite">
          <strong v-if="budgetValue(key) === undefined">{{ copy.wholeNumber }} </strong>
          {{ bounds.min }}–{{ bounds.max }}
          <template v-if="budgetText[key] !== undefined && budgetValue(key) !== undefined"> · {{ copy.commit }}</template>
        </span>
      </label>
      <button type="button" @click="setBudget(trial)">
        {{ copy.trial }} · {{ trial.population }} × {{ trial.generations }}
      </button>
      <button type="button" @click="setBudget(defaults)">
        {{ copy.defaults }} · {{ defaults.population }} × {{ defaults.generations }}
      </button>
    </div>


    <div role="status" class="alerts">
      <p v-for="alert in alerts" :key="alert">{{ copy[alert] }}</p>
    </div>
  </fieldset>
</template>

<style scoped>
fieldset, legend, p {
  margin: 0;
  border: 0;
  padding: 0;
  min-inline-size: 0;
}

/* The one container for every width asked about in here. When each part was a container of its own, Chromium could leave
 * everything in a part without a size after another cave type was picked. */
.setup {
  container-type: inline-size;
  --accent: #6de8ff;
  --notice: #ffce75;
  --muted: #b6c8d9;
  --line: #38527a;
  color: #f0f7ff;
  color-scheme: dark;
  accent-color: var(--accent);
  font: 600 .875rem/1.4 Manrope, sans-serif;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.setup > * + *:not(.alerts) { margin-block-start: 1.75rem; }
.setup > fieldset + details { margin-block-start: .75rem; }
legend, summary { font: italic 900 1.15rem/1.3 "Exo 2", sans-serif; }
legend { margin-block-end: .5rem; }
small { color: var(--notice); margin-inline-start: .4rem; }
p { color: var(--muted); font-size: .8125rem; margin-block-start: .4rem; }

.options, .budget {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: .375rem;
}

.options label, button, input[role="spinbutton"] {
  border: 1px solid var(--line);
  border-radius: .45rem;
  background: #10213f;
  color: inherit;
  font: inherit;
  box-sizing: border-box;
  min-block-size: 2.6rem;
  padding: .375rem .5rem;
}

.options label {
  display: flex;
  align-items: center;
  gap: .45rem;
  font-size: .8125rem;
}

.courses .build { display: flex; align-items: center; justify-content: center; gap: .35rem; background: #16425c; border-color: var(--accent); }
.courses label > span { min-inline-size: 0; text-wrap: balance; }
.intro { display: block; font-size: .75rem; color: var(--notice); }
.course-hint { color: #f0f7ff; }
@container (max-width: 17rem) {
  .courses label { gap: .25rem; padding-inline: .3125rem; }
}

.options label:has(:checked) {
  color: var(--accent);
  background: #123143;
  border-color: var(--accent);
}

input { margin: 0; min-inline-size: 0; }
input[type="radio"] { flex: none; inline-size: 1rem; block-size: 1rem; }
input[role="spinbutton"] { inline-size: 100%; }
input[role="spinbutton"] { background: #0a1623; font-size: 1rem; font-weight: 700; }
.goals { margin-top: .6rem; }
.unseen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
input:invalid { border-color: var(--notice); }
.budget label {
  display: grid;
  grid-template-rows: subgrid;
  grid-row: span 3;
  gap: .2rem;
  font-size: .8125rem;
}
.budget span { font-size: .75rem; color: var(--muted); }
.budget strong { color: var(--notice); }

button { color: var(--accent); font-size: .8125rem; font-weight: 700; }
summary, button:enabled, .options label:has(:enabled), input:is([type="radio"], [type="range"]):enabled {
  cursor: pointer;
}
button:enabled:hover, .options label:has(:enabled):hover { border-color: var(--accent); }
:focus-visible { outline: 2px solid var(--notice); outline-offset: 3px; }
button:disabled, input:disabled:not([type="radio"]), .options label:has(:disabled) { opacity: .65; }

.alerts p { color: var(--notice); border-inline-start: 2px solid; padding-inline-start: .6rem; }
</style>
