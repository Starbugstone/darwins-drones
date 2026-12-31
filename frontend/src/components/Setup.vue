<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue'
import { defaultConfig, type Config, type Lang, type RoomPlan, type RoutePlan } from '../types'
import {
  applyPreset, budgets, changedBy, displayMultiplier, editMultiplier, effect, isEdited, multiplier, presets,
  stepMultiplier, terms, toggleSign, warnings, type Term,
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
  modelValue: Config; lang: Lang; disabled: boolean; maxScreens?: number
}>(), { maxScreens: 2 })
const emit = defineEmits<{ 'update:modelValue': [config: Config] }>()
const id = useId()
const copy = computed(() => labels[props.lang])
const edited = computed(() => isEdited(props.modelValue))
const alerts = computed(() => warnings(props.modelValue.weights))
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

const rewardsPanel = ref<HTMLDetailsElement>()
const { drafts: rewardDrafts, invalidRewards, change, clearRewardDrafts } = useRewardDrafts()
const canReset = computed(() => edited.value || Object.keys(rewardDrafts.value).length > 0)

function invalid(key: Term) {
  return rewardDrafts.value[key]?.valid === false
}

function focusInvalidReward() {
  if (!rewardsPanel.value) return
  rewardsPanel.value.open = true
  rewardsPanel.value.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus()
}

defineExpose({
  invalidRewards, focusInvalidReward, clearRewardDrafts, pendingSetup, focusPendingSetup, clearSetupDrafts,
  // The simple choice shows this plan and changes it in these three ways, so the two can't differ.
  course, selectCourse, selectPreset, selectLength,
})

function changeReward(key: Term, raw: string, commit: boolean) {
  if (props.disabled) return
  const current = course.value
  const config = change(current, key, raw, commit)
  if (config !== current) update(config)
}

function editReward(event: Event, key: Term) {
  const input = event.currentTarget as HTMLInputElement
  changeReward(key, input.value, input.type === 'range' || event.type !== 'input')
}

/** Says which goal set a reward, or that the player did. */
function origin(key: Term) {
  const by = changedBy(course.value, key), { changed, quotes, goals } = copy.value
  return by === 'goal' ? changed.goal + ' ' + quotes.join(goals[course.value.preset]) : by && changed.player
}

function rewardText(key: Term) {
  return rewardDrafts.value[key]?.text ?? displayMultiplier(props.modelValue.weights[key], props.lang)
}

async function changeSign(key: Term) {
  // Some mobile decimal keyboards have no minus. Leave the caret ready for
  // a fraction after changing a zero to "-0".
  const input = document.getElementById(id + key) as HTMLInputElement | null
  input?.focus()
  changeReward(key, toggleSign(rewardText(key)), false)
  await nextTick()
  input?.setSelectionRange(input.value.length, input.value.length)
}

function stepReward(key: Term, direction: -1 | 1) {
  // Resolve a pending -0 as zero, never step from a hidden previous value.
  const current = course.value
  const draft = rewardDrafts.value[key]
  const parsed = draft && editMultiplier(current, key, draft.text, true)
  if (parsed && !parsed.valid) return
  const value = stepMultiplier((parsed?.config ?? current).weights[key], direction)
  changeReward(key, String(value), true)
}

function selectPreset(preset: Config['preset']) {
  clearRewardDrafts()
  update(applyPreset(course.value, preset))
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

    <fieldset>
      <legend>{{ copy.preset }} <small v-if="edited">{{ copy.modified }}</small></legend>
      <div class="options">
        <label v-for="preset in presets" :key="preset">
          <input
            type="radio" :name="id + '-preset'" :value="preset" :checked="modelValue.preset === preset"
            :aria-label="copy.presets[preset].name" :aria-describedby="id + '-goal-' + preset"
            @change="selectPreset(preset)"
          />
          <span>{{ copy.presets[preset].name }} <span :id="id + '-goal-' + preset" class="intro">{{ copy.goals[preset] }}</span></span>
        </label>
      </div>
      <p>{{ edited ? copy.replace : copy.presets[modelValue.preset].hint }}</p>
    </fieldset>

    <!-- Multipliers, not points. The sign comes from the engine's own direction for each term. -->
    <ul class="scale" :aria-label="copy.preset">
      <li v-for="key in terms" :key="key" :data-effect="effect(key, course.weights[key])">
        <span>{{ copy.terms[key] }} <small v-if="origin(key)" class="origin" :data-by="changedBy(course, key)">{{ origin(key) }}</small></span>
        <i aria-hidden="true"><b :style="{ '--m': Math.abs(course.weights[key]) / 3 }" /></i>
        <span class="effect">{{ copy[effect(key, course.weights[key])] }}<template v-if="course.weights[key]"> ×{{ displayMultiplier(Math.abs(course.weights[key]), lang) }}</template></span>
      </li>
    </ul>
    <details ref="rewardsPanel">
      <summary>{{ copy.advanced }} <small v-if="invalidRewards">{{ copy.invalid }}</small></summary>
      <p>{{ copy.guide }}</p>
      <div v-for="key in terms" :key="key" class="term">
        <label :for="id + key">{{ copy.terms[key] }}</label>
        <span :id="id + key + '-effect'">{{ copy[effect(key, modelValue.weights[key])] }}</span>
        <div class="multiplier">
          <input
            type="range" v-bind="multiplier" :value="modelValue.weights[key]"
            :aria-label="copy.terms[key]" :aria-describedby="id + key + '-effect'"
            @input="editReward($event, key)"
          />
          <button type="button" :data-testid="'reward-sign-' + key" :aria-label="copy.sign + ' ' + copy.terms[key]"
            @pointerdown.prevent @click="changeSign(key)">±</button>
          <button type="button" :aria-label="copy.decrease + ' ' + copy.terms[key]"
            :disabled="invalid(key) || modelValue.weights[key] <= multiplier.min"
            @click="stepReward(key, -1)">−</button>
          <input
            :id="id + key" type="text" role="spinbutton" inputmode="decimal" required autocomplete="off"
            :value="rewardText(key)"
            :aria-valuemin="multiplier.min" :aria-valuemax="multiplier.max" :aria-valuenow="modelValue.weights[key]"
            :aria-invalid="invalid(key)"
            :aria-describedby="id + key + (invalid(key) ? '-error' : '-effect')"
            v-validity="invalid(key) ? copy.invalidMultiplier : ''"
            @paste="preserveRows"
            @input="editReward($event, key)" @blur="editReward($event, key)" @keydown.enter="editReward($event, key)"
            @keydown.up.exact.prevent="stepReward(key, 1)" @keydown.down.exact.prevent="stepReward(key, -1)"
          />
          <button type="button" :aria-label="copy.increase + ' ' + copy.terms[key]"
            :disabled="invalid(key) || modelValue.weights[key] >= multiplier.max"
            @click="stepReward(key, 1)">+</button>
        </div>
        <p v-if="invalid(key)" :id="id + key + '-error'" class="error">
          {{ copy.invalidMultiplier }}
        </p>
      </div>
      <button type="button" :disabled="!canReset" @click="selectPreset(modelValue.preset)">
        {{ copy.reset }} · {{ copy.presets[modelValue.preset].name }}
      </button>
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
.term, details > button { margin-block-start: .75rem; }
.term span { text-align: center; color: var(--muted); font-size: .8125rem; }
.term input[type="range"] { block-size: 2.25rem; }
details > button { width: 100%; }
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
