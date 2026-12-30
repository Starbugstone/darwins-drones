import type { Sample, Tape } from '../types'
import { mesh, type MeshData } from './mesh'
import { clamp, type View } from './replay'
import type { Scenery } from './vista/biomes'
import { dressing, inlays } from './walls/growth'
import { paintHazard } from './walls/hazards'
import { minerals, pigment, type Brush, type Point } from './walls/paint'
import { relief } from './walls/relief'
import { details, intersects, shelf, type Bank } from './walls/stone'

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
  project: Projection, course: Tape | Sample, view: View, scenery: Scenery, seed: number, scrolling = false,
) {
  const { width, height } = view
  const w = scrolling ? view.worldWidth : width
  const h = scrolling ? view.worldHeight : height
  const near = clamp(Math.min(width * .148, height * .212), 53, 144)
  // In the full course the same stones are further away.
  const unit = Math.min(near, Math.max(44, 12 * (view.x(1) - view.x(0))))
  const model = mesh()
  const ink = minerals(scenery)
  const markers = view.gates.map(g => g.x)
  const banks = (['roof', 'floor'] as const).map(side => {
    const roof = side === 'roof'
    const edge: Point[] = course[side].map(([x, y]) => [view.x(x!), roof ? h - view.y(y!) : view.y(y!)])
    if (edge[0]![0] > 0) edge.unshift([0, edge[0]![1]])
    const end = edge[edge.length - 1]!
    if (end[0] < w) edge.push([w, end[1]])
    const bank: Bank = { w, h, edge, roof, biome: scenery.biome, ink, unit, random: pigment(seed ^ (roof ? 0x87fa15 : 0xb69ce1)) }
    relief(model, bank)
    const obstacles = (course.hazards ?? []).filter(hazard => hazard.side === side)
    return { bank, obstacles, clear: markers.concat(obstacles.flatMap(({ start, tip, end }) => [start, (start + tip) / 2, tip, (tip + end) / 2, end].map(view.x))) }
  })

  return (ctx: Brush, left = 0, from = 0, to = width) => {
    // Start each bank's decorative stream again, so a backwards seek yields
    // the same stones, moss and flicks of light on both sides of a cut.
    for (const { bank, clear } of banks) {
      if (scrolling) bank.crop = { from, to, seed: seed ^ (bank.roof ? 0x65ce3 : 0x7f135) }
      dressing(ctx, bank, scenery, clear, h)
    }
    ctx.save()
    ctx.beginPath()
    for (const { bank } of banks) {
      ctx.save()
      if (bank.roof) ctx.transform(1, 0, 0, -1, 0, h)
      outline(ctx, bank.edge, h)
      ctx.restore()
    }
    ctx.clip()
    ctx.fillStyle = ink.shade
    ctx.fillRect(left, 0, width, h)
    // Overlap rows by a pixel to cover fractional backing-store scales.
    for (let y = 0; ; y += Math.max(1, height - 1)) {
      const tile = scrolling ? region(model, left, y, height, from, to) : model
      if (tile.indices.length) ctx.drawImage(project(tile), left, y, width, height)
      if (y + height >= h) break
    }
    ctx.restore()
    for (const { bank, obstacles, clear } of banks) {
      bank.random = pigment(bank.crop?.seed ?? seed ^ (bank.roof ? 0x65ce3 : 0x7f135))
      ctx.save()
      if (bank.roof) ctx.transform(1, 0, 0, -1, 0, h)
      ctx.beginPath()
      outline(ctx, bank.edge, h)
      ctx.clip()
      inlays(ctx, bank, clear)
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
