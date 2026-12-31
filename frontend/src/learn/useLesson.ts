import { onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue'
import { useSession } from '../session'
import { useGuestView } from '../shell/guestView'
import { makeLesson, type Lesson } from './lesson'
import { sample } from './sample'

/** Why the page shows Sample Pip. */
export type Reason = 'new' | 'choose' | 'unread'
export type LessonState = { status: 'loading' } | { status: 'own', lesson: Lesson } | { status: 'sample', lesson: Lesson, reason: Reason }

/** The player's own bot, or Sample Pip. The examples stay the same during a visit, even while training goes on. */
export function useLesson() {
  const session = useSession()
  const guest = useGuestView()
  const state = shallowRef<LessonState>({ status: 'loading' })
  const open = ref(true)
  /** The bot and save on the page. */
  let shown: { id: string, key: symbol } | undefined
  let pending: AbortController | undefined

  const showSample = (reason: Reason) => {
    shown = undefined
    state.value = { status: 'sample', lesson: sample, reason }
  }

  function read(tries = 3) {
    pending?.abort()
    pending = undefined
    const bot = session.memory.selected
    const key = session.brainCheckpoint
    if (guest.status === 'choose') return showSample('choose')
    if (session.memory.status === 'loading' || (!bot && guest.status === 'checking')) return void (state.value = { status: 'loading' })
    if (!bot) return showSample(guest.status === 'blocked' || session.memory.status === 'failed' ? 'unread' : 'new')
    if (!key) return showSample('unread')
    if (shown?.id === bot.id && shown.key === key) return
    if (shown?.id !== bot.id) state.value = { status: 'loading' }
    const request = pending = new AbortController()
    const { history } = bot
    session.inspectChampion(request.signal, result => {
      if (pending !== request) return
      pending = undefined
      // Training can save the next generation while the worker reads this one.
      if (result.status === 'changed' && tries > 1) return read(tries - 1)
      if (result.status !== 'ready' || !result.replay) return showSample('unread')
      shown = { id: bot.id, key }
      state.value = { status: 'own', lesson: makeLesson(result.champion, result.replay, history) }
    }, true)
  }

  watch([open, () => session.memory.selected?.id, () => session.memory.status === 'loading', () => guest.status], () => {
    if (open.value) read()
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
