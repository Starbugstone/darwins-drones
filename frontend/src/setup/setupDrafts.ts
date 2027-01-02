import { computed, ref, watch, type ObjectDirective, type Ref } from 'vue'
import type { Config } from '../types'
import { budgets } from './config'
import { parseSeed } from './course'

export type BudgetKey = keyof typeof budgets

export function parseBudget(key: BudgetKey, raw: string) {
  if (!/^\d+$/.test(raw.trim())) return undefined
  const value = Number(raw), { min, max } = budgets[key]
  return value >= min && value <= max ? value : undefined
}

// Leave the applied plan intact during edits. Publishing an intermediate
// population would permanently lower the independent visible count.
export function useSetupDrafts(course: Readonly<Ref<Config>>) {
  const appliedSeed = computed(() => String(course.value.route?.seed ?? ''))
  const seedText = ref(appliedSeed.value)
  const budgetText = ref<Partial<Record<BudgetKey, string>>>({})
  watch(appliedSeed, seed => { seedText.value = seed })

  const pendingSetup = computed<'seed' | 'budget' | undefined>(() => {
    if (course.value.route && parseSeed(seedText.value) !== course.value.route.seed) return 'seed'
    if (Object.keys(budgetText.value).length) return 'budget'
  })

  function editBudget(key: BudgetKey, raw: string, commit: boolean) {
    const current = course.value
    const value = parseBudget(key, raw)
    if (value === undefined || (!commit && raw !== String(current[key]))) {
      budgetText.value[key] = raw
      return current
    }
    delete budgetText.value[key]
    return value === current[key] ? current : { ...current, [key]: value }
  }

  function reset() {
    seedText.value = appliedSeed.value
    budgetText.value = {}
  }

  return { seedText, budgetText, pendingSetup, editBudget, reset }
}

// Also refresh native validity on reset and language switches.
export const vValidity: ObjectDirective<HTMLInputElement, string> = {
  mounted: (el, binding) => el.setCustomValidity(binding.value),
  updated: (el, binding) => el.setCustomValidity(binding.value),
}

// A text input otherwise joins pasted rows, turning e.g. "1\n2" into "12".
export function preserveRows(event: ClipboardEvent) {
  const raw = event.clipboardData?.getData('text/plain')
  if (!raw || !/[\r\n]/.test(raw)) return
  event.preventDefault()
  const input = event.currentTarget as HTMLInputElement
  input.setRangeText(raw.replace(/[\r\n]+/g, ' '), input.selectionStart!, input.selectionEnd!, 'end')
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
