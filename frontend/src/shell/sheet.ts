import { nextTick, onScopeDispose, watch, type Ref } from 'vue'
import { useSettled } from './settled'

// One sheet can lead to the next. Closing the last one returns to what opened the first.
let opener: HTMLElement | undefined
let count = 0

const inSheet = (element: Element | null) => !!element?.closest('.sheet')

/** Moves the focus into a sheet when it opens and back to its button when it closes.
 * `home` is that button's id, for a sheet that opened by its address or for a browser that doesn't focus buttons on tap.
 *
 * It opens right under the finger, so for a moment it takes no press. Bind `guard` to every sheet, and ask `settled` before
 * a press outside it closes it. */
export function useSheet(open: () => boolean, title: Ref<HTMLElement | undefined>, home: () => string) {
  let back = '', counted = false
  // Turning a tablet can take an open sheet away with its layout. It would count as open for good.
  onScopeDispose(() => {
    if (counted && !--count) opener = undefined
  })
  watch(open, async (shown, before) => {
    if (shown) {
      count++
      counted = true
      back = home()
      const active = document.activeElement
      if (active && active !== document.body && !inSheet(active)) opener = active as HTMLElement
      await nextTick()
      // Someone may already have moved it to the field that needs an answer.
      if (open() && !inSheet(document.activeElement)) title.value?.focus({ preventScroll: true })
      return
    }
    if (!before) return
    count--
    counted = false
    const from = document.activeElement
    const lost = inSheet(from) || !from || from === document.body
    await nextTick()
    if (count) return
    const first = opener
    opener = undefined
    // Pressing something else closed it, or the page has already moved the focus on.
    if (!lost || (document.activeElement !== document.body && !inSheet(document.activeElement))) return
    // What had the focus before can be gone or out of sight by now, and a first visit has few buttons.
    // The one big button is always there.
    for (const target of [first, document.getElementById(back), document.querySelector<HTMLElement>('.dock .actions :is(.launch, .hold):enabled')]) {
      target?.focus({ preventScroll: true })
      if (target && document.activeElement === target) return
    }
  }, { immediate: true })

  const settled = useSettled(() => 'sheet ' + (open() ? home() : ''))
  function press(event: Event) {
    if (settled(event)) return
    event.preventDefault()
    event.stopPropagation()
  }
  // Only these keys press anything. Escape closes the sheet at once, and a field that already has the focus takes text.
  function key(event: KeyboardEvent) {
    if (!open() || event.key !== 'Enter' && event.key !== ' ') return
    if (event.key === 'Enter' && event.repeat) event.preventDefault()
    press(event)
  }
  return { settled, guard: { onClickCapture: press, onMousedownCapture: press, onKeydownCapture: key } }
}
