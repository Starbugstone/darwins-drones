import type { Chassis } from '../bot-ui/chassis'
import { buzz, takes, timbres } from '../sound/timbre'
import { makeClip } from '../sound/clips'
import { useSpeaker } from '../sound/speaker'
import { lineMs, swell, utterance, type Line, type Vowel } from './lines'

const rate = 24000
const turn = Math.PI * 2

// Two resonances give each vowel its colour. Pip hums with her mouth closed.
const formants: Record<Vowel, readonly [number, number, number]> = {
  a: [850, 1400, 1], o: [500, 950, 1], u: [350, 800, .9], i: [330, 2300, .95], m: [250, 1000, .6],
}
const harmonics = 9

/** Pip's servo chirp from the flight sounds, shaped into short words. */
export function speak(line: Line, variation = 0, body: Chassis = 'pip') {
  const timbre = timbres[body]
  const samples = new Float32Array(Math.ceil((lineMs(line, body) + 20) * rate / 1000))
  let seed = 593, air = 0
  for (const { at, ms, pitch: [from, bend, to], vowel, shake = 0 } of utterance(line, body, variation)) {
    const length = ms * rate / 1000, start = Math.round(at * rate / 1000)
    const [a, b] = vowel.map(v => formants[v])
    const weights = new Float32Array(harmonics)
    let phase = 0, sum = 1, loud = 1
    for (let i = 0; i < length; i++) {
      const t = i / length
      const glide = t < .32 ? from + (bend - from) * t / .32 : bend + (to - bend) * (t - .32) / .68
      const hz = glide * (1 + timbre.flutter * Math.sin(turn * (3 + variation) * t) + (shake ? .055 * Math.sin(turn * shake * t) : 0))
      if (i % 96 === 0) {
        const [low, high, gain] = a.map((v, k) => v + (b[k] - v) * t)
        sum = .6
        loud = gain
        for (let h = 0; h < harmonics; h++) {
          const f = hz * (h + 1) / timbre.resonance
          weights[h] = 1 / (1 + ((f - low) / 150) ** 2) + .6 / (1 + ((f - high) / 230) ** 2) + .03
          sum += weights[h]
        }
      }
      phase += turn * hz / rate
      let tone = 0
      for (let h = 0; h < harmonics; h++) tone += weights[h] * Math.sin((h + 1) * phase)
      seed = Math.imul(seed, 1664525) + 1013904223 | 0
      air += timbre.air * (seed / 2147483648 - air)
      const breath = air * (.3 * (1 - t) ** 8 + .16 * t ** 3)
      samples[start + i] += .24 * loud * swell(t) * (.5 * buzz(body, phase, t) * (1 - .38 * t) + .95 * tone / sum + breath)
    }
  }
  return samples
}

/** Pip's words in the Workshop. Lines are played as they happen or not at all,
 * so nothing is left to catch up on. Call it from a component's setup. */
export function createVoice(getBody: () => Chassis = () => 'pip') {
  const speaker = useSpeaker()
  const words = new Map<string, ReturnType<typeof takes>>()
  const chimes = takes(4)
  let asked = 0, take = 0
  const clips = new Map<string, AudioBuffer>()
  const live = new Set<{ context: AudioContext; source: AudioBufferSourceNode; gain: GainNode }>()

  /** Ends the line she is saying, and drops one that waits for the speaker to open. */
  function hush(immediate = false) {
    asked++
    for (const { context, source, gain } of live) {
      if (immediate) source.stop()
      else {
        gain.gain.setTargetAtTime(0, context.currentTime, .004)
        source.stop(context.currentTime + .03)
      }
    }
    live.clear()
  }
  speaker.join(hush)

  function begin(context: AudioContext, key: string, make: () => AudioBuffer, startIn: number, offset: number, strength: number) {
    let buffer = clips.get(key)
    if (!buffer) clips.set(key, buffer = make())
    if (offset >= buffer.duration) return
    const source = context.createBufferSource(), gain = context.createGain()
    source.buffer = buffer
    gain.gain.value = strength * speaker.levels.voice / 100
    source.connect(gain).connect(context.destination)
    const sound = { context, source, gain }
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
      live.delete(sound)
    }
    live.add(sound)
    source.start(context.currentTime + startIn, offset)
  }

  function word(context: AudioContext, body: Chassis, line: Line, index: number) {
    return () => {
      const samples = speak(line, index, body)
      const buffer = context.createBuffer(1, samples.length, rate)
      buffer.getChannelData(0).set(samples)
      return buffer
    }
  }

  function say(line: Line, startIn: number, idle: boolean) {
    const context = speaker.output()
    take = 0
    // Idle chatter never waits for the speaker.
    if (!speaker.on || !speaker.levels.voice || (idle && !context)) return 0
    hush()
    const body = getBody(), wordId = body + '/' + line
    if (!words.has(wordId)) words.set(wordId, takes(3))
    const index = words.get(wordId)!(), strength = idle ? .5 : .95
    take = index
    const key = wordId + index
    if (context) {
      begin(context, key, word(context, body, line, index), startIn / 1000, 0, strength)
      return (context.outputLatency || context.baseLatency || 0) * 1000
    }
    // The gesture that changed her look may also be the one that opens the
    // speaker. That is quick as a rule, and she joins her line in progress.
    // Bluetooth can take longer, and a short line may be half over by then. She
    // says all of it, or drops it once her answer would come too late to be one.
    const mine = asked, from = performance.now()
    void speaker.opened().then(open => {
      const late = performance.now() - from - startIn
      if (!open || open !== speaker.output() || mine !== asked || late > 1200) return
      const missed = late > Math.min(220, lineMs(line, body) / 2) ? 0 : Math.max(0, late)
      begin(open, key, word(open, body, line, index), Math.max(0, -late) / 1000, missed / 1000, strength)
    })
    return 0
  }

  /** A crystal ring, heard as an accessory lands. */
  function chime(startIn: number) {
    const context = speaker.output()
    if (!context || !speaker.levels.voice) return
    const index = chimes()
    begin(context, 'gate' + index, () => makeClip(context, 'gate', index), Math.max(0, startIn / 1000 - (context.outputLatency || 0)), 0, .8)
  }

  return { say, chime, get take() { return take }, hush() { hush() } }
}
