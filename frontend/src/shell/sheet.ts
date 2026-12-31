import { nextTick, watch, type Ref } from 'vue'

// One sheet can lead to the next. Closing the last one returns to what opened the first.
let opener: HTMLElement | undefined
let count = 0

const inSheet = (element: Element | null) => !!element?.closest('.sheet')

/** Moves the focus into a sheet when it opens and back to its button when it closes.
 * `home` is that button's id, for a sheet that opened by its address or for a browser that doesn't focus buttons on tap. */
export function useSheet(open: () => boolean, title: Ref<HTMLElement | undefined>, home: () => string) {
  let back = ''
  watch(open, async (shown, before) => {
    if (shown) {
      count++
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
    const from = document.activeElement
    const lost = inSheet(from) || !from || from === document.body
    await nextTick()
    if (count) return
    const target = opener?.isConnected ? opener : document.getElementById(back)
    opener = undefined
    // Pressing something else closed it, or the page has already moved the focus on.
    if (lost && (document.activeElement === document.body || inSheet(document.activeElement))) target?.focus({ preventScroll: true })
  }, { immediate: true })
}
