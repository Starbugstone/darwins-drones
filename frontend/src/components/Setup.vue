<script setup lang="ts">
import { computed, ref, shallowRef, useId, watch, type ObjectDirective } from 'vue'
import { defaultConfig, type Config, type Lang, type RoutePlan, type Weights } from '../types'
import {
  applyPreset, budgets, editMultiplier, effect, isEdited, multiplier, presets, readNumber, stepMultiplier, terms, warnings,
} from '../setup/config'
import CoursePlanner from '../setup/CoursePlanner.vue'
import { chooseCourse, normalizePlan, screenLimit, styles, validCourse } from '../setup/course'
import { labels } from '../setup/labels'
import { useRewardDrafts } from '../setup/rewardDrafts'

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
  if (props.disabled || (config.route && config.route.screens <= limit.value)) return config
  return normalizePlan(config, limit.value)
})
const draft = shallowRef<Config>()
watch(() => course.value.route?.seed, () => { draft.value = undefined })

function selectStyle(style: Config['style']) {
  if (course.value.style === 'custom') draft.value = course.value
  update(chooseCourse(course.value, style, draft.value?.sections, draft.value?.route?.picks))
}

function changeRoute(route: RoutePlan, sections?: Config['sections']) {
  const next = { ...course.value, route }
  if (sections) next.sections = sections
  update(next)
}

function update(config: Config) {
  if (!props.disabled && config.route && config.route.screens <= limit.value && validCourse(config)) {
    emit('update:modelValue', config)
  }
}

function setBudget({ population, generations }: Pick<Config, 'population' | 'generations'>) {
  update({ ...course.value, population, generations })
}

function editBudget(event: Event, key: keyof typeof budgets) {
  const input = event.currentTarget as HTMLInputElement
  const config = course.value
  const commit = event.type === 'blur'
  const next = readNumber(input.valueAsNumber, budgets[key], commit)
  if (commit) input.value = String(next ?? config[key])
  if (next !== undefined && next !== config[key]) update({ ...config, [key]: next })
}

const rewardsPanel = ref<HTMLDetailsElement>()
const { drafts: rewardDrafts, invalidRewards, change, clearRewardDrafts } = useRewardDrafts()
const canReset = computed(() => edited.value || Object.keys(rewardDrafts.value).length > 0)

function invalid(key: keyof Weights) {
  return rewardDrafts.value[key]?.valid === false
}

function focusInvalidReward() {
  if (!rewardsPanel.value) return
  rewardsPanel.value.open = true
  rewardsPanel.value.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus()
}

defineExpose({ invalidRewards, focusInvalidReward, clearRewardDrafts })

// A directive also refreshes native validity on slider changes, reset and language switches.
const vValidity: ObjectDirective<HTMLInputElement, string> = {
  mounted: (el, binding) => el.setCustomValidity(binding.value),
  updated: (el, binding) => el.setCustomValidity(binding.value),
}

function changeReward(key: keyof Weights, raw: string, commit: boolean) {
  if (props.disabled) return
  const current = course.value
  const config = change(current, key, raw, commit)
  if (config !== current) update(config)
}

function editReward(event: Event, key: keyof Weights) {
  const input = event.currentTarget as HTMLInputElement
  changeReward(key, input.value, input.type === 'range' || event.type !== 'input')
}

function pasteReward(event: ClipboardEvent, key: keyof Weights) {
  // Single-line inputs silently join digits from separate clipboard rows.
  const raw = event.clipboardData?.getData('text/plain')
  if (!raw || !/[\r\n]/.test(raw)) return
  event.preventDefault()
  const input = event.currentTarget as HTMLInputElement
  input.setRangeText(raw.replace(/[\r\n]+/g, ' '), input.selectionStart!, input.selectionEnd!, 'end')
  changeReward(key, input.value, false)
}

function stepReward(key: keyof Weights, direction: -1 | 1) {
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
  <fieldset class="setup" :lang="lang" :disabled="disabled">
    <fieldset :aria-describedby="id + '-course-hint'">
      <legend>{{ copy.style }}</legend>
      <div class="options courses">
        <label v-for="style in styles" :key="style">
          <input
            type="radio" :name="id + '-style'" :value="style" :checked="modelValue.style === style"
            :aria-label="copy.styles[style].name"
            :aria-describedby="style in copy.intro ? id + '-' + style : undefined"
            @change="selectStyle(style)"
          />
          <span>
            {{ copy.styles[style].name }}
            <span v-if="style === 'chamber' || style === 'starter'" :id="id + '-' + style" class="intro">
              {{ copy.intro[style] }}
            </span>
          </span>
        </label>
      </div>
      <p :id="id + '-course-hint'" aria-live="polite">
        {{ modelValue.style === 'starter' ? copy.gates.fullHeight : copy.gates.bands }}
        <span class="course-hint">{{ copy.styles[modelValue.style].hint }}</span>
      </p>
      <CoursePlanner v-if="course.route" :route="course.route" :sections="course.sections"
        :max-screens="limit" :lang @change="changeRoute" />
      <p v-else>{{ copy.plan.legacy }}</p>
    </fieldset>

    <fieldset>
      <legend>{{ copy.preset }} <small v-if="edited">{{ copy.modified }}</small></legend>
      <div class="options">
        <label v-for="preset in presets" :key="preset">
          <input
            type="radio" :name="id + '-preset'" :value="preset" :checked="modelValue.preset === preset"
            @change="selectPreset(preset)"
          />
          {{ copy.presets[preset].name }}
        </label>
      </div>
      <p>{{ edited ? copy.replace : copy.presets[modelValue.preset].hint }}</p>
    </fieldset>

    <div class="budget">
      <label v-for="(bounds, key) in budgets" :key="key">
        {{ copy[key] }}
        <input
          type="number" inputmode="numeric" required v-bind="bounds" :value="modelValue[key]"
          @input="editBudget($event, key)" @blur="editBudget($event, key)"
        />
        <span>{{ bounds.min }}–{{ bounds.max }}</span>
      </label>
      <button type="button" @click="setBudget(trial)">
        {{ copy.trial }} · {{ trial.population }} × {{ trial.generations }}
      </button>
      <button type="button" @click="setBudget(defaults)">
        {{ copy.defaults }} · {{ defaults.population }} × {{ defaults.generations }}
      </button>
    </div>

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
          <button type="button" :aria-label="copy.decrease + ' ' + copy.terms[key]"
            :disabled="invalid(key) || modelValue.weights[key] <= multiplier.min"
            @click="stepReward(key, -1)">−</button>
          <input
            :id="id + key" type="text" role="spinbutton" inputmode="decimal" required autocomplete="off"
            :value="rewardDrafts[key]?.text ?? modelValue.weights[key]"
            :aria-valuemin="multiplier.min" :aria-valuemax="multiplier.max" :aria-valuenow="modelValue.weights[key]"
            :aria-invalid="invalid(key)"
            :aria-describedby="id + key + (invalid(key) ? '-error' : '-effect')"
            v-validity="invalid(key) ? copy.invalidMultiplier : ''"
            @paste="pasteReward($event, key)"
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

.setup {
  --accent: #6de8ff;
  --notice: #ffce75;
  --muted: #b6c8d9;
  --line: #40596e;
  color: #f0f7ff;
  color-scheme: dark;
  accent-color: var(--accent);
  font: 600 .875rem/1.4 Manrope, sans-serif;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.setup > * + *:not(.alerts) { margin-block-start: 1rem; }
legend, summary { font: italic 700 1rem/1.3 "Exo 2", sans-serif; }
legend { margin-block-end: .5rem; }
small { color: var(--notice); margin-inline-start: .4rem; }
p { color: var(--muted); font-size: .8125rem; margin-block-start: .4rem; }

.options, .budget, .term {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: .375rem;
}

.options label, button, input[type="number"], input[role="spinbutton"] {
  border: 1px solid var(--line);
  border-radius: .45rem;
  background: #132435;
  color: inherit;
  font: inherit;
  box-sizing: border-box;
  min-block-size: 2.375rem;
  padding: .375rem .5rem;
}

.options label {
  display: flex;
  align-items: center;
  gap: .45rem;
  font-size: .8125rem;
}

.courses { container-type: inline-size; }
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
input[type="number"], input[type="range"], input[role="spinbutton"] { inline-size: 100%; }
input[type="number"], input[role="spinbutton"] { background: #0a1623; font-size: 1rem; font-weight: 700; }
input:invalid { border-color: var(--notice); }
.budget label { display: grid; grid-template-columns: minmax(0, 1fr); align-content: end; gap: .2rem; font-size: .8125rem; }
.budget span { font-size: .75rem; color: var(--muted); }

button { color: var(--accent); font-size: .8125rem; font-weight: 700; }
summary, button:enabled, .options label:has(:enabled), input:is([type="radio"], [type="range"]):enabled {
  cursor: pointer;
}
button:enabled:hover, .options label:has(:enabled):hover { border-color: var(--accent); }
:focus-visible { outline: 2px solid var(--notice); outline-offset: 3px; }
button:disabled, input:disabled:not([type="radio"]), .options label:has(:disabled) { opacity: .65; }

details { border-block-start: 1px solid var(--line); padding-block-start: .75rem; }
summary { color: var(--accent); }
.term { grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: .2rem .75rem; }
.term, details > button { margin-block-start: .75rem; }
.term span { text-align: center; color: var(--muted); font-size: .8125rem; }
.term input[type="range"] { block-size: 2.25rem; }
details > button { width: 100%; }
.multiplier {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 2rem 4rem 2rem;
  gap: .375rem;
  align-items: center;
}
.multiplier button { padding: 0; font-size: 1rem; }
.multiplier input[role="spinbutton"] { text-align: center; padding-inline: .2rem; }
.error { grid-column: 1 / -1; color: var(--notice); }
.alerts p { color: var(--notice); border-inline-start: 2px solid; padding-inline-start: .6rem; }
</style>
