import { watch, type Ref } from 'vue'

const moves = ['wheel', 'touchstart', 'touchend', 'touchcancel']

/** Tells the styles how tall the bar over the bottom of the page is. The browser then brings a control above it when the
 * keyboard focus arrives, but only then. When the bar, the page or the window changes later, this brings it back up.
 * It leaves a control that the player has scrolled away where it is, and does nothing while no focus shows. */
export function useBottomBar(bar: Ref<HTMLElement | undefined>) {
  watch(bar, (element, _, cleanup) => {
    if (!element || typeof ResizeObserver === 'undefined') return
    const page = document.documentElement
    let told = 0, kept = false, moving = -Infinity, layout: number[] = [], last: Element | null = null
    // What the browser went by when it brought the control into view. The bar may be taller by then than the styles know.
    // A phone's address bar changes innerHeight while the player scrolls, but not clientHeight.
    const measure = (control: Element) => [control.getBoundingClientRect().bottom + scrollY, told, page.clientHeight]
    const arrive = () => {
      // Back from another tab or window, the browser reports the same control again and leaves the page where it was.
      if (document.activeElement === last) return
      last = document.activeElement
      kept = true
      layout = measure(last!)
    }
    // When only the window loses the focus, the control stays the active one.
    const leave = () => { if (document.activeElement !== last) last = null }
    // A finger moves the page until it leaves, and the page can roll on after that.
    const move = (event: Event) => { moving = (event as TouchEvent).touches?.length ? Infinity : performance.now() }
    const check = () => {
      // Training stays alive behind the other pages, and its bar leaves the document. Nothing can be behind it then.
      if (!element.offsetHeight) return
      // A control that is turned off loses the focus, and some browsers don't report that.
      leave()
      if (told !== element.offsetHeight) page.style.setProperty('--bar', (told = element.offsetHeight) + 'px')
      const control = document.activeElement
      // The bar can't cover its own buttons, which have no margin.
      if (!control?.matches(':focus-visible') || getComputedStyle(control).scrollMarginBottom === '0px') return
      const now = measure(control), { top, bottom } = control.getBoundingClientRect()
      const seen = top >= 0 && bottom <= element.getBoundingClientRect().top + .5
      const same = now.every((value, i) => Math.abs(value - layout[i]!) <= 1)
      if (!same) layout = now
      // Only a scroll moved it, or the player is moving the page right now. Then the page stays where they put it.
      const byPlayer = performance.now() - moving < 200
      if (byPlayer) moving = Math.max(moving, performance.now())
      if (same || byPlayer) kept = seen
      else if (kept && !seen) control.scrollIntoView({ block: 'nearest' })
    }
    const observer = new ResizeObserver(check)
    observer.observe(element)
    observer.observe(document.body)
    document.addEventListener('focusin', arrive)
    document.addEventListener('focusout', leave)
    addEventListener('scroll', check, { passive: true })
    for (const way of moves) addEventListener(way, move, { passive: true })
    addEventListener('resize', check)
    cleanup(() => {
      observer.disconnect()
      document.removeEventListener('focusin', arrive)
      document.removeEventListener('focusout', leave)
      removeEventListener('scroll', check)
      for (const way of moves) removeEventListener(way, move)
      removeEventListener('resize', check)
    })
  }, { flush: 'post' })
}
