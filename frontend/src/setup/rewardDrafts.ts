import { computed, ref } from 'vue'
import type { Config, Weights } from '../types'
import { editMultiplier, terms } from './config'

// Each mounted bot editor owns its text, including invalid entries in a closed panel.
export function useRewardDrafts() {
  const drafts = ref<Partial<Record<keyof Weights, { text: string; valid: boolean }>>>({})
  const invalidRewards = computed(() => terms.some(key => drafts.value[key]?.valid === false))

  function change(current: Config, key: keyof Weights, raw: string, commit: boolean) {
    const { config, text, valid } = editMultiplier(current, key, raw, commit)
    if (commit && valid) delete drafts.value[key]
    else drafts.value[key] = { text, valid }
    return config
  }

  function clearRewardDrafts() {
    drafts.value = {}
  }

  return { drafts, invalidRewards, change, clearRewardDrafts }
}
