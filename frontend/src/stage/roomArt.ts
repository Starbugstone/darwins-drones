import type { LevelView } from '../types'
import { clamp, type Camera } from './replay'
import { roomCache } from './roomArt/cache'
import { danger, glowing, paintDangers, type Danger } from './roomArt/dangers'
import { finds, paintFinds, paintLedge } from './roomArt/ledge'
import { outline, type Area } from './roomArt/level'
import { paintRock, quarry } from './roomArt/rock'
import type { Scenery } from './vista/biomes'

type Context = CanvasRenderingContext2D
type Axis = (n: number) => number

function dangers(level: LevelView, x: Axis, y: Axis): Danger[] {
  return level.hazards.map(({ kind, shape: [a, tip, b] }) =>
    danger(kind, [[x(a[0]), y(a[1])], [x(tip[0]), y(tip[1])], [x(b[0]), y(b[1])]]))
}

// Everything still, for one scale. The recorded rings are the only outline:
// the art is clipped to them and nothing is painted into the air.
function rockface(ctx: Context, level: LevelView, x: Axis, y: Axis, scenery: Scenery, seed: number, size: number, density: number) {
  const unit = Math.min(size, Math.max(30, 8 * (x(1) - x(0))))
  const shape = outline(level.rings, x, y), slab = quarry(ctx, scenery, seed, unit, density)
  const relics = finds(shape, seed, unit), hazards = dangers(level, x, y)
  return (ctx: Context, area: Area) => {
    ctx.save()
    ctx.clip(shape.rock, 'evenodd')
    paintRock(ctx, shape, slab, scenery, area)
    paintFinds(ctx, relics, scenery, area)
    paintLedge(ctx, shape, scenery, seed, unit, area)
    paintDangers(ctx, hazards, scenery, seed, unit, area)
    ctx.restore()
  }
}

/**
 * Foreground of a cave built from rooms. Owns the `walls` canvas: its size, its
 * CSS transform and what it holds. Focus the camera, then call the result once
 * per replay frame, above the gates and below trails and Pip. It moves the
 * cached rock into place. With `effects`, it adds the light of the hazards.
 */
export function roomArt(walls: Context, level: LevelView, camera: Camera, scenery: Scenery, seed: number, density: number) {
  const { base, view } = camera, { width, height } = base
  const size = clamp(Math.min(width * .148, height * .212), 53, 144)
  let paint: ReturnType<typeof rockface> | undefined
  const place = roomCache(walls, camera, density, (ctx, area) => {
    paint ??= rockface(ctx, level, base.x, base.y, scenery, seed, size, density)
    paint(ctx, area)
  }, ctx => rockface(ctx, level, view.x, view.y, scenery, seed, size, density)(ctx, { x: 0, y: 0, w: width, h: height }))
  const glow = glowing(dangers(level, base.x, base.y))

  return (overlay: Context, timeMs: number, effects: boolean) => {
    place()
    if (!effects) return
    const { left, top, zoom } = camera
    overlay.save()
    overlay.translate(-left, -top)
    overlay.scale(zoom, zoom)
    glow(overlay, timeMs * .001, { x: left / zoom, y: top / zoom, w: width / zoom, h: height / zoom })
    overlay.restore()
  }
}
