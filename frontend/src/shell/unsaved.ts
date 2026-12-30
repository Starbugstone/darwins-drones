import type { useSession } from '../session'

export type Saves = Pick<ReturnType<typeof useSession>, 'memory' | 'checkpointMissed'>
export type Slot = NonNullable<Saves['memory']['guest']>['status'] | undefined

/** Why this tab holds progress that the browser hasn't stored, or undefined when nothing is at risk. */
export function unsavedReason({ memory: { unsaved, issue, guest }, checkpointMissed }: Saves) {
  if (guest?.memoryOnly) return guest.tabOnly ? 'tabOnly' : guest.unverified ? 'unverified' : 'memoryOnly'
  if (unsaved?.length) return issue === 'quota' || issue === 'conflict' ? issue : 'tab'
  return checkpointMissed ? 'missed' : undefined
}

/**
 * Whether the last check of the saves succeeded and the latest generation reached them.
 * Pass the guest view's status. It holds during a retry, so a claim can't come back for a moment.
 */
export function verified({ checkpointMissed }: Saves, slot: Slot) {
  return slot !== 'checking' && slot !== 'blocked' && !checkpointMissed
}

/** Whether a page can say that saves stay in this browser: they were read and nothing is at risk. */
export function savesStay(session: Saves, slot: Slot) {
  return verified(session, slot) && !['tab', 'failed'].includes(session.memory.status) && !unsavedReason(session)
}
