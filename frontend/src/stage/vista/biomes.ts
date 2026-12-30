import type { Hazard } from '../walls/hazards'
import { stream } from './brush'

export const calm = ['geode', 'glowcap', 'mine', 'karst', 'fossil'] as const
export type Biome = typeof calm[number] | 'ice' | 'magma' | 'thorns'

export interface Mood {
  sky: readonly [number, number, number, number]
  glow: number
  haze: number
  lit: number
  stone: number
  dark: number
  a: number
  b: number
  lamp: number
}

// Two times of day per place. Haze is the colour of the air, so it also sets
// how strongly Pip separates from the scenery. Keep it cooler than he is.
export const moods: Record<Biome, readonly [Mood, Mood]> = {
  geode: [
    { sky: [0x0c0f35, 0x29297a, 0x5259c4, 0x1b1854], glow: 0x86ccff, haze: 0x5660c6, lit: 0xa898f8, stone: 0x4c4199, dark: 0x1b174f, a: 0x6fe6ff, b: 0xdc8cff, lamp: 0xffd481 },
    { sky: [0x120e3a, 0x37307f, 0x9c5cab, 0x1f1850], glow: 0xffbddd, haze: 0x6f56b0, lit: 0xe2aeea, stone: 0x583d8f, dark: 0x201548, a: 0xffa9d4, b: 0x8fd6ff, lamp: 0xffe0a0 },
  ],
  glowcap: [
    { sky: [0x06182e, 0x0f4659, 0x238b88, 0x0a2438], glow: 0xa4ffd6, haze: 0x2c8388, lit: 0x8fdcbd, stone: 0x2a6270, dark: 0x0b283a, a: 0xff8a78, b: 0x7dffd8, lamp: 0xffdc8a },
    { sky: [0x130f36, 0x3a2f7e, 0x7461be, 0x1a1540], glow: 0xffdcae, haze: 0x655bb0, lit: 0xb7a8f0, stone: 0x4a4386, dark: 0x1b1744, a: 0x5be3cb, b: 0xffbd78, lamp: 0xffdf96 },
  ],
  mine: [
    { sky: [0x0e172f, 0x2a4763, 0x708b95, 0x191c34], glow: 0xffdb98, haze: 0x4f6d86, lit: 0xe6b377, stone: 0x7b5a50, dark: 0x292137, a: 0xffb43c, b: 0x72dcd6, lamp: 0xffd06a },
    { sky: [0x0a1c2e, 0x16505c, 0x55a096, 0x122a3a], glow: 0xffe5ac, haze: 0x3f7f86, lit: 0xf2a878, stone: 0x8a5146, dark: 0x2b1c2f, a: 0xff9648, b: 0xa0f2d6, lamp: 0xffd884 },
  ],
  karst: [
    { sky: [0x07183a, 0x155789, 0x62bbd2, 0x0d2c54], glow: 0xfff3cf, haze: 0x4d9abd, lit: 0xf3ebdf, stone: 0x7c8db1, dark: 0x233863, a: 0x7ff3ec, b: 0xffb9aa, lamp: 0xffdb8c },
    { sky: [0x1a1440, 0x62468c, 0xdc9ba4, 0x271f52], glow: 0xffe1bb, haze: 0x9579ad, lit: 0xffe4cf, stone: 0x967a9e, dark: 0x392a57, a: 0x8fe9f3, b: 0xffc680, lamp: 0xffe09a },
  ],
  fossil: [
    { sky: [0x0b1f3e, 0x225e7c, 0x82beb6, 0x1f2446], glow: 0xffe6ba, haze: 0x5e8ea4, lit: 0xf6c69d, stone: 0xa06b6a, dark: 0x3e284d, a: 0x86f3df, b: 0xffd180, lamp: 0xffdc90 },
    { sky: [0x131840, 0x37478a, 0xcf98a6, 0x20224f], glow: 0xffd9b4, haze: 0x646aa4, lit: 0xf9bf9f, stone: 0x99606f, dark: 0x2c204b, a: 0xa2dcff, b: 0xffb678, lamp: 0xffdf9e },
  ],
  ice: [
    { sky: [0x051534, 0x104a7a, 0x48adc0, 0x0b2652], glow: 0xacffe7, haze: 0x4d9dc6, lit: 0xeaffff, stone: 0x4c8bc2, dark: 0x16366c, a: 0x88f5ff, b: 0xb7a0ff, lamp: 0xffd590 },
    { sky: [0x131540, 0x434a98, 0xb79ad2, 0x20245c], glow: 0xffdeea, haze: 0x7c8ccf, lit: 0xf6f6ff, stone: 0x6a86c8, dark: 0x252b6b, a: 0xa3eaff, b: 0xffb9dc, lamp: 0xffdf9e },
  ],
  magma: [
    { sky: [0x130a26, 0x451b40, 0xa03c43, 0x260e28], glow: 0xff9147, haze: 0x74324d, lit: 0xd96c60, stone: 0x4b2842, dark: 0x170e24, a: 0xff6c30, b: 0xffc862, lamp: 0xffd06a },
    { sky: [0x0d0c2c, 0x32205a, 0x81407c, 0x1a1236], glow: 0xffa56c, haze: 0x593668, lit: 0xb576a8, stone: 0x3a2c5a, dark: 0x130e2c, a: 0xff5f38, b: 0xffba5e, lamp: 0xffd488 },
  ],
  thorns: [
    { sky: [0x071729, 0x14475a, 0x41937c, 0x0b2036], glow: 0xdcffa6, haze: 0x337875, lit: 0xa0d892, stone: 0x2c5c5e, dark: 0x0b2333, a: 0xff80b4, b: 0xadf385, lamp: 0xffdc8a },
    { sky: [0x110e33, 0x412f6d, 0x925a98, 0x1b153e], glow: 0xffc6dc, haze: 0x684c8a, lit: 0xb898c6, stone: 0x473b6d, dark: 0x171437, a: 0xff90c0, b: 0x93f3b8, lamp: 0xffe09a },
  ],
}

export function hash(key: string) {
  let n = 2166136261
  for (let i = 0; i < key.length; i++) n = Math.imul(n ^ key.charCodeAt(i), 16777619)
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b)
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35)
  return (n ^ (n >>> 16)) >>> 0
}

// The course alone decides its look. A cave with obstacles belongs to one of
// them. A calm cave gets any place that can't be mistaken for an obstacle.
export function sceneryFor(hazards: readonly Pick<Hazard, 'kind'>[], seed: number) {
  const random = stream(seed)
  const roll = random(), light = random()
  const biome: Biome = hazards.length
    ? hazards[Math.floor(roll * hazards.length)]!.kind
    : calm[Math.floor(roll * calm.length)]!
  return { biome, mood: moods[biome][light < .5 ? 0 : 1] }
}
export type Scenery = ReturnType<typeof sceneryFor>
