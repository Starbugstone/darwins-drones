import { computed, watch } from 'vue'
import { channels, createMixer, type Cue, type Sign } from './mixer'
import { useSpeaker } from './speaker'
import type { Chassis } from '../bot-ui/chassis'

/** What the player hears of the flight on screen. */
export function useFlightSound(body: () => Chassis = () => 'pip') {
  const speaker = useSpeaker()
  let mixer: ReturnType<typeof createMixer> | undefined
  let played: AudioContext | undefined
  let heard: Chassis | undefined

  // After an interruption the speaker opens a new context.
  function current() {
    const context = speaker.output()
    if (!context) return undefined
    if (context !== played || heard !== body()) {
      mixer?.stop(true)
      played = context
      heard = body()
      mixer = createMixer(context, speaker.levels, heard)
    }
    return mixer
  }

  function stop(immediate = false) { mixer?.stop(immediate) }
  speaker.join(stop)
  watch(speaker.levels, () => { for (const channel of channels) mixer?.adjust(channel) }, { flush: 'sync' })

  return {
    enabled: computed(() => speaker.status === 'on'),
    play(cue: Cue, sign: Sign, comparison = false) { current()?.play(cue, sign, comparison) },
    flight(active: boolean, speed: number, thrust: number) { current()?.flight(active, speed, thrust) },
    stop() { stop() },
  }
}
