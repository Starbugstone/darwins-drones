import { afterEach, beforeEach } from 'vitest'
import { rewards, type Grant, type Reward } from './entitlements'

const real = rewards.map(({ source, reason }) => ({ source, reason }))

/** One made-up grant for each reward, in the shelf's order. */
export const grants: Grant[] = rewards.map(({ item, source = 'milestone' }) =>
  ({ item, source, reason: 'test-only', grantedAt: '2027-01-04T09:30:00Z' }))

/** For tests only. No reward can be granted yet, so this accepts the made-up
 * grants during each test of the file. Call the result to test the real rules. */
export function useTestGrants() {
  const set = (rules: Pick<Reward, 'source' | 'reason'>[]) => rewards.forEach((reward, i) => {
    const { source, reason } = rules[i]
    Object.assign(reward, { source, reason })
  })
  const useRealRules = () => set(real)
  beforeEach(() => set(grants))
  afterEach(useRealRules)
  return useRealRules
}
