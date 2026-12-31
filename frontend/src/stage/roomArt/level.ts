import type { LevelView } from '../../types'

/** One straight piece of rock face, in pixels with y down. Local x runs along
 * it and local y runs into the rock, whichever way the face is turned. */
export interface Edge {
  x: number
  y: number
  length: number
  /** Direction of travel. */
  dx: number
  dy: number
  /** Distance already covered around the ring. */
  along: number
  /** Tangent of half the turn at each end. Positive opens the rock out. */
  start: number
  end: number
  /** 1 faces up, 0 sideways and -1 down. */
  up: number
}

export interface Outline {
  edges: Edge[]
  /** The rings alone, for strokes and, with evenodd, for the open air. */
  air: Path2D
  /** Everything else, with evenodd. */
  rock: Path2D
}

export function outline(rings: LevelView['rings'], px: (n: number) => number, py: (n: number) => number): Outline {
  const edges: Edge[] = [], air = new Path2D(), rock = new Path2D()
  rock.rect(-1e5, -1e5, 2e5, 2e5)
  for (const ring of rings) {
    const points = ring.map(([x, y]) => [px(x), py(y)] as const)
      .filter((p, i, all) => { const q = all[(i + 1) % all.length]!; return Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-3 })
    points.forEach(([x, y], i) => i ? air.lineTo(x, y) : air.moveTo(x, y))
    air.closePath()
    const first = edges.length
    let along = 0
    points.forEach(([x, y], i) => {
      const [u, v] = points[(i + 1) % points.length]!, length = Math.hypot(u - x, v - y)
      const dx = (u - x) / length, dy = (v - y) / length
      edges.push({ x, y, length, dx, dy, along, start: 0, end: 0, up: dx })
      along += length
    })
    for (let i = first; i < edges.length; i++) {
      const from = edges[i]!, to = edges[i + 1] ?? edges[first]!
      // Screen y points down, so a turn to the left has a negative cross.
      const cross = from.dy * to.dx - from.dx * to.dy, dot = from.dx * to.dx + from.dy * to.dy
      from.end = to.start = Math.max(-4, Math.min(4, cross / Math.max(1e-6, 1 + dot)))
    }
  }
  rock.addPath(air)
  return { edges, air, rock }
}

/** The part of the rock between two depths that belongs to this face, as local
 * corners. Neighbours share the line that halves the corner between them. */
export function course({ length, start, end }: Edge, from: number, to: number) {
  const narrowing = -(start + end)
  if (narrowing > 0) to = Math.min(to, length / narrowing)
  if (to <= from) return undefined
  return [[-from * start, from], [length + from * end, from], [length + to * end, to], [-to * start, to]] as const
}

/** Local coordinates. A roof is the same drawing turned over. */
export function face(ctx: CanvasRenderingContext2D, { x, y, dx, dy }: Edge) {
  ctx.transform(dx, dy, -dy, dx, x, y)
}

export function near(edge: Edge, x: number, y: number) {
  const t = Math.max(0, Math.min(edge.length, (x - edge.x) * edge.dx + (y - edge.y) * edge.dy))
  return Math.hypot(x - edge.x - t * edge.dx, y - edge.y - t * edge.dy)
}

/** Whether a point is in the rock. Crossing the outline an odd number of times
 * on the way out means it is in the air. */
export function solid(edges: readonly Edge[], x: number, y: number) {
  let rock = true
  for (const e of edges) {
    const v = e.y + e.dy * e.length
    if ((e.y > y) !== (v > y) && x < e.x + (y - e.y) * e.dx / e.dy) rock = !rock
  }
  return rock
}

export interface Area { x: number, y: number, w: number, h: number }

export function touches({ x, y, length, dx, dy }: Edge, area: Area, reach: number) {
  const u = x + dx * length, v = y + dy * length
  return Math.max(x, u) + reach >= area.x && Math.min(x, u) - reach <= area.x + area.w
    && Math.max(y, v) + reach >= area.y && Math.min(y, v) - reach <= area.y + area.h
}
