import { vi } from 'vitest'

/** For tests only. A page's clock, with timers that fire on time unless the page freezes. It draws as soon as the clock moves
 * on, and that takes no time. */
export function useClock() {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'], now: 1000 })
  let frozen = 0, draws = true, count = 0
  const frames = new Map<number, FrameRequestCallback>()
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.set(++count, run) && count)
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  function frame() {
    const due = [...frames.values()]
    frames.clear()
    for (const run of due) run(performance.now())
  }
  function draw() { while (draws && frames.size) frame() }
  const now = vi.spyOn(performance, 'now').mockImplementation(() => Date.now() + frozen)
  return {
    /** The page runs until this time. */
    to(time: number) { this.pass(time - performance.now()) },
    pass(ms: number) {
      draw()
      vi.advanceTimersByTime(ms)
    },
    /** Only as long as it takes for the next timer to run. After a freeze that one is overdue. */
    next() {
      draw()
      vi.advanceTimersToNextTimer()
    },
    /** A busy page can take its time to draw, and one in the background never does. The timers go on. */
    drawing(value: boolean) { draws = value },
    /** Draws once. */
    frame,
    /** Nothing runs for a while, no timer either. */
    freeze(ms: number) { frozen += ms },
    restore() {
      now.mockRestore()
      frames.clear()
      vi.useRealTimers()
    },
  }
}
