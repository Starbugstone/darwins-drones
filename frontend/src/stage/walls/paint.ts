export type Brush = CanvasRenderingContext2D
export type Point = [number, number]
export type Random = () => number
export type Finish = string | CanvasGradient

// Sky and rock light the bevels. Bounce and rim pick out the reflected
// colour and contact surface against the deep shade of the crevices.
export const minerals = {
  crystal: { sky: 0x7af6ff, rock: 0x5347a5, bounce: '#bf64ff', rim: '#93ffff', shade: '#100f35' },
  ice:     { sky: 0xc3ffff, rock: 0x2674bc, bounce: '#55dfff', rim: '#d3ffff', shade: '#071a36' },
  magma:   { sky: 0xffb278, rock: 0x913552, bounce: '#ff502d', rim: '#ffcf83', shade: '#250d29' },
  thorns:  { sky: 0xc1ff91, rock: 0x187577, bounce: '#3afbaa', rim: '#bcff94', shade: '#081d2b' },
}
export type Theme = keyof typeof minerals

export function pigment(seed: number): Random {
  let n = seed >>> 0
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
}

export function wash(ctx: Brush, x: number, y: number, u: number, v: number, ...colors: string[]) {
  const g = ctx.createLinearGradient(x, y, u, v)
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c))
  return g
}

export function light(ctx: Brush, x: number, y: number, w: number, h: number, color: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(w, h)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(1, color.slice(0, 7) + '00')
  ctx.fillStyle = g
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

export function facet(ctx: Brush, paint: Finish, ...xy: number[]) {
  ctx.fillStyle = paint
  ctx.beginPath()
  for (let i = 0; i < xy.length; i += 2) ctx.lineTo(xy[i]!, xy[i + 1]!)
  ctx.fill()
}

export function shape(ctx: Brush, paint: Finish, path: string) {
  ctx.fillStyle = paint
  ctx.fill(new Path2D(path))
}

export function oval(ctx: Brush, paint: Finish, x: number, y: number, w: number, h: number, tilt = 0) {
  ctx.fillStyle = paint
  ctx.beginPath()
  ctx.ellipse(x, y, w, h, tilt, 0, Math.PI * 2)
  ctx.fill()
}

export function glint(ctx: Brush, x: number, y: number, r: number) {
  light(ctx, x, y, r * 2, r * 2, '#c6ffff81')
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(r, r)
  shape(ctx, '#f4ffff', 'M0 -1Q.05 -.06 .83 0Q.06 .06 0 1Q-.06 .06 -.83 0Q-.05 -.06 0 -1')
  ctx.restore()
}
