type Paint = string | CanvasGradient

// Use separate paths throughout. The canvas's current path isn't part of save/restore.
export function brushes(ctx: CanvasRenderingContext2D, seed: number) {
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  function local(x: number, y: number, sx: number, sy: number, draw: () => void, angle = 0) {
    ctx.save()
    ctx.translate(x, y)
    if (angle) ctx.rotate(angle)
    ctx.scale(sx, sy)
    draw()
    ctx.restore()
  }

  function ramp(x: number, y: number, u: number, v: number, ...colors: string[]) {
    const paint = ctx.createLinearGradient(x, y, u, v)
    colors.forEach((color, i) => paint.addColorStop(i / (colors.length - 1), color))
    return paint
  }

  function fill(d: string, paint: Paint) {
    ctx.fillStyle = paint
    ctx.fill(new Path2D(d))
  }

  function stroke(d: string, paint: Paint, width: number) {
    ctx.strokeStyle = paint
    ctx.lineWidth = width
    ctx.stroke(new Path2D(d))
  }

  function oval(x: number, y: number, rx: number, ry: number, paint: Paint) {
    const path = new Path2D()
    path.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    ctx.fillStyle = paint
    ctx.fill(path)
  }

  function glow(x: number, y: number, rx: number, ry: number, color: string) {
    local(x, y, rx, ry, () => {
      const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
      light.addColorStop(0, color)
      light.addColorStop(1, color.slice(0, 7) + '00')
      ctx.fillStyle = light
      ctx.fillRect(-1, -1, 2, 2)
    })
  }

  return { fill, stroke, ramp, oval, glow, local, random }
}

export type Brushes = ReturnType<typeof brushes>
