import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

export interface Lifted { ref: string; from?: number }
interface Rules {
  /** What lies under the finger, if it can be lifted. */
  at: (element: Element) => (Lifted & { item: HTMLElement }) | undefined
  /** The hand scrolls up and down here, so a card comes off sideways. Otherwise it's the other way round. */
  wide: () => boolean
  still: () => boolean
  lifted: (x: number, y: number) => void
  moved: (x: number, y: number) => void
  over: (slot?: number) => void
  dropped: (what: Lifted, slot?: number) => void
}
/** How close to a slot is close enough. */
const reach = 34
/** Holding still for this long lifts a card in any direction. */
const patience = 280

/** Drag and drop for a mouse and a finger. Along the hand a finger scrolls, and towards Pip it lifts the card. */
export function useDrag(root: Ref<HTMLElement | undefined>, rules: Rules) {
  const dragging = ref<Lifted & { over?: number }>()
  let held: (Lifted & { item: HTMLElement; x: number; y: number; lastX: number; pointer: number; finger: boolean; timer?: ReturnType<typeof setTimeout>; ghost?: HTMLElement }) | undefined
  /** A drop can end in a click on what lies under it. */
  let quiet = -Infinity

  const buzz = (ms: number) => { if (held?.finger) navigator.vibrate?.(ms) }
  function press(event: PointerEvent) {
    if (!event.isPrimary || event.button || held) return
    // A fresh press ends the previous drop, even on a very quick tap.
    quiet = -Infinity
    const what = rules.at(event.target as Element)
    if (!what) return
    const { clientX: x, clientY: y } = event, finger = event.pointerType === 'touch'
    const mine = held = { ...what, x, y, lastX: x, pointer: event.pointerId, finger }
    if (finger) held.timer = setTimeout(() => { if (held === mine && !dragging.value) lift(x, y) }, patience)
  }
  function lift(x: number, y: number) {
    const d = held!, box = d.item.getBoundingClientRect()
    clearTimeout(d.timer)
    const ghost = d.ghost = d.item.cloneNode(true) as HTMLElement
    for (const name of ['data-card', 'data-slot', 'data-testid']) ghost.removeAttribute(name)
    ghost.classList.add('ghost')
    ghost.inert = true
    ghost.setAttribute('aria-hidden', 'true')
    Object.assign(ghost.style, { width: box.width + 'px', height: box.height + 'px', left: box.x + 'px', top: box.y + 'px' })
    root.value!.append(ghost)
    dragging.value = { ref: d.ref, from: d.from }
    buzz(12)
    rules.lifted(x, y)
    pull(x, y)
  }
  function pull(x: number, y: number) {
    const d = held!, lean = rules.still() ? 0 : Math.max(-7, Math.min(7, (x - d.lastX) * .8 - 3))
    d.lastX = x
    d.ghost!.style.transform = `translate(${x - d.x}px, ${y - d.y}px) rotate(${lean}deg) scale(1.05)`
    let slot: number | undefined, near = reach
    for (const item of root.value!.querySelectorAll<HTMLElement>('[data-slot]')) {
      const { left, right, top, bottom } = item.getBoundingClientRect()
      const far = Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom))
      if (far < near) [near, slot] = [far, Number(item.dataset.slot)]
    }
    rules.moved(x, y)
    if (slot === dragging.value!.over) return
    dragging.value = { ...dragging.value!, over: slot }
    if (slot !== undefined && slot !== d.from) buzz(8)
    rules.over(slot)
  }
  function move(event: PointerEvent) {
    const d = held
    if (!d || event.pointerId !== d.pointer) return
    if (dragging.value) return pull(event.clientX, event.clientY)
    const dx = event.clientX - d.x, dy = event.clientY - d.y, far = Math.hypot(dx, dy)
    if (!d.finger ? far > 5 : d.from !== undefined ? far > 8 : rules.wide() ? -dx > 9 && -dx > Math.abs(dy) : -dy > 9 && -dy > Math.abs(dx) * .8) lift(event.clientX, event.clientY)
    else if (far > 12) clearTimeout(d.timer)
  }
  function end(lost: boolean) {
    const d = held, state = dragging.value
    held = dragging.value = undefined
    if (!d) return
    clearTimeout(d.timer)
    if (!state) return
    quiet = performance.now()
    settle(d.ghost!, !lost && state.over !== undefined ? root.value?.querySelector<HTMLElement>(`[data-slot="${state.over}"]`) : d.item)
    if (!lost) rules.dropped({ ref: d.ref, from: d.from }, state.over)
  }
  /** The card glides to its new place, or back to the one that it came from. */
  function settle(ghost: HTMLElement, to?: HTMLElement | null) {
    const from = ghost.getBoundingClientRect(), goal = to?.isConnected ? to.getBoundingClientRect() : undefined
    if (!goal || rules.still() || !ghost.animate) return ghost.remove()
    const glide = ghost.animate([{}, { translate: `${goal.x - from.x}px ${goal.y - from.y}px`, opacity: .4 }], { duration: 170, easing: 'ease-in', fill: 'forwards' })
    glide.finished.then(() => ghost.remove(), () => ghost.remove())
  }
  const up = (event: PointerEvent) => { if (event.pointerId === held?.pointer) end(event.type === 'pointercancel') }
  /** Takes the card back. False if there is none in the air. */
  function stop() {
    const flying = !!dragging.value
    end(true)
    return flying
  }
  /** Once a card is in the air, the finger no longer scrolls. */
  const hold = (event: TouchEvent) => { if (dragging.value && event.cancelable) event.preventDefault() }

  // The page is found only after this has been set up, so wait for it. Without this the browser scrolls a held card away.
  watch(root, (now, before) => {
    before?.removeEventListener('touchmove', hold)
    now?.addEventListener('touchmove', hold, { passive: false })
  }, { immediate: true, flush: 'sync' })
  onMounted(() => {
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
  })
  onBeforeUnmount(() => {
    held?.ghost?.remove()
    stop()
    root.value?.removeEventListener('touchmove', hold)
    removeEventListener('pointermove', move)
    removeEventListener('pointerup', up)
    removeEventListener('pointercancel', up)
  })
  return { dragging, press, stop, justDropped: () => performance.now() - quiet < 60 }
}
