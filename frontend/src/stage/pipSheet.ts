import { rasterize } from './mesh'
import type { PipMesh } from './pip'

// Project the shaded relief into one sheet per look. Pack by height to
// minimise unused space, but retain the original back-to-front draw order.
function bake(model: PipMesh, project: typeof rasterize) {
  const positions = model.positions.slice()
  const parts = model.parts.map(({ joint, start, end }) => {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
    for (let i = start; i < end; i += 3) {
      left = Math.min(left, positions[i]!)
      top = Math.min(top, positions[i + 1]!)
      right = Math.max(right, positions[i]!)
      bottom = Math.max(bottom, positions[i + 1]!)
    }
    const x = Math.floor(left) - 1, y = Math.floor(top) - 1
    const width = Math.ceil(right) + 1 - x, height = Math.ceil(bottom) + 1 - y
    return { joint, start, end, x, y, width, height, u: 0, v: 0 }
  })

  const width = 128, scale = 4
  // Put each tile on the lowest ledge it fits. The two-pixel gutters keep
  // neighbours out of the texture filter when the fleet is tiny.
  const skyline = new Uint16Array(width + 2)
  let height = 0
  for (const tile of parts.slice().sort((a, b) => b.height - a.height || b.width - a.width)) {
    let x = 0, y = Infinity
    for (let left = 0; left + tile.width <= width; left++) {
      let top = 0
      for (let j = left; j < left + tile.width + 2 && top < y; j++) top = Math.max(top, skyline[j]!)
      if (top < y) { x = left; y = top }
    }
    tile.u = x
    tile.v = y
    for (let i = tile.start; i < tile.end; i += 3) {
      positions[i] += x - tile.x
      positions[i + 1] += y - tile.y
    }
    height = Math.max(height, y + tile.height)
    skyline.fill(y + tile.height + 2, x, x + tile.width + 2)
  }
  const image = project({ ...model, positions }, width, height, scale)
  return { image, parts, width, height, scale }
}

const sheets = new WeakMap<PipMesh, ReturnType<typeof bake>>()
export function pipSheet(model: PipMesh, project = rasterize) {
  let sheet = sheets.get(model)
  if (!sheet) {
    sheet = bake(model, project)
    sheets.set(model, sheet)
  }
  return sheet
}
