import { hubs } from './flightBody'
import type { Joint, PipMesh } from './pip'
import { outcomeMs, type PipPerformance } from './reaction'
import { clamp } from './replay'

// Local transforms in Pip's 100-unit portrait. Missing joints are folded
// away (e.g. the open eyes while the happy crescent lids are showing).
type Matrix = [number, number, number, number, number, number]
export type PipPose = Partial<Record<Joint, Matrix>>

function pivot(x: number, y: number, dx = 0, dy = 0, angle = 0, width = 1, height = width): Matrix {
  const c = Math.cos(angle), s = Math.sin(angle)
  return [c * width, s * width, -s * height, c * height,
    x + dx - c * width * x + s * height * y, y + dy - s * width * x - c * height * y]
}

function attach([a, b, c, d, x, y]: Matrix, [u, v, w, h, i, j]: Matrix): Matrix {
  return [a * u + c * v, b * u + d * v, a * w + c * h, b * w + d * h, a * i + c * j + x, b * i + d * j + y]
}

function ease(t: number) {
  const f = clamp(t, 0, 1)
  return f * f * (3 - 2 * f)
}

function beat(t: number, peak: number, span: number) {
  return ease(1 - Math.abs(t - peak) / span)
}

// Only the little joints and the portrait move. The recorded centre,
// heading and timing still come from the engine on every body.
const motions = {
  pip: { pace: 1, ear: 1, bounce: 1, kick: 1, tilt: .023, hop: 94 },
  scout: { pace: .7, ear: .36, bounce: .6, kick: .57, tilt: .045, hop: 136 },
  racer: { pace: 1.35, ear: .43, bounce: .84, kick: 1.18, tilt: .016, hop: 61 },
  acrobat: { pace: 1.14, ear: .69, bounce: 1.25, kick: 1.12, tilt: .066, hop: 112 },
}

// All beats are sampled from the tape, including secondary motion. Seeking,
// repeating a frame and switching renderers never advance an animation.
export function posePip(model: PipMesh, expression: string | undefined, frame: PipPerformance) {
  const { mood, intensity } = frame
  const moving = frame.animated && (!frame.ended || frame.endingBeat)
  const age = moving ? frame.ageMs : 120
  // Ease the last syllable into the same still expression seen on a seek.
  const settle = frame.ended && moving ? ease((age - 450) / (outcomeMs - 450)) : 0
  const motion = motions[model.chassis]
  const t = moving ? frame.timeMs * (1 - settle) * motion.pace : 0
  const joy = mood === 'happy' || mood === 'proud'
  const win = mood === 'proud', impact = mood === 'surprised'
  const sad = mood === 'sad', tired = mood === 'tired'
  const focus = mood === 'focus'
  const wow = focus && expression === 'wow', wink = focus && expression === 'wink'
  const grin = focus && expression === 'grin'
  const strength = .62 + .38 * intensity
  const recovery = moving && !frame.ended ? ease((age - 390) / 275) : 0
  const lift = joy ? strength * (1 - .68 * recovery) : 0
  const sink = sad || tired ? strength * (1 - .86 * recovery) : 0
  const recoil = impact ? strength * (moving ? .42 + .58 * beat(age, 48, 132) : .65) : 0
  const hop = joy && moving ? motion.bounce * (beat(age, motion.hop, 122) + .58 * beat(age, 264, 98)) : 0
  const flutter = moving ? Math.sin(t / 144) : 0
  const bob = moving ? Math.sin(t / 275) : 0
  const nod = 2.5 * sink - 1.6 * lift - 1.9 * hop + .75 * bob
  const head = pivot(52, 53, -2.8 * recoil, nod + 1.2 * recoil, .092 * sink - .065 * lift - .14 * recoil + motion.tilt * bob, 1.055)
  const face = (x: number, y: number, dx: number, dy: number, angle: number, w: number, h = w) =>
    attach(head, pivot(x, y, dx, dy, angle, w, h))
  const pose: PipPose = {
    shell: head,
    pin: face(46, 75, 0, 0, .24 * hop, 1 + .18 * lift),
    hat: face(48, 28, -.9 * recoil, -1.6 * hop, .045 * flutter + .12 * recoil, 1),
    motor: pivot(50, 81, .7 * bob, -.8 * bob - .85 * hop),
  }

  // The hooked ear chases the upright ear. The scarf catches up later
  // still, opening into two tails on the second syllable of the cheer.
  const flick = (delay: number) => moving ? beat(age, 118 + delay, 102) - .42 * beat(age, 252 + delay, 123) : 0
  const perk = .38 * lift + .28 * recoil
  if (model.chassis === 'pip') {
    pose.earL = face(40, 35, 0, 0, motion.ear * (perk - .77 * sink + .085 * flutter + .3 * flick(45) * (lift + recoil)), 1)
    pose.earR = face(65, 34, 0, 0, motion.ear * (-.62 * perk + 1.25 * sink - .08 * bob - .2 * flick(0) * (lift + recoil)), 1)
  } else if (model.chassis === 'scout') {
    pose.earR = face(73, 27, 0, 0, -.2 * bob + .52 * recoil - .26 * lift, 1, 1 + .21 * hop - .12 * sink)
  } else {
    for (const sign of [-1, 1]) {
      const high = model.chassis === 'acrobat'
      const sweep = high ? .12 * flutter - .16 * hop + .16 * sink : .07 * bob + .17 * recoil
      pose[sign < 0 ? 'earL' : 'earR'] = pivot(50 + sign * 18, high ? 53 : 64,
        0, -hop - recoil, sign * sweep, high ? .94 + .14 * flutter : 1, 1)
    }
  }
  pose.tail = pivot(39, 67, 1.6, 0, -.12 + .12 * flutter - .23 * sink - .18 * hop, .96)
  pose.scarf = pivot(39, 67, 1, 0, .1 * bob - .51 * sink + .22 * lift + .14 * recoil, .96)
  for (const sign of [-1, 1]) {
    const kick = joy && moving ? motion.kick * beat(age, sign < 0 ? 231 : motion.hop, 160) : 0
    const paw = sign < 0 ? 'pawL' : 'pawR'
    if (model.chassis === 'scout') {
      pose[paw] = pivot(50 + hubs.scout.radius * sign, hubs.scout.height, -.8 * sign * recoil, sign * 1.15 * bob - 3.6 * kick + 1.65 * sink,
        sign * (.09 * flutter - .15 * kick), 1 + .035 * recoil, 1 - .13 * recoil)
    } else if (model.chassis === 'racer') {
      const x = 50 + hubs.racer.radius * sign, y = hubs.racer.height
      const jet = pivot(x, y, -sign * 1.2 * recoil, -.7 + sign * .7 * bob - 3.37 * kick + 1.8 * sink, -.22 * sign * kick)
      pose[paw] = jet
      pose[sign < 0 ? 'rotorL' : 'rotorR'] = attach(jet, pivot(x, y, 0, 0, sign * (t / 220 + hop)))
    } else if (model.chassis === 'acrobat') {
      pose[paw] = pivot(50 + 18 * sign, 58, 0, .94 * sink + 1.5 * flutter,
        sign * (-.22 * flutter + .24 * kick - .15 * sink), .9 - .14 * flutter, .98 + .12 * hop)
    } else {
      pose[paw] = pivot(50 + 25 * sign, 78,
        -sign * (2 * sink + 3 * recoil), -1.3 + sign * 1.4 * flutter - 8 * kick - 3.8 * recoil + 2.7 * sink,
        sign * (.21 * sink - .44 * kick + .08 * bob))
    }
  }

  const screen = (x: number, y: number, dx: number, dy: number, angle: number, w: number, h = w) =>
    face(x + model.screenX, y, dx, dy, angle, w, h)
  // Quick changes of gaze punctuated by a blink and an occasional double.
  const cycle = t % 5720
  const blink = focus ? Math.max(beat(cycle, 1210, 96), beat(cycle, 3750, 90), beat(cycle, 3940, 72)) : 0
  const glance = ease((cycle - 530) / 115) - ease((cycle - 1020) / 136)
  const gazeX = focus ? 1.2 * bob + 1.1 - 3.3 * glance : impact ? -1.1 : 0
  const gazeY = focus ? .85 * flutter + 1.3 * glance : 2.2 * sink - .7 * lift
  const laugh = grin || (win ? moving && age > 260 && age < 465 : joy && (!moving || frame.ended || age < 338))
  const squeeze = (impact && moving && age > 124) ? beat(age, 162, 46) : 0
  for (const left of [true, false]) {
    const x = left ? 49 : 70, sign = left ? -1 : 1
    if (!left && wink) {
      pose.wink = head
    } else if (laugh || blink > .83 || squeeze > .6 || tired) {
      pose[left ? 'lidL' : 'lidR'] = screen(x, 47.5, 0, .65 * sink, -.08 * sign, 1, tired ? -.66 : laugh ? 1.22 : .34)
    } else {
      const w = wow || impact ? 1.44 : win ? 1.27 : 1
      const h = (1 - .36 * sink - .13 * lift + .06 * recoil) * (1 - .82 * blink - .85 * squeeze)
      const eye = screen(x, 47.5, gazeX, gazeY, .18 * sign * sink, w, h)
      pose[left ? 'eyeL' : 'eyeR'] = eye
      if (impact) {
        pose[left ? 'irisL' : 'irisR'] = attach(eye, pivot(x + model.screenX, 47.5, .47, -.11, 0, 1 - .36 * recoil))
      } else if (wow || joy || sad) {
        const size = win ? 1.45 + .29 * flutter : 1
        pose[left ? 'glintL' : 'glintR'] = attach(eye, pivot(x + model.screenX + 1.3, 49.1, 0, 0, .2 * flutter, size))
      }
    }
    if (!focus) {
      pose[left ? 'browL' : 'browR'] = screen(x, 39.5, 0, 2.5 * sink - 1.1 * recoil + (laugh ? 2 : 0),
        sign * (.56 * sink + .07 * lift), 1.06, 1.15)
    }
    pose[left ? 'cheekL' : 'cheekR'] = screen(x + sign * 4, 56, sign * recoil, (laugh ? -2.6 : -.42) * lift + .7 * sink,
      sign * .12, 1 + .3 * lift)
    if (joy) {
      const sparkle = .61 * lift + (moving ? .57 * beat(age, left ? 109 : 203, 140) + .34 * settle : .34)
      pose[left ? 'shineL' : 'shineR'] = screen(left ? 24 : 87, left ? 37 : 52, 0, 0, .34 * flutter, sparkle)
    }
  }

  // Keep the expression tied to the event even when a different take plays
  // or the voice is muted. A still frame never depends on audio playback.
  if (grin) {
    pose.laugh = screen(59.5, 55, 0, 0, 0, 1, .9 + .09 * flutter)
  } else if (joy) {
    const chirp = !moving ? .68 : win
      ? beat(age, 28, 41) + beat(age, 93, 34) + beat(age, 172, 65)
      : beat(age, 30, 50) + beat(age, 127, 67)
    pose.laugh = screen(59.5, 55, 0, laugh ? -.3 : .69, -.075 * hop, 1, .63 + .48 * (chirp + .68 * settle))
  } else if (impact || wow) {
    const open = impact && moving ? beat(age, 44, 96) + .58 * beat(age, 144, 43) : 0
    pose.gasp = screen(59.5, 55, gazeX * .4, impact ? 1.3 : .5, 0, impact ? 1.5 : 1, 1 + .39 * open)
  } else if (sad || tired) {
    const sigh = !moving ? 0 : sad ? beat(age, 84, 146) : beat(age, 42, 75) + beat(age, 160, 74)
    pose.frown = screen(59.5, 58, 0, .5 + sigh, -.06 * sink, .74 + .26 * sink - .24 * sigh, .42 + .78 * sink + .25 * sigh)
    if (sad && recovery < .96) pose.tear = screen(44, 53, -1, 1 + 3 * recovery, .14, 1 - recovery)
  } else {
    pose.smile = screen(59.5, 55, gazeX * .5, .45 * gazeY, 0, 1.06, 1 + .1 * flutter)
  }

  fitToDisc(model, pose)
  return pose
}

// Constrain each joint independently, allowing a unit for filtered edges.
// Rotating the resulting portrait preserves the distance to the centre.
function fitToDisc(model: PipMesh, pose: PipPose) {
  const p = model.positions
  for (const part of model.parts) {
    const m = pose[part.joint]
    if (!m) continue
    const [a, b, c, d, tx, ty] = m
    let r2 = 0
    for (let i = part.start; i < part.end; i += 3) {
      const x = p[i]!, y = p[i + 1]!
      r2 = Math.max(r2, (a * x + c * y + tx - 50) ** 2 + (b * x + d * y + ty - 50) ** 2)
    }
    if (r2 > 49 ** 2) {
      const k = 49 / Math.sqrt(r2)
      pose[part.joint] = [a * k, b * k, c * k, d * k, 50 + k * (tx - 50), 50 + k * (ty - 50)]
    }
  }
}
