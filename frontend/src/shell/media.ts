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

/** Whether what stands above and below the choices of a sheet leaves them less than a row or two. This happens on tiny
 * screens, with large text or when there's a lot to warn about. Then the sheet has to scroll as a whole.
 * A line with `data-pinned` stays at the top of the choices and takes its height from them. */
export function useCramped(body: Ref<HTMLElement | undefined>) {
  const cramped = ref(false)
  watch(body, (element, _, cleanup) => {
    cramped.value = false
    let pinned = 0
    const sheet = element?.parentElement
    if (!element || !sheet || typeof ResizeObserver === 'undefined') return
    const update = () => {
      // An answer can take a pinned line away. Its height still counts, or the sheet would change under the finger.
      pinned = Math.max(pinned, ...[...element.querySelectorAll<HTMLElement>('[data-pinned]')].map(line => line.offsetHeight))
      // Neither changes with the answer. A screen held sideways gives the sheet a fixed height, and no other limit.
      const tallest = parseFloat(getComputedStyle(sheet).maxHeight) || sheet.clientHeight
      const others = [...sheet.children].reduce((sum, part) => part === element ? sum : sum + (part as HTMLElement).offsetHeight, 0)
      const least = pinned + 7 * parseFloat(getComputedStyle(document.documentElement).fontSize)
      cramped.value = tallest - others < Math.min(least, element.scrollHeight)
    }
    const observer = new ResizeObserver(update)
    for (const part of [sheet, ...sheet.children, ...element.children]) observer.observe(part)
    addEventListener('resize', update)
    cleanup(() => {
      observer.disconnect()
      removeEventListener('resize', update)
    })
  }, { flush: 'post' })
  return cramped
}

/** Whether a scrolling box has more below than it shows. */
export function useMoreInside(box: Ref<HTMLElement | undefined>) {
  const more = ref(false)
  watch(box, (element, _, cleanup) => {
    more.value = false
    if (!element || typeof ResizeObserver === 'undefined') return
    const update = () => { more.value = element.scrollHeight - element.scrollTop - element.clientHeight > 8 }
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
