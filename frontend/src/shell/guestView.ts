import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useSession } from '../session'

// Choosing, retrying and starting all recheck the slot for a moment. The page
// keeps its last answer meanwhile, so nothing closes or loses focus.
export const useGuestView = defineStore('guest-view', () => {
  const session = useSession()
  const status = ref(session.guestSlot?.status)
  watch(() => session.guestSlot?.status, next => { if (next !== 'checking') status.value = next }, { flush: 'sync' })
  return { status }
})
