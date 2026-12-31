import { computed, ref, watch, type Ref } from 'vue'
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import { useSettled } from './settled'

export const panels = ['plan', 'results', 'bot'] as const
export type Panel = typeof panels[number]
/** Only small screens have these three. A larger one shows what they hold in its top bar, in the plan and under the cave. */
const sheets = [...panels, 'choose', 'flight', 'menu'] as const
export type SheetName = typeof sheets[number]

// Leaving Training keeps the page alive but drops its query. Remember the
// panel so the navigation link and Back restore the same view.
const remembered = ref<Panel>()
export const trainingLink = computed(() => ({
  name: 'training', query: remembered.value ? { panel: remembered.value } : {},
}))

// The browser goes back a moment after it's asked to. A second tap or Escape in that moment must not go
// back again: that would leave the game and stop the training. The top bar and Training both close sheets.
let closing: Promise<void> | undefined
/** Whether the browser goes back because the game asked it to, and not the player. */
export const goingBack = () => !!closing

/** The sheet or panel in the address. A link or a reload opens the same one, and the phone's Back closes it. */
export function usePanel(compact: Ref<boolean>) {
  const route = useRoute()
  const router = useRouter()
  const asked = computed(() => sheets.find(name => name === route.query.panel))
  watch(() => [route.name, asked.value, compact.value] as const, ([name, panel, small]) => {
    // On a small screen the way back leads to the cave, never into a sheet over it.
    if (small) remembered.value = undefined
    // A large screen has the plan itself in the place of the simple choice.
    else if (name === 'training') remembered.value = panel === 'choose' ? 'plan' : panels.find(item => item === panel)
  }, { immediate: true })

  const at = (panel?: SheetName): RouteLocationRaw => {
    const { panel: _, ...query } = route.query
    // The credits' own address would open them again.
    return { name: route.name ?? undefined, query: panel ? { ...query, panel } : query }
  }
  const before = (panel?: SheetName) => router.options.history.state.back === router.resolve(at(panel)).fullPath
  /** The simple choice lies under this sheet, so closing it leads back there. */
  const overChoice = computed(() => compact.value && !!asked.value && asked.value !== 'choose' && !!route.fullPath && before('choose'))
  /** Shows a panel on this page. The first sheet gets its own step in the history, and so does one that the
   * simple choice opens. Any other one takes the place of the sheet before it. */
  async function show(panel: SheetName) {
    // The step back would take the new sheet along.
    await closing
    const step = !asked.value || (asked.value === 'choose' && panel !== 'choose')
    return compact.value && step ? router.push(at(panel)) : router.replace(at(panel))
  }
  /** Goes back over the step that opened the sheet, so Back never opens it again. */
  function hide() {
    return closing ??= leave().finally(() => { closing = undefined })
  }
  async function leave() {
    const under = overChoice.value ? 'choose' : undefined, home = router.resolve(at(under)).fullPath
    if (compact.value && asked.value && router.options.history.state.back === home) {
      const went = await new Promise<boolean>(resolve => {
        const end = (value: boolean) => { clearTimeout(timer); stop(); resolve(value) }
        const timer = setTimeout(end, 1000, false)
        // A link pressed at the same moment can fail first. The step back is still to come then.
        const stop = router.afterEach((to, _, failure) => { if (!failure || to.fullPath === home) end(true) })
        router.back()
      })
      // The browser dropped the step. Taking the sheet out of its own step is safe, even if the way back still comes.
      if (went || asked.value === under) return
    }
    await router.replace(at(under))
  }
  /** What Training shows beside or over its cave, also while another page is open. */
  const panel = computed(() => compact.value ? route.name === 'training' ? asked.value : undefined : remembered.value)
  /** Leads back to the cave. The full plan can lie over the simple choice, and a step back can already be on its way. */
  async function clear() {
    for (let i = 0; i < 2 && compact.value && asked.value; i++) await hide()
  }
  /** News on Training's calm screen goes before any sheet over it. A panel beside the cave hides nothing. */
  function clearFor(news: () => boolean) {
    watch(news, now => { if (now && panel.value) void clear() })
  }
  const menu = computed(() => compact.value && asked.value === 'menu'), settled = useSettled(() => 'menu ' + menu.value)
  /** Its button stays in reach beside the sheet. The second tap of a double tap would close it again. */
  async function toggleMenu() {
    if (!menu.value) await show('menu')
    else if (settled()) await hide()
  }
  return { panel, clear, clearFor, menu, open: computed(() => compact.value && !!asked.value), overChoice, show, hide, toggleMenu }
}
