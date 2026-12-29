import { mix, vertex, type MeshData } from '../mesh'
import { clamp, wallAt } from '../replay'
import { facet, light, minerals, oval, pigment, wash, type Brush, type Point, type Random, type Theme } from './paint'

// Work with both banks facing up. Only the final vertex or canvas transform
// flips the ceiling, so the key always comes from inside the tunnel, left.
export interface Bank {
  edge: Point[]
  roof: boolean
  theme: Theme
  random: Random
  unit: number
  w: number
  h: number
  crop?: { from: number, to: number, seed: number }
}

export function intersects(bank: Bank, x: number, reach: number) {
  return !bank.crop || (x + reach >= bank.crop.from && x - reach <= bank.crop.to)
}

// Keep placement independent from the number of brush strokes culled in
// another tile. Each visible cluster gets the same detail on every visit.
export function details(bank: Bank, x: number) {
  return bank.crop ? pigment(bank.crop.seed ^ Math.imul(Math.round(x * 64), 0x9e3779b1)) : bank.random
}

// Each piece has a rough perimeter, a broken bevel and an offset crown.
// Split the bevel normals at the fractures but interpolate across the crown.
function boulder(m: MeshData, bank: Bank, x: number, y: number, rx: number, ry: number,
                 lean: number, exposure: number, z: number) {
  const { random, theme, roof, h } = bank
  const { sky, rock } = minerals[theme]
  const ink = 0x050820
  const base = mix(rock, 0x302769, random() * .52)
  const tone = (l: number) => mix(ink, l > .63 ? mix(base, sky, (l - .63) / .37) : base,
    clamp(Math.min(1, l / .63) * exposure, 0, 1))
  const point = (a: number, b: number, d: number, l: number) => {
    const py = y + ry * b + rx * a * lean
    return vertex(m, x + rx * a, roof ? h - py : py, z + d, tone(l))
  }
  const count = 7 + Math.floor(random() * 4)
  const offset = random() * 1.4
  const crown = point(random() * .42 - .3, -.24, 1.8, .36 + random() * .22)
  const ring = Array.from({ length: count }, (_, i) => {
    const a = (i + random() * .52) * 2 * Math.PI / count + offset
    const radius = .86 + random() * .2
    const cut = (n: number) => radius * Math.sign(n) * Math.abs(n) ** .68
    const u = cut(Math.cos(a)), v = cut(Math.sin(a))
    const bevel = .57 + random() * .31
    const p = u * bevel - .072, q = v * bevel - .105
    const lip = point(p, q, 1.25, clamp(.24 - .17 * u - .43 * v + random() * .18, .04, .92))
    return { u, v, p, q, lip }
  })
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % count]!
    const dx = (b.u - a.u) * rx, dy = (b.v - a.v) * ry
    const l = clamp((dx * .88 - dy * .4) / Math.hypot(dx, dy), 0, 1)
    const shine = .1 + l * (.72 + .18 * random())
    const left = point(a.u, a.v, 0, shine * .16)
    const right = point(b.u, b.v, 0, shine * .36)
    const lit = point(a.p, a.q, 1.25, shine)
    const end = point(b.p, b.q, 1.25, shine * .79)
    m.indices.push(left, right, lit, lit, right, end, a.lip, b.lip, crown)
    if (l > .67) {
      // Short bright cleavages follow the fracture direction. A dark
      // undercut on one side makes even a sliver read as a separate layer.
      const chip = (t: number, drop: number, value: number) =>
        point((a.p + t * (b.p - a.p)) * .83, (a.q + t * (b.q - a.q)) * .88 + drop, 1.86, value)
      const start = chip(.04, .06, .52), end = chip(.86, .01, .82)
      m.indices.push(start, chip(.34, -.01, .94), end, start, end, chip(.56, .13, .06))
    }
  })
}

export function relief(m: MeshData, bank: Bank) {
  const { w, h, unit, edge, random, roof } = bank
  let z = 0
  // Interleave plate-like ledges and exposed end grain, then throw the
  // nearest mass into shadow. Offsets vary independently on each bank.
  for (const [depth, size, light] of [[.13, .88, 1], [.42, 1.1, .77], [.83, 1.46, .32]] as const) {
    for (let x = -unit * .5; x < w + unit;) {
      const lip = wallAt(edge, x), rock = h - lip
      const rx = size * unit * (.26 + random() * .66)
      const ry = rock * (.19 + .2 * random()) * size
      const slope = (wallAt(edge, x + rx) - wallAt(edge, x - rx)) / (2 * rx)
      const lean = clamp(slope + random() * .38 - .19, -.46, .46)
      const y = lip + rock * (depth + (random() - .5) * .28)
      const exposure = light * (.72 + random() * .31) * (roof ? .86 : 1)
      boulder(m, bank, x, y, rx, ry, lean, exposure, z += 2)
      if (random() < .6) {
        boulder(m, bank, x + rx * .56, y + ry * .37, rx * .44, ry * .52, lean, exposure, z += 2)
      }
      x += rx * (1.06 + random() * .38)
    }
  }
}

export function shelf(ctx: Brush, bank: Bank) {
  const { random, w, edge, theme, unit } = bank
  const { rim, bounce, shade } = minerals[theme]
  // Keep the entire survey, even two very close knots. Only subdivide
  // *between* knots to vary the thickness and surface of the deposits.
  const path = new Path2D()
  const back: Point[] = []
  const s = unit / 100
  for (let k = 1; k < edge.length; k++) {
    const [x0, y0] = edge[k - 1]!, [x1, y1] = edge[k]!
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (13 * s)))
    const ledge = s * (5 + random() * 5)
    for (let j = 0; j < n; j++) {
      const t = (j ? j + random() * .7 - .35 : 0) / n
      const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t
      const depth = ledge * (.6 + random() * .76)
      path.lineTo(x, y)
      back.push([x, y + depth])
      if (random() < .34) {
        const d = depth * (1.3 + random())
        if (!intersects(bank, x, d)) continue
        facet(ctx, shade + 'c0', x - d * .8, y, x + d * .1, y + d, x + d * .31, y + depth, x + d * .68, y)
        facet(ctx, bounce + '5c', x - d * .8, y, x + d * .1, y + d, x - d * .1, y + depth * .72)
      }
    }
  }
  const end = edge[edge.length - 1]!
  path.lineTo(...end)
  path.lineTo(end[0], end[1] + 6 * s)
  for (const p of back.reverse()) path.lineTo(...p)
  ctx.fillStyle = bounce + '90'
  ctx.fill(path)
  for (let i = 1; i < back.length; i++) {
    const [x, y] = back[i]!, [u, v] = back[i - 1]!
    const dx = u - x, r = random() * s
    if (r < s * .23) continue
    const round = theme === 'thorns' || theme === 'magma'
    const cut = round ? 0 : random() * dx * .4
    if (!intersects(bank, x, dx + 1)) continue
    // Break the band into flakes, frost drips or warm scallops of clinker.
    if (round) {
      const radius = Math.max(.7, Math.min(dx * .6, r * 8))
      oval(ctx, wash(ctx, x, y - radius, x, y + radius, rim, bounce, shade),
        x, y - 2 * s, radius, radius * .9)
    } else {
      const depth = r * r / s * (theme === 'ice' ? 19 : 9)
      facet(ctx, wash(ctx, x, y - 5, x, y + depth + 1, rim + 'cf', bounce + 'ba', shade + '54'),
        x, y - 4 * s, u, v - 4 * s, u - dx * .28, v + depth * .51, x + cut, y + depth)
    }
    if (r > .42 * s) {
      facet(ctx, rim, x, y - s * 3, x + .24 * dx, y - s * 4, u, v - s * 5)
    }
  }
  for (let x = 0; x < w; x += s * (22 + random() * 51)) {
    if (!intersects(bank, x, unit)) continue
    const fleck = details(bank, x)
    const y = wallAt(edge, x)
    light(ctx, x, y, s * (28 + fleck() * 60), s * (16 + fleck() * 32), rim + '54')
    for (let i = 0; i < 7; i++) {
      const u = x + s * (fleck() - .5) * 59
      const v = wallAt(edge, u) + s * (2 + fleck() ** 2 * 24)
      const r = (.5 + fleck() ** 3 * 3) * s
      oval(ctx, i % 2 ? rim + 'b0' : shade + '8a', u, v, r, .5 * r, -.41)
    }
  }
  // Grazing light along the actual contact edge. The clip keeps the
  // outside half of both strokes out of the playable channel.
  ctx.beginPath()
  for (const p of edge) ctx.lineTo(...p)
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(5, s * 7)
  ctx.strokeStyle = wash(ctx, 0, 0, w, 0, bounce, rim + 'b0', bounce, rim + 'ab', bounce)
  ctx.stroke()
  ctx.lineWidth = Math.max(2.6, s * 3.8)
  const crest = ctx.createLinearGradient(0, 0, w, 0)
  for (let i = 0; i <= 16; i++) {
    crest.addColorStop(i / 16, i % 2 ? rim + 'bf' : random() > .5 ? '#fffde5' : '#ffffff')
  }
  ctx.strokeStyle = crest
  ctx.stroke()
}
