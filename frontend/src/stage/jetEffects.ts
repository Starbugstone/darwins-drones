import type { FlightEvent, Frame } from '../types'
import { readFlightPose, type Outline } from './hitbox'
import { hasJets, readJets } from './jets'
import { amber, clamp, cyan, emptyPose, type Pose, type View } from './replay'

type Context = CanvasRenderingContext2D
type Track = number[][] | Frame[]
/** The followed pilot, the dashed one it is compared with, or anyone else in a group. */
export type JetRole = 'latest' | 'early' | 'other'

// The mouth overlaps the base of the exhaust so there is no seam at high zoom.
const mouth = .94
const ink = '#170f38'
const turn = Math.PI * 2

// The way each puff leaves, in the recorded order. Screen y points down, so
// the jet that pushes Pip up blows towards positive y.
const away = [[0, 1], [0, -1], [1, 0], [-1, 0]] as const

// Every picture lives in one canvas, already turned each way, so a puff is a
// single drawImage. A cell is 128 by 96 pixels along its own direction. The
// cloud and its outline fill 104 by 62 of them and the glow has the rest.
const long = 128, wide = 96, fill = 104 / 128, body = 62 / 96
const cells = [[0, 0], [wide, 0], [2 * wide, 0], [2 * wide, wide]] as const
const block = 2 * wide + long, rowHeight = 2 * wide
const rows: Record<JetRole, number> = { latest: 0, early: 1, other: 2 }
const tones: Record<JetRole, string> = { latest: cyan, early: amber, other: '#cfc4ff' }

function paintAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = 2 * block + wide
  canvas.height = 3 * rowHeight
  const ctx = canvas.getContext('2d')!

  // The dashed pilot has dashed puffs: three separate beads instead of a
  // cone. The two stay apart without colour.
  function outline(role: JetRole, grow: number) {
    ctx.beginPath()
    if (role !== 'early') {
      ctx.moveTo(0, -5 - grow)
      ctx.quadraticCurveTo(34, -9 - grow, 60, -23 - grow)
      ctx.lineTo(60, 23 + grow)
      ctx.quadraticCurveTo(34, 9 + grow, 0, 5 + grow)
      ctx.closePath()
    }
    for (const [u, v, r] of role === 'early' ? [[14, 0, 8], [40, 0, 14], [77, 0, 21]] : [[64, -13, 12], [62, 14, 11], [81, -7, 15], [85, 8, 13], [70, 3, 13]]) {
      ctx.moveTo(u! + r! + grow, v!)
      ctx.arc(u!, v!, r! + grow, 0, turn)
    }
  }

  for (const role of ['latest', 'early', 'other'] as const) {
    const tone = tones[role], top = rows[role] * rowHeight
    const paint = ctx.createLinearGradient(0, 0, 104, 0)
    paint.addColorStop(0, '#ffffff')
    paint.addColorStop(.3, tone)
    paint.addColorStop(1, tone)
    const heat = ctx.createLinearGradient(0, 0, 92, 0)
    heat.addColorStop(0, '#ffffff')
    heat.addColorStop(.55, '#ffffffe6')
    heat.addColorStop(1, '#ffffff00')
    for (let jet = 0; jet < 4; jet++) {
      const [dx, dy] = away[jet]!, [left, down] = cells[jet]!
      const w = dx ? long : wide, h = dx ? wide : long
      for (const hot of [false, true]) {
        ctx.save()
        // The nozzle end of the cell becomes the origin, with u leading away.
        ctx.translate(left + w / 2 + (hot ? block : 0), top + down + h / 2)
        ctx.transform(dx, dy, -dy, dx, 0, 0)
        ctx.translate(-52, 0)
        if (hot) {
          ctx.fillStyle = heat
          ctx.beginPath()
          if (role === 'early') {
            for (const [u, r] of [[14, 4], [40, 8], [75, 12]] as const) {
              ctx.moveTo(u + r, 0)
              ctx.arc(u, 0, r, 0, turn)
            }
          } else {
            ctx.moveTo(0, -4)
            ctx.quadraticCurveTo(54, -22, 92, 0)
            ctx.quadraticCurveTo(54, 22, 0, 4)
          }
          ctx.fill()
        } else {
          ctx.shadowColor = tone
          // Small enough to fade out inside the cell. A cut edge would show.
          ctx.shadowBlur = 10
          outline(role, 6)
          ctx.fillStyle = ink
          ctx.fill()
          ctx.shadowBlur = 0
          outline(role, 0)
          ctx.fillStyle = paint
          ctx.fill()
        }
        ctx.restore()
      }
    }
    // A round wisp of gas, then the wide glow behind a strong push.
    const x = 2 * block + wide / 2, y = top + wide / 2
    const wisp = ctx.createRadialGradient(x, y, 0, x, y, wide / 2)
    wisp.addColorStop(0, '#ffffff')
    wisp.addColorStop(.4, tone)
    wisp.addColorStop(.66, tone)
    wisp.addColorStop(.76, ink + '99')
    wisp.addColorStop(1, ink + '00')
    ctx.fillStyle = wisp
    ctx.fillRect(x - wide / 2, y - wide / 2, wide, wide)
    const flare = ctx.createRadialGradient(x, y + wide, 0, x, y + wide, wide / 2)
    flare.addColorStop(0, tone + 'cc')
    flare.addColorStop(.45, tone + '55')
    flare.addColorStop(1, tone + '00')
    ctx.fillStyle = flare
    ctx.fillRect(x - wide / 2, y + wide / 2, wide, wide)
  }
  return canvas
}

function noise(k: number, jet: number) {
  let n = Math.imul((k + 1) ^ Math.imul(jet + 1, 0x9e3779b1), 0x85ebca6b)
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

// Without gravity most pushes in a real flight are below a third of full power,
// so those have to read at a glance. A tenth, a fifth, half and full power are
// about .8, 1, 1.7 and 2.7 times her radius long.
const puffLength = (power: number) => .6 + 2.1 * power
const puffWidth = (power: number) => .42 + .89 * power ** .9
const puffLight = (power: number) => .72 + .28 * power ** .5
// The others in a group stay calmer than the pilot in front.
const distantLight = (power: number) => .4 + .5 * power
// Nothing slows Pip, so a jet at 1% moves her by her own width in three seconds.
// She has to show it. Only the fading rest of a jet that went off counts as off.
const idle = .005
/** Small views keep the puffs of the followed pilots large enough to see. */
const puffScale = (radius: number) => Math.max(radius, 9.5)
/** Room beside the body for a puff of up to half power. */
export const puffRoom = (radius: number) => puffScale(radius) * 1.3

const stepMs = 45
const wispMs = 300
const strong = .6

/** The most pilots with puffs in one picture, the one in front included. */
export const puffCrowd = 128

/** Whether pilot `i` of a group has puffs. In a larger group the choice follows
 * her place in the recording, so it holds for the whole flight. It is spread
 * evenly, also over the three colours the pilots behind the first one take in
 * turn. Otherwise a group of 384 would have puffs on one colour only. */
export function hasPuffs(i: number, count: number) {
  if (!i || count <= puffCrowd) return true
  const others = count - 1, colour = (i - 1) % 3
  const place = Math.floor((i - 1) / 3) + colour * Math.floor(others / 3) + Math.min(colour, others % 3)
  return place * (puffCrowd - 1) % others < puffCrowd - 1
}

/** Paints a puff of gas at each working jet. The recording gives the power and
 * the clock gives the rest, so nothing is kept from one frame to the next: the
 * same moment always has the same picture, paused or played either way.
 *
 * It paints under what the canvas already holds. A gate, a mark from a hit and
 * everything the stage draws later all stay in front. */
export function jetEffects() {
  let atlas: HTMLCanvasElement | undefined
  let ctx: Context, view: View, course: Outline
  let radius = 0, time = 0, moving = false
  const now = [0, 0, 0, 0], then = [0, 0, 0, 0]
  const emitted = emptyPose()

  // `start` is the nozzle and both sizes include the outline but not the glow.
  function cone(role: JetRole, hot: boolean, jet: number, x: number, y: number, start: number, length: number, width: number) {
    const [dx, dy] = away[jet]!, [left, top] = cells[jet]!
    const along = start + length / 2
    length /= fill
    width /= body
    const w = dx ? length : width, h = dx ? width : length
    ctx.drawImage(atlas!, left + (hot ? block : 0), rows[role] * rowHeight + top, dx ? long : wide, dx ? wide : long,
      x + dx * along - w / 2, y + dy * along - h / 2, w, h)
  }

  function round(role: JetRole, x: number, y: number, size: number, flare = false) {
    ctx.drawImage(atlas!, 2 * block, rows[role] * rowHeight + (flare ? wide : 0), wide, wide, x - size / 2, y - size / 2, size, size)
  }

  // What left the nozzles a moment ago. It keeps going while the jet is on,
  // then thins out once the power drops.
  function wisps(role: JetRole, track: Track, pose: Pose, scale: number, opacity: number, events?: FlightEvent[]) {
    for (let k = Math.floor(time / stepMs); k >= 0; k--) {
      const t = k * stepMs, q = (time - t) / wispMs
      if (q >= 1) return
      if (!readJets(then, track, t, true)) continue
      readFlightPose(emitted, track, t, true, course, events)
      if (emitted.index < 0) return
      // Gas mostly keeps up with her. Left where it was made, it would sit
      // under her whenever she slows down.
      const x = view.x(pose.x + (emitted.x - pose.x) * .35)
      const y = view.y(pose.y + (emitted.y - pose.y) * .35)
      for (let jet = 0; jet < 4; jet++) {
        const power = then[jet]!
        if (power < .05) continue
        const [dx, dy] = away[jet]!
        const side = noise(k, jet) - .5, length = scale * puffLength(power)
        const reach = radius + length * (.5 + .7 * q), off = side * scale * puffWidth(power) * (.3 + .7 * q)
        ctx.globalAlpha = opacity * (.12 + .6 * power ** 1.5) * (1 - q) ** 1.5
        round(role, x + dx * reach + dy * off, y + dy * reach + dx * off, scale * (.35 + .5 * power) * (.7 + .7 * q))
        if (power < strong || (k + jet) % 2) continue
        const far = radius + length * (.7 + 1.1 * q), drift = side * scale * 2.2 * q
        ctx.globalAlpha = opacity * (1 - q)
        round(role, x + dx * far + dy * drift, y + dy * far + dx * drift, scale * .4)
      }
    }
  }

  return {
    begin(context: Context, camera: View, size: number, cave: Outline, timeMs: number, animated: boolean) {
      ctx = context
      view = camera
      course = cave
      radius = size
      time = timeMs
      moving = animated
      ctx.save()
      ctx.globalCompositeOperation = 'destination-over'
    },

    /** Add the pilot in front first. Without motion each power is held until the next sample. */
    add(track: Track, pose: Pose, role: JetRole, opacity = 1, events?: FlightEvent[]) {
      if (pose.index < 0 || pose.ended || !hasJets(track)) return
      const scale = role === 'other' ? Math.max(radius * .8, 6.5) : puffScale(radius)
      const x = view.x(pose.x), y = view.y(pose.y), margin = radius + 4 * scale
      if (x < -margin || x > view.width + margin || y < -margin || y > view.height + margin) return
      atlas ??= paintAtlas()
      // Crowd sprites have no separate hardware. Start their puffs under the shell.
      const start = radius * (role === 'other' ? .6 : mouth)
      if (readJets(now, track, time, moving)) {
        for (let jet = 0; jet < 4; jet++) {
          const power = now[jet]!
          if (power < idle) continue
          let length = scale * puffLength(power), width = scale * puffWidth(power)
          if (!moving) {
            length *= .85
            width *= .85
          } else if (role !== 'other') {
            const beat = time * .043 + jet * 1.9
            length *= 1 + .05 * Math.sin(beat) + .04 * Math.sin(beat * 2.3)
            width *= 1 + .05 * Math.sin(beat * 1.6)
          }
          const light = opacity * clamp(.2 + power / .05, 0, 1)
          if (role !== 'other') {
            ctx.globalAlpha = light * power ** .5
            cone(role, true, jet, x, y, start, length, width)
          }
          ctx.globalAlpha = light * (role === 'other' ? distantLight(power) : puffLight(power))
          cone(role, false, jet, x, y, start, length, width)
          if (role === 'other' || power < strong) continue
          const [dx, dy] = away[jet]!, middle = start + length * .6
          ctx.globalAlpha = light * (power - strong) / (1 - strong)
          round(role, x + dx * middle, y + dy * middle, length * 1.5, true)
        }
      }
      if (moving && role !== 'other') wisps(role, track, pose, scale, opacity, events)
    },

    end() {
      ctx.restore()
    },
  }
}

/** The roots sit behind the shell, deep enough to stay attached as Pip leans.
 * The four exhaust ports stay aligned with the axes of thrust. */
export function nozzles(ctx: Context, x: number, y: number, radius: number) {
  ctx.save()
  ctx.transform(radius, 0, 0, radius, x, y)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const metal = ctx.createLinearGradient(0, -.14, 0, .14)
  metal.addColorStop(0, '#6575c6')
  metal.addColorStop(.32, '#efffff')
  metal.addColorStop(.65, '#88a3dd')
  metal.addColorStop(1, '#475094')
  for (let i = 0; i < 4; i++) {
    // A tapered socket, with a dark collar and a strip of light at the lip.
    ctx.beginPath()
    ctx.moveTo(.35, -.15)
    ctx.lineTo(.79, -.11)
    ctx.lineTo(.89, -.075)
    ctx.lineTo(mouth, -.12)
    ctx.lineTo(mouth, .12)
    ctx.lineTo(.89, .075)
    ctx.lineTo(.79, .11)
    ctx.lineTo(.35, .15)
    ctx.closePath()
    ctx.fillStyle = metal
    ctx.fill()
    ctx.strokeStyle = ink
    ctx.lineWidth = clamp(1.3 / radius, .035, .1)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(mouth, -.105)
    ctx.lineTo(mouth, .105)
    ctx.lineWidth = .12
    ctx.stroke()
    ctx.strokeStyle = '#9bffff'
    ctx.lineWidth = .055
    ctx.stroke()
    ctx.rotate(Math.PI / 2)
  }
  ctx.restore()
}
