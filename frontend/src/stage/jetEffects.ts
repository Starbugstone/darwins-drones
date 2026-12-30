import type { FlightEvent, Frame, Tape } from '../types'
import { readFlightPose } from './hitbox'
import { hasJets, readJets } from './jets'
import { amber, clamp, cyan, emptyPose, type Pose, type View } from './replay'

type Context = CanvasRenderingContext2D
type Track = number[][] | Frame[]
type Outline = Pick<Tape, 'floor' | 'roof' | 'length'>
/** The followed pilot, the dashed one it is compared with, or anyone else in a group. */
export type JetRole = 'latest' | 'early' | 'other'

const ink = '#170f38'
const turn = Math.PI * 2

// The way each puff leaves, in the recorded order. Screen y points down, so
// the jet that pushes Pip up blows towards positive y.
const away = [[0, 1], [0, -1], [1, 0], [-1, 0]] as const

// Every picture lives in one canvas, already turned each way, so a puff is a
// single drawImage. A cell is 128 by 64 pixels along its own direction. The
// cloud and its outline fill 104 by 52 of them and the glow has the rest.
const long = 128, wide = 64, fill = 104 / 128, body = 52 / 64
const cells = [[0, 0], [wide, 0], [2 * wide, 0], [2 * wide, wide]] as const
const block = 2 * wide + long
const rows: Record<JetRole, number> = { latest: 0, early: 1, other: 2 }
const tones: Record<JetRole, string> = { latest: cyan, early: amber, other: '#cfc4ff' }

function paintAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = 2 * block + wide
  canvas.height = 3 * long
  const ctx = canvas.getContext('2d')!

  // The dashed pilot has dashed puffs: three separate beads instead of a
  // cone. The two stay apart without colour.
  function outline(role: JetRole, grow: number) {
    ctx.beginPath()
    if (role !== 'early') {
      ctx.moveTo(0, -5 - grow)
      ctx.lineTo(62, -14 - grow)
      ctx.lineTo(62, 14 + grow)
      ctx.lineTo(0, 5 + grow)
      ctx.closePath()
    }
    for (const [u, v, r] of role === 'early' ? [[9, 0, 7], [37, 0, 12], [78, 0, 20]] : [[66, -9, 11], [66, 9, 11], [84, 0, 14]]) {
      ctx.moveTo(u! + r! + grow, v!)
      ctx.arc(u!, v!, r! + grow, 0, turn)
    }
  }

  for (const role of ['latest', 'early', 'other'] as const) {
    const tone = tones[role], top = rows[role] * long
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
            for (const [u, r] of [[9, 4], [37, 7], [76, 12]] as const) {
              ctx.moveTo(u + r, 0)
              ctx.arc(u, 0, r, 0, turn)
            }
          } else {
            ctx.moveTo(0, -4)
            ctx.quadraticCurveTo(50, -13, 92, 0)
            ctx.quadraticCurveTo(50, 13, 0, 4)
          }
          ctx.fill()
        } else {
          ctx.shadowColor = tone
          ctx.shadowBlur = 11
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
    const x = 2 * block + wide / 2, y = top + wide / 2
    const wisp = ctx.createRadialGradient(x, y, 0, x, y, wide / 2)
    wisp.addColorStop(0, '#ffffff')
    wisp.addColorStop(.4, tone)
    wisp.addColorStop(.66, tone)
    wisp.addColorStop(.76, ink + '99')
    wisp.addColorStop(1, ink + '00')
    ctx.fillStyle = wisp
    ctx.fillRect(x - wide / 2, y - wide / 2, wide, wide)
  }
  return canvas
}

function noise(k: number, jet: number) {
  let n = Math.imul((k + 1) ^ Math.imul(jet + 1, 0x9e3779b1), 0x85ebca6b)
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

// A fifth, half and full power are about .7, 1.4 and 2.4 times her radius
// long. Untrained pilots hold every jet near half, so that has to stay modest.
const puffLength = (power: number) => 2.4 * power ** .8
const puffWidth = (power: number) => .3 + .66 * power
// Below this a jet is idling and its puff would be less than a pixel.
const idle = .015

const stepMs = 45
const wispMs = 300
const strong = .6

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
    ctx.drawImage(atlas!, left + (hot ? block : 0), rows[role] * long + top, dx ? long : wide, dx ? wide : long,
      x + dx * along - w / 2, y + dy * along - h / 2, w, h)
  }

  function wisp(role: JetRole, x: number, y: number, size: number) {
    ctx.drawImage(atlas!, 2 * block, rows[role] * long, wide, wide, x - size / 2, y - size / 2, size, size)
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
        ctx.globalAlpha = opacity * (.2 + .5 * power) * (1 - q) ** 1.5
        wisp(role, x + dx * reach + dy * off, y + dy * reach + dx * off, scale * (.35 + .5 * power) * (.7 + .7 * q))
        if (power < strong || (k + jet) % 2) continue
        const far = radius + length * (.7 + 1.1 * q), drift = side * scale * 2.2 * q
        ctx.globalAlpha = opacity * (1 - q)
        wisp(role, x + dx * far + dy * drift, y + dy * far + dx * drift, scale * .34)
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
      // Small views keep the puffs large enough to see.
      const scale = role === 'other' ? Math.max(radius * .8, 4.5) : Math.max(radius, 7)
      const x = view.x(pose.x), y = view.y(pose.y), margin = radius + 4 * scale
      if (x < -margin || x > view.width + margin || y < -margin || y > view.height + margin) return
      atlas ??= paintAtlas()
      if (readJets(now, track, time, moving)) {
        for (let jet = 0; jet < 4; jet++) {
          const power = now[jet]!
          if (power < idle) continue
          let length = scale * puffLength(power), width = scale * puffWidth(power)
          if (!moving) {
            length *= .7
            width *= .75
          } else if (role !== 'other') {
            const beat = time * .043 + jet * 1.9
            length *= 1 + .05 * Math.sin(beat) + .04 * Math.sin(beat * 2.3)
            width *= 1 + .05 * Math.sin(beat * 1.6)
          }
          const light = opacity * clamp(power / .08, 0, 1)
          if (role !== 'other') {
            ctx.globalAlpha = light * power
            cone(role, true, jet, x, y, radius, length, width)
          }
          ctx.globalAlpha = light * (.66 + .34 * power)
          cone(role, false, jet, x, y, radius, length, width)
        }
      }
      if (moving && role !== 'other') wisps(role, track, pose, scale, opacity, events)
    },

    end() {
      ctx.restore()
    },
  }
}

/** The four nozzles sit on the ring and stay level while Pip leans. */
export function nozzles(ctx: Context, x: number, y: number, radius: number) {
  if (radius < 9) return
  const inner = radius * .86, outer = radius * 1.05, half = radius * .13
  ctx.save()
  ctx.beginPath()
  for (const [dx, dy] of away) {
    ctx.moveTo(x + dx * inner + dy * half * .6, y + dy * inner + dx * half * .6)
    ctx.lineTo(x + dx * outer + dy * half, y + dy * outer + dx * half)
    ctx.lineTo(x + dx * outer - dy * half, y + dy * outer - dx * half)
    ctx.lineTo(x + dx * inner - dy * half * .6, y + dy * inner - dx * half * .6)
    ctx.closePath()
  }
  ctx.lineJoin = 'round'
  ctx.lineWidth = clamp(radius * .1, 1.5, 3)
  ctx.strokeStyle = ink
  ctx.stroke()
  ctx.fillStyle = '#e6ecff'
  ctx.fill()
  ctx.restore()
}
