import { onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue'
import { useSession } from '../session'
import { useGuestView } from '../shell/guestView'
import { makeLesson, type Lesson } from './lesson'
import { sample } from './sample'

/** Why the page shows Sample Pip. */
export type Reason = 'new' | 'choose' | 'unread' | 'rooms'
export type LessonState = { status: 'loading' } | { status: 'own', lesson: Lesson } | { status: 'sample', lesson: Lesson, reason: Reason }

/** The player's own bot, or Sample Pip. The examples stay the same during a visit, even while training goes on. */
export function useLesson() {
  const session = useSession()
  const guest = useGuestView()
  const state = shallowRef<LessonState>({ status: 'loading' })
  const open = ref(true)
  /** The bot and save on the page. */
  let shown: { id: string, key: symbol, exam?: number } | undefined
  let pending: AbortController | undefined

  const showSample = (reason: Reason) => {
    shown = undefined
    state.value = { status: 'sample', lesson: sample, reason }
  }

  function read() {
    pending?.abort()
    pending = undefined
    const bot = session.memory.selected
    const key = session.brainCheckpoint
    if (guest.status === 'choose') return showSample('choose')
    if (session.memory.status === 'loading' || (!bot && guest.status === 'checking')) return void (state.value = { status: 'loading' })
    if (!bot) return showSample(guest.status === 'blocked' || session.memory.status === 'failed' ? 'unread' : 'new')
    if (!key) return showSample('unread')
    // An exam that the same champion wins changes her results but not her save.
    const exam = bot.history.at(-1)?.exam?.finishes
    if (state.value.status === 'own' && shown?.id === bot.id && shown.key === key && shown.exam === exam) return
    if (shown?.id !== bot.id) state.value = { status: 'loading' }
    const request = pending = new AbortController()
    const { history } = bot
    session.inspectChampion(request.signal, result => {
      if (pending !== request) return
      pending = undefined
      if (result.status !== 'ready' || !result.replay) return showSample('unread')
      // Her drawings show one screen after another. Shafts and U-turns don't fit in them yet.
      if ('level' in result.replay.current) return showSample('rooms')
      shown = { id: bot.id, key, exam }
      state.value = { status: 'own', lesson: makeLesson(result.champion, result.replay, history) }
    }, true)
  }

  /** A new player's first save, or a newer save of the same bot, waits for the next visit. */
  function keeps() {
    const { value } = state
    return value.status === 'own' ? shown?.id === session.memory.selected?.id : value.status === 'sample' && value.reason === 'new'
  }

  watch([open, () => session.memory.selected?.id, () => session.memory.status === 'loading', () => guest.status], (_, [before]) => {
    if (open.value && (!before || !keeps())) read()
  }, { immediate: true })
  onActivated(() => { open.value = true })
  onDeactivated(() => {
    open.value = false
    pending?.abort()
    pending = undefined
  })
  onBeforeUnmount(() => pending?.abort())
  return state
}
