import type { Camera } from '../replay'
import type { Area } from './level'

type Context = CanvasRenderingContext2D

// Position of a two-viewport window along one axis, in half viewports. Half a
// viewport of slack on each side keeps a reversal from thrashing the bitmap.
export function windowAt(previous: number | undefined, view: number, world: number, offset: number, zoom: number) {
  if (world <= view * 2) return 0
  const from = offset / zoom, to = from + view / zoom, half = view / 2
  if (previous !== undefined && from >= previous * half - .01 && to <= (previous + 4) * half + .01) return previous
  const last = Math.ceil((world - view * 2) / half - 1e-6)
  return Math.max(0, Math.min(last, Math.round((from + to) / view - 2)))
}

/** World areas a moved window has not painted yet. They never overlap. */
export function exposed(w: number, h: number, x: number, y: number, dx: number, dy: number): Area[] {
  if (Math.abs(dx) >= w || Math.abs(dy) >= h) return [{ x, y, w, h }]
  const areas: Area[] = []
  if (dx) areas.push({ x: dx > 0 ? x + w - dx : x, y, w: Math.abs(dx), h })
  if (dy) areas.push({ x: dx < 0 ? x - dx : x, y: dy > 0 ? y + h - dy : y, w: w - Math.abs(dx), h: Math.abs(dy) })
  return areas
}

// One bitmap that follows the camera both ways. Overlap is copied pixel for
// pixel, and only what came into range is painted.
export function roomCache(ctx: Context, camera: Camera, density: number,
  paint: (ctx: Context, area: Area) => void, paintFull: (ctx: Context) => void) {
  const { canvas } = ctx
  const { width, height, worldWidth, worldHeight } = camera.base
  const spanX = Math.min(worldWidth, width * 2), spanY = Math.min(worldHeight, height * 2)
  const scale = Math.min(density, 4096 / spanX, 4096 / spanY, Math.sqrt(8e6 / (spanX * spanY)))
  // Whole pixels in half a viewport, so every step of the window is exact.
  const stepX = Math.max(1, Math.floor(width * scale / 2)), stepY = Math.max(1, Math.floor(height * scale / 2))
  const sx = stepX * 2 / width, sy = stepY * 2 / height
  let column: number | undefined, row: number | undefined, full = ''

  function refill(nextColumn: number, nextRow: number) {
    const x = nextColumn * width / 2, y = nextRow * height / 2
    let areas: Area[] = [{ x, y, w: spanX, h: spanY }]
    if (column === undefined || row === undefined) {
      canvas.width = Math.ceil(spanX * sx - 1e-6)
      canvas.height = Math.ceil(spanY * sy - 1e-6)
    } else {
      const dx = nextColumn - column, dy = nextRow - row
      areas = exposed(spanX, spanY, x, y, dx * width / 2, dy * height / 2)
      ctx.resetTransform()
      if (areas.length === 1 && areas[0]!.w === spanX && areas[0]!.h === spanY) ctx.clearRect(0, 0, canvas.width, canvas.height)
      else {
        ctx.globalCompositeOperation = 'copy'
        ctx.drawImage(canvas, -dx * stepX, -dy * stepY)
        ctx.globalCompositeOperation = 'source-over'
      }
    }
    column = nextColumn
    row = nextRow
    ctx.setTransform(sx, 0, 0, sy, -column * stepX, -row * stepY)
    for (const area of areas) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(area.x, area.y, area.w, area.h)
      ctx.clip()
      paint(ctx, area)
      ctx.restore()
    }
  }

  return () => {
    const { left, top, zoom, scrolling } = camera
    if (!scrolling) {
      const key = `${left} ${top} ${zoom}`
      if (key === full) return
      full = key
      column = row = undefined
      canvas.width = Math.round(width * density)
      canvas.height = Math.round(height * density)
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
      canvas.style.transform = ''
      paintFull(ctx)
      return
    }
    full = ''
    const nextColumn = windowAt(column, width, worldWidth, left, zoom), nextRow = windowAt(row, height, worldHeight, top, zoom)
    if (nextColumn !== column || nextRow !== row) refill(nextColumn, nextRow)
    // The element fills the viewport in CSS while its bitmap spans more.
    const kx = canvas.width / sx / width * zoom, ky = canvas.height / sy / height * zoom
    canvas.style.transform = `matrix(${kx},0,0,${ky},${nextColumn * width / 2 * zoom - left},${nextRow * height / 2 * zoom - top})`
  }
}
