import { mesh, rasterize } from '../mesh'
import { css } from '../vista/brush'
import type { Scenery } from '../vista/biomes'
import { minerals, pigment, type Brush } from '../walls/paint'
import { relief } from '../walls/relief'
import { course, face, touches, type Area, type Outline } from './level'

/** How far the lit rock reaches from a face, in units. It is dark past here. */
export const thickness = 2.2
const bands = [2.2, 1.35, .75, .32, 0]

export interface Slab { pattern: CanvasPattern, density: number, unit: number }

// A bench of the biome's own stone, lit from the air above it. Every face of
// the cave wears a length of it, turned to meet the air. The far end is
// blended over the near one, so it can repeat around a long ring.
export function quarry(ctx: Brush, scenery: Scenery, seed: number, unit: number, wanted: number): Slab {
  // Stone is soft detail. Only the edge needs the full density.
  const density = Math.min(wanted, 1.6)
  const length = unit * 9, lap = unit * 1.1, depth = unit * (thickness + .1)
  const model = mesh()
  relief(model, {
    w: length + lap, h: depth, edge: [[0, 0], [length + lap, 0]], roof: false,
    biome: scenery.biome, ink: minerals(scenery), unit, random: pigment(seed ^ 0x4c1f),
  })
  const bench = rasterize(model, length + lap, depth, density)
  const slab = document.createElement('canvas'), tail = document.createElement('canvas')
  slab.width = Math.round(length * density)
  slab.height = bench.height
  tail.width = Math.max(1, bench.width - slab.width)
  tail.height = bench.height
  const end = tail.getContext('2d')!, paint = slab.getContext('2d')!
  end.drawImage(bench, -slab.width, 0)
  const fade = end.createLinearGradient(0, 0, tail.width, 0)
  fade.addColorStop(0, '#000')
  fade.addColorStop(1, '#0000')
  end.globalCompositeOperation = 'destination-in'
  end.fillStyle = fade
  end.fillRect(0, 0, tail.width, tail.height)
  paint.drawImage(bench, 0, 0)
  paint.drawImage(tail, 0, 0)
  return { pattern: ctx.createPattern(slab, 'repeat-x')!, density, unit }
}

// Deep courses first, for every face, then shallower ones. Where two passages
// run close, each keeps its own lit edge and they meet in the dark between.
export function paintRock(ctx: Brush, { edges }: Outline, { pattern, density, unit }: Slab, scenery: Scenery, area: Area) {
  const { shade, glow } = minerals(scenery)
  ctx.fillStyle = shade
  ctx.fillRect(area.x, area.y, area.w, area.h)
  const seen = edges.filter(edge => touches(edge, area, unit * thickness * 2))
  for (let i = 1; i < bands.length; i++) {
    for (const edge of seen) {
      const corners = course(edge, bands[i]! * unit, bands[i - 1]! * unit)
      if (!corners) continue
      ctx.save()
      face(ctx, edge)
      ctx.beginPath()
      // Half a pixel of overlap hides the joint between two faces.
      corners.forEach(([x, y], k) => ctx.lineTo(x + (k === 0 || k === 3 ? -.5 : .5), y + (k < 2 ? -.5 : .5)))
      ctx.translate(-edge.along, 0)
      ctx.scale(1 / density, 1 / density)
      ctx.fillStyle = pattern
      ctx.fill()
      ctx.restore()
    }
  }
  // Light from the open air. Most of it lands on what faces up.
  for (const edge of seen) {
    const corners = course(edge, 0, unit * .6)
    if (!corners) continue
    ctx.save()
    face(ctx, edge)
    const light = ctx.createLinearGradient(0, 0, 0, unit * .6), strength = .13 + .1 * edge.up
    light.addColorStop(0, css(glow, strength))
    light.addColorStop(1, css(glow, 0))
    ctx.fillStyle = light
    ctx.beginPath()
    for (const [x, y] of corners) ctx.lineTo(x, y)
    ctx.fill()
    ctx.restore()
  }
}
