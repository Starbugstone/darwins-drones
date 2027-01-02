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

  async function resume() {
    await refresh()
    if (!session.value?.user || !garage.value || !game.canSwitch) return false
    const latest = [...garage.value.bots].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
    return train(latest?.slot ?? 1, latest)
  }

  function setSession(next: Session) {
    if (session.value?.user?.id !== next.user?.id) garage.value = undefined
    session.value = next
  }

  function request(): Request {
    return client(session.value?.csrfToken)
  }

  async function refresh() {
    if (!session.value) setSession(await client()<Session>('session'))
    if (session.value?.user) garage.value = await request()<Garage>('garage')
  }

  async function train(slot: number, current?: Slot) {
    const owner = session.value?.user?.id
    if (!owner || !game.canSwitch) return false
    // A password change rotates the token. Only this same player can use the refreshed one.
    const send: Request = (...args) => {
      if (session.value?.user?.id !== owner) throw new Error('Session changed')
      return request()(...args)
    }
    const store = await openSlot(send, slot, current, view => { garage.value = view })
    // Save the first complete checkpoint, then at most five minutes apart during a long run.
    // Pause, stop and the end of training all flush the most recent complete generation.
    let last = -Infinity
    store.waitForSync = async () => {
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

  return { session, garage, busy, resume, setSession, request, refresh, train }
})
