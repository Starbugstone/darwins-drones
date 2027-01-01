import { inject, provide, shallowRef, type InjectionKey, type Ref } from 'vue'
import type { Look } from '../guest'

/** A cosmetic the server recorded for one account. The API sends source and
 * reason as one string, `source:reason`. */
export type Grant = { item: string; source: 'milestone' | 'championship'; reason: string; grantedAt: string }

/** What the server says an account owns. Only `ready` can unlock anything. */
export type Entitlements =
  | { status: 'guest' }
  | { status: 'checking' | 'unavailable'; account: string }
  | { status: 'ready'; account: string; grants: readonly Grant[] }

/** Entitlements beside the user who is signed in right now. Both come from the
 * account code. A late answer for a previous user therefore unlocks nothing. */
export interface Access { account?: string; entitlements: Entitlements }

export type Slot = 'palette' | 'expression' | 'accessory' | 'scarf' | 'badge'
export interface Reward {
  item: string
  slot: Slot
  /** The value a look stores for this item. */
  value: string
  /** Missing until it is decided how this item is earned. */
  source?: Grant['source']
  /** The exact reason the server must record for this item. Without one, no
   * grant unlocks it, whatever the grant says. */
  reason?: string
}

// Everyone has these, with or without an account.
export const starters: Record<Slot, readonly [fallback: string, ...rest: string[]]> = {
  palette: ['sunrise', 'lagoon', 'orchid', 'mint'],
  expression: ['smile', 'wink', 'wow', 'grin'],
  accessory: ['none', 'beret', 'bow', 'crown', 'sprout', 'daisy'],
  scarf: ['raspberry', 'clover', 'violet', 'honey'],
  badge: ['star', 'heart', 'bolt', 'gem'],
}

const slots = Object.keys(starters) as Slot[]

// Nothing can earn these yet. The scarf waits for a flight milestone that the
// server verifies itself, so an older grant for it stays locked.
export const rewards: readonly Reward[] = [
  { item: 'accessory:scarf', slot: 'accessory', value: 'scarf' },
  { item: 'accessory:goggles', slot: 'accessory', value: 'goggles', source: 'championship' },
  { item: 'accessory:laurel', slot: 'accessory', value: 'laurel', source: 'championship' },
]

/** What `useAccess` returns in a build without accounts. */
export const noAccounts: Access = { entitlements: { status: 'guest' } }
const accessKey: InjectionKey<Readonly<Ref<Access>>> = Symbol('cosmetic access')

/** Called once by the account code, above every page. Without it everyone is a guest. */
export function provideAccess(access: Readonly<Ref<Access>>) { provide(accessKey, access) }
export function useAccess(): Readonly<Ref<Access>> { return inject(accessKey, () => shallowRef(noAccounts), true) }

/** The server's record of this item for the signed-in user, or undefined. */
export function grantFor({ account, entitlements }: Access, reward: Reward): Grant | undefined {
  if (!reward.source || !reward.reason) return
  if (!account || entitlements.status !== 'ready' || entitlements.account !== account) return
  return entitlements.grants.find(({ item, source, reason }) =>
    item === reward.item && source === reward.source && reason === reward.reason)
}

/** Saved looks can carry items this version or this player doesn't have. A
 * value in this form is kept as it is. It never counts as ownership. */
export function wellFormed(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(value)
}

export function allowed(access: Access, slot: Slot, value: string) {
  return starters[slot].includes(value)
    || rewards.some(reward => reward.slot === slot && reward.value === value && !!grantFor(access, reward))
}

/** The look to draw. Anything the player can't wear falls back to the starter
 * for that slot alone. Never write the result over the saved look. */
export function shownLook(look: Look, access: Access): Look {
  let shown = look
  for (const slot of slots) {
    const value = look[slot]
    if (value === undefined && (slot === 'scarf' || slot === 'badge')) continue
    if (!value || !allowed(access, slot, value)) shown = { ...shown, [slot]: starters[slot][0] }
  }
  return shown
}

/** The look a bot stores when it puts on a saved one. Where the saved look has
 * something the player can't wear now, the bot keeps what it had. A starter
 * that only stands in for a missing item is therefore never stored. */
export function putOn(saved: Look, current: Look, access: Access): Look {
  const next = { ...saved }
  if (current.chassis) next.chassis = current.chassis
  else delete next.chassis
  for (const slot of slots) {
    const value = saved[slot]
    if (value !== undefined && !allowed(access, slot, value)) {
      if (current[slot] === undefined) delete next[slot]
      else next[slot] = current[slot]!
    }
  }
  return next
}
