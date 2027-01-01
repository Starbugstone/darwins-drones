import { ref, shallowRef, watch, type Ref } from 'vue'
import type { Look, WorkshopContext } from '../guest'
import { grantFor, rewards, shownLook, type Access } from './entitlements'
import { reactionTo, type Outfit, type Reaction } from './performance'

/** What Pip shows on the turntable. A reward on trial lives here alone. The
 * editor never hears of it, so a save, an undo or a reload can't keep it. */
export function useWardrobe(access: Readonly<Ref<Access>>) {
  const outfit = shallowRef<Outfit>()
  const trying = ref<string>()
  let worn: Look | undefined

  function dress(reaction?: Reaction) {
    if (worn) outfit.value = { ...worn, ...(trying.value && { accessory: trying.value }), reaction }
  }
  function tryOn(value?: string) {
    if (trying.value === value) return
    trying.value = value
    dress(value ? 'wish' : undefined)
  }
  /** Her bot just put on the saved look. */
  function celebrate() {
    trying.value = undefined
    dress('cheer')
  }

  const hooks = {
    get earned() {
      return rewards.filter(reward => reward.slot === 'accessory' && grantFor(access.value, reward)).map(({ value }) => value)
    },
    shownLook: look => shownLook(look, access.value),
    onLook(look, change) {
      const before = worn
      worn = look
      // A new language or text size redraws her as she is.
      if (!before || (change === 'open' && before.chassis === look.chassis)) return dress()
      trying.value = undefined
      dress(change === 'save' ? 'twirl' : reactionTo(before, look))
    },
  } satisfies Omit<WorkshopContext, 'lang' | 'large' | 'reduced' | 'store'>

  watch(access, () => tryOn(), { deep: true, flush: 'sync' })
  return { outfit, trying: trying as Readonly<Ref<string | undefined>>, tryOn, celebrate, hooks }
}
