import { onActivated, onDeactivated, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useSession } from '../session'
import type { BotMeta } from '../bot-store'
import type { Comparison } from '../types'
import type { Champion } from './champion'
import { snapshot } from './source'

export type { Champion } from './champion'
export type { Block } from './shape'

type Newer = Readonly<{ generation: number, total: number, state: 'waiting' | 'loading' | 'failed' }>
type Ready = Readonly<{
  status: 'ready'
  champion: Champion
  bot: Readonly<BotMeta>
  storage: 'browser' | 'saving' | 'tab' | 'replaced'
  comparison?: Comparison
  newer?: Newer
}>
export type InspectionState = Ready | { status: 'idle' | 'loading' | 'unavailable' | 'changed' | 'incompatible' | 'error' }

/** The final exam can pick another champion from the generation that was already saved. */
const examined = ({ history }: BotMeta) => history.at(-1)?.exam?.finishes !== undefined

export function useBrainInspection(open: () => boolean) {
  const session = useSession()
  const active = ref(false)
  const visible = ref(false)
  const state = shallowRef<InspectionState>({ status: 'idle' })
  const shown = () => active.value && open()
  // The account test build also changes libraries without changing the bot ID.
  const library = () => 'libraryKey' in session ? session.libraryKey : undefined
  let pending: AbortController | undefined
  let inspected: symbol | undefined
  let retired: symbol | undefined
  let attempted = false

  function stop() {
    pending?.abort()
    pending = undefined
  }
  function clear(status: 'idle' | 'unavailable' | 'incompatible' | 'changed') {
    stop()
    inspected = undefined
    attempted = false
    state.value = { status }
  }

  function storage() {
    const { status } = session.memory
    return status === 'saved' ? 'browser' : status === 'saving' ? 'saving' : 'tab'
  }

  function newer(ready: Ready, bot: BotMeta, progress: Newer['state']) {
    const { generation, total } = bot
    state.value = Object.freeze({
      ...ready, storage: 'replaced', newer: Object.freeze({ generation, total, state: progress }),
    })
  }

  function refresh() {
    if (!shown() || !visible.value) return
    const bot = session.memory.selected
    const key = session.brainCheckpoint
    const owner = library()
    if (!key || key === retired || !bot) return
    stop()
    attempted = true
    const request = new AbortController()
    pending = request
    const previous = state.value
    if (previous.status === 'ready' && previous.newer) newer(previous, bot, 'loading')
    else state.value = { status: 'loading' }
    session.inspectChampion(request.signal, result => {
      if (pending !== request || library() !== owner || session.brainCheckpoint !== key) return
      pending = undefined
      const selected = session.memory.selected
      if (!selected || selected.id !== bot.id) return clear('unavailable')
      if (result.status === 'ready') {
        const metadata = snapshot(selected)
        if (metadata) {
          inspected = key
          state.value = Object.freeze({ ...result, bot: metadata, storage: storage() })
          return
        }
        result = { status: 'error' }
      }
      if (previous.status === 'ready' && previous.newer) newer(previous, selected, 'failed')
      else state.value = result
    })
  }

  // A symbol identifies the actual bytes, independently of names, revision
  // numbers and write acknowledgements. A generation may finish while another
  // write is still pending, before its revision number changes.
  watch([
    shown, visible, library, () => shown() ? session.memory : undefined,
    () => shown() ? session.brainCheckpoint : undefined, () => shown() && session.incompatibleSave,
  ], ([show, inTab, owner, view, key, incompatible], [, , priorOwner, priorView, priorKey]) => {
    // The library key changes before the previous selection is cleared.
    // A tab becoming visible or a queued refresh must not reopen that copy.
    if (owner !== priorOwner) {
      retired = priorKey ?? session.brainCheckpoint
      return clear(show ? 'unavailable' : 'idle')
    }
    if (!show || !view) return clear('idle')
    if (incompatible || view.issue === 'incompatible') return clear('incompatible')
    const bot = view.selected
    if (!key || key === retired || !bot || view.status === 'loading' || view.status === 'failed') return clear('unavailable')
    if (bot.id !== priorView?.selected?.id) clear('unavailable')
    const changed = key !== priorKey
    if (changed || !inTab) stop()
    const current = state.value
    if (current.status === 'ready') {
      if (key === inspected) {
        const updated = bot === priorView?.selected ? current.bot : snapshot(bot)
        state.value = updated
          ? Object.freeze({ ...current, bot: updated, storage: storage() })
          : { status: 'error' }
      } else if (bot.total > current.bot.total || bot.total === current.bot.total && examined(bot) && !examined(current.bot)) {
        const progress = changed || !inTab ? 'waiting' : current.newer?.state ?? 'waiting'
        newer(current, bot, progress)
      } else clear('changed')
    } else if (!inTab) {
      if (current.status === 'loading') clear('idle')
    } else if (!attempted) refresh()
    else if (changed) state.value = { status: 'changed' }
  }, { flush: 'sync' })

  function visibility() { visible.value = !document.hidden }
  onMounted(() => {
    document.addEventListener('visibilitychange', visibility)
    visibility()
    active.value = true
  })
  onActivated(() => { active.value = true })
  onDeactivated(() => { active.value = false })
  onScopeDispose(() => {
    active.value = false
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', visibility)
    clear('idle')
  })

  return { state, refresh }
}
