import { onMounted, onScopeDispose, ref, watch, type Ref } from 'vue'

export function useMedia(query: string) {
  const list = matchMedia(query)
  const matches = ref(list.matches)
  const update = () => { matches.value = list.matches }
  list.addEventListener('change', update)
  onScopeDispose(() => list.removeEventListener('change', update))
  return matches
}

/** Phones, upright tablets and short windows. One calm screen, with the details in sheets.
 * Anything larger has room for a panel beside the cave. The styles use the same sizes. */
export const useCompact = () => useMedia('(max-width: 60rem), (max-height: 33rem)')

/** Whether the page goes on below the window, or under the buttons that stay at its bottom. */
export function useMoreBelow() {
  const more = ref(false)
  const update = () => {
    const { scrollHeight, scrollTop, clientHeight } = document.documentElement
    more.value = scrollHeight - scrollTop - clientHeight > 2
  }
  let observer: ResizeObserver | undefined
  onMounted(() => {
    observer = new ResizeObserver(update)
    observer.observe(document.body)
    addEventListener('scroll', update, { passive: true })
    addEventListener('resize', update)
  })
  onScopeDispose(() => {
    observer?.disconnect()
    removeEventListener('scroll', update)
    removeEventListener('resize', update)
  })
  return more
}

/** Whether a scrolling box has more below than it shows. */
export function useMoreInside(box: Ref<HTMLElement | undefined>) {
  const more = ref(false)
  watch(box, (element, _, cleanup) => {
    more.value = false
    if (!element || typeof ResizeObserver === 'undefined') return
    const update = () => { more.value = element.scrollHeight - element.scrollTop - element.clientHeight > 2 }
    const observer = new ResizeObserver(update)
    for (const part of [element, ...element.children]) observer.observe(part)
    element.addEventListener('scroll', update, { passive: true })
    cleanup(() => {
      observer.disconnect()
      element.removeEventListener('scroll', update)
    })
  }, { flush: 'post' })
  return more
}

/** Tells the styles how tall the bar at the bottom of the page is, so that the keyboard focus never stops behind it. */
export function useBarHeight(bar: Ref<HTMLElement | undefined>) {
  watch(bar, (element, _, cleanup) => {
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => document.documentElement.style.setProperty('--bar', element.offsetHeight + 'px'))
    observer.observe(element)
    cleanup(() => observer.disconnect())
  }, { flush: 'post' })
}
