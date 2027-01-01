import { computed, ref } from 'vue'
import { setReward } from '../cards/plan'
import type { Config } from '../types'
import { readMultiplier, rewards, valueOf, type Reward } from './config'

// Each mounted bot editor owns its text, including invalid entries in a closed panel.
export function useRewardDrafts() {
  const drafts = ref<Partial<Record<Reward, { text: string; valid: boolean }>>>({})
  const invalidRewards = computed(() => rewards.some(key => drafts.value[key]?.valid === false))

  function change(current: Config, key: Reward, raw: string, commit: boolean) {
    const value = readMultiplier(key, raw, commit), valid = value !== undefined
    if (commit && valid) delete drafts.value[key]
    else drafts.value[key] = { text: raw, valid }
    return valid && value !== valueOf(current, key) ? setReward(current, key, value) : current
  }

  function clearRewardDrafts() {
    drafts.value = {}
  }

  return { drafts, invalidRewards, change, clearRewardDrafts }
}
