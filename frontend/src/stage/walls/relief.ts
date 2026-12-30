import { mix, vertex, type MeshData } from '../mesh'
import { clamp, wallAt } from '../replay'
import type { Biome } from '../vista/biomes'
import type { Bank } from './stone'

// Every generator works with its bank facing up and light arriving from the
// tunnel, upper left. The last step flips a ceiling. Rock loses light with
// depth, which keeps the eye on the edge that matters.
function chisel(m: MeshData, bank: Bank) {
  const { roof, h, unit, edge, ink } = bank
  let z = 0
  const lit = (x: number, y: number) => clamp(1.06 - Math.max(0, y - wallAt(edge, x)) / unit * .46, .16, 1) * (roof ? .92 : 1)
  // 0 is a crevice, .55 the stone itself and 1 a face turned to the light.
  const tone = (l: number, body: number) => l > .55
    ? mix(body, ink.lit, clamp((l - .55) / .45, 0, 1))
    : mix(ink.dark, body, clamp(l / .55, 0, 1))
  return {
    raise() { z += 2 },
    point(x: number, y: number, dz: number, l: number, body: number) {
      return vertex(m, x, roof ? h - y : y, z + dz, tone(l * lit(x, y), body))
    },
    face(...points: number[]) {
      for (let i = 2; i < points.length; i++) m.indices.push(points[0]!, points[i - 1]!, points[i]!)
    },
  }
}
type Chisel = ReturnType<typeof chisel>

// Rough perimeter, broken bevel, offset crown. Normals split at a fracture.
function boulder(c: Chisel, bank: Bank, x: number, y: number, rx: number, ry: number, lean: number, light: number) {
  const { random, ink } = bank
  const body = mix(ink.stone, random() < .5 ? ink.dark : ink.glow, random() * .26)
  c.raise()
  const point = (a: number, b: number, d: number, l: number) => c.point(x + rx * a, y + ry * b + rx * a * lean, d, l * light, body)
  const count = 7 + Math.floor(random() * 4), offset = random() * 1.4
  const crown = point(random() * .42 - .3, -.24, 1.8, .42 + random() * .2)
  const ring = Array.from({ length: count }, (_, i) => {
    const a = (i + random() * .52) * 2 * Math.PI / count + offset, radius = .86 + random() * .2
    const cut = (n: number) => radius * Math.sign(n) * Math.abs(n) ** .68
    const u = cut(Math.cos(a)), v = cut(Math.sin(a)), bevel = .57 + random() * .31
    const p = u * bevel - .072, q = v * bevel - .105
    return { u, v, p, q, lip: point(p, q, 1.25, clamp(.3 - .17 * u - .43 * v + random() * .18, .06, .94)) }
  })
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % count]!
    const dx = (b.u - a.u) * rx, dy = (b.v - a.v) * ry
    const l = clamp((dx * .88 - dy * .4) / Math.hypot(dx, dy), 0, 1), shine = .12 + l * (.76 + .2 * random())
    const left = point(a.u, a.v, 0, shine * .2), right = point(b.u, b.v, 0, shine * .4)
    const p = point(a.p, a.q, 1.25, shine), q = point(b.p, b.q, 1.25, shine * .8)
    c.face(left, right, q, p)
    c.face(a.lip, b.lip, crown)
  })
}

function boulders(c: Chisel, bank: Bank) {
  const { w, h, unit, edge, random } = bank
  for (const [depth, size, light] of [[.12, .72, 1.06], [.4, 1.05, .86], [.8, 1.5, .5]] as const) {
    for (let x = -unit * .5; x < w + unit;) {
      const lip = wallAt(edge, x), rock = h - lip, rx = size * unit * (.3 + random() ** 1.5 * 1.25)
      const slope = (wallAt(edge, x + rx) - wallAt(edge, x - rx)) / (2 * rx)
      const lean = clamp(slope + random() * .38 - .19, -.46, .46), ry = rock * (.17 + .2 * random()) * size
      const y = lip + rock * (depth + (random() - .5) * .24)
      boulder(c, bank, x, y, rx, ry, lean, light * (.8 + random() * .3))
      if (random() < .6) boulder(c, bank, x + rx * .56, y + ry * .37, rx * .44, ry * .52, lean, light)
      x += rx * (1.06 + random() * .38)
    }
  }
}

// Cooling joints. Six-sided stems in stepped ranks, each cap a small stage.
function columns(c: Chisel, bank: Bank) {
  const { w, h, unit, edge, random, ink } = bank
  for (const [k, start] of [0, .5, 1.12, 1.8].entries()) {
    const cw = unit * (.27 + .035 * k)
    for (let x = -cw * (k % 2 ? .5 : 1); x < w + cw; x += cw * .93) {
      const r = cw * .55, top = wallAt(edge, x) + unit * (start + (k ? (random() - .5) * .42 : .02))
      if (top > h + 4) continue
      const body = mix(ink.stone, random() < .3 ? ink.glow : ink.dark, random() * .28), fall = h + 20, tall = unit * 1.5
      c.raise()
      const shade = .52 + random() * .2 - k * .05
      const cut = x + r * (.12 + random() * .2)
      const side = (u: number, v: number, du: number, dv: number, l: number) => c.face(
        c.point(u, top + du, 0, l, body), c.point(v, top + dv, 0, l * .92, body),
        c.point(v, Math.min(fall, top + tall), 0, l * .4, body), c.point(u, Math.min(fall, top + tall), 0, l * .46, body))
      side(x - r, x - r * .52, 0, r * .3, shade + .2)
      side(x - r * .52, cut, r * .3, r * .3, shade)
      side(cut, x + r, r * .3, 0, shade * .42)
      const cap = (u: number, v: number, l: number) => c.point(x + r * u, top + r * v, .6, l, body)
      c.face(cap(-1, 0, 1.1), cap(-.5, -.3, .92), cap(.52, -.3, .8), cap(1, 0, .7), cap((cut - x) / r, .3, .8), cap(-.52, .3, 1))
      // Joints across the stem, one lit lip and one gap.
      for (let y = top + unit * (.24 + random() * .3); y < Math.min(h, top + tall * .8); y += unit * (.3 + random() * .4)) {
        const g = unit * .022
        c.face(c.point(x - r, y, .4, .12, body), c.point(x - r * .52, y + r * .3, .4, .1, body), c.point(cut, y + r * .3, .4, .1, body),
          c.point(cut, y + r * .3 + g, .4, .1, body), c.point(x - r * .52, y + r * .3 + g, .4, .1, body), c.point(x - r, y + g, .4, .12, body))
        c.face(c.point(x - r, y + g, .5, .95, body), c.point(x - r * .52, y + r * .3 + g, .5, .85, body), c.point(x - r * .52, y + r * .3 + 2 * g, .5, .6, body), c.point(x - r, y + 2 * g, .5, .7, body))
      }
    }
  }
}

// Bedding planes that follow the lip, then settle level with depth. A mine
// shows short broken blocks; a canyon long wind-cut bands.
function strata(c: Chisel, bank: Bank) {
  const { w, h, unit, edge, random, ink, biome } = bank
  const dune = biome === 'fossil'
  const mean = edge.reduce((sum, p) => sum + p[1], 0) / edge.length
  let depth = 0
  for (let row = 0; depth < h; row++) {
    const thick = unit * (dune ? .09 + random() ** 2 * .22 : .1 + random() ** 1.4 * .3), phase = random() * 9
    const settle = clamp(1 - depth / (unit * 2.4), 0, 1)
    const line = (x: number, d: number) => mean + (wallAt(edge, x) - mean) * settle  + d + (dune ? unit * .035 * Math.sin(x / unit * 1.7 + phase) : 0)
    const swap = random(), bed = swap < .24 ? mix(ink.stone, ink.b, .3) : swap < .52 ? mix(ink.stone, ink.lit, .24) : swap < .7 ? mix(ink.stone, ink.dark, .3) : ink.stone
    if (depth + mean > h + unit) break
    for (let x = -unit * random(); x < w + 4;) {
      const long = unit * (dune ? .8 + random() * 1.9 : .3 + random() ** 1.5 * 1.25), end = x + long - unit * .012
      const cuts = Math.max(1, Math.ceil(long / (unit * .3)))
      const body = mix(bed, random() < .5 ? ink.dark : ink.lit, random() * .14), jut = (random() - .5) * unit * (dune ? .02 : .05)
      const l = .5 + random() * .2
      c.raise()
      for (let i = 0; i < cuts; i++) {
        const u = x + (end - x) * i / cuts, v = x + (end - x) * (i + 1) / cuts
        const top = (n: number) => line(n, depth + jut), low = (n: number) => line(n, depth + thick + jut * .4)
        const fade = 1 - .3 * i / cuts
        c.face(c.point(u, top(u) + thick * .16, 0, l * fade, body), c.point(v, top(v) + thick * .16, 0, l * fade * .94, body),
          c.point(v, low(v) - thick * .12, 0, l * .6 * fade, body), c.point(u, low(u) - thick * .12, 0, l * .66 * fade, body))
        c.face(c.point(u, top(u), .3, 1.12, body), c.point(v, top(v), .3, 1, body), c.point(v, top(v) + thick * .2, .3, .74, body), c.point(u, top(u) + thick * .2, .3, .8, body))
        c.face(c.point(u, low(u) - thick * .14, .3, .22, body), c.point(v, low(v) - thick * .14, .3, .18, body), c.point(v, low(v) + 1, .3, .05, body), c.point(u, low(u) + 1, .3, .05, body))
      }
      const e = end, t = line(e, depth + jut), b = line(e, depth + thick)
      c.face(c.point(e - unit * .035, t, .5, .3, body), c.point(e, t + thick * .1, .5, .12, body), c.point(e, b, .5, .05, body), c.point(e - unit * .02, b, .5, .16, body))
      x += long
    }
    depth += thick
  }
}

// Water-rounded forms. Cobbles under moss, or tall dripstone pleats.
function rounded(c: Chisel, bank: Bank) {
  const { w, h, unit, edge, random, ink, biome } = bank
  const tall = biome === 'karst'
  const rows = tall ? [[.02, .19, 1.5], [.62, .25, 1.4], [1.3, .32, 1.6]] as const
    : [[.02, .2, .8], [.24, .3, .74], [.6, .42, .7], [1.1, .52, .72], [1.75, .66, .7]] as const
  for (const [start, size, aspect] of rows) {
    for (let x = -unit * size; x < w + unit;) {
      const rx = unit * size * (.6 + random() * .66), ry = rx * aspect * (tall ? .9 + random() * 1.5 : .8 + random() * .4)
      const y = wallAt(edge, x) + unit * (start + (random() - .5) * size * .7) + ry * (tall ? .72 : .5)
      if (y - ry > h) { x += rx; continue }
      const body = mix(ink.stone, random() < .5 ? ink.lit : ink.dark, random() * .2), tilt = tall ? 0 : (random() - .5) * .5
      const n = 14
      c.raise()
      const ring = (r: number, dz: number) => Array.from({ length: n }, (_, i) => {
        const a = i / n * Math.PI * 2, nx = Math.cos(a) * r, ny = Math.sin(a) * r, nz = Math.sqrt(Math.max(0, 1 - r * r))
        const px = nx * rx, py = (tall && ny > 0 ? ny * 1.25 : ny) * ry
        const l = .4 + .3 * nz - .44 * ny - .26 * nx - (r > .98 ? .16 : 0)
        return c.point(x + px - py * tilt, y + py + px * tilt, dz, clamp(l, .03, 1.15), body)
      })
      const outer = ring(1, 0), mid = ring(.8, .8), inner = ring(.46, 1.4), crown = c.point(x - rx * .12, y - ry * .14, 1.7, .8, body)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        c.face(outer[i]!, outer[j]!, mid[j]!, mid[i]!)
        c.face(mid[i]!, mid[j]!, inner[j]!, inner[i]!)
        c.face(inner[i]!, inner[j]!, crown)
      }
      x += rx * (tall ? 1.3 : 1.5)
    }
  }
}

// Pressure ice. Long clean planes, a luminous upper edge, blue depths.
function sheets(c: Chisel, bank: Bank) {
  const { w, h, unit, edge, random, ink } = bank
  for (const [start, size, light] of [[0, .62, 1.05], [.46, .95, .92], [1.1, 1.4, .72]] as const) {
    for (let x = -unit; x < w + unit;) {
      const wide = unit * size * (.5 + random() * .8), lean = (random() - .5) * wide * .9, tall = unit * size * (1.3 + random() * .8)
      const l = x, r = x + wide, m = x + wide * (.34 + random() * .3)
      const top = (u: number) => wallAt(edge, u) + unit * start + (start ? (random() - .3) * unit * .3 : 0)
      const a = top(l), b = top(m) - (start ? unit * .12 : 0), d = top(r), low = Math.max(a, b, d) + tall
      const body = mix(ink.stone, ink.a, random() * .4), deep = mix(body, ink.dark, .3)
      c.raise()
      const shine = light * (.6 + random() * .22)
      c.face(c.point(l, a, 0, shine + .26, body), c.point(m, b, 0, shine + .36, body), c.point(m + lean, low, 0, .2, deep), c.point(l + lean * .8, low, 0, .16, deep))
      c.face(c.point(m, b, 0, shine * .9, body), c.point(r, d, 0, shine * .66, body), c.point(r + lean, low, 0, .1, deep), c.point(m + lean, low, 0, .13, deep))
      const edgeWidth = unit * .03
      c.face(c.point(m, b, .4, 1.3, ink.lit), c.point(m + edgeWidth, b + 2, .4, 1, ink.lit), c.point(m + lean * .7 + 1, b + (low - b) * .7, .4, .3, body), c.point(m + lean * .7, b + (low - b) * .7, .4, .4, body))
      c.face(c.point(l, a, .4, 1.3, ink.lit), c.point(m, b, .4, 1.3, ink.lit), c.point(m, b + edgeWidth, .4, .9, body), c.point(l, a + edgeWidth, .4, .9, body))
      for (let i = 0; i < 2; i++) {
        const t = .1 + random() * .4, y = a + (low - a) * t, u = l + lean * .8 * t, k = wide * (.12 + random() * .22)
        c.face(c.point(u + 2, y, .5, 1.05, body), c.point(u + k, y - k * .7, .5, .9, body), c.point(u + k * 1.1, y - k * .4, .5, .6, body), c.point(u + 3, y + k * .4, .5, .6, body))
      }
      x += wide * .82
    }
  }
}

const geology: Record<Biome, (c: Chisel, bank: Bank) => void> = {
  geode: boulders, glowcap: rounded, mine: strata, karst: rounded, fossil: strata, ice: sheets, magma: columns, thorns: rounded,
}

export function relief(m: MeshData, bank: Bank) {
  geology[bank.biome](chisel(m, bank), bank)
}
