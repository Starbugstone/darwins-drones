import type { Course, Lang } from '../types'
import { flightRadius } from './hitbox'
import { amber, clamp, crestRadius, cyan, gateScale, type Camera, type Opening, type Pose, type View } from './replay'

type Context = CanvasRenderingContext2D

// Rooms carry an ordered gate cursor from the lead's events. Earlier
// courses point only to the nearest opening physically ahead.
export function gateCue(camera: Camera, lead: Pose, lang: Lang, next = -1) {
  if (!camera.scrolling || lead.index < 0) return
  const { view } = camera
  const x = view.x(lead.x)
  const index = view.level ? next : view.gates.findIndex(g => g.x > x)
  const gate = view.gates[index]
  if (!gate) return
  const half = gate.halfWidth ?? 0
  const horizontal = gate.x - half >= view.width ? 1 : gate.x + half <= 0 ? -1 : 0
  const vertical = gate.bottom <= 0 ? -1 : gate.top >= view.height ? 1 : 0
  if (!horizontal && !vertical) return
  if (!view.level && horizontal && camera.zoom <= 1) return
  const fr = lang === 'fr'
  const numeral = String(index + 1).padStart(2, '0')
  const target = gate.finish ? (fr ? 'Arrivée' : 'Finish') : (fr ? 'Point de contrôle ' : 'Checkpoint ') + numeral
  const side = horizontal < 0 ? (fr ? 'à gauche' : 'to the left') : (fr ? 'à droite' : 'to the right')
  const upDown = vertical < 0 ? (fr ? 'en haut' : 'above') : (fr ? 'en bas' : 'below')
  const direction = !vertical ? side : !horizontal ? upDown : upDown + (fr ? ' ' : ' and ') + side
  const compact = !gate.finish && view.width <= 540
  const width = compact ? 56 : gate.finish ? 88 : fr ? 184 : 144
  // Allow for the 28px plate even when it shifts left over the inset.
  const clearanceY = view.inset ? Math.max(90, view.inset.h + view.inset.pad + 18) : 90
  const y = view.height / 2 + vertical * clamp(view.height / 2 - clearanceY, 0, view.height * .18)
  const right = view.width - width - 10
  let left = horizontal < 0 ? 10 : view.level && !horizontal ? clamp(gate.x - width / 2, 10, right) : right
  // Near the far end of the course the camera stops panning before Pip does.
  const clearance = flightRadius(view) + 16
  if (x + clearance > left && x - clearance < left + width && Math.abs(view.y(lead.y) - y) < clearance + 14) {
    left = view.level && x < view.width / 2 ? Math.min(right, x + clearance) : Math.max(10, x - clearance - width)
  }
  return {
    label: compact ? numeral : target, description: target + (fr ? ' hors champ ' : ' off screen ') + direction + '.',
    color: gate.finish ? amber : cyan, angle: Math.atan2(vertical, horizontal),
    left, y, width,
  }
}

export type GateCue = NonNullable<ReturnType<typeof gateCue>>

export function drawGateCue(ctx: Context, cue: GateCue) {
  ctx.save()
  ctx.translate(cue.left, cue.y)
  ctx.beginPath()
  ctx.roundRect(0, -14, cue.width, 28, 8)
  ctx.fillStyle = '#06132df5'
  ctx.fill()
  ctx.strokeStyle = cue.color
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.font = '800 14px Manrope, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#f0faff'
  ctx.fillText(cue.label, (cue.width - 22) / 2, 0)
  ctx.translate(cue.width - 15, 0)
  ctx.rotate(cue.angle)
  ctx.lineWidth = 2.5
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(-6, 0)
  ctx.lineTo(6, 0)
  ctx.moveTo(1, -5)
  ctx.lineTo(6, 0)
  ctx.lineTo(1, 5)
  ctx.stroke()
  ctx.restore()
}

function panel(ctx: Context, color: string | CanvasGradient, ...coords: number[]) {
  ctx.fillStyle = color
  ctx.beginPath()
  for (let i = 0; i < coords.length; i += 2) ctx.lineTo(coords[i]!, coords[i + 1]!)
  ctx.closePath()
  ctx.fill()
}

export function medallion(finish: boolean, number: number) {
  const image = document.createElement('canvas')
  image.width = 204
  image.height = 120
  const ctx = image.getContext('2d')!
  ctx.setTransform(3, 0, 0, 3, 102, 60)
  const color = finish ? amber : cyan
  const rim = ctx.createLinearGradient(0, -17, 0, 17)
  rim.addColorStop(0, '#fffde1')
  rim.addColorStop(.36, color)
  rim.addColorStop(1, finish ? '#de5a18' : '#3362bc')
  for (const sign of [-1, 1]) {
    ctx.save()
    ctx.scale(sign, 1)
    panel(ctx, '#081731', 9,-7, 33,-7, 24,5, 15,8)
    panel(ctx, rim, 10,-5, 30,-5, 27,-1, 10,-1)
    panel(ctx, color, 12,1, 25,1, 22,4, 12,4)
    ctx.restore()
  }
  panel(ctx, '#071028', -19,-5, -12,-17, 12,-17, 19,-5, 14,10, 0,19, -14,10)
  panel(ctx, rim, -17,-5, -11,-15, 11,-15, 17,-5, 12,9, 0,17, -12,9)
  panel(ctx, '#0f1b3c', -14,-5, -9,-12, 9,-12, 14,-5, 10,7, 0,14, -10,7)
  panel(ctx, finish ? '#492639' : '#124467', -13,-5, -9,-11, 9,-11, 13,-5, 10,-1, -11,2)
  if (finish) {
    ctx.fillStyle = '#fff5ce'
    ctx.fillRect(-7, -8, 1.8, 16)
    for (let i = 0; i < 12; i++) {
      if ((i + Math.floor(i / 4)) % 2 === 0) continue
      ctx.fillRect(-5 + (i % 4) * 3.25, -8 + Math.floor(i / 4) * 3.5, 3.35, 3.6)
    }
  } else {
    ctx.font = '900 14px "Exo 2", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillStyle = '#f0ffff'
    ctx.fillText(String(number).padStart(2, '0'), 0, 4)
  }
  panel(ctx, color, 0,7, 2,9, 0,11, -2,9)
  return image
}

// The glow, refracted arcs and racing marks all live inside a texture
// exactly as tall as the measured interval. There is no beam to the banks.
function aperture(course: Course, view: View, g: Opening, scale: number) {
  return gateBand(g.finish, g.bottom - g.top, scale, ctx => {
    // Keep decorative ends off sloping rock without moving the crossing.
    const above = Math.min(2, (g.top - g.roof) / 2)
    const below = Math.min(2, (g.floor - g.bottom) / 2)
    ctx.beginPath()
    for (const p of course.roof) ctx.lineTo(view.x(p[0]!) - g.x, view.y(p[1]!) - g.top + above)
    for (let i = course.floor.length - 1; i >= 0; i--) {
      const p = course.floor[i]!
      ctx.lineTo(view.x(p[0]!) - g.x, view.y(p[1]!) - g.top - below)
    }
    ctx.clip()
  })
}

export function gateBand(finish: boolean, height: number, scale: number, clip?: (ctx: Context) => void) {
  const color = finish ? amber : cyan
  const image = document.createElement('canvas')
  image.width = 168
  image.height = Math.max(1, Math.min(4096, Math.ceil(height * 3)))
  const ctx = image.getContext('2d')!
  const gap = height / scale
  ctx.setTransform(3 / scale, 0, 0, image.height / height, 84, 0)
  clip?.(ctx)
  ctx.setTransform(3, 0, 0, image.height / gap, 84, 0)

  const veil = ctx.createLinearGradient(-28, 0, 28, 0)
  veil.addColorStop(0, color + '00')
  veil.addColorStop(.28, color + '1c')
  veil.addColorStop(.48, color + '80')
  veil.addColorStop(.64, color + '45')
  veil.addColorStop(1, color + '00')
  ctx.fillStyle = veil
  ctx.fillRect(-28, 0, 56, gap)
  for (const sign of [-1, 1]) {
    ctx.strokeStyle = color + (sign < 0 ? '67' : 'bd')
    ctx.lineWidth = sign < 0 ? .9 : 1.4
    ctx.beginPath()
    ctx.moveTo(0, 1)
    ctx.bezierCurveTo(sign * 14, gap * .08, sign * 14, gap * .92, 0, gap - 1)
    ctx.stroke()
  }
  if (finish) {
    const n = Math.max(2, Math.round(gap / 5))
    ctx.fillStyle = '#1f1326ba'
    ctx.fillRect(-5, 0, 10, gap)
    ctx.fillStyle = '#ffe494'
    for (let i = 0; i < n; i++) ctx.fillRect(i % 2 ? 0 : -5, gap * i / n, 5, gap / n + .25)
  } else {
    // Keep a dark edge around the light where a pale cave shows through.
    // It shares the crossing texture so it cannot extend beyond the opening.
    ctx.fillStyle = '#071e3cda'
    ctx.fillRect(-4, 0, 8, gap)
    ctx.fillStyle = '#91faff'
    const n = Math.max(1, Math.round(gap / 13))
    for (let i = 0; i < n; i++) ctx.fillRect(-1.75, (i + .2) * gap / n, 3.5, gap * .6 / n)
  }

  for (const sign of [-1, 1]) {
    ctx.save()
    if (sign < 0) ctx.translate(0, gap)
    ctx.scale(1, sign * Math.min(1, gap / 23))
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 22)
    halo.addColorStop(0, '#fffde9')
    halo.addColorStop(.22, color + 'da')
    halo.addColorStop(1, color + '00')
    ctx.fillStyle = halo
    ctx.fillRect(-22, 0, 44, 22)
    if (!finish) panel(ctx, '#071e3c', -22,0, 22,0, 6,6, -6,6)
    panel(ctx, color, -20,0, 20,0, 5,4, -5,4)
    panel(ctx, '#fffef3', -15,0, 15,0, 0,2.7)
    ctx.restore()
  }

  // The direction must also read on a paused or reduced-motion replay.
  ctx.translate(-16, gap * .5)
  ctx.scale(1, Math.min(1, gap / 24))
  for (let i = 0; i < 2; i++) {
    panel(ctx, '#091935ce', -7,-8, -1,-8, 6,0, -1,8, -7,8, -1,0)
    panel(ctx, i ? '#fffcef' : color, -5,-6, -2,-6, 3.5,0, -2,6, -5,6, .5,0)
    ctx.translate(7, 0)
  }
  return image
}

export function makeGate(course: Course, view: View, index: number) {
  const gate = view.gates[index]!
  const badge = medallion(gate.finish, index + 1)
  function band(close: boolean) {
    const scale = Math.min(gateScale(view.width, close), view.spacing / 44)
    return { image: aperture(course, view, gate, scale), width: 56 * scale }
  }
  const wide = band(false), detail = band(true)
  return (ctx: Context, current: View, zoom: number) => {
    const g = current.gates[index]!
    if (g.x < -64 || g.x > current.width + 64) return
    const plate = zoom > 1 ? detail : wide
    const width = plate.width * zoom
    ctx.drawImage(plate.image, g.x - width / 2, g.top, width, g.bottom - g.top)
    const b = current.badges[index]!
    if (!b.opacity) return
    const s = current.route ? crestRadius(current.width, zoom, current.spacing) / 20 : gateScale(view.width, zoom > 1) * zoom
    ctx.globalAlpha = b.opacity
    // At map scale drop the wings before the numbers become illegible.
    if (current.route && (current.spacing < 70 * s || b.x < 34 * s || b.x + 34 * s > current.width)) {
      ctx.drawImage(badge, 42, 0, 120, 120, b.x - 20 * s, b.y - 20 * s, 40 * s, 40 * s)
    } else ctx.drawImage(badge, b.x - 34 * s, b.y - 20 * s, 68 * s, 40 * s)
    ctx.globalAlpha = 1
  }
}
