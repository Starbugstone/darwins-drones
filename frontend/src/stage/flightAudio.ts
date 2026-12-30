import { onScopeDispose, watch } from 'vue'
import type { useFlightSound } from '../sound'
import type { LeadFrame } from './flightTimeline'

type Player = Pick<ReturnType<typeof useFlightSound>, 'flight' | 'play' | 'stop'>

interface Playback {
  track: object
  frame: LeadFrame
  follow: boolean
  speed: number
  comparison?: boolean
}

/** Use the last rendered time as the exclusive cue boundary. There is no
 * queue to drain on resume, no sound on seeks and no separate audio timer. */
export function watchFlightAudio(sound: Player, playback: () => Playback | undefined) {
  watch(playback, (current, previous) => {
    if (!current) return sound.stop()
    const { track, frame, follow, speed, comparison } = current
    const continuing = previous && previous.track === track && previous.frame.timeMs <= frame.timeMs
    if (previous && !continuing) sound.stop()
    sound.flight(!frame.ended, speed, follow ? frame.thrust : -1)
    const event = frame.event
    if (!continuing || !event) return
    // At a checkpoint or ending the impact can be the last thing we
    // painted even though both timestamps have already been crossed.
    const afterGasp = (!frame.ended || frame.endingBeat) && previous.frame.event?.kind === 'impact' &&
      previous.frame.event.t === event.impact?.t
    if (previous.frame.timeMs < event.t || afterGasp) sound.play(event.kind, event.sign, !!comparison)
  }, { immediate: true })
  onScopeDispose(() => sound.stop())
}
