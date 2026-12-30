import { computed, ref } from 'vue'
import type { Config } from '../types'
import { editMultiplier, terms, type Term } from './config'

// Each mounted bot editor owns its text, including invalid entries in a closed panel.
export function useRewardDrafts() {
  const drafts = ref<Partial<Record<Term, { text: string; valid: boolean }>>>({})
  const invalidRewards = computed(() => terms.some(key => drafts.value[key]?.valid === false))

  function change(current: Config, key: Term, raw: string, commit: boolean) {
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
