import { computed, ref, watch, type Ref } from 'vue'
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router'

export const panels = ['plan', 'results', 'bot'] as const
export type Panel = typeof panels[number]
/** Only small screens have these two. A larger one shows what they hold in its top bar and under the cave. */
const sheets = [...panels, 'flight', 'menu'] as const
export type SheetName = typeof sheets[number]

// Leaving Training keeps the page alive but drops its query. Remember the
// panel so the navigation link and Back restore the same view.
const remembered = ref<Panel>()
export const trainingLink = computed(() => ({
  name: 'training', query: remembered.value ? { panel: remembered.value } : {},
}))

/** The sheet or panel in the address. A link or a reload opens the same one, and the phone's Back closes it. */
export function usePanel(compact: Ref<boolean>) {
  const route = useRoute()
  const router = useRouter()
  const asked = computed(() => sheets.find(name => name === route.query.panel))
  watch(() => [route.name, asked.value, compact.value] as const, ([name, panel, small]) => {
    // On a small screen the way back leads to the cave, never into a sheet over it.
    if (small) remembered.value = undefined
    else if (name === 'training') remembered.value = panels.find(item => item === panel)
  }, { immediate: true })

  const at = (panel?: SheetName): RouteLocationRaw => {
    const { panel: _, ...query } = route.query
    // The credits' own address would open them again.
    return { name: route.name ?? undefined, query: panel ? { ...query, panel } : query }
  }
  /** Shows a panel on this page. The first sheet gets its own step in the history. Another one takes its place. */
  function show(panel: SheetName) {
    return compact.value && !asked.value ? router.push(at(panel)) : router.replace(at(panel))
  }
  /** Goes back over the step that opened the sheet, so Back never opens it again. */
  async function hide() {
    if (compact.value && asked.value && router.options.history.state.back === router.resolve(at()).fullPath) {
      await new Promise<void>(resolve => {
        const stop = router.afterEach(() => { stop(); resolve() })
        router.back()
      })
    } else await router.replace(at())
  }
  return {
    /** What Training shows beside or over its cave, also while another page is open. */
    panel: computed(() => compact.value ? route.name === 'training' ? asked.value : undefined : remembered.value),
    menu: computed(() => compact.value && asked.value === 'menu'),
    open: computed(() => compact.value && !!asked.value),
    show, hide,
  }
}
