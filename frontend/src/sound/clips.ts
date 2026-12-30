export type Voice = 'happy' | 'surprised' | 'sad' | 'proud' | 'tired'
export type Clip = Voice | 'bonk' | 'gate' | 'motor' | 'air'

const rate = 24000
const turn = Math.PI * 2

// Each chirp bends through three frequencies, with a little intake of air.
// Time and duration are in ms. The two parts of a laugh share one breath.
type Chirp = [start: number, duration: number, from: number, bend: number, to: number]
const voice: Record<Voice, Chirp[]> = {
  happy: [[0, 76, 460, 750, 625], [85, 104, 600, 855, 935]],
  surprised: [[0, 119, 365, 1080, 895], [128, 49, 865, 720, 680]],
  sad: [[0, 226, 570, 499, 242]],
  proud: [[0, 61, 425, 785, 690], [67, 55, 670, 930, 765], [129, 115, 690, 1010, 948]],
  tired: [[0, 102, 470, 545, 445], [108, 132, 404, 355, 261]],
}

function breeze() {
  let seed = 593
  let filtered = 0
  return (amount: number) => {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0
    filtered += amount * (seed / 2147483648 - filtered)
    return filtered
  }
}

function chirp(samples: Float32Array, parts: Chirp[], variation: number) {
  const noise = breeze()
  const pitch = [1, .913, 1.073][variation]
  for (const [start, duration, from, bend, to] of parts) {
    const length = duration * rate / 1000
    let phase = 0
    for (let i = 0; i < length; i++) {
      const t = i / length
      const hz = t < .32 ? from + (bend - from) * t / .32 : bend + (to - bend) * (t - .32) / .68
      // An uneven little servo flutter and a bright, quickly softening attack.
      phase += turn / rate * pitch * hz * (1 + .021 * Math.sin(turn * (3 + variation) * t))
      const buzz = Math.sin(phase + (.19 + .52 * (1 - t) ** 4) * Math.sin(2.06 * phase))
      const envelope = Math.min(1, t * 9, (1 - t) * 2.4)
      const breath = noise(.42) * (.31 * (1 - t) ** 8 + .17 * t ** 3)
      samples[start * rate / 1000 + i] = .19 * envelope * (buzz * (1 - .38 * t) + breath)
    }
  }
}

function loop(samples: Float32Array, motor: boolean) {
  const noise = breeze()
  for (let i = 0; i < samples.length; i++) {
    // All rotor cycles fit the loop. Taper only the noise across the join.
    const phase = turn * i / rate
    const air = noise(motor ? .15 : .047) * Math.min(1, i / 600, (samples.length - i) / 600)
    samples[i] = motor
      ? (.016 * Math.sin(117 * phase + .6 * Math.sin(7 * phase)) + .034 * air) * (.85 + .15 * Math.sin(39 * phase))
      : .076 * air * (.86 + .14 * Math.sin(.5 * phase))
  }
}

// Bounded, mono buffers are built once on first use, then shared by all flights.
export function makeClip(context: BaseAudioContext, clip: Clip, variation = 0) {
  const looped = clip === 'motor' || clip === 'air'
  const buffer = context.createBuffer(1, looped ? 2 * rate : rate / 4, rate)
  const samples = buffer.getChannelData(0)
  if (clip === 'motor' || clip === 'air') {
    loop(samples, clip === 'motor')
  } else if (clip === 'bonk' || clip === 'gate') {
    const noise = breeze()
    for (let i = 0; i < samples.length; i++) {
      const t = i / rate
      const attack = Math.min(1, t * 280, (.25 - t) * 30)
      // Rubber shell compressing against rock, or a crystal rim ringing briefly.
      samples[i] = attack * (clip === 'bonk'
        ? .15 * Math.exp(-26 * t) * (Math.sin(turn * (96 * t + 2.3 * (1 - Math.exp(-68 * t)))) + .42 * noise(.27))
        : .062 * Math.exp(-13 * t) * (Math.sin(turn * 1284 * t) + .47 * Math.sin(turn * 1991 * t)))
    }
  } else {
    chirp(samples, voice[clip], variation)
  }
  return buffer
}
