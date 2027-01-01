import { nextTick, onScopeDispose, watch, type Ref } from 'vue'
import { goingBack } from './panel'
import { blink, useSettled, useSurelySettled } from './settled'

// One sheet can lead to the next. Closing the last one returns to what opened the first.
let opener: HTMLElement | undefined
let count = 0

// A finger that taps twice moves less than 48 px, and the browser can shift a tap by 16 px onto the closest button.
// What someone means to press right after opening a sheet is further away.
export const near = 64
type Place = readonly [number, number]
/** Where a finger or a mouse pressed, on the page and on the glass. The two differ on a page that is zoomed in.
 * A key or a screen reader can press without a place. */
export function placeOf(event: Event): { page: Place; glass: Place } | undefined {
  const { detail, clientX, clientY } = event as MouseEvent
  if (!detail) return
  const { scale = 1, offsetLeft = 0, offsetTop = 0 } = globalThis.visualViewport ?? {}
  return { page: [clientX, clientY], glass: [(clientX - offsetLeft) * scale, (clientY - offsetTop) * scale] }
}
/** The buttons that a new sheet can cover: those of the calm screen, and Train under the simple choice and the cards. A quick
 * tap in their place was most likely meant for them. */
const buttons = () => [...document.querySelectorAll(':is(.dock, .sheet-foot, .page-foot) :is(a, button), #open-flight')].map(button => button.getBoundingClientRect())
const within = ([x, y]: Place, places: DOMRect[]) => places.some(({ left, top, right, bottom }) => x >= left && x < right && y >= top && y < bottom)
let last: ReturnType<typeof placeOf>, covered: DOMRect[] = []
// Before the press opens anything. A key, Back and Forward open a sheet without a place. When a press closes one sheet
// and another lies under it, the game goes back by itself, and the place of that press still counts.
if (typeof window !== 'undefined') {
  for (const way of ['click', 'keydown']) window.addEventListener(way, event => {
    last = placeOf(event)
    covered = last ? buttons() : []
  }, true)
  window.addEventListener('popstate', () => { if (!goingBack()) last = undefined }, true)
}

const inSheet = (element: Element | null) => !!element?.closest('.sheet, .card-page')

/** Moves the focus into a sheet when it opens and back to its button when it closes.
 * `home` is that button's id, for a sheet that opened by its address or for a browser that doesn't focus buttons on tap.
 *
 * It opens right under the finger, so for a moment it takes no second press in the place of the one that opened it, and
 * none that lands on a button it has just covered. Either could start a level, or replace rewards that the player set by
 * hand. Without both places it takes none at all for a moment. Bind `guard` to every sheet, and ask `settled` before a
 * press outside it closes it. */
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
      // What lies under this sheet can still have it for a moment after it went out of reach.
      if (open() && (!inSheet(document.activeElement) || document.activeElement?.closest('[inert]'))) title.value?.focus({ preventScroll: true })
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

  const sheet = () => 'sheet ' + (open() ? home() : ''), still = useSettled(sheet, open()), sure = useSurelySettled(sheet, open())
  let opened = last, under = covered
  watch(sheet, () => { [opened, under] = [last, covered] }, { flush: 'post' })
  function settled(event: Event) {
    // A window that grows puts the panel beside the cave, where it covers nothing.
    if (!open()) return true
    const place = placeOf(event)
    if (!place) return still()
    return sure() || !!opened && Math.hypot(place.glass[0] - opened.glass[0], place.glass[1] - opened.glass[1]) > near && !within(place.page, under)
  }
  function press(event: Event) {
    if (settled(event)) return
    event.preventDefault()
    event.stopPropagation()
    // Train replaces the pilots, like Next level, and says the same way that it was too early.
    if (event.type === 'click') blink((event.target as Element | null)?.closest('.train'))
  }
  // Only these keys press anything. Escape closes the sheet at once, and a field that already has the focus takes text.
  function key(event: KeyboardEvent) {
    if (!open() || event.key !== 'Enter' && event.key !== ' ') return
    if (event.key === 'Enter' && event.repeat) event.preventDefault()
    press(event)
  }
  return { settled, guard: { onClickCapture: press, onMousedownCapture: press, onKeydownCapture: key } }
}
