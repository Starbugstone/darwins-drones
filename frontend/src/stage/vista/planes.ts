import { clamp } from '../replay'

type Context = CanvasRenderingContext2D
export type Paint = (ctx: Context, from: number, to: number) => void

// A backdrop plane kept in one bounded bitmap. Short planes are painted once.
// Longer ones hold two viewports and move in quarter-viewport steps, copying
// the overlap pixel for pixel and painting only what came into range.
export function plane(viewport: number, width: number, height: number, density: number, paint: Paint) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const span = Math.min(width, viewport * 2)
  const scale = Math.min(density, 4096 / span, 4096 / height, Math.sqrt(5e6 / (span * height)))
  const quarter = Math.max(1, Math.round(viewport * scale / 4)), step = quarter / scale
  canvas.width = Math.max(1, Math.ceil(span * scale))
  canvas.height = Math.max(1, Math.ceil(height * scale))
  let origin: number | undefined

  function fill(from: number, to: number) {
    ctx.setTransform(scale, 0, 0, scale, -origin! * scale, 0)
    ctx.save()
    ctx.beginPath()
    ctx.rect(from, 0, to - from, height)
    ctx.clip()
    paint(ctx, from, to)
    ctx.restore()
  }

  return {
    width, height,
    // Cover a range in plane pixels before drawing any part of it.
    cover(from: number, to: number) {
      if (origin !== undefined && from >= origin - .01 && to <= origin + span + .01) return
      const last = Math.max(0, Math.ceil((width - span) / step))
      const next = clamp(Math.round((from + to - span) / 2 / step), 0, last) * step
      const shift = origin === undefined ? Infinity : next - origin
      ctx.resetTransform()
      if (Math.abs(shift) >= span) {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        origin = next
        fill(next, next + span)
        return
      }
      ctx.globalCompositeOperation = 'copy'
      ctx.drawImage(canvas, -Math.round(shift * scale), 0)
      ctx.globalCompositeOperation = 'source-over'
      const old = origin!
      origin = next
      // Snap the seam to whole pixels so neither side blends with nothing.
      if (shift > 0) fill(old + Math.floor(span * scale) / scale, next + span + 1)
      else fill(next, old)
    },
    draw(target: Context, left: number, top: number, zoom: number) {
      // Whole-pixel steps when the bitmap already matches the target. That is
      // the cheapest copy there is, and the sharpest.
      const m = target.getTransform().a, exact = Math.abs(zoom * m / scale - 1) < .002
      const snap = (n: number) => exact ? Math.round(n * m) / m : n
      target.drawImage(canvas, snap((origin ?? 0) * zoom - left), snap(-top), canvas.width / (exact ? m : scale / zoom), canvas.height / (exact ? m : scale / zoom))
    },
  }
}
export type Plane = ReturnType<typeof plane>
