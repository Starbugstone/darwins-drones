import { defineStore } from 'pinia'
import { ref, shallowRef, watch } from 'vue'
import { useSession } from '../session'
import { client, type Request, type Session } from './api'
import { openSlot, type Garage, type Slot } from './garage'

export const useAccount = defineStore('account', () => {
  const game = useSession()
  const session = shallowRef<Session>()
  const garage = shallowRef<Garage>()
  const busy = ref(false)
  const deleted = ref(false)

  async function resume(cancelled?: () => boolean) {
    await refresh(cancelled)
    if (cancelled?.() || !session.value?.user || !garage.value || !game.canSwitch) return false
    const latest = [...garage.value.bots].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
    return train(latest?.slot ?? 1, latest, cancelled)
  }

  function setSession(next: Session) {
    if (session.value?.user?.id !== next.user?.id) garage.value = undefined
    session.value = next
  }

  function request(): Request {
    return client(session.value?.csrfToken)
  }

  async function refresh(cancelled?: () => boolean) {
    if (!session.value) {
      const current = await client()<Session>('session')
      if (cancelled?.()) return
      setSession(current)
    }
    if (session.value?.user) {
      const current = await request()<Garage>('garage')
      if (!cancelled?.()) garage.value = current
    }
  }

  async function train(slot: number, current?: Slot, cancelled?: () => boolean) {
    const owner = session.value?.user?.id
    if (!owner || !game.canSwitch) return false
    // A password change rotates the token. Only this same player can use the refreshed one.
    const send: Request = (...args) => {
      if (cancelled?.() || session.value?.user?.id !== owner) throw new Error('Session changed')
      return request()(...args)
    }
    const store = await openSlot(send, slot, current, view => { garage.value = view })
    if (cancelled?.()) return false
    // Save the first complete checkpoint, then at most five minutes apart during a long run.
    // Pause, stop and the end of training all flush the most recent complete generation.
    let last = -Infinity
    store.waitForSync = async () => {
      // A sequence of outfit picks needs only one upload of the training checkpoint.
      if (game.editingOutfit) await new Promise<void>(resolve => {
        const stop = watch(() => game.editingOutfit, editing => {
          if (!editing) { stop(); resolve() }
        }, { flush: 'sync' })
      })
      const remaining = last + 300_000 - performance.now()
      if (remaining > 0 && game.phase === 'running') {
        await new Promise<void>(resolve => {
          const finish = () => { clearTimeout(timer); stop(); resolve() }
          const timer = setTimeout(finish, remaining)
          const stop = watch(() => game.phase, finish, { flush: 'sync' })
        })
      }
      last = performance.now()
    }
    return game.switchLibrary({ slot, store })
  }

  return { session, garage, busy, deleted, resume, setSession, request, refresh, train }
})
