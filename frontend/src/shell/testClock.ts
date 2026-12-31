import { vi } from 'vitest'

/** For tests only. A page's clock, with timers that fire on time unless the page freezes. */
export function useClock() {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'], now: 1000 })
  let frozen = 0
  const now = vi.spyOn(performance, 'now').mockImplementation(() => Date.now() + frozen)
  return {
    /** The page runs until this time. */
    to(time: number) { vi.advanceTimersByTime(time - performance.now()) },
    pass(ms: number) { vi.advanceTimersByTime(ms) },
    /** Only as long as it takes for the next timer to run. After a freeze that one is overdue. */
    next() { vi.advanceTimersToNextTimer() },
    /** Nothing runs for a while, no timer either. */
    freeze(ms: number) { frozen += ms },
    restore() {
      now.mockRestore()
      vi.useRealTimers()
    },
  }
}
