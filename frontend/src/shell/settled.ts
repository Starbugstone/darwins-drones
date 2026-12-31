import { watch } from 'vue'

/** Long enough for the second tap of a double tap, or for a finger that was already on its way. */
export const settling = 500

/** Whether a press came after the buttons had stood still for a moment. Otherwise a second tap could press the
 * button that has just taken the first one's place. `layout` names what stands there. It's empty while nothing
 * can be pressed, because the first buttons of all took nobody's place. */
export function useSettled(layout: () => string) {
  let changed = -Infinity
  watch(layout, (_, before) => { if (before) changed = performance.now() }, { flush: 'post' })
  // The time of the tap itself. A busy phone may hand it over much later.
  return (event: Event) => event.timeStamp - changed > settling
}
