import type { Lang, LevelView, Tape, Sample } from '../types'
import { amber, cyan, clamp, sectionCount, type Camera, type Pose, type View } from './replay'

// Fit the measured contour rather than the padded stage. A tall mobile
// stage can otherwise put the low end of a gate outside the inset.
export function insetFit(course: Tape | Sample, base: View) {
  const w = base.inset?.w ?? Math.round(clamp(base.width * .27, 105, 228))
  const header = base.inset?.header ?? (base.route ? (w < 144 ? 27 : 18) : 0)
  const h = base.inset?.h ?? (base.route ? Math.round(clamp(w * .3, 28 + header, 58)) : Math.round(w * .47))
  const left = base.x(0), right = base.x('level' in course ? course.level.size[0] : course.length)
  let top = Infinity, bottom = -Infinity
  if ('level' in course) {
    top = base.y(course.level.size[1])
    bottom = base.y(0)
  } else {
    for (const p of course.roof) top = Math.min(top, base.y(p[1]!))
    for (const p of course.floor) bottom = Math.max(bottom, base.y(p[1]!))
  }
  const scale = Math.min((w - 16) / (right - left), (h - header - 12) / (bottom - top))
  const dx = (w - (right + left) * scale) / 2
  const dy = (h + header - (bottom + top) * scale) / 2
  return { w, h, dx, dy, scale, header }
}

// Rooms own disjoint horizontal intervals, even when the path doubles
// back inside one. The launch and finish bays belong to the end rooms.
export function roomAt(level: LevelView, x: number) {
  const i = level.rooms.findIndex(room => x < room.x1)
  return i < 0 ? level.rooms.length - 1 : i
}

// The locator reports position, not credit for a checkpoint. Include every
// displayed pilot even when its large sprite is outside the camera window.
export function overview(course: Tape | Sample, camera: Camera) {
  const { base } = camera
  const rooms = 'level' in course
  const level = rooms ? course.level : undefined
  const pad = base.width < 540 ? 9 : 15
  const { w, h, dx, dy, scale, header } = insetFit(course, base)
  const count = sectionCount(course)
  const labels = Array.from({ length: count }, (_, i) => ({
    en: `${level ? 'Room' : 'Screen'} ${i + 1}/${count}`, fr: `${level ? 'Salle' : 'Écran'} ${i + 1}/${count}`,
  }))
  const compact = w < 144
  const step = Math.min(20, (w - (compact ? 16 : 86)) / count)
  const start = compact ? (w - step * count) / 2 : w - 10 - step * count
  const row = compact ? 22 : 11
  const plate = document.createElement('canvas')
  plate.width = w * 2
  plate.height = h * 2
  const ink = plate.getContext('2d')!
  ink.scale(2, 2)
  ink.beginPath()
  ink.roundRect(1, 1, w - 2, h - 2, 10)
  ink.fillStyle = '#061026ed'
  ink.fill()
  ink.strokeStyle = '#54789f'
  ink.stroke()
  if (base.route) {
    ink.strokeStyle = '#809ab8'
    for (let i = 0; i < count; i++) ink.strokeRect(start + i * step + 2, row - 2, step - 4, 4)
  }
  ink.translate(dx, dy)
  ink.beginPath()
  if (rooms) {
    for (const ring of course.level.rings) {
      ink.moveTo(base.x(ring[0][0]) * scale, base.y(ring[0][1]) * scale)
      for (let i = 1; i < ring.length; i++) ink.lineTo(base.x(ring[i][0]) * scale, base.y(ring[i][1]) * scale)
      ink.closePath()
    }
  } else {
    for (const p of course.roof) ink.lineTo(base.x(p[0]!) * scale, base.y(p[1]!) * scale)
    for (let i = course.floor.length - 1; i >= 0; i--) {
      const p = course.floor[i]!
      ink.lineTo(base.x(p[0]!) * scale, base.y(p[1]!) * scale)
    }
    ink.closePath()
  }
  ink.fillStyle = '#133e60'
  ink.fill()
  ink.strokeStyle = '#608fb2'
  ink.stroke()
  ink.clip()
  for (const g of base.gates) {
    ink.fillStyle = g.finish ? amber : '#63eaff'
    if (g.halfWidth) ink.fillRect((g.x - g.halfWidth) * scale, g.top * scale - 1, 2 * g.halfWidth * scale, 2)
    else ink.fillRect(g.x * scale - 1, g.top * scale, 2, (g.bottom - g.top) * scale)
  }

  return (ctx: CanvasRenderingContext2D, poses: Pose[], n: number, comparison: boolean, lang: Lang, highlight?: number) => {
    let label = ''
    ctx.save()
    ctx.translate(pad, base.height - h - pad)
    ctx.drawImage(plate, 0, 0, w, h)
    if (base.route && poses[0]!.index >= 0) {
      const x = poses[0]!.x
      const section = rooms ? roomAt(course.level, x) : clamp(Math.floor(x / course.screenWidth!), 0, count - 1)
      label = labels[section]![lang]
      ctx.font = '800 12px Manrope, sans-serif'
      ctx.fillStyle = '#f0faff'
      ctx.textAlign = compact ? 'center' : 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, compact ? w / 2 : 9, 11)
      ctx.strokeStyle = cyan
      ctx.lineWidth = 2
      ctx.strokeRect(start + section * step + 1, row - 4, step - 2, 8)
    }
    ctx.beginPath()
    ctx.rect(3, header + 3, w - 6, h - header - 6)
    ctx.clip()
    ctx.translate(dx, dy)
    const k = scale / camera.zoom
    ctx.fillStyle = '#97edff18'
    ctx.strokeStyle = '#e0f9ff8c'
    ctx.lineWidth = 1
    const upper = Math.max(camera.top * k, header + 4 - dy)
    const lower = Math.min((camera.top + base.height) * k, h - 4 - dy)
    // The close view can look a little past either end of the cave.
    const from = Math.max(0, camera.left * k), to = Math.min(camera.left + base.width, base.worldWidth * camera.zoom) * k
    ctx.fillRect(from, upper, to - from, lower - upper)
    ctx.strokeRect(from, upper, to - from, lower - upper)
    for (let i = n - 1; i >= 0; i--) {
      const pose = poses[i]!
      if (pose.index < 0) continue
      const x = base.x(pose.x) * scale, y = base.y(pose.y) * scale
      const radius = i === highlight ? 3.5 : i === 0 ? 3.25 : comparison ? 3 : n > 48 ? 1 : 1.8
      ctx.fillStyle = i === 0 ? cyan : comparison || i === highlight ? amber : pose.ended ? '#ffdb91' : '#f5f4ff'
      if (i && (pose.ended || comparison)) ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
      else {
        ctx.beginPath()
        ctx.arc(x, y, radius, 0, Math.PI * 2)
        ctx.fill()
        if (!i) {
          ctx.strokeStyle = '#04102b'
          ctx.stroke()
        }
      }
    }
    ctx.restore()
    return label
  }
}
