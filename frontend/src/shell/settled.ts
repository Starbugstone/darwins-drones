import { onScopeDispose, watch } from 'vue'

/** Long enough for the second tap of a double tap, or for a finger that was already on its way. */
export const settling = 500
/** A page that needs longer than this to answer is frozen, and presses wait behind the freeze. */
const freeze = 100

/** Whether the buttons had stood still for half a second before a press. Otherwise a second tap could press the
 * button that has just taken the first one's place. `layout` names what stands there. It's empty while nothing
 * can be pressed, because the first buttons of all took nobody's place. With `now`, they stand there from the start
 * and may already have come under a finger.
 *
 * A press that waited behind a freeze can be as old as the freeze. So after one, only the time before it counts, until the
 * timer has run on time again: the browser hands the waiting press over before that. The press's own time would tell
 * too, but in Safari that clock can drift far from the page's on a page that stays open. */
export function useSettled(layout: () => string, now = false) {
  let changed = 0, since = 0, last = 0, late = false, timer: ReturnType<typeof setTimeout> | undefined
  /** Whether half a second has passed. After a long freeze it must have passed before that freeze. A short one counts for
   * 100 ms, or a phone that is slow all the time would keep its player waiting. */
  const passed = (time: number) => {
    const gap = time - last
    if (gap <= freeze) return time - since >= settling
    return last - changed >= (gap > 3 * freeze ? settling : settling - freeze) && last - since >= settling - freeze
  }
  function start() {
    changed = since = last = performance.now()
    late = false
    clearTimeout(timer)
    timer = setTimeout(tick, 50)
  }
  function tick() {
    const time = performance.now()
    // A page that froze at once has only just shown its new buttons.
    if (last === since) since = last = Math.max(since, time - freeze)
    const done = passed(time)
    late = time - last > freeze
    last = time
    // Never an interval: after a freeze its next turn could come before the waiting press.
    timer = done ? undefined : setTimeout(tick, 50)
  }
  if (now) start()
  watch(layout, (_, before) => { if (before) start() }, { flush: 'post' })
  onScopeDispose(() => clearTimeout(timer))
  return () => timer === undefined || !late && passed(performance.now())
}
