<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue'
import CardSlots from '../cards/CardSlots.vue'
import { groupNames, groups, inLang, slidersOf, type Group } from '../cards/list'
import { cardsOf, costly, deal, giveBack, manual, noCards, ownRewards, points, times, type Slots } from '../cards/plan'
import { words } from '../cards/words'
import type { Look } from '../guest'
import { defaultConfig, type Config, type Lang, type RoomPlan, type RoutePlan } from '../types'
import {
  budgets, displayMultiplier, effect, multiplier, readMultiplier, rewards, stepMultiplier, toggleSign, usual, valueOf, warnings, type Reward,
} from '../setup/config'
import CoursePlanner from '../setup/CoursePlanner.vue'
import {
  chooseCourse, chooseLength, courseOf, courses, makeRoute, minScreens, normalizePlan, routeLength, screenLimit, validCourse, type CourseName,
} from '../setup/course'
import { labels } from '../setup/labels'
import { useRewardDrafts } from '../setup/rewardDrafts'
import { parseBudget, preserveRows, useSetupDrafts, vValidity, type BudgetKey } from '../setup/setupDrafts'
import { undoOnEscape } from '../shell/escape'

const props = withDefaults(defineProps<{
  modelValue: Config; lang: Lang; disabled: boolean; maxScreens?: number; name?: string; look?: Look
}>(), { maxScreens: 2 })
const emit = defineEmits<{ 'update:modelValue': [config: Config]; cards: [] }>()
const id = useId()
const copy = computed(() => labels[props.lang])
const alerts = computed(() => [...warnings(props.modelValue), ...costly(props.modelValue) ? ['costly' as const] : []])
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
watch(() => course.value.route?.seed, () => { draft.value = undefined })

// Screens and rooms are counted apart, so neither choice changes the other's length.
const lengths = { 4: minScreens, 5: minScreens }

function selectCourse(name: CourseName) {
  const config = course.value, { route } = config
  if (config.style === 'custom') draft.value = config
  if (!route) return update(chooseCourse(config, name))
  lengths[route.version] = routeLength(route)
  const version = name === 'vertical' ? 5 : 4
  const own = name === 'custom' && draft.value?.route?.version === 4 ? draft.value.route : undefined
  // Another cave can have been made shorter since. The player's own one comes back whole.
  const length = Math.min(limit.value, Math.max(lengths[version], own?.screens ?? 0))
  update(chooseCourse({ ...config, route: makeRoute(version, route.seed, length) }, name, draft.value?.sections, own?.picks))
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
const { seedText, budgetText, pendingSetup, editBudget, reset } = useSetupDrafts(course)
const plannerKey = ref(0)
const restored = ref(false)
watch(() => props.disabled, disabled => { if (!disabled) restored.value = false })

function focusPendingSetup() {
  const selector = pendingSetup.value === 'seed' ? 'input[name="plan-seed"]' : '.budget input[data-pending]'
  panel.value?.querySelector<HTMLInputElement>(selector)?.focus()
}

function clearSetupDrafts() {
  // Resuming can replace a draft with a saved plan that has the same seed.
  previousCards = noCards
  previousTuning.value = undefined
  reset()
  clearRewardDrafts()
  draft.value = undefined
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
const slots = computed(() => cardsOf(course.value))
const own = computed(() => ownRewards(course.value))
const tuning = computed(() => manual(course.value))
const rewardMode = ref<HTMLElement>()
// The inactive draft lives only in this editor. Never copy a course or budget back with it.
let previousCards: Slots = noCards
const previousTuning = shallowRef<Pick<Config, 'weights' | 'extras' | 'preset'>>()
const canRestoreTuning = computed(() => !tuning.value && !!previousTuning.value)
async function selectMode(tune: boolean) {
  if (props.disabled || tune === tuning.value) return
  if (!tune) return dealCards(previousCards)
  previousCards = slots.value
  const base = deal(course.value, noCards)
  update({ ...base, ...previousTuning.value, cards: [] })
  await nextTick()
  if (rewardsPanel.value) rewardsPanel.value.open = true
}
const rewardsPanel = ref<HTMLDetailsElement>()
const { drafts: rewardDrafts, invalidRewards, change, clearRewardDrafts } = useRewardDrafts()
const canUndo = computed(() => own.value.length > 0 || Object.keys(rewardDrafts.value).length > 0)
const moved = (group: Group) => slidersOf(group).filter(key => valueOf(course.value, key) !== usual(key)).length
/** The parts that the player opened or closed. The others open when something in them moves, and stay open when it goes back. */
const parts = ref<Partial<Record<Group, boolean>>>({})
const opened = ref<Group[]>(['gates'])
watch(() => groupNames.filter(moved).join(), () => { opened.value = groupNames.filter(group => opened.value.includes(group) || moved(group)) }, { immediate: true })
const partOpen = (group: Group) => parts.value[group] ?? opened.value.includes(group)
function togglePart(event: Event, group: Group) {
  const { open } = event.currentTarget as HTMLDetailsElement
  if (open !== partOpen(group)) parts.value[group] = open
}

function invalid(key: Reward) {
  return rewardDrafts.value[key]?.valid === false
}

async function restoreTuning() {
  if (!canRestoreTuning.value) return
  await selectMode(true)
  rewardMode.value?.querySelector<HTMLInputElement>('input[value=manual]')?.focus()
}

async function showRewards() {
  await nextTick()
  rewardMode.value?.scrollIntoView({ block: 'start' })
}

async function focusInvalidReward() {
  if (!rewardsPanel.value) return
  rewardsPanel.value.open = true
  for (const group of groupNames) if (slidersOf(group).some(invalid)) parts.value[group] = true
  await nextTick()
  rewardsPanel.value.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus()
}

/** Puts these cards in the slots. What the player typed and couldn't be used goes with the old ones. */
function dealCards(next: Slots) {
  if (tuning.value) {
    const { weights, extras, preset } = course.value
    previousTuning.value = own.value.length || extras?.miss ? { weights, extras, preset } : undefined
  }
  clearRewardDrafts()
  update(deal(course.value, next))
}

function undoRewards(keys: readonly Reward[]) {
  for (const key of keys) delete rewardDrafts.value[key]
  update(giveBack(course.value, keys))
}
function undoAll() {
  clearRewardDrafts()
  undoRewards(own.value)
}

defineExpose({
  invalidRewards, focusInvalidReward, showRewards, canRestoreTuning, restoreTuning, clearRewardDrafts, pendingSetup, focusPendingSetup, clearSetupDrafts,
  // The simple choice and the cards show this plan and change it in these three ways, so they can't differ.
  course, selectCourse, dealCards, selectLength,
})

function changeReward(key: Reward, raw: string, commit: boolean) {
  if (props.disabled || !tuning.value) return
  const current = course.value
  const config = change(current, key, raw, commit)
  if (config !== current) update(config)
}

function editReward(event: Event, key: Reward) {
  const input = event.currentTarget as HTMLInputElement
  changeReward(key, input.value, input.type === 'range' || event.type !== 'input')
}

function rewardText(key: Reward) {
  return rewardDrafts.value[key]?.text ?? displayMultiplier(valueOf(props.modelValue, key), props.lang)
}

async function changeSign(key: Reward) {
  // Some mobile decimal keyboards have no minus. Leave the caret ready for
  // a fraction after changing a zero to "-0".
  const input = document.getElementById(id + key) as HTMLInputElement | null
  input?.focus()
  changeReward(key, toggleSign(rewardText(key)), false)
  await nextTick()
  input?.setSelectionRange(input.value.length, input.value.length)
}

function stepReward(key: Reward, direction: -1 | 1) {
  // Resolve a pending -0 as zero, never step from a hidden previous value.
  const draft = rewardDrafts.value[key]
  const value = draft ? readMultiplier(key, draft.text, true) : valueOf(course.value, key)
  if (value === undefined) return
  changeReward(key, String(stepMultiplier(key, value, direction)), true)
}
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
      </div>
      <p :id="id + '-course-hint'" aria-live="polite">
        {{ picked === 'starter' ? copy.gates.fullHeight : picked === 'vertical' ? copy.gates.arrows : copy.gates.bands }}
        <span class="course-hint">{{ copy.styles[picked].hint }}</span>
      </p>
      <p v-if="restored && disabled && course.route" role="status" class="course-hint">
        {{ copy.plan.restored }} {{ course.route.seed }}.
      </p>
      <CoursePlanner v-if="course.route" :key="plannerKey" v-model:seed-text="seedText"
        :route="course.route" :sections="course.sections"
        :max-screens="limit" :lang @change="changeRoute" />
      <p v-else>{{ copy.plan.legacy }}</p>
    </fieldset>

    <fieldset ref="rewardMode">
      <legend>{{ cardWords.mode }}</legend>
      <div class="options modes">
        <label v-for="mode in ['cards', 'manual'] as const" :key="mode">
          <input type="radio" :name="id + '-mode'" :value="mode" :checked="tuning === (mode === 'manual')" @change="selectMode(mode === 'manual')" />
          {{ cardWords[mode] }}
        </label>
      </div>
      <p>{{ tuning ? cardWords.tuneHint : cardWords.guide }}</p>
      <div v-show="!tuning" class="goals">
        <CardSlots id="plan-cards" :config="course" :lang :look @open="emit('cards')" />
      </div>
    </fieldset>

    <!-- Multipliers, not points. The sign comes from the engine's own direction for each term. -->
    <ul v-if="tuning" class="scale" :aria-label="copy.counts">
      <template v-for="key in rewards" :key="key">
        <li v-if="valueOf(course, key) || own.includes(key)" :data-effect="effect(key, valueOf(course, key))">
          <span>{{ copy.terms[key] }} <small v-if="own.includes(key)" class="origin" data-by="player">{{ cardWords.self }}</small></span>
          <i aria-hidden="true"><b :style="{ '--m': Math.abs(valueOf(course, key)) / multiplier(key).max }" /></i>
          <span class="effect">{{ copy[effect(key, valueOf(course, key))] + (valueOf(course, key) ? ' ' + times(Math.abs(valueOf(course, key)), lang) : '') }}</span>
        </li>
      </template>
    </ul>
    <details v-if="tuning" ref="rewardsPanel" class="tune">
      <summary>{{ copy.advanced }} <small v-if="invalidRewards">{{ copy.invalid }}</small></summary>
      <p>{{ copy.guide }}</p>
      <details v-for="group in groupNames" :key="group" class="part" :data-group="group" :open="partOpen(group)" @toggle="togglePart($event, group)">
        <summary><span>{{ inLang(groups[group].long, lang) }}</span><i v-if="moved(group)">{{ moved(group) }}<span class="unseen"> {{ cardWords.changed }}</span></i></summary>
        <div v-for="key in slidersOf(group)" :key="key" class="term">
          <label :for="id + key">{{ copy.terms[key] }}</label>
          <span :id="id + key + '-effect'">{{ copy[effect(key, valueOf(modelValue, key))] }}</span>
          <div class="multiplier">
            <input
              type="range" v-bind="multiplier(key)" :value="valueOf(modelValue, key)"
              :aria-label="copy.terms[key]" :aria-describedby="id + key + '-effect ' + id + key + '-points'"
              @input="editReward($event, key)"
            />
            <button type="button" :data-testid="'reward-sign-' + key" :aria-label="copy.sign + ' ' + copy.terms[key]"
              @pointerdown.prevent @click="changeSign(key)">±</button>
            <button type="button" :aria-label="copy.decrease + ' ' + copy.terms[key]"
              :disabled="invalid(key) || valueOf(modelValue, key) <= multiplier(key).min"
              @click="stepReward(key, -1)">−</button>
            <input
              :id="id + key" type="text" role="spinbutton" inputmode="decimal" required autocomplete="off"
              :value="rewardText(key)"
              :aria-valuemin="multiplier(key).min" :aria-valuemax="multiplier(key).max" :aria-valuenow="valueOf(modelValue, key)"
              :aria-invalid="invalid(key)"
              :aria-describedby="id + key + (invalid(key) ? '-error' : '-effect')"
              v-validity="invalid(key) ? copy.invalidMultiplier(multiplier(key).max) : ''"
              @paste="preserveRows"
              @input="editReward($event, key)" @blur="editReward($event, key)" @keydown.enter="editReward($event, key)"
              @keydown.up.exact.prevent="stepReward(key, 1)" @keydown.down.exact.prevent="stepReward(key, -1)"
            />
            <button type="button" :aria-label="copy.increase + ' ' + copy.terms[key]"
              :disabled="invalid(key) || valueOf(modelValue, key) >= multiplier(key).max"
              @click="stepReward(key, 1)">+</button>
          </div>
          <p v-if="invalid(key)" :id="id + key + '-error'" class="error">
            {{ copy.invalidMultiplier(multiplier(key).max) }}
          </p>
          <p :id="id + key + '-points'" class="points">{{ points(key, valueOf(modelValue, key), lang, course.route) }}</p>
          <p v-if="own.includes(key)" class="by" data-by="player">{{ cardWords.self }}
            <button type="button" class="undo" :data-testid="'reward-undo-' + key" @click="undoRewards([key])">{{ cardWords.undo(times(usual(key), lang)) }}</button>
          </p>
        </div>
      </details>
      <button type="button" data-testid="rewards-undo" :disabled="!canUndo" @click="undoAll">{{ cardWords.undoAll }}</button>
    </details>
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

.options, .budget, .term {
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
input[type="range"], input[role="spinbutton"] { inline-size: 100%; }
input[role="spinbutton"] { background: #0a1623; font-size: 1rem; font-weight: 700; }
.tune > p, .tune > button { margin-block-start: .75rem; }
.tune > button { width: 100%; }
.goals { margin-top: .6rem; }
.modes label { font-size: .9rem; }
.unseen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.part { border-block-end: 1px solid var(--line); }
.part > summary { display: flex; align-items: center; gap: .5rem; min-block-size: 2.75rem; color: inherit; font-size: 1.02rem; list-style: none; }
.part > summary::-webkit-details-marker { display: none; }
.part > summary > span { flex: 1; }
.part > summary::after { content: ''; inline-size: .5rem; block-size: .5rem; margin-inline: .3rem; border: solid var(--muted); border-width: 0 2px 2px 0; rotate: 45deg; }
.part[open] > summary::after { rotate: 225deg; }
.part > summary i { display: grid; place-items: center; min-inline-size: 1.5rem; block-size: 1.5rem; padding-inline: .3rem; border-radius: 1rem; background: #1f4d6e; font: 800 .8rem var(--body); }
.points { grid-column: 1 / -1; margin-block-start: 0; color: #e4eeff; }
.by { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 0 .6rem; margin-block-start: 0; }
.by[data-by=player] { color: var(--notice); }
.undo { min-block-size: 2.2rem; padding: 0 .3rem; border: 0; background: none; text-decoration: underline; }
.part > .term:last-child { padding-block-end: .9rem; }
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

details { padding-block-start: 0; }
summary { color: var(--accent); }
.term { grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: .2rem .75rem; }
.term { margin-block-start: .75rem; }
.term span { text-align: center; color: var(--muted); font-size: .8125rem; }
.term input[type="range"] { block-size: 2.25rem; }
.multiplier {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 2rem 2rem 4rem 2rem;
  gap: .375rem;
  align-items: center;
}
.multiplier button { padding: 0; font-size: 1rem; }
.multiplier input[role="spinbutton"] { text-align: center; padding-inline: .2rem; }
@container (max-width: 16rem) {
  .multiplier { grid-template-columns: 2.5rem 2.5rem minmax(0, 1fr) 2.5rem; }
  .multiplier input[type="range"] { grid-column: 1 / -1; }
}
ul { list-style: none; margin: .75rem 0 0; padding: 0; font-size: .8125rem; }
.setup > .scale { margin-block-start: .75rem; }
li { display: grid; grid-template-columns: minmax(0, 1fr) 5rem 6rem; align-items: center; gap: .6rem; min-height: 1.75rem; }
li i { position: relative; height: .55rem; background: linear-gradient(var(--line), var(--line)) 50%/1px 100% no-repeat; }
li b { position: absolute; left: 50%; height: 100%; width: calc(50% * var(--m)); background: #7affcf; border-radius: 0 2px 2px 0; }
.effect { color: #7affcf; font-weight: 800; }
[data-effect=penalty] b { left: auto; right: 50%; border-radius: 2px 0 0 2px; background: repeating-linear-gradient(115deg, #ff8ea8 0 4px, #a94d68 4px 6px); }
[data-effect=penalty] .effect { color: #ffadbd; }
[data-effect=off] .effect { color: var(--muted); }
.error { grid-column: 1 / -1; color: var(--notice); }
.alerts p { color: var(--notice); border-inline-start: 2px solid; padding-inline-start: .6rem; }
</style>
