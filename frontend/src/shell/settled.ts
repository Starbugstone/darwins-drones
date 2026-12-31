import { onScopeDispose, watch } from 'vue'

/** Long enough for the second tap of a double tap, or for a finger that was already on its way. */
export const settling = 500

/** Whether the buttons had stood still for a moment before a press. Otherwise a second tap could press the
 * button that has just taken the first one's place. `layout` names what stands there. It's empty while nothing
 * can be pressed, because the first buttons of all took nobody's place.
 *
 * A tap made while the page is frozen arrives when the freeze ends, so a freeze hardly counts, however long it was. The
 * tap's own time would tell too, but in Safari that clock can drift far from the page's on a page that stays open. */
export function useSettled(layout: () => string) {
  let stood = Infinity, counted = 0, timer: ReturnType<typeof setInterval> | undefined
  function count() {
    const now = performance.now()
    stood += Math.min(now - counted, 100)
    counted = now
    if (stood > settling) clearInterval(timer)
  }
  watch(layout, (_, before) => {
    if (!before) return
    stood = 0
    counted = performance.now()
    clearInterval(timer)
    timer = setInterval(count, 50)
  }, { flush: 'post' })
  onScopeDispose(() => clearInterval(timer))
  return () => {
    if (stood <= settling) count()
    return stood > settling
  }
}
