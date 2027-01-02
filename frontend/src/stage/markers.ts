import { gateRay, lookRange, ringRange, sensorActivity, sensorColor, travelRay } from '../sensors'
import type { Frame } from '../types'
import type { GateCue } from './gates'
import { flightRadius, radius as bodyRadius } from './hitbox'
import { amber, clamp, cyan, gateScale, type Camera, type Pose, type ReplayNames, type View } from './replay'

type Context = CanvasRenderingContext2D
const solid: number[] = []
const broken = [6, 5]
const short = [3, 2]
const turn = Math.PI * 2

export function stamp(ctx: Context, image: HTMLCanvasElement, x: number, y: number, size: number, angle: number, quality: ImageSmoothingQuality = 'medium') {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-angle)
  ctx.imageSmoothingQuality = quality
  ctx.drawImage(image, -size / 2, -size / 2, size, size)
  ctx.restore()
}

/** The picture halved until it is less than twice as wide as it will be drawn.
 * At medium quality a browser makes these smaller copies itself, but again
 * for every single pilot. The ones made here are kept in `copies`, largest
 * first, and drawn at low quality they look the same. */
export function smaller(copies: HTMLCanvasElement[], pixels: number) {
  let k = 0
  while (copies[k]!.width >= 2 * pixels && copies[k]!.width > 14) {
    if (!copies[++k]) {
      const image = copies[k - 1]!, half = document.createElement('canvas')
      half.width = image.width / 2
      half.height = image.height / 2
      half.getContext('2d')!.drawImage(image, 0, 0, half.width, half.height)
      copies.push(half)
    }
  }
  return copies[k]!
}

// Dim neighbouring pilots smoothly without changing their size, track or
// identity. Include a small margin around the pointer on narrow screens.
export function crowdOpacity(distance: number, radius: number) {
  return .24 + .76 * clamp((distance - 1.5 * radius) / (radius * 1.5 + 10), 0, 1)
}

export function marker(ctx: Context, x: number, y: number, radius: number, style: 'above' | 'below' | 'early' | 'overlap', reduced: boolean, crowd = false, lift = 0) {
  ctx.save()
  ctx.translate(x, y)
  const early = style === 'early' || style === 'overlap'
  const color = early ? amber : cyan
  const weight = clamp(radius * .12, crowd ? 1.6 : 1, 1.8)
  ctx.lineWidth = weight + 2
  ctx.strokeStyle = '#06122f'
  ctx.shadowColor = color
  ctx.shadowBlur = reduced ? 0 : 9
  ctx.setLineDash(early ? radius < 14 ? short : broken : solid)
  ctx.fillStyle = early ? '#15102aba' : '#061029ec'
  ctx.beginPath()
  // Only separate the dashes when both pilots share the same ring.
  ctx.arc(0, 0, style === 'overlap' ? radius + 3 : radius, 0, turn)
  ctx.fill()
  ctx.stroke()
  ctx.shadowBlur = 0
  ctx.lineWidth = weight
  ctx.strokeStyle = color
  ctx.stroke()
  if (!early) {
    // Keep the pointer legible in wide views, flipping it near the roof.
    // `lift` leaves room for a puff between the two.
    const side = style === 'below' ? 1 : -1
    const half = crowd ? 8 : 5
    const back = side * (radius + lift + (crowd ? 13 : 8))
    ctx.fillStyle = '#efffff'
    ctx.strokeStyle = '#07132e'
    ctx.lineJoin = 'round'
    ctx.lineWidth = crowd ? 3 : 2
    ctx.beginPath()
    ctx.moveTo(-half, back)
    if (crowd) ctx.lineTo(0, back - side * 2)
    ctx.lineTo(half, back)
    ctx.lineTo(0, side * (radius + lift + (crowd ? 3 : 2)))
    ctx.closePath()
    ctx.stroke()
    ctx.fill()
    // Beside the ring these ticks would pass for two more puffs.
    if (!lift && (radius < 10 || crowd)) {
      ctx.beginPath()
      const reach = radius + (crowd ? 10 : 8)
      ctx.moveTo(-reach, 0)
      ctx.lineTo(-radius - 4, 0)
      ctx.moveTo(radius + 4, 0)
      ctx.lineTo(reach, 0)
      if (crowd) {
        ctx.lineWidth = 5
        ctx.stroke()
        ctx.lineWidth = 2.5
      }
      ctx.strokeStyle = color
      ctx.stroke()
    }
  }
  ctx.restore()
}

// Walk the two openings in order in each direction so moving a name away
// from one crest cannot put it back on the other one.
export function labelX(camera: Camera, x: number, y: number, half = 40) {
  const { view, zoom } = camera
  const scale = gateScale(view.width, zoom > 1) * zoom
  const pad = half + 4
  const origin = clamp(x, pad, view.width - pad)
  // Gates in a hook aren't sorted by x. A horizontal gate can also be
  // wider than its number. Try another label slot if either is occupied.
  if (view.level) {
    for (const [i, g] of view.gates.entries()) {
      const b = view.badges[i]
      if (b.opacity && Math.abs(b.y - y) < 33 && Math.abs(b.x - origin) < pad + 22) return
      if (y >= g.top - 13 && y <= g.bottom + 13 && Math.abs(g.x - origin) < pad + g.halfWidth! + 23 * scale) return
    }
    return origin
  }
  let best: number | undefined, distance = Infinity
  for (let sign = -1; sign <= 1; sign += 2) {
    let at = origin
    for (let i = 0; i < view.gates.length; i++) {
      const index = sign === 1 ? i : view.gates.length - 1 - i
      const g = view.gates[index]!, badge = view.badges[index]!
      const crest = badge.opacity && Math.abs(badge.y - y) < 14 + 19 * scale
      if (!crest && (y < g.top - 13 || y > g.bottom + 13)) continue
      const gap = pad + (crest ? 33 : 23) * scale
      if (Math.abs(g.x - at) < gap) at = g.x + sign * gap
    }
    if (at >= pad && at <= view.width - pad && Math.abs(at - origin) < distance) {
      best = at
      distance = Math.abs(at - origin)
    }
  }
  return best
}

function tag() {
  return { text: '', half: 0, cx: 0, cy: 0, x: 0, y: 0, present: false, visible: false }
}
type Tag = ReturnType<typeof tag>

function anchor(t: Tag, view: View, pose: Pose, text: string) {
  t.visible = false
  t.present = pose.index >= 0
  t.text = text
  t.half = text.length >= 8 ? 48 : 40
  t.cx = view.x(pose.x)
  t.cy = view.y(pose.y)
}

function coversPilot(t: Tag, x: number, y: number, half: number, radius: number) {
  if (!t.present) return false
  const dx = Math.max(0, Math.abs(x - t.cx) - half)
  const dy = Math.max(0, Math.abs(y - t.cy) - 11)
  return dx * dx + dy * dy < radius * radius
}

// Keep the names adjacent to their own rings. A vertical clamp would push
// the lower plate into the sprites when they share a landing position.
const slots = [
  [0, 1], [1, 0], [-1, 0], [.75, .75], [-.75, .75], [0, -1], [.75, -.75], [-.75, -.75],
  [1, .5], [-1, .5], [1, -.5], [-1, -.5],
] as const

function place(t: Tag, other: Tag, camera: Camera, side: number, lift: number, cue?: GateCue, clearance = 0) {
  const { view, zoom } = camera
  const { width, height } = view
  if (!t.present || t.cx < 0 || t.cy < 0 || t.cx > width || t.cy > height) return
  const radius = Math.max(view.size * .68 + 6, flightRadius(view) + 12 + lift, clearance)
  const inset = view.inset?.w ?? clamp(width * .27, 105, 228)
  const insetHeight = view.inset?.h ?? inset * .47
  for (const [dx, dy] of slots) {
    const y = t.cy + side * (dy * radius + Math.sign(dy) * 11)
    if (y < 15 || y > height - 15) continue
    const x = labelX(camera, t.cx + dx * radius + Math.sign(dx) * t.half, y, t.half)
    if (x === undefined || Math.abs(x - t.cx) > t.half + radius + 4) continue
    const left = x - t.half, right = x + t.half
    if (cue && right > cue.left - 4 && left < cue.left + cue.width + 4 && Math.abs(y - cue.y) < 29) continue
    if (left < 220 && y < 72) continue
    if (width <= 540 ? right > width - 168 && y > height - 69 : right > width - 190 && y < 82) continue
    if ((zoom > 1 || camera.scrolling) && left < inset + 18 && y > height - insetHeight - 30) continue
    if (other.visible && Math.abs(x - other.x) < t.half + other.half + 4 && Math.abs(y - other.y) < 26) continue
    if (coversPilot(t, x, y, t.half, radius - 1) || coversPilot(other, x, y, t.half, radius - 1)) continue
    t.x = x
    t.y = y
    t.visible = true
    return
  }
}

export function comparisonTags() {
  const latest = tag(), early = tag()
  return {
    latest, early,
    layout(camera: Camera, names: ReplayNames, lead: Pose, ghost: Pose, cue?: GateCue, burstRadius = 0, lift = 0) {
      const { view } = camera
      anchor(latest, view, lead, names.latest)
      anchor(early, view, ghost, names.early)
      const side = latest.present && early.present && latest.cy > early.cy + view.size * .12 ? 1 : -1
      // Reserve the shared crash star and its outline for the whole ending.
      // If either name would be lost, keep the usual tight layout for both.
      if (burstRadius) {
        place(latest, early, camera, side, lift, cue, burstRadius + 4)
        place(early, latest, camera, -side, lift, cue, burstRadius + 4)
        if (latest.visible && early.visible) return
        latest.visible = early.visible = false
      }
      place(latest, early, camera, side, lift, cue)
      place(early, latest, camera, -side, lift, cue)
      // Try the constrained pilot first. If neither order fits, the legend
      // still identifies the two paths without painting over a sprite.
      if (early.present && !early.visible && latest.visible) {
        latest.visible = false
        place(early, latest, camera, -side, lift, cue)
        place(latest, early, camera, side, lift, cue)
      }
    },
    draw(ctx: Context) {
      if (early.visible) label(ctx, early, true)
      if (latest.visible) label(ctx, latest, false)
    },
  }
}

function label(ctx: Context, { x, y, half, text }: Tag, early: boolean) {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = '#071227ef'
  ctx.beginPath()
  ctx.moveTo(-half, -11)
  ctx.lineTo(half - 6, -11)
  ctx.lineTo(half, -5)
  ctx.lineTo(half, 11)
  ctx.lineTo(6 - half, 11)
  ctx.lineTo(-half, 5)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = early ? amber : cyan
  ctx.lineWidth = 2.4
  ctx.setLineDash(early ? broken : solid)
  ctx.beginPath()
  ctx.moveTo(6 - half, 0)
  ctx.lineTo(23 - half, 0)
  ctx.stroke()
  ctx.fillStyle = '#f6f7ff'
  ctx.font = '800 12px Manrope, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 10, 0, 2 * half - 32)
  ctx.restore()
}

export function rays(ctx: Context, view: View, frame: Pick<Frame, 'x' | 'y' | 'rays' | 'clearance'>) {
  const x = view.x(frame.x), y = view.y(frame.y)
  const items = frame.rays.map((p, i) => {
    const range = lookRange(i) ?? ringRange
    const fraction = clamp(Math.hypot(p[0]! - frame.x, p[1]! - frame.y) / range, 0, 1)
    const clearance = frame.clearance?.[i]
    const reading = clearance === undefined ? fraction : Math.min(fraction, clamp(clearance, 0, 1))
    const heat = sensorActivity(reading, range, bodyRadius)
    const special = i === travelRay ? 'travel' : i === gateRay ? 'gate' : undefined
    return { endX: view.x(p[0]!), endY: view.y(p[1]!), heat, special }
  })
  // Paint cooler, farther rays first so close active sensors stay crisp on top.
  items.sort((a, b) => a.heat - b.heat || (a.special ? 1 : 0) - (b.special ? 1 : 0))
  ctx.save()
  for (const { endX, endY, heat, special } of items) {
    const alpha = .48 + .52 * heat
    const width = (special ? 2.1 : 1.2) + 1.4 * heat
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(endX, endY)
    ctx.lineWidth = width + 1.8
    ctx.strokeStyle = `rgba(3, 19, 40, ${(.45 + .35 * heat).toFixed(2)})`
    ctx.stroke()
    ctx.lineWidth = width
    ctx.strokeStyle = sensorColor(heat, alpha)
    ctx.stroke()
    const dot = 3.4 + 2.4 * heat
    ctx.fillStyle = sensorColor(heat, Math.min(1, alpha + .15))
    ctx.fillRect(endX - dot / 2, endY - dot / 2, dot, dot)
    if (special) {
      ctx.strokeStyle = special === 'travel' ? '#ffa0d5' : '#74ffaf'
      ctx.lineWidth = 1.8
      if (special === 'travel') {
        const reach = dot * .8 + 2.5
        ctx.beginPath()
        ctx.moveTo(endX, endY - reach)
        ctx.lineTo(endX + reach, endY)
        ctx.lineTo(endX, endY + reach)
        ctx.lineTo(endX - reach, endY)
        ctx.closePath()
        ctx.stroke()
      } else {
        const half = dot * .65 + 2.2
        ctx.beginPath()
        ctx.moveTo(endX - half, endY - half)
        ctx.lineTo(endX + half, endY - half)
        ctx.lineTo(endX + half, endY + half)
        ctx.lineTo(endX - half, endY + half)
        ctx.closePath()
        ctx.stroke()
      }
    }
  }
  ctx.restore()
}

export function trail(ctx: Context, view: View, frames: Frame[] | number[][], pose: Pose, early: boolean, tail = 0, under = false) {
  const { index } = pose
  if (index < 0) return
  ctx.beginPath()
  for (let i = tail ? Math.max(0, index - tail) : 0; i <= index; i++) {
    const frame = frames[i]!
    if (Array.isArray(frame)) ctx.lineTo(view.x(frame[1]!), view.y(frame[2]!))
    else ctx.lineTo(view.x(frame.x), view.y(frame.y))
  }
  ctx.lineTo(view.x(pose.x), view.y(pose.y))
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.setLineDash(early ? broken : solid)
  const weight = clamp(flightRadius(view) / 6, .5, 1)
  // The dark edge goes below the line. Painting under the canvas turns the order round.
  for (let step = 0; step < 2; step++) {
    const edge = under ? step === 1 : step === 0
    if (edge && tail) continue
    ctx.strokeStyle = edge ? '#031329c9' : tail ? '#c1eaff99' : early ? amber : cyan
    ctx.lineWidth = (edge ? 6 : tail ? 1.5 : 3) * weight
    ctx.stroke()
  }
  ctx.setLineDash(solid)
}

export function stopped(ctx: Context, x: number, y: number, radius: number, left: boolean) {
  const s = clamp(radius * .5, 5, 12)
  // Straddle the inward side of the rim, so a landing leaves the square visible.
  const u = x + (left ? -1 : 1) * (radius + 1) - s / 2
  const v = y - s / 2
  ctx.fillStyle = '#0a142a'
  ctx.fillRect(u - 1, v - 1, s + 2, s + 2)
  ctx.fillStyle = '#ffe4aa'
  ctx.fillRect(u + 1, v + 1, s - 2, s - 2)
}

export function sprite(pip: HTMLCanvasElement, color: string, shape: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 112
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#07173091'
  ctx.strokeStyle = color
  ctx.lineWidth = 4
  if (shape >= 0) {
    ctx.beginPath()
    if (shape === 0) ctx.arc(56, 56, 52, 0, turn)
    else {
      const corners = shape === 1 ? 6 : 4
      for (let i = 0; i < corners; i++) {
        const a = i / corners * turn
        ctx.lineTo(56 + 53 * Math.sin(a), 56 - 53 * Math.cos(a))
      }
      ctx.closePath()
    }
    ctx.fill()
    ctx.stroke()
  }
  ctx.shadowColor = '#070a27'
  ctx.shadowBlur = 9
  ctx.drawImage(pip, 0, 0, 112, 112)
  ctx.globalCompositeOperation = 'source-atop'
  ctx.globalAlpha = shape < 0 ? .38 : .11
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 112, 112)
  return canvas
}
