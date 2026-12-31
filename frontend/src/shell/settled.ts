import { onScopeDispose, watch } from 'vue'

/** Long enough for the second tap of a double tap, or for a finger that was already on its way. */
export const settling = 500
/** A page that needs longer than this to answer is frozen, and presses wait behind the freeze. */
const freeze = 100
/** A press that waited can still be on its way for this long after the freeze. */
const late = 300
/** How often the page shows that it answers. */
const beat = 25

/** In the background no frame comes, and the buttons have to work all the same. A slow phone nearly always draws them before this. */
const frameless = 2000

/** Runs `came` when other buttons have come in the place of the ones that stood there, or the same ones are back, and `drawn`
 * once the player can see them. `layout` is empty while nothing can be pressed. */
function onMove(layout: () => string, now: boolean, came: () => void, drawn: () => void) {
  let stood = !!layout(), frame = 0, timer: ReturnType<typeof setTimeout> | undefined
  function stop() {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
  }
  function seen() {
    stop()
    drawn()
  }
  function moved() {
    stop()
    came()
    // A busy page can need long to draw them. The first frame starts that, and the second one comes when it's done.
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(seen) })
    timer = setTimeout(seen, frameless)
  }
  if (now) moved()
  watch(layout, next => {
    if (!next) return
    if (stood) moved()
    stood = true
  }, { flush: 'post' })
  onScopeDispose(stop)
}

/** Whether the buttons have been in sight for half a second. Otherwise a second tap could press the button that has just
 * taken the first one's place. `layout` names what stands there. It's empty while nothing can be pressed, because the
 * first buttons of all took nobody's place. With `now`, they stand there from the start and may already have come under
 * a finger.
 *
 * It never holds a press back for longer. So a quick tap that waited behind a freeze can count, and this is only for what
 * the player can undo. */
export function useSettled(layout: () => string, now = false) {
  let since = -Infinity
  onMove(layout, now, () => { since = Infinity }, () => { since = performance.now() })
  return () => performance.now() - since >= settling
}

/** The same for a press that can't be undone. It must have been made after the half second, however long it waited behind
 * a freeze. On a slow page the buttons need longer, and a press that comes too early is lost.
 *
 * A timer keeps watch, because a press can't tell how long it has waited. Its own time would, but in Safari that clock can
 * drift far from the page's on a page that stays open. */
export function useSurelySettled(layout: () => string, now = false) {
  let ripe = 0, wake = 0, last = 0, timer: ReturnType<typeof setTimeout> | undefined
  /** Any press made after the last turn was made late enough, and no older one can still come. */
  const ready = () => last >= ripe && last > wake
  function start() {
    last = performance.now()
    ripe = Infinity
    clearTimeout(timer)
    timer = setTimeout(turn, beat)
  }
  function turn() {
    const time = performance.now(), frozen = time - last > freeze, done = ready()
    // Presses made too early can wait behind this freeze. Later freezes hold nothing up, or a slow page would never be done.
    if (frozen && last < ripe) wake = time + late
    last = time
    // A press can also come right after the freeze that held it up on its way.
    timer = done || !frozen && ready() ? undefined : setTimeout(turn, beat)
  }
  onMove(layout, now, start, () => { ripe = performance.now() + settling })
  onScopeDispose(() => clearTimeout(timer))
  // On a slow page the press can come before a turn that is overdue. It decides as that turn would.
  return () => timer === undefined || ready() && performance.now() - last > beat
}

/** Tells the player that a press came too early for a button that starts a level, and to press again. */
export const blink = (button: Element | null | undefined) => button?.animate({ opacity: [.4, 1] }, 300)
