import { onMounted, onScopeDispose, ref } from 'vue'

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
    more.value = scrollHeight - scrollTop - clientHeight > 8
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
