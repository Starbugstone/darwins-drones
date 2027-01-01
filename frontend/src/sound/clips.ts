import type { Chassis } from '../bot-ui/chassis'
import { buzz, timbres } from './timbre.ts'

export type Voice = 'happy' | 'surprised' | 'sad' | 'proud' | 'tired'
export type Clip = Voice | 'bonk' | 'gate' | 'motor' | 'air'

const rate = 24000
const turn = Math.PI * 2

// Each chirp bends through three frequencies, with a little intake of air.
// Time and duration are in ms. The two parts of a laugh share one breath.
type Chirp = [start: number, duration: number, from: number, bend: number, to: number]
// Keep calls under a quarter second. Impacts leave room for a checkpoint
// response after 180 ms. Separate contours keep a loss distinct from a win.
type Calls = [Chirp[], Chirp[], Chirp[], Chirp[]]
const voices: Record<Chassis, Record<Voice, Calls>> = {
  pip: {
    happy: [
      [[0, 76, 460, 750, 625], [85, 104, 600, 855, 935]],
      [[0, 57, 556, 760, 681], [78, 70, 600, 880, 871], [154, 68, 680, 968, 803]],
      [[0, 147, 414, 863, 711], [163, 63, 726, 1019, 900]],
      [[0, 157, 530, 733, 1018]],
    ],
    surprised: [
      [[0, 119, 365, 1080, 895], [128, 49, 865, 720, 680]],
      [[0, 149, 515, 1190, 659]],
      [[0, 52, 460, 779, 744], [68, 103, 570, 1164, 900]],
      [[0, 75, 469, 1060, 977], [95, 62, 965, 1049, 799]],
    ],
    sad: [
      [[0, 226, 570, 499, 242]],
      [[0, 78, 685, 690, 480], [103, 138, 431, 456, 258]],
      [[0, 177, 670, 452, 319]],
      [[0, 135, 502, 570, 335], [162, 78, 340, 362, 215]],
    ],
    proud: [
      [[0, 61, 425, 785, 690], [67, 55, 670, 930, 765], [129, 115, 690, 1010, 948]],
      [[0, 88, 518, 853, 703], [104, 140, 733, 1054, 932]],
      [[0, 218, 421, 977, 1054]],
      [[0, 128, 608, 946, 874], [149, 92, 925, 1137, 1034]],
    ],
    tired: [
      [[0, 102, 470, 545, 445], [108, 132, 404, 355, 261]],
      [[0, 239, 387, 609, 237]],
      [[0, 75, 498, 586, 501], [92, 116, 415, 402, 320]],
      [[0, 154, 410, 477, 318], [181, 63, 298, 307, 266]],
    ],
  },
  scout: {
    happy: [
      [[0, 110, 269, 448, 358], [122, 102, 319, 557, 468]],
      [[0, 195, 312, 608, 475]],
      [[0, 65, 288, 398, 348], [83, 148, 322, 623, 537]],
      [[0, 102, 342, 522, 483], [127, 75, 447, 602, 573]],
    ],
    surprised: [
      [[0, 160, 248, 740, 466]],
      [[0, 60, 274, 432, 401], [72, 100, 348, 832, 627]],
      [[0, 133, 387, 795, 519]],
      [[0, 99, 314, 856, 693], [105, 63, 660, 609, 473]],
    ],
    sad: [
      [[0, 234, 431, 334, 167]],
      [[0, 116, 424, 462, 268], [139, 94, 257, 288, 194]],
      [[0, 209, 353, 389, 173]],
      [[0, 62, 377, 428, 329], [84, 138, 304, 278, 153]],
    ],
    proud: [
      [[0, 112, 253, 472, 409], [125, 115, 440, 715, 643]],
      [[0, 203, 266, 536, 669]],
      [[0, 62, 335, 476, 393], [74, 152, 415, 730, 599]],
      [[0, 115, 292, 591, 540], [122, 91, 500, 699, 654]],
    ],
    tired: [
      [[0, 238, 302, 354, 189]],
      [[0, 75, 311, 391, 281], [105, 124, 276, 289, 162]],
      [[0, 192, 327, 484, 215]],
      [[0, 138, 293, 361, 246], [148, 74, 223, 251, 170]],
    ],
  },
  racer: {
    happy: [
      [[0, 45, 645, 976, 905], [54, 53, 819, 1029, 995], [128, 74, 820, 1172, 1024]],
      [[0, 66, 561, 937, 778], [74, 96, 727, 1094, 1042]],
      [[0, 114, 538, 887, 1089]],
      [[0, 72, 613, 1089, 981], [101, 57, 740, 1124, 950]],
    ],
    surprised: [
      [[0, 52, 523, 1100, 910], [64, 81, 770, 1260, 1022]],
      [[0, 97, 645, 1331, 858]],
      [[0, 85, 478, 1294, 984], [102, 50, 767, 989, 663]],
      [[0, 40, 506, 819, 705], [58, 38, 812, 1160, 948], [110, 54, 765, 1244, 953]],
    ],
    sad: [
      [[0, 62, 750, 859, 547], [74, 96, 491, 465, 236]],
      [[0, 151, 797, 580, 213]],
      [[0, 75, 652, 693, 459], [99, 97, 451, 435, 264]],
      [[0, 49, 770, 833, 603], [61, 48, 552, 610, 415], [129, 79, 388, 435, 252]],
    ],
    proud: [
      [[0, 82, 530, 997, 838], [91, 124, 827, 1197, 1105]],
      [[0, 48, 628, 927, 710], [59, 49, 752, 1073, 879], [124, 103, 948, 1253, 1154]],
      [[0, 181, 498, 875, 1207]],
      [[0, 121, 724, 1061, 1111], [147, 71, 964, 1294, 1159]],
    ],
    tired: [
      [[0, 86, 550, 709, 523], [109, 91, 404, 487, 316]],
      [[0, 167, 540, 615, 280]],
      [[0, 51, 537, 673, 567], [64, 81, 484, 513, 404], [157, 61, 393, 445, 295]],
      [[0, 109, 520, 671, 385], [151, 69, 369, 384, 274]],
    ],
  },
  acrobat: {
    happy: [
      [[0, 99, 496, 1032, 732], [120, 115, 700, 1121, 907]],
      [[0, 58, 645, 882, 701], [67, 112, 572, 1044, 806], [184, 54, 827, 1190, 934]],
      [[0, 191, 518, 1160, 835]],
      [[0, 127, 462, 906, 636], [149, 83, 859, 1143, 1025]],
    ],
    surprised: [
      [[0, 144, 432, 1277, 751]],
      [[0, 83, 581, 1221, 957], [91, 76, 815, 1189, 787]],
      [[0, 42, 523, 984, 733], [55, 111, 611, 1233, 913]],
      [[0, 117, 567, 1335, 808], [122, 51, 812, 1029, 718]],
    ],
    sad: [
      [[0, 171, 736, 623, 322], [186, 57, 355, 467, 318]],
      [[0, 224, 760, 811, 301]],
      [[0, 93, 695, 759, 507], [105, 135, 536, 571, 277]],
      [[0, 211, 836, 559, 353]],
    ],
    proud: [
      [[0, 89, 625, 1082, 812], [97, 142, 839, 1226, 1054]],
      [[0, 158, 571, 1001, 1120], [172, 65, 989, 1307, 1133]],
      [[0, 211, 539, 1124, 1209]],
      [[0, 57, 599, 900, 676], [67, 68, 812, 1044, 856], [143, 98, 855, 1230, 1087]],
    ],
    tired: [
      [[0, 237, 515, 789, 295]],
      [[0, 89, 541, 771, 465], [98, 122, 477, 544, 274]],
      [[0, 143, 558, 827, 481], [159, 74, 439, 516, 315]],
      [[0, 214, 511, 649, 305]],
    ],
  },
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

function chirp(samples: Float32Array, parts: Chirp[], body: Chassis, variation: number) {
  const noise = breeze()
  const timbre = timbres[body]
  for (const [start, duration, from, bend, to] of parts) {
    const length = duration * rate / 1000
    let phase = 0
    for (let i = 0; i < length; i++) {
      const t = i / length
      const hz = t < .32 ? from + (bend - from) * t / .32 : bend + (to - bend) * (t - .32) / .68
      // An uneven little servo flutter and a bright, quickly softening attack.
      phase += turn / rate * hz * (1 + timbre.flutter * Math.sin(turn * (3 + variation) * t))
      const envelope = Math.min(1, t * 9, (1 - t) * 2.4)
      const breath = noise(timbre.air) * (.31 * (1 - t) ** 8 + .17 * t ** 3)
      samples[start * rate / 1000 + i] = .19 * envelope * (buzz(body, phase, t) * (1 - .38 * t) + breath)
    }
  }
}

function loop(samples: Float32Array, motor: boolean, body: Chassis) {
  const noise = breeze()
  const rotor = { pip: 117, scout: 87, racer: 165, acrobat: 141 }[body]
  const spin = { pip: 7, scout: 5, racer: 12, acrobat: 9 }[body]
  for (let i = 0; i < samples.length; i++) {
    // All rotor cycles fit the loop. Taper only the noise across the join.
    const phase = turn * i / rate
    const air = noise(motor ? .15 : .047) * Math.min(1, i / 600, (samples.length - i) / 600)
    samples[i] = motor
      ? (.016 * Math.sin(rotor * phase + .6 * Math.sin(spin * phase)) + .034 * air) * (.85 + .15 * Math.sin(rotor / 3 * phase))
      : .076 * air * (.86 + .14 * Math.sin(.5 * phase))
  }
}

// Bounded, mono buffers are built once on first use, then shared by all flights.
export function makeClip(context: BaseAudioContext, clip: Clip, variation = 0, body: Chassis = 'pip') {
  const looped = clip === 'motor' || clip === 'air'
  const buffer = context.createBuffer(1, looped ? 2 * rate : rate / 4, rate)
  const samples = buffer.getChannelData(0)
  if (clip === 'motor' || clip === 'air') {
    loop(samples, clip === 'motor', body)
  } else if (clip === 'bonk' || clip === 'gate') {
    const noise = breeze()
    const [rim, overtone, decay] = [[1284, 1991, 13], [1147, 2170, 17], [1537, 2468, 15], [1362, 2549, 21]][variation]
    const [base, drop, damping] = [[96, 2.3, 26], [116, 1.7, 33], [87, 2.9, 23], [126, 2.1, 39]][variation]
    const shell = { pip: 1, scout: .72, racer: 1.13, acrobat: 1.24 }[body]
    for (let i = 0; i < samples.length; i++) {
      const t = i / rate
      const attack = Math.min(1, t * 280, (.25 - t) * 30)
      // Rubber shell compressing against rock, or a crystal rim ringing briefly.
      samples[i] = attack * (clip === 'bonk'
        ? .15 * Math.exp(-damping * t) * (Math.sin(turn * shell * (base * t + drop * (1 - Math.exp(-68 * t)))) + .42 * noise(.27))
        : .062 * Math.exp(-decay * t) * (Math.sin(turn * rim * t) + .47 * Math.sin(turn * overtone * t)))
    }
  } else {
    chirp(samples, voices[body][clip][variation], body, variation)
  }
  return buffer
}
