import { makeClip, type Clip, type Voice } from './clips'
import { takes } from './timbre'
import type { Chassis } from '../bot-ui/chassis'

export type Cue = 'progress' | 'checkpoint' | 'impact' | 'finish' | 'loss' | 'timeout'
export type Sign = -1 | 0 | 1
export const channels = ['voice', 'impacts', 'gates', 'engine', 'cave'] as const
export type Channel = typeof channels[number]
export type Levels = Record<Channel, number>

function reaction(cue: Cue, sign: Sign, comparison: boolean): Voice | undefined {
  if (cue === 'impact') return 'surprised'
  if (cue === 'timeout') return 'tired'
  if (cue === 'finish' && sign >= 0) return 'proud'
  if (sign < 0 || (cue === 'loss' && !sign)) return 'sad'
  // Compare celebrates the flight without awarding training points.
  if (sign > 0 || (comparison && (cue === 'progress' || cue === 'checkpoint'))) return 'happy'
}

interface Sound {
  source: AudioBufferSourceNode
  gain: GainNode
  since: number
  strength: number
  rate: number
}

export function createMixer(context: BaseAudioContext, levels: Levels, body: Chassis = 'pip') {
  const buffers = new Map<string, AudioBuffer>()
  const live: Partial<Record<Channel, Sound>> = {}
  const variants = new Map<Clip, ReturnType<typeof takes>>()
  let voiceStart = 0, priority = 0, nextBonk = 0, nextGate = 0

  function release(channel: Channel, immediate = false) {
    const sound = live[channel]
    if (!sound) return
    const now = context.currentTime
    if (immediate) sound.source.stop(now)
    else {
      sound.gain.gain.setTargetAtTime(0, now, .003)
      sound.source.stop(now + .018)
    }
    delete live[channel]
  }

  function adjust(channel: Channel) {
    const sound = live[channel]
    if (!sound) return
    if (!levels[channel]) return release(channel)
    // The cave and the engine swell up when a flight starts to play. Later
    // changes follow the throttle and the sliders at once.
    const now = context.currentTime, swelling = sound.source.loop && now - sound.since < .4
    sound.gain.gain.setTargetAtTime(levels[channel] / 100 * sound.strength, now, swelling ? .12 : .008)
  }

  function start(channel: Channel, clip: Clip) {
    release(channel)
    let variant = 0
    if (clip !== 'motor' && clip !== 'air') {
      if (!variants.has(clip)) variants.set(clip, takes(4))
      variant = variants.get(clip)!()
    }
    const key = clip + variant
    if (!buffers.has(key)) buffers.set(key, makeClip(context, clip, variant, body))
    const source = context.createBufferSource()
    source.buffer = buffers.get(key)!
    source.loop = channel === 'engine' || channel === 'cave'
    const gain = context.createGain()
    gain.gain.value = source.loop ? 0 : levels[channel] / 100
    source.connect(gain).connect(context.destination)
    source.start()
    const sound = { source, gain, since: context.currentTime, strength: 1, rate: 1 }
    live[channel] = sound
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
      if (live[channel] === sound) delete live[channel]
    }
    if (source.loop) adjust(channel)
    return sound
  }

  function play(cue: Cue, sign: Sign, comparison = false) {
    const now = context.currentTime
    if (cue === 'impact' && levels.impacts && now >= nextBonk) {
      nextBonk = now + .23
      start('impacts', 'bonk')
    }
    if ((cue === 'checkpoint' || cue === 'finish') && levels.gates && now >= nextGate) {
      nextGate = now + .24
      start('gates', 'gate')
    }
    // A gasp lasts at most 177 ms. Let a checkpoint chirp follow it after the
    // visible recoil. Frequent progress and scrapes never queue up.
    const voice = reaction(cue, sign, comparison)
    const rank = cue === 'progress' ? 1 : cue === 'checkpoint' ? 2 : cue === 'impact' ? 3 : 4
    const hold = priority === 1 ? .64 : priority === 3 && cue === 'checkpoint' ? .18 : .38
    if (!voice || !levels.voice || (rank <= priority && now - voiceStart < hold)) return
    priority = rank
    voiceStart = now
    start('voice', voice)
  }

  function flight(active: boolean, speed: number, thrust: number) {
    if (!active) {
      release('engine')
      release('cave')
      return
    }
    if (levels.cave && !live.cave) start('cave', 'air')
    if (!levels.engine || thrust < 0) return release('engine')
    const motor = live.engine ?? start('engine', 'motor')
    // A weak push only whispers, and jets at rest are silent.
    const power = (.45 + .55 * thrust) * Math.min(1, thrust / .25)
    const rate = .62 + .64 * thrust + .12 * speed
    if (Math.abs(motor.strength - power) > .01) {
      motor.strength = power
      adjust('engine')
    }
    if (Math.abs(motor.rate - rate) > .01) {
      motor.rate = rate
      motor.source.playbackRate.setTargetAtTime(rate, context.currentTime, .045)
    }
  }

  function stop(immediate = false) {
    for (const channel of channels) release(channel, immediate)
    priority = nextBonk = nextGate = 0
  }

  return { play, flight, stop, adjust }
}
