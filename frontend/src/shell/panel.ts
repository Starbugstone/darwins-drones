import { computed, ref, watch, type Ref } from 'vue'
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import { useSettled } from './settled'

export const panels = ['plan', 'results', 'bot'] as const
export type Panel = typeof panels[number]
/** These cover the whole page, on every screen. */
const pages = ['cards', 'changed'] as const
export type Page = typeof pages[number]
/** Only small screens have the last three. A larger one shows what they hold in its top bar, in the plan and under the cave.
 * 'about' explains one card, over the page that asked. */
const sheets = [...panels, ...pages, 'about', 'choose', 'flight', 'menu'] as const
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
  const isPage = (name?: SheetName): name is Page => pages.some(page => page === name)
  /** Whether this one has a step of its own in the history, on every screen. */
  const steps = (name?: SheetName) => isPage(name) || name === 'about'
  watch(() => [route.name, asked.value, compact.value] as const, ([name, panel, small]) => {
    // On a small screen the way back leads to the cave, never into a sheet over it.
    if (small) remembered.value = undefined
    // A large screen has the plan itself in the place of the simple choice. A page over it leaves the panel as it is.
    else if (name === 'training' && !steps(panel)) remembered.value = panel === 'choose' ? 'plan' : panels.find(item => item === panel)
  }, { immediate: true })

  const at = (panel?: SheetName, card?: string): RouteLocationRaw => {
    const { panel: _, card: _card, ...query } = route.query
    // The credits' own address would open them again.
    return { name: route.name ?? undefined, query: panel ? { ...query, panel, ...card && { card } } : query }
  }
  const before = (panel?: SheetName) => router.options.history.state.back === router.resolve(at(panel)).fullPath
  /** What lies under this one, so closing it leads back there. */
  const over = computed(() => !!route.fullPath && !!asked.value && (compact.value || steps(asked.value))
    ? sheets.find(name => name !== asked.value && before(name)) : undefined)
  /** Shows a panel on this page. The first sheet gets its own step in the history, and so does one that the
   * simple choice or a page opens. Any other one takes the place of the sheet before it. */
  async function show(panel: SheetName, card?: string) {
    // The step back would take the new sheet along.
    await closing
    const step = !asked.value || steps(panel) || steps(asked.value) || asked.value === 'choose'
    return asked.value !== panel && step && (compact.value || steps(panel)) ? router.push(at(panel, card)) : router.replace(at(panel, card))
  }
  /** Goes back over the step that opened the sheet, so Back never opens it again. */
  function hide() {
    return closing ??= leave().finally(() => { closing = undefined })
  }
  async function leave() {
    const under = over.value ?? (!compact.value && steps(asked.value) ? remembered.value : undefined), home = router.resolve(at(under)).fullPath
    if ((compact.value || steps(asked.value)) && asked.value && router.options.history.state.back === home) {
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
  /** The page over everything else. The explanation of a card keeps the one that it belongs to. */
  const page = computed(() => route.name !== 'training' ? undefined
    : isPage(asked.value) ? asked.value : asked.value === 'about' ? over.value === 'changed' ? 'changed' : 'cards' : undefined)
  /** The card that the player asks about. */
  const about = computed(() => page.value && asked.value === 'about' ? String(route.query.card) : undefined)
  /** Leads back to the cave. Sheets and pages can lie over each other, and a step back can already be on its way. */
  async function clear() {
    for (let i = 0; i < 8 && asked.value && (compact.value || steps(asked.value)); i++) await hide()
  }
  /** News on Training's calm screen goes before any sheet over it. A panel beside the cave hides nothing. */
  function clearFor(news: () => boolean) {
    watch(news, now => { if (now && (panel.value || page.value)) void clear() })
  }
  const menu = computed(() => compact.value && asked.value === 'menu'), settled = useSettled(() => 'menu ' + menu.value)
  /** Its button stays in reach beside the sheet. The second tap of a double tap would close it again. */
  async function toggleMenu() {
    if (!menu.value) await show('menu')
    else if (settled()) await hide()
  }
  return { panel, page, about, clear, clearFor, menu, open: computed(() => !!asked.value && compact.value || !!page.value), over, show, hide, toggleMenu }
}
