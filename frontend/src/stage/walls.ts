import type { Sample, Tape } from '../types'
import { mesh, type MeshData } from './mesh'
import { clamp, type View } from './replay'
import { agate, understory } from './walls/growth'
import { paintHazard } from './walls/hazards'
import { minerals, pigment, type Brush, type Point, type Theme } from './walls/paint'
import { details, intersects, relief, shelf, type Bank } from './walls/stone'

type Projection = (model: MeshData) => HTMLCanvasElement

// Keep the GPU and software projection buffers at viewport resolution.
// Include whole crossing triangles so interpolation is identical on either
// side of a join, even when a boulder straddles the cut.
function region(model: MeshData, left: number, top: number, height: number, from: number, to: number) {
  const tile = mesh()
  const { indices, positions, colors } = model
  const remap = new Int32Array(positions.length / 3).fill(-1)
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i]!, b = 3 * indices[i + 1]!, c = 3 * indices[i + 2]!
    if (Math.max(positions[a]!, positions[b]!, positions[c]!) < from - 1
      || Math.min(positions[a]!, positions[b]!, positions[c]!) > to + 1
      || Math.max(positions[a + 1]!, positions[b + 1]!, positions[c + 1]!) < top
      || Math.min(positions[a + 1]!, positions[b + 1]!, positions[c + 1]!) > top + height) continue
    for (let j = i; j < i + 3; j++) {
      const index = indices[j]!, p = index * 3
      if (remap[index]! < 0) {
        remap[index] = tile.positions.length / 3
        tile.positions.push(positions[p]! - left, positions[p + 1]! - top, positions[p + 2]!)
        tile.colors.push(colors[p]!, colors[p + 1]!, colors[p + 2]!)
      }
      tile.indices.push(remap[index]!)
    }
  }
  return tile
}

function outline(ctx: Brush, edge: Point[], h: number) {
  ctx.moveTo(edge[0]![0], h)
  for (const [x, y] of edge) ctx.lineTo(x, y)
  ctx.lineTo(edge[edge.length - 1]![0], h)
  ctx.closePath()
}

// Build the continuous relief once. Its mask is the recorded polyline,
// extended horizontally through the margins, never a smoothed art contour.
export function wallPainter(
  project: Projection, course: Tape | Sample, view: View, theme: Theme, seed: number, scrolling = false,
) {
  const { width, height } = view
  const w = scrolling ? view.worldWidth : width
  const h = scrolling ? view.worldHeight : height
  const unit = clamp(Math.min(width * .148, height * .212), 53, 144)
  const model = mesh()
  const markers = view.gates.map(g => g.x)
  const banks = (['roof', 'floor'] as const).map(side => {
    const roof = side === 'roof'
    const edge: Point[] = course[side].map(([x, y]) => [view.x(x!), roof ? h - view.y(y!) : view.y(y!)])
    if (edge[0]![0] > 0) edge.unshift([0, edge[0]![1]])
    const end = edge[edge.length - 1]!
    if (end[0] < w) edge.push([w, end[1]])
    const bank: Bank = { w, h, edge, roof, theme, unit, random: pigment(seed ^ (roof ? 0x87fa15 : 0xb69ce1)) }
    relief(model, bank)
    const obstacles = (course.hazards ?? []).filter(hazard => hazard.side === side)
    return { bank, obstacles, clear: markers.concat(obstacles.map(hazard => view.x(hazard.tip))) }
  })

  return (ctx: Brush, left = 0, from = 0, to = width) => {
    ctx.save()
    ctx.beginPath()
    for (const { bank } of banks) {
      ctx.save()
      if (bank.roof) ctx.transform(1, 0, 0, -1, 0, h)
      outline(ctx, bank.edge, h)
      ctx.restore()
    }
    ctx.clip()
    ctx.fillStyle = minerals[theme].shade
    ctx.fillRect(left, 0, width, h)
    // Overlap rows by a pixel to cover fractional backing-store scales.
    for (let y = 0; ; y += Math.max(1, height - 1)) {
      const tile = scrolling ? region(model, left, y, height, from, to) : model
      if (tile.indices.length) ctx.drawImage(project(tile), left, y, width, height)
      if (y + height >= h) break
    }
    ctx.restore()
    for (const { bank, obstacles, clear } of banks) {
      // Reset the decorative stream so a backwards seek yields the same
      // stones, vines and flicks of reflected light on both sides of a cut.
      if (scrolling) {
        bank.crop = { from, to, seed: seed ^ (bank.roof ? 0x65ce3 : 0x7f135) }
        bank.random = pigment(bank.crop.seed)
      }
      ctx.save()
      if (bank.roof) ctx.transform(1, 0, 0, -1, 0, h)
      ctx.beginPath()
      outline(ctx, bank.edge, h)
      ctx.clip()
      agate(ctx, bank, width, clear)
      understory(ctx, bank, clear)
      shelf(ctx, bank)
      for (const hazard of obstacles) {
        const x = view.x(hazard.tip)
        if (!intersects(bank, x, view.x(hazard.end) - view.x(hazard.start))) continue
        bank.random = details(bank, x)
        paintHazard(ctx, bank, view, hazard)
      }
      ctx.restore()
    }
    ctx.beginPath()
  }
}
