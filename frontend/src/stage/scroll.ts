import { clamp, type Camera } from './replay'

type Brush = CanvasRenderingContext2D

// Offsets are in half screens. Leave a half-screen of slack on either
// side after a refill, so reversing at a join doesn't thrash the buffer.
export function stripStart(previous: number | undefined, width: number, worldWidth: number, left: number, zoom: number) {
  const start = left / zoom
  const end = start + width / zoom
  if (previous !== undefined && start >= previous && end <= previous + 2 * width) return previous
  const centred = Math.round((start + end) / width - 2) * width / 2
  return clamp(centred, 0, worldWidth - 2 * width)
}

export function resetWalls(ctx: Brush, width: number, height: number, density: number) {
  const { canvas } = ctx
  const w = Math.round(width * density), h = Math.round(height * density)
  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h
  ctx.setTransform(w / width, 0, 0, h / height, 0, 0)
  ctx.clearRect(0, 0, width, height)
  canvas.style.transform = ''
}

// One moving canvas. Reuse its overlapping pixels 1:1, with no filtered
// resampling. Project only whole, consistently aligned tiles into the gap.
export function scrollingWalls(ctx: Brush, camera: Camera, density: number,
  paint: (ctx: Brush, left: number, from: number, to: number) => void, paintFull: () => void) {
  const { canvas } = ctx
  const { width, height, worldWidth, worldHeight } = camera.base
  const scale = Math.min(density, 4096 / (width * 2), 4096 / worldHeight, Math.sqrt(8e6 / (2 * width * worldHeight)))
  const half = Math.max(1, Math.floor(width * scale / 2))
  const row = Math.round(worldHeight * scale)
  let origin: number | undefined
  let full = false

  function refill(next: number) {
    let from = next, to = next + 2 * width
    if (origin === undefined) {
      canvas.width = half * 4
      canvas.height = row
    } else {
      const shift = next - origin
      ctx.resetTransform()
      if (Math.abs(shift) < 2 * width) {
        ctx.globalCompositeOperation = 'copy'
        ctx.drawImage(canvas, -Math.round(shift * 2 / width) * half, 0)
        ctx.globalCompositeOperation = 'source-over'
        if (shift > 0) from = origin + 2 * width
        else to = origin
      } else ctx.clearRect(0, 0, canvas.width, row)
    }
    origin = next
    ctx.setTransform(half * 2 / width, 0, 0, row / worldHeight, -Math.round(next * 2 / width) * half, 0)
    for (let x = Math.floor(from / width) * width; x < to; x += width) {
      const start = Math.max(from, x), end = Math.min(to, x + width)
      ctx.save()
      ctx.beginPath()
      ctx.rect(start, 0, end - start, worldHeight)
      ctx.clip()
      paint(ctx, x, start, end)
      ctx.restore()
    }
  }

  return () => {
    if (!camera.scrolling) {
      if (!full) {
        resetWalls(ctx, width, height, density)
        paintFull()
        origin = undefined
        full = true
      }
      return
    }
    full = false
    const { left, top, zoom } = camera
    const next = stripStart(origin, width, worldWidth, left, zoom)
    if (next !== origin) refill(next)
    // The element occupies a viewport in CSS; the bitmap spans two screens
    // and the full plane height. Its origin is the same one used by Pip.
    canvas.style.transform = `matrix(${2 * zoom},0,0,${worldHeight / height * zoom},${next * zoom - left},${-top})`
  }
}
