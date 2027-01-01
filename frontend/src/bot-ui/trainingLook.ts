import { computed, type Ref } from 'vue'
import type { Look } from '../guest'
import type { useSession } from '../session'
import { noAccounts, putOn, shownLook, type Access } from '../workshop/entitlements'
import { sameAppearance } from './look'

export function useTrainingLook(session: ReturnType<typeof useSession>, saved: Ref<Look | null>, signedIn: Readonly<Ref<Access>>) {
  // A signed-in player's grants never follow them into the guest library.
  const access = computed(() => session.guestSlot ? noAccounts : signedIn.value)
  const look = computed(() => shownLook(session.look, access.value))
  const flightLook = computed(() => shownLook(session.flightLook, access.value))
  const next = computed(() => saved.value && putOn(saved.value, session.look, access.value))
  const matchesWorkshop = computed(() => !!next.value && sameAppearance(shownLook(next.value, access.value), look.value))

  function applyWorkshop() {
    if (!session.available || !session.memory.selected || !next.value || matchesWorkshop.value) return
    // Compare what the player sees, but store the actual choices.
    session.applyLook(next.value)
  }
  return { look, flightLook, matchesWorkshop, applyWorkshop }
}
