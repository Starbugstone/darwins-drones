import { makeClip } from '../sound/clips'
import { lineMs, lines, swell, type Line, type Syllable, type Vowel } from './lines'

const rate = 24000
const turn = Math.PI * 2

// Two resonances give each vowel its colour. Pip hums with her mouth closed.
const formants: Record<Vowel, readonly [number, number, number]> = {
  a: [850, 1400, 1], o: [500, 950, 1], u: [350, 800, .9], i: [330, 2300, .95], m: [250, 1000, .6],
}
const harmonics = 9

/** Pip's servo chirp from the flight sounds, shaped into short words. */
export function speak(line: Line, variation = 0) {
  const samples = new Float32Array(Math.ceil((lineMs(line) + 20) * rate / 1000))
  const tune = [1, .945, 1.06][variation % 3]
  let seed = 593, air = 0
  for (const { at, ms, pitch: [from, bend, to], vowel, shake = 0 } of lines[line] as readonly Syllable[]) {
    const length = ms * rate / 1000, start = Math.round(at * rate / 1000)
    const [a, b] = vowel.map(v => formants[v])
    const weights = new Float32Array(harmonics)
    let phase = 0, sum = 1, loud = 1
    for (let i = 0; i < length; i++) {
      const t = i / length
      const glide = t < .32 ? from + (bend - from) * t / .32 : bend + (to - bend) * (t - .32) / .68
      const hz = tune * glide * (1 + .021 * Math.sin(turn * (3 + variation) * t) + (shake ? .055 * Math.sin(turn * shake * t) : 0))
      if (i % 96 === 0) {
        const [low, high, gain] = a.map((v, k) => v + (b[k] - v) * t)
        sum = .6
        loud = gain
        for (let h = 0; h < harmonics; h++) {
          const f = hz * (h + 1)
          weights[h] = 1 / (1 + ((f - low) / 150) ** 2) + .6 / (1 + ((f - high) / 230) ** 2) + .03
          sum += weights[h]
        }
      }
      phase += turn * hz / rate
      let tone = 0
      for (let h = 0; h < harmonics; h++) tone += weights[h] * Math.sin((h + 1) * phase)
      const buzz = Math.sin(phase + (.19 + .52 * (1 - t) ** 4) * Math.sin(2.06 * phase))
      seed = Math.imul(seed, 1664525) + 1013904223 | 0
      air += .42 * (seed / 2147483648 - air)
      const breath = air * (.3 * (1 - t) ** 8 + .16 * t ** 3)
      samples[start + i] += .24 * loud * swell(t) * (.5 * buzz * (1 - .38 * t) + .95 * tone / sum + breath)
    }
  }
  return samples
}

/** Opens one audio context on the player's first gesture here. Lines are
 * played as they happen or not at all, so nothing is left to catch up on. */
export function createVoice(options: { level: () => number; silent: () => boolean }) {
  let context: AudioContext | undefined
  let failed = false, disposed = false
  let variation = 0
  const clips = new Map<string, AudioBuffer>()
  const live = new Set<{ source: AudioBufferSourceNode; gain: GainNode }>()

  function hush() {
    for (const { source, gain } of live) {
      if (context?.state === 'running') {
        gain.gain.setTargetAtTime(0, context.currentTime, .004)
        source.stop(context.currentTime + .03)
      } else source.stop()
    }
    live.clear()
  }

  const quiet = () => disposed || document.hidden || options.silent() || !options.level()

  function unlock() {
    if (failed || disposed || options.silent() || context?.state === 'running') return
    try {
      if (!context) {
        context = new AudioContext()
        // An interruption drops the line instead of finishing it minutes later.
        context.onstatechange = () => { if (context?.state !== 'running') hush() }
      }
      void context.resume().catch(() => {})
    } catch {
      failed = true
    }
  }

  function begin(key: string, make: (open: AudioContext) => AudioBuffer, startIn: number, offset: number, strength: number) {
    if (!context) return
    let buffer = clips.get(key)
    if (!buffer) clips.set(key, buffer = make(context))
    if (offset >= buffer.duration) return
    const source = context.createBufferSource(), gain = context.createGain()
    source.buffer = buffer
    gain.gain.value = strength * options.level()
    source.connect(gain).connect(context.destination)
    const sound = { source, gain }
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
      live.delete(sound)
    }
    live.add(sound)
    source.start(context.currentTime + startIn, offset)
  }

  function word(line: Line, index: number) {
    return (open: AudioContext) => {
      const samples = speak(line, index)
      const buffer = open.createBuffer(1, samples.length, rate)
      buffer.getChannelData(0).set(samples)
      return buffer
    }
  }

  function say(line: Line, startIn: number, idle: boolean) {
    if (quiet() || !context) return 0
    const index = variation++ % 3
    const strength = idle ? .5 : .95
    if (context.state === 'running') {
      hush()
      begin(line + index, word(line, index), startIn / 1000, 0, strength)
      return (context.outputLatency || context.baseLatency || 0) * 1000
    }
    if (idle) return 0
    // The gesture that changed her look may also be the one that opens the
    // speaker. Join the line already in progress, unless it is nearly over.
    const asked = performance.now()
    void context.resume().then(() => {
      const late = performance.now() - asked - startIn
      if (quiet() || late > 220) return
      hush()
      begin(line + index, word(line, index), Math.max(0, -late) / 1000, Math.max(0, late) / 1000, strength)
    }).catch(() => {})
    return 0
  }

  /** A crystal ring, heard as an accessory lands. */
  function chime(startIn: number) {
    if (quiet() || context?.state !== 'running') return
    begin('gate', open => makeClip(open, 'gate'), Math.max(0, startIn / 1000 - (context.outputLatency || 0)), 0, .8)
  }

  /** Nothing here plays in the background. The next gesture wakes it. */
  function sleep() {
    hush()
    void context?.suspend().catch(() => {})
  }

  function dispose() {
    hush()
    disposed = true
    const old = context
    context = undefined
    if (old && old.state !== 'closed') {
      old.onstatechange = null
      void old.close().catch(() => {})
    }
  }

  return { unlock, say, chime, hush, sleep, dispose }
}
