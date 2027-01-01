import type { Look } from '../guest'
import { bodyOf, type Chassis } from '../bot-ui/chassis'
import { mouthAt, type Line } from './lines'

// Every number is an offset from the sculpt's rest pose. Lengths use the
// sculpt's units, turns are radians and expressions run from 0 to 1.
const still = {
  lift: 0, sway: 0, leanX: 0, leanZ: 0, spin: 0, stretch: 0,
  nod: 0, turn: 0, tilt: 0,
  earL: 0, earR: 0, foldL: 0, foldR: 0,
  gazeX: 0, gazeY: 0, shutL: 0, shutR: 0, arcL: 0, arcR: 0, wide: 0, stars: 0, brow: 0, blush: 0,
  laugh: 0, wow: 0, hum: 0, open: 0,
  pawLX: 0, pawLY: 0, pawLZ: 0, pawLR: 0, pawRX: 0, pawRY: 0, pawRZ: 0, pawRR: 0,
  tail: 0, breeze: 0, hat: 0, light: 0,
}
export type Pose = typeof still
const expression = ['shutL', 'shutR', 'arcL', 'arcR', 'wide', 'stars', 'brow', 'blush', 'laugh', 'wow', 'hum', 'open', 'gazeX', 'gazeY'] as const

export function ease(t: number) {
  const f = Math.min(1, Math.max(0, t))
  return f * f * (3 - 2 * f)
}
function beat(t: number, peak: number, span: number) { return ease(1 - Math.abs(t - peak) / span) }
function hold(t: number, from: number, to: number, rise = 120, fall = 200) {
  return ease((t - from) / rise) * ease((to - t) / fall)
}

interface Act {
  ms: number
  /** Her voice, starting `at` ms into the act. */
  line?: Line
  at?: number
  /** The moment to hold when motion is off. */
  peak: number
  play(t: number, p: Pose, side: 1 | -1, said: number, chassis: Chassis, yaw: number): void
}

function squint(p: Pose, k: number) {
  p.arcL = Math.max(p.arcL, k)
  p.arcR = Math.max(p.arcR, k)
  p.blush = Math.max(p.blush, k)
}
function hop(t: number, p: Pose, peak: number, height: number, sweep = .6) {
  // Crouch, spring and land, in that order.
  p.lift += height * beat(t, peak, 150) - .08 * beat(t, peak - 150, 70) - .07 * beat(t, peak + 165, 80)
  p.stretch += .1 * beat(t, peak - 45, 90) - .09 * beat(t, peak - 150, 70) - .08 * beat(t, peak + 165, 80)
  trail(p, sweep * beat(t, peak - 30, 150))
}
/** Her ears stream back as she springs up, which also keeps their tips in the picture. */
function trail(p: Pose, k: number) {
  p.foldL -= k
  p.foldR -= k
}
function ears(p: Pose, spread: number, back = 0) {
  p.earL += spread
  p.earR -= spread
  p.foldL += back
  p.foldR += back
}

/** Lifts one paw round her head as `k` runs from 0 to 1. Its hover ring is wide,
 * so the paw swings out or forwards before it goes up, and comes back the same
 * way. A positive lean tips its top towards her. */
function raise(p: Pose, side: 1 | -1, k: number, up: number, out: number, lean = 0, forwards = 0) {
  const paw = side < 0 ? 'L' : 'R', swing = k * (2 - k), climb = k * k
  p[`paw${paw}X`] += side * out * swing
  p[`paw${paw}Y`] += up * climb
  p[`paw${paw}Z`] += forwards * swing
  p[`paw${paw}R`] += side * lean * climb
}

const acts = {
  // Miso leans in on one spring, then answers with a warm double nod.
  listen: { ms: 1690, line: 'coo', at: 470, peak: 720, play(t, p, side, said) {
    const hear = hold(t, 0, 840, 240, 260), answer = hold(t, 490, 1660, 190, 350)
    const nod = beat(t, 730, 170) + .75 * beat(t, 1110, 180)
    p.turn += side * .31 * hear
    p.tilt += side * (.18 * hear - .09 * answer)
    p.gazeX -= side * .57 * hear
    p.nod += .13 * nod
    p[side > 0 ? 'earL' : 'earR'] += side * .22 * hear
    p.brow = hear
    p.lift += .14 * answer - .15 * nod
    squint(p, answer)
    p.laugh = answer
    p.open = said
    p.light = Math.max(nod, said)
    raise(p, side, hear, .75, .36, .27)
  } },
  // Zip winds up the turbines, shoots forward and gives a single wink.
  dash: { ms: 1310, line: 'rev', at: 80, peak: 580, play(t, p, side, said) {
    const rev = hold(t, 0, 420, 120, 110), go = hold(t, 300, 1270, 130, 310)
    p.stretch -= .052 * rev
    p.leanX += .12 * rev - .08 * go
    p.tilt += side * .1 * go
    p.brow = rev
    p.sway += side * (.29 * beat(t, 530, 220) - .1 * beat(t, 800, 170))
    p.lift += .27 * beat(t, 560, 260)
    p.pawLY += .06 * Math.sin(t / 19) * rev
    p.pawRY -= .06 * Math.sin(t / 19) * rev
    p.breeze += 1.1 * go
    p.light = .75 * rev + .24 * go
    p[side > 0 ? 'arcL' : 'arcR'] = go
    p.wide = .47 * rev
    p.laugh = go
    p.hum = rev
    p.open = said
    trail(p, .49 * go)
  } },
  // Luma draws two loops with her lower wings, fanning the upper pair.
  flourish: { ms: 1620, line: 'trill', at: 130, peak: 550, play(t, p, side, said) {
    const k = hold(t, 0, 1620, 180, 400), w = t / 140, sweep = side * Math.sin(w) * k
    p.sway += .14 * sweep
    p.tilt -= .12 * sweep
    p.leanZ -= .038 * sweep
    p.lift += (.13 - .13 * Math.cos(2 * w)) * k
    p.gazeX += sweep * .68
    p.wide = k
    p.stars = hold(t, 80, 1070, 100, 160)
    p.laugh = k
    p.open = said
    squint(p, hold(t, 930, 1560, 130, 250))
    ears(p, .12 * Math.cos(2 * w) * k)
    for (const paw of [-1, 1] as const) {
      raise(p, paw, (.54 + paw * .42 * side * Math.cos(w)) * k, .77, .44, .32, .12)
    }
    p.light = .7 * k
    p.tail += .46 * sweep
  } },
  // Hug the scarf, or lower her eyes to the new pin before looking up.
  snuggle: { ms: 1560, line: 'content', at: 300, peak: 580, play(t, p, side, said) {
    const k = hold(t, 0, 1500, 245, 380)
    p.nod += .13 * k
    p.tilt += .1 * side * k * Math.sin(t / 210)
    p.lift += .12 * k - .09 * said
    squint(p, k)
    p.hum = hold(t, 90, 810)
    p.laugh = hold(t, 790, 1440)
    p.open = said
    for (const paw of [-1, 1] as const) raise(p, paw, k, .55, -.7, .15, 1.88)
    p.tail += .47 * Math.sin(t / 95) * k
    ears(p, .11 * k)
  } },
  shine: { ms: 1360, line: 'trill', at: 180, peak: 560, play(t, p, side, said) {
    const spot = hold(t, 0, 660, 120, 220), shine = hold(t, 260, 1340, 140, 280)
    p.nod += .18 * spot - .08 * shine
    p.gazeY -= .9 * spot
    p.gazeX += .36 * spot
    p.wow = spot
    p.wide = .7 * shine
    p.stars = shine
    p.laugh = hold(t, 520, 1340, 160, 280)
    p.open = said
    p.tilt += .1 * side * shine
    p.light = shine
    p.lift += .18 * beat(t, 710, 300)
    ears(p, .1 * beat(t, 420, 170) + .09 * beat(t, 790, 160))
  } },
  // A new accessory drops in. She looks up at it, gasps, then beams.
  wow: { ms: 1450, line: 'wow', at: 70, peak: 330, play(t, p, side, said) {
    const awe = hold(t, 30, 880, 90, 160), joy = hold(t, 800, 1450, 130, 260)
    // Awe leans her ears back as well.
    hop(t, p, 215, .4, .5)
    p.wide = .95 * awe
    p.stars = hold(t, 170, 900, 90, 120)
    p.gazeY += .8 * awe - .2 * joy
    p.gazeX += .25 * side * awe
    p.nod -= .15 * awe
    p.tilt += .07 * side * awe - .09 * side * joy
    p.wow = hold(t, 60, 700, 50, 90)
    p.open = said
    p.laugh = Math.max(joy, 0)
    squint(p, joy)
    ears(p, .1 * beat(t, 240, 190) + .06 * beat(t, 520, 150), -.16 * awe + .1 * beat(t, 1010, 180))
    for (const paw of [-1, 1] as const) raise(p, paw, awe, .4, .4, -.05)
    p.tail += .5 * Math.sin(t / 42) * joy
    p.breeze += .7 * awe
    p.light = beat(t, 300, 420)
  } },
  // Two hops and a cheer, for a new expression or anything else she likes.
  cheer: { ms: 1250, line: 'happy', at: 90, peak: 380, play(t, p, side, said) {
    const k = hold(t, 40, 1160, 90, 240)
    hop(t, p, 215, .36)
    hop(t, p, 590, .24)
    squint(p, k)
    p.laugh = k
    p.open = said
    p.tilt += side * (.1 * beat(t, 260, 240) - .1 * beat(t, 640, 240))
    ears(p, .1 * beat(t, 300, 130) + .08 * beat(t, 670, 130), .12 * beat(t, 420, 160))
    for (const [paw, up] of [[-1, beat(t, 230, 210)], [1, beat(t, 590, 210)]] as const) raise(p, paw, up, .65, .5, .25)
    p.tail += .55 * Math.sin(t / 38) * k
    p.breeze += .6 * k
    p.light = .7 * k
  } },
  // Colour washes over her. She checks one paw, then the other, and giggles
  // as it reaches her ears.
  admire: { ms: 1700, line: 'giggle', at: 740, peak: 940, play(t, p, side, said) {
    const first = hold(t, 40, 430, 120, 130), second = hold(t, 390, 790, 120, 130), joy = hold(t, 720, 1700, 130, 280)
    p.gazeX += side * (first - second)
    p.gazeY -= .75 * (first + second)
    p.turn += side * .24 * (first - second)
    p.nod += .13 * (first + second) - .06 * joy
    // Each paw comes round to where she can see it, just below her chin.
    for (const [paw, up] of [[side, hold(t, 0, 510, 270, 250)], [side < 0 ? 1 : -1, hold(t, 330, 880, 270, 270)]] as const) {
      raise(p, paw, up, .7, -.65, .2 * Math.sin(t / 60), 1.85)
    }
    p.wide = .5 * Math.max(first, second)
    p.hum = Math.max(first, second)
    squint(p, joy)
    p.laugh = joy
    p.open = said
    p.lift += .1 * said
    p.tail += .5 * Math.sin(t / 40) * joy
    ears(p, .07 * Math.sin(t / 70) * joy)
    p.light = hold(t, 0, 760, 200, 400)
  } },
  // Something came off. She feels for it, then decides she likes this too.
  bare: { ms: 1450, line: 'happy', at: 640, peak: 860, play(t, p, side, said) {
    const puzzled = hold(t, 40, 680, 120, 140), joy = hold(t, 620, 1450, 130, 260)
    p.gazeY += .85 * puzzled
    p.nod -= .1 * puzzled
    p.tilt += side * .2 * puzzled
    p.brow = puzzled
    p.hum = puzzled
    p.open = said
    raise(p, side, puzzled, .95 + .1 * Math.sin(t / 58), .65, .45)
    ears(p, .13 * beat(t, 420, 150) + .09 * beat(t, 640, 120))
    squint(p, joy)
    p.laugh = joy
    p.tail += .4 * Math.sin(t / 44) * joy
  } },
  // A locked reward is on trial. She wonders about it and keeps her delight
  // for a real change.
  wish: { ms: 1300, line: 'curious', at: 160, peak: 420, play(t, p, side, said) {
    const k = hold(t, 40, 1240, 120, 260)
    p.gazeY += .85 * k
    p.nod -= .1 * k
    p.tilt += side * .2 * k
    p.brow = k
    p.hum = k
    p.open = said
    ears(p, .13 * beat(t, 420, 150) + .09 * beat(t, 640, 120))
  } },
  // A saved look earns a full twirl.
  twirl: { ms: 1750, line: 'proud', at: 760, peak: 980, play(t, p, side, said) {
    const turn = ease((t - 110) / 760), pride = hold(t, 700, 1750, 130, 300)
    p.spin = side * Math.PI * 2 * (turn < 1 ? turn : 0)
    p.leanX -= .1 * beat(t, 60, 90)
    hop(t, p, 480, .42)
    for (const paw of [-1, 1] as const) {
      raise(p, paw, beat(t, 480, 330), 0, .35)
      raise(p, paw, pride, .5, .45, -.1)
    }
    p.breeze += 1.5 * beat(t, 480, 400) + .3 * pride
    squint(p, pride)
    p.laugh = pride
    p.open = said
    p.nod -= .1 * pride
    ears(p, .22 * beat(t, 480, 330) + .07 * beat(t, 900, 120))
    p.tail += .5 * Math.sin(t / 40) * pride
    p.light = beat(t, 820, 500)
  } },
  // Poked. She squashes like the toy she is.
  boop: { ms: 760, line: 'boop', at: 30, peak: 160, play(t, p, side, said) {
    const k = hold(t, 20, 700, 50, 220)
    p.stretch -= .17 * beat(t, 90, 90) - .09 * beat(t, 250, 100) + .05 * beat(t, 400, 110)
    p.leanX -= .1 * beat(t, 110, 130)
    squint(p, k)
    p.laugh = k
    p.open = said
    ears(p, .15 * beat(t, 130, 100) - .08 * beat(t, 290, 110), .16 * beat(t, 150, 140))
    trail(p, .6 * beat(t, 240, 120))
    p.tilt += side * .07 * k
  } },
  // Spun too fast.
  dizzy: { ms: 1650, line: 'whoa', at: 60, peak: 420, play(t, p, _side, said) {
    const k = hold(t, 30, 1500, 120, 420)
    p.leanZ += .13 * Math.sin(t / 128) * k
    p.sway += .16 * Math.sin(t / 128 + .6) * k
    p.gazeX += .85 * Math.cos(t / 92) * k
    p.gazeY += .85 * Math.sin(t / 92) * k
    p.wide = .7 * k
    p.wow = hold(t, 40, 820, 60, 140)
    p.hum = hold(t, 800, 1500, 100, 220)
    p.open = said
    p.pawLY += .3 * Math.sin(t / 88) * k
    p.pawRY -= .3 * Math.sin(t / 88) * k
    ears(p, .09 * Math.sin(t / 105) * k)
  } },

  // Between visits she keeps herself amused.
  glance: { ms: 1750, peak: 0, play(t, p, side) {
    const first = hold(t, 60, 780, 130, 130), second = hold(t, 760, 1600, 150, 200)
    p.gazeX += side * (first - .8 * second)
    p.gazeY += .35 * first
    p.turn += side * (.2 * first - .16 * second)
    p[side < 0 ? 'earL' : 'earR'] -= side * .1 * beat(t, 260, 130)
  } },
  twitch: { ms: 900, peak: 0, play(t, p, side) {
    const k = beat(t, 150, 75) - .6 * beat(t, 270, 70) + .8 * beat(t, 430, 75) - .4 * beat(t, 550, 80)
    p[side < 0 ? 'earL' : 'earR'] -= side * .17 * k
    p[side < 0 ? 'foldL' : 'foldR'] += .1 * k
  } },
  wonder: { ms: 2300, line: 'curious', at: 240, peak: 0, play(t, p, side, said) {
    const k = hold(t, 60, 2200, 220, 320)
    p.tilt += side * .24 * k
    p.brow = k
    p.wide = .3 * k
    p.hum = k
    p.open = said
    p.gazeX -= side * .35 * k
    p.gazeY += .2 * k
    ears(p, .1 * beat(t, 330, 170), -.1 * k)
  } },
  // Only when she has something on her head to show off.
  show: { ms: 2200, line: 'content', at: 900, peak: 0, play(t, p, side, said) {
    const up = hold(t, 60, 900, 180, 180), joy = hold(t, 880, 2150, 160, 320)
    p.gazeY += .95 * up
    p.gazeX += side * .2 * up
    p.nod -= .09 * up
    p.hat = .13 * Math.sin(t / 68) * hold(t, 320, 1050, 120, 160)
    raise(p, side, up, .9, .65, .4)
    p.turn += side * .28 * (hold(t, 900, 1500, 180, 180) - hold(t, 1480, 2150, 180, 220))
    p.hum = Math.max(up, joy)
    p.open = said
    squint(p, joy)
  } },
  wiggle: { ms: 1500, line: 'giggle', at: 180, peak: 0, play(t, p, _side, said) {
    const k = hold(t, 40, 1420, 140, 240)
    p.leanZ += .06 * Math.sin(t / 74) * k
    p.sway += .07 * Math.sin(t / 74) * k
    p.tail += .75 * Math.sin(t / 37) * k
    ears(p, .06 * Math.sin(t / 74) * k)
    squint(p, k)
    p.laugh = k
    p.open = said
  } },
  wave: { ms: 1900, line: 'happy', at: 260, peak: 0, play(t, p, side, said) {
    const k = hold(t, 60, 1780, 200, 260)
    // It rocks to and from her cheek, and her head leans away to make room.
    raise(p, side, k, .95, .6, .42 + .32 * Math.sin(t / 82), .2)
    p.tilt += side * .11 * k
    p.laugh = k
    p.open = said
    p.blush = .6 * k
    p.lift += .06 * Math.sin(t / 164) * k
  } },
  stretch: { ms: 2700, line: 'yawn', at: 380, peak: 0, play(t, p, side, said) {
    const k = hold(t, 80, 1500, 380, 260), shake = hold(t, 1560, 2300, 90, 260)
    p.stretch += .09 * k
    p.lift += .14 * k
    p.nod -= .17 * k
    p.shutL = p.shutR = hold(t, 260, 1440, 180, 160)
    p.wow = hold(t, 330, 1180, 130, 160)
    p.open = said
    for (const paw of [-1, 1] as const) raise(p, paw, k, .75, .7, .2)
    ears(p, -.07 * k, .2 * k)
    p.turn += side * .13 * Math.sin(t / 44) * shake
    ears(p, .11 * Math.sin(t / 44) * shake)
  } },
  hiccup: { ms: 1250, line: 'hiccup', at: 110, peak: 0, play(t, p, side, said) {
    p.lift += .2 * beat(t, 150, 90)
    p.stretch += .08 * beat(t, 140, 70) - .06 * beat(t, 260, 90)
    const after = hold(t, 180, 1180, 90, 260)
    p.wide = .8 * hold(t, 90, 620, 40, 150)
    p.wow = hold(t, 90, 250, 30, 60)
    p.hum = hold(t, 250, 1180, 60, 200)
    p.open = said
    p.blush = after
    p.gazeX += side * .7 * hold(t, 420, 1100, 120, 200)
    ears(p, .14 * beat(t, 180, 90))
  } },
  // Her back is to the player. She looks over her shoulder, far enough to
  // show the face the player chose.
  peek: { ms: 2500, line: 'curious', at: 520, peak: 0, play(t, p, side, said, chassis, yaw) {
    const k = hold(t, 60, 2350, 440, 440)
    const away = Math.acos(Math.cos(yaw * Math.PI / 180))
    if (chassis === 'racer' || chassis === 'acrobat') {
      // A glance over a stationary wing hides the screen. Bank the jet or
      // fan the wings until the nearer one is clear of both eyes.
      const jet = chassis === 'racer'
      p.spin = side * Math.max(0, away - (jet ? 1 : 1.18)) * k
      p.turn += side * (jet ? .54 : .74) * k
      if (jet) {
        p.leanZ -= side * .1 * k
        trail(p, .32 * k)
      } else {
        ears(p, .25 * k)
        p.lift += .13 * k
      }
    } else {
      const swivel = Math.min(chassis === 'scout' ? 1.13 : 1, Math.max(.6, away - 1.65))
      p.spin = side * swivel * k
      p.turn += side * 1.4 * k
    }
    p.leanZ -= side * .05 * k
    p.tail += .6 * Math.sin(t / 46) * hold(t, 600, 2000, 160, 260)
    p.gazeX += side * .7 * k
    p.hum = hold(t, 480, 1000, 120, 200)
    p.open = said
    ears(p, .1 * beat(t, 560, 160))
  } },
} satisfies Record<string, Act>
export type ActName = keyof typeof acts
const act = (name: ActName): Act => acts[name]

export const reactions = ['wow', 'cheer', 'admire', 'bare', 'wish', 'twirl', 'boop', 'dizzy',
  'listen', 'dash', 'flourish', 'snuggle', 'shine'] as const satisfies readonly ActName[]
export type Reaction = typeof reactions[number]

const signature = { pip: 'cheer', scout: 'listen', racer: 'dash', acrobat: 'flourish' } as const

export interface Scene {
  /** The expression the player chose. She always returns to it. */
  resting: string
  accessory: string
  /** Turntable yaw in degrees, and its speed. */
  yaw: number
  spin: number
  /** Where the cursor is from her face, from -1 to 1 each way. */
  look?: { x: number; y: number }
  /** False with reduced motion or an explicit pause. */
  animated: boolean
}

export interface Voice {
  /** Which timing to follow for the word just begun. */
  readonly take?: number
  /** Speaks if sound is on, and returns the delay in ms until it is heard. */
  say(line: Line, startIn: number, idle: boolean): number
}

// Reduced motion swaps her face for a moment and moves nothing else.
const stillMs = 1100

function rest(p: Pose, resting: string, k = 1) {
  if (resting === 'grin') {
    squint(p, k)
    p.laugh = Math.max(p.laugh, k)
  }
  if (resting === 'wink') p.arcR = Math.max(p.arcR, k)
  if (resting === 'wow') {
    p.wide = Math.max(p.wide, .8 * k)
    p.stars = Math.max(p.stars, k)
    p.wow = Math.max(p.wow, k)
    p.open = Math.max(p.open, .45 * k)
  }
}

/** Decides what Pip is doing on each frame. It holds no timers, so a hidden
 * or paused page stops her where she is and nothing queues up behind it. */
export function performer(voice: Voice, random: () => number = Math.random, body: () => Chassis = () => 'pip') {
  let clock = 0
  let current: { name: ActName; age: number; side: 1 | -1; spoke: number; take: number; idle: boolean; chassis: Chassis } | undefined
  let nextIdle = 2600, quietUntil = 0, sinceTouch = 0
  let nextBlink = 1400, again = false
  let previous: ActName | undefined
  const recent: ActName[] = []
  let shown: Pose = { ...still }, blendFrom: Pose | undefined, blendAge = 0, blendMs = 0
  let gazeX = 0, gazeY = 0, drag = 0

  function leave() {
    // A twirl cut short takes the short way back to the front.
    blendFrom = { ...shown, spin: shown.spin - Math.PI * 2 * Math.round(shown.spin / Math.PI / 2) }
    // Peeking may turn the entire airframe as well as the head. Allow
    // time for both to return without slowing down an interrupted twirl.
    const { turn, spin, pawLX, pawLY, pawLZ, pawRX, pawRY, pawRZ } = blendFrom
    const far = Math.max(Math.hypot(pawLX, pawLY, pawLZ), Math.hypot(pawRX, pawRY, pawRZ))
    const swivel = previous === 'peek' ? 95 * Math.abs(spin) : 0
    blendMs = 110 + Math.max(140 * Math.abs(turn), swivel) + 60 * far
    blendAge = 0
  }

  function start(name: ActName, idle: boolean, animated: boolean, side: 1 | -1 = random() < .5 ? -1 : 1) {
    const { line, at = 0 } = act(name)
    // Idle chatter is occasional. She acts in silence the rest of the time.
    const speaks = line && (!idle || clock >= quietUntil)
    const delay = speaks ? Math.min(140, Math.max(0, voice.say(line, animated ? at : 0, idle))) : 0
    if (speaks) quietUntil = clock + 24000 + 16000 * random()
    current = { name, age: -delay, side, spoke: at, take: speaks ? voice.take ?? 0 : 0, idle, chassis: body() }
    leave()
    previous = name
  }

  function chooseIdle(scene: Scene): ActName {
    const away = Math.cos(scene.yaw * Math.PI / 180) < -.3
    const pool: ActName[] = away ? ['peek', 'peek', 'wiggle', 'twitch']
      : ['glance', 'glance', 'twitch', 'wonder', 'wiggle', 'wave', 'hiccup', 'stretch']
    if (!away && scene.accessory !== 'none' && scene.accessory !== 'scarf') pool.push('show', 'show')
    if (!away && body() !== 'pip') pool.push(signature[body()], signature[body()])
    const fresh = pool.filter(name => name !== previous)
    return fresh[Math.min(fresh.length - 1, Math.floor(random() * fresh.length))]
  }

  function react(name: ActName, animated: boolean) {
    // A poke or a spin never interrupts her delight at a new outfit.
    const busy = current && !current.idle && current.age < act(current.name).ms * .6
    if (busy && (name === 'boop' || name === 'dizzy')) return false
    if (['wow', 'cheer', 'admire', 'bare', 'twirl', 'shine', 'snuggle'].includes(name)) {
      // Avoid both a repeated gesture and a repeated word. The first pick
      // keeps the response that belongs to the item they just touched.
      const fresh = (gesture: ActName) => !recent.some(last => gesture === last || act(gesture).line === act(last).line)
      if (!fresh(name)) {
        const favourites: ActName[] = ['cheer', 'admire', 'wow', 'shine', 'snuggle', signature[body()], signature[body()]]
        const choices = favourites.filter(fresh)
        name = choices[Math.floor(random() * choices.length)]
      }
      recent.unshift(name)
      recent.length = Math.min(3, recent.length)
    }
    start(name, false, animated)
    touch()
    return true
  }

  /** The player is busy with her. Let them look before she starts something. */
  function touch() {
    sinceTouch = 0
    nextIdle = Math.max(nextIdle, clock + 3200)
    if (current?.idle) {
      current = undefined
      leave()
    }
  }

  function motionless(scene: Scene, ms: number) {
    const p = { ...still }
    if (current && !current.idle) {
      current.age += ms
      if (current.age < stillMs) {
        const { play, peak } = act(current.name)
        const sampled = { ...still }
        play(peak, sampled, current.side, .7, current.chassis, scene.yaw)
        for (const key of expression) p[key] = sampled[key]
        shown = p
        return p
      }
    }
    current = undefined
    rest(p, scene.resting)
    shown = p
    return p
  }

  function advance(ms: number, scene: Scene): Pose {
    clock += ms
    if (!scene.animated) return motionless(scene, ms)
    sinceTouch += ms
    if (current) {
      current.age += ms
      if (current.age >= act(current.name).ms) {
        current = undefined
        // Left alone for a while, she settles down.
        nextIdle = clock + (sinceTouch > 60000 ? 11000 : 4200) + 5200 * random()
      }
    } else if (clock >= nextIdle && !scene.spin) {
      const name = chooseIdle(scene)
      // Over the shoulder that is nearer to the player.
      start(name, true, true, name !== 'peek' ? undefined : Math.sin(scene.yaw * Math.PI / 180) > 0 ? -1 : 1)
    }

    const p = { ...still }
    const chassis = body()
    const breath = clock / 1000 * ({ pip: 1, scout: .72, racer: 1.28, acrobat: 1.1 })[chassis]
    p.lift = .085 * Math.sin(breath * 2.1)
    p.sway = .035 * Math.sin(breath * 1.3)
    p.leanZ = .012 * Math.sin(breath * 1.3 + .8)
    p.stretch = .008 * Math.sin(breath * 2.1 - .9)
    p.pawLY = .07 * Math.sin(breath * 2.1 - .9)
    p.pawRY = .07 * Math.sin(breath * 2.1 - 1.5)
    p.earL = .018 * Math.sin(breath * 1.7)
    p.earR = .022 * Math.sin(breath * 1.5 + 1)
    p.tail = .05 * Math.sin(breath * 2.6)
    p.breeze = .28 + .08 * Math.sin(breath * .9)
    if (chassis === 'scout') {
      p.turn += .1 * Math.sin(breath * 1.6)
      p.earL += .085 * Math.sin(breath * 2.4)
      p.earR += .085 * Math.sin(breath * 2.4 + 1)
      p.tilt += .055 * Math.sin(breath * 1.6 - .4)
    } else if (chassis === 'racer') {
      p.leanX += .035
      p.breeze += .25
      p.pawLY += .025 * Math.sin(breath * 7.5)
      p.pawRY -= .025 * Math.sin(breath * 7.5)
      p.tail += .12 * Math.sin(breath * 4.1)
    } else if (chassis === 'acrobat') {
      p.sway += .097 * Math.sin(breath * 1.8)
      p.leanZ += .034 * Math.sin(breath * 1.8 + .5)
      p.pawLY += .08 * Math.sin(breath * 2.4)
      p.pawRY -= .08 * Math.sin(breath * 2.4)
      ears(p, .074 * Math.sin(breath * 3.6))
    }

    if (current) {
      const { line, play } = act(current.name)
      const said = line ? mouthAt(line, current.age - current.spoke, current.chassis, current.take) : 0
      play(Math.max(0, current.age), p, current.side, said, current.chassis, scene.yaw)
    }
    const calm = current ? 1 - Math.max(p.arcL, p.laugh, p.wow, p.hum, p.wide) : 1
    rest(p, scene.resting, ease(calm * 2 - .5))

    // Eye contact while she faces the player, then a little of the head follows.
    const turn = ((scene.yaw + 180) % 360 + 360) % 360 - 180
    const facing = ease((95 - Math.abs(turn)) / 40)
    const wantX = (scene.look?.x ?? 0) * facing - Math.max(-.7, Math.min(.7, turn / 60)) * facing
    const wantY = (scene.look?.y ?? 0) * facing
    const follow = 1 - Math.exp(-ms / 130)
    gazeX += (wantX - gazeX) * follow
    gazeY += (wantY - gazeY) * follow
    const free = current && !current.idle ? .25 : 1
    p.gazeX = Math.max(-1, Math.min(1, p.gazeX + .8 * gazeX * free))
    p.gazeY = Math.max(-1, Math.min(1, p.gazeY + .8 * gazeY * free))
    p.turn += .17 * gazeX * free
    p.nod -= .09 * gazeY * free

    // Ears and scarf trail behind a spin and swing back when it stops.
    drag += (Math.max(-1, Math.min(1, scene.spin / 420)) - drag) * (1 - Math.exp(-ms / 95))
    p.earL += .2 * drag
    p.earR += .2 * drag
    p.foldL += .1 * Math.abs(drag)
    p.foldR += .1 * Math.abs(drag)
    p.breeze += 1.3 * Math.abs(drag)
    p.pawLX -= .22 * Math.abs(drag)
    p.pawRX += .22 * Math.abs(drag)

    if (clock >= nextBlink) {
      const age = clock - nextBlink
      const k = beat(age, 75, 75)
      p.shutL = Math.max(p.shutL, k)
      p.shutR = Math.max(p.shutR, k)
      if (age > 150) {
        again = !again && random() < .22
        nextBlink = clock + (again ? 90 : 2100 + 3400 * random())
      }
    }

    if (blendFrom) {
      blendAge += ms
      const k = ease(blendAge / blendMs)
      for (const key of Object.keys(p) as (keyof Pose)[]) p[key] = blendFrom[key] + (p[key] - blendFrom[key]) * k
      if (k === 1) blendFrom = undefined
    }
    shown = p
    return p
  }

  return {
    react, touch, advance,
    get doing() { return current?.name },
  }
}

export type Performer = ReturnType<typeof performer>

export type Appearance = Omit<Look, 'name'>
/** What Pip wears, with her reaction if the player just changed it. */
export type Outfit = Appearance & { reaction?: Reaction }

/** Which reaction suits an edit. Undefined when nothing visible changed. */
export function reactionTo(before: Appearance, after: Appearance): Reaction | undefined {
  if (bodyOf(before.chassis) !== bodyOf(after.chassis)) return signature[bodyOf(after.chassis)]
  if (before.accessory !== after.accessory) return after.accessory === 'none' ? 'bare' : 'wow'
  if ((before.scarf ?? 'raspberry') !== (after.scarf ?? 'raspberry') && after.accessory !== 'scarf') return 'snuggle'
  if ((before.badge ?? 'star') !== (after.badge ?? 'star')) return 'shine'
  if (before.palette !== after.palette) return 'admire'
  if (before.expression !== after.expression) return after.expression === 'wow' ? 'wow' : 'cheer'
}
