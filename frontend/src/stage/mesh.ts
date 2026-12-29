// Orthographic reliefs. Positions are in drawing units (y down), with
// increasing z towards the viewer. Keep the artist's colours in sRGB.
export interface MeshData {
  positions: number[]
  colors: number[]
  indices: number[]
}

export function mesh(): MeshData {
  return { positions: [], colors: [], indices: [] }
}

export function vertex(m: MeshData, x: number, y: number, z: number, color: number) {
  m.positions.push(x, y, z)
  m.colors.push(color >> 16, (color >> 8) & 255, color & 255)
  return m.colors.length / 3 - 1
}

export function mix(a: number, b: number, t: number) {
  const r = (a >> 16) * (1 - t) + (b >> 16) * t
  const g = ((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t
  const blue = (a & 255) * (1 - t) + (b & 255) * t
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(blue)
}

// The fallback projects the very same triangles once, into a cached Canvas2D
// sprite. Interpolating vertex colours avoids seams between translucent edges.
export function rasterize(m: MeshData, width: number, height: number, scale: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(canvas.width, canvas.height)
  const { data } = image
  const { positions: pos, colors, indices } = m
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3, b = indices[i + 1]! * 3, c = indices[i + 2]! * 3
    const ax = pos[a]! * scale, ay = pos[a + 1]! * scale
    const bx = pos[b]! * scale, by = pos[b + 1]! * scale
    const cx = pos[c]! * scale, cy = pos[c + 1]! * scale
    const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if (Math.abs(area) < 1e-6) continue
    const left = Math.max(0, Math.floor(Math.min(ax, bx, cx)))
    const right = Math.min(canvas.width, Math.ceil(Math.max(ax, bx, cx)))
    const top = Math.max(0, Math.floor(Math.min(ay, by, cy)))
    const bottom = Math.min(canvas.height, Math.ceil(Math.max(ay, by, cy)))
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const u = ((by - cy) * (x + .5 - cx) + (cx - bx) * (y + .5 - cy)) / area
        const v = ((cy - ay) * (x + .5 - cx) + (ax - cx) * (y + .5 - cy)) / area
        const w = 1 - u - v
        if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue
        const p = (y * canvas.width + x) * 4
        for (let k = 0; k < 3; k++) {
          data[p + k] = u * colors[a + k]! + v * colors[b + k]! + w * colors[c + k]!
        }
        data[p + 3] = 255
      }
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}
