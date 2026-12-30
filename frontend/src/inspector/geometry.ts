import { layers, lookAngle, sizes, type Layer, type Unit } from './layout'

export interface Point { x: number, y: number }

interface MapGeometry {
  width: number
  height: number
  /** Stages run down the page instead of across it. */
  tall: boolean
  /** Pip, at the centre of the look lines. */
  pip: Point
  /** Empty for a layer the map leaves out. */
  units: Record<Layer, Point[]>
  ring: Point & { radius: number }
  /** Pip again, between her four jets. */
  jets: Point
  headings: Record<Layer, Point>
}

// Fixed pixels keep neighbouring units at least 24 px apart at every width.
const shortLine = 70
const longLine = 128
const ringSize = 88
/** Below this width the stages run down the page. */
export const narrow = 778

function look(index: number, centre: Point): Point {
  const angle = lookAngle(index)! * Math.PI / 180
  const length = index < 16 ? shortLine : longLine
  return { x: centre.x + Math.cos(angle) * length, y: centre.y - Math.sin(angle) * length }
}

function onRing(index: number, centre: Point): Point {
  const angle = (index / sizes.memory) * 2 * Math.PI - Math.PI / 2
  return { x: centre.x + Math.cos(angle) * ringSize, y: centre.y + Math.sin(angle) * ringSize }
}

/** Each jet sits on the side it pushes Pip towards, in the order up, down, left, right. */
function cross({ x, y }: Point, across: number, along: number): Point[] {
  return [{ x, y: y - along }, { x, y: y + along }, { x: x - across, y }, { x: x + across, y }]
}

const times = <T>(count: number, make: (index: number) => T) => Array.from({ length: count }, (_, i) => make(i))

function wide(width: number): MapGeometry {
  const height = 600
  const top = 66
  const pip = { x: 92, y: top + 88 }
  const first = pip.x + longLine
  // Each gap keeps its labels apart at the narrowest width, then takes a share of what is left.
  // The last one also has two long headings over it: Décodeur and Propulseurs.
  const spare = width - narrow
  const encoder = first + 64 + spare * 0.2
  const memory = encoder + 177 + spare * 0.25
  const decoder = memory + 137 + spare * 0.3
  const ring = { x: memory, y: top + 262, radius: ringSize }
  const column = (count: number, x: number, step: number, zigzag = 0) => times(count, i => ({
    x: x + (i % 2 ? zigzag : -zigzag), y: ring.y + (i - (count - 1) / 2) * step,
  }))
  const x: Record<Layer, number> = {
    input: pip.x + 30, encoder, memory, decoder, output: decoder + 116 + spare * 0.2,
  }
  const jets = { x: x.output, y: ring.y }
  return {
    width, height, tall: false, pip, ring, jets,
    units: {
      input: [...times(22, i => look(i, pip)), ...times(9, i => ({ x: first - 8, y: top + 212 + i * 34 }))],
      encoder: column(24, x.encoder, 21.5, 13),
      memory: times(16, i => onRing(i, ring)),
      decoder: column(12, x.decoder, 40),
      output: cross(jets, 37, 94),
    },
    headings: Object.fromEntries(layers.map(layer => [layer, { x: x[layer], y: 0 }])) as Record<Layer, Point>,
  }
}

// One stage below the other. A phone shows a layer with the layer it reads, or all five.
function tall(width: number, shown: readonly Layer[]): MapGeometry {
  const heading = 48
  const centre = width / 2
  const pip = { x: Math.max(88, centre - 40), y: 0 }
  const ring = { x: centre, y: 0, radius: ringSize }
  const jets = { x: centre, y: 0 }
  const units = Object.fromEntries(layers.map(layer => [layer, []])) as unknown as Record<Layer, Point[]>
  const headings = Object.fromEntries(layers.map(layer => [layer, { x: 0, y: 0 }])) as Record<Layer, Point>
  const rows = (count: number, columns: number, top: number) => times(count, i => ({
    x: centre + (i % columns - (columns - 1) / 2) * Math.min(58, (width - 12) / columns), y: top + Math.floor(i / columns) * 42,
  }))
  let y = 0
  for (const layer of layers) {
    if (!shown.includes(layer)) continue
    if (y) y += 34
    headings[layer] = { x: 0, y }
    y += heading
    if (layer === 'input') {
      pip.y = y + 82
      const readings = pip.y + 112
      // Long names take three lines on the narrowest screens.
      const pitch = width < 300 ? 44 : 36
      units.input = [
        ...times(22, i => look(i, pip)),
        ...times(9, i => ({ x: 12 + (i < 5 ? 0 : centre), y: readings + (i % 5) * pitch })),
      ]
      y = readings + 4 * pitch + 18
    } else if (layer === 'memory') {
      // A heading in larger text reaches past its row, so the top labels start lower.
      ring.y = y + ringSize + 36
      units.memory = times(16, i => onRing(i, ring))
      y = ring.y + ringSize + 34
    } else if (layer === 'output') {
      jets.y = y + 118
      units.output = cross(jets, 64, 72)
      y += 230
    } else {
      const columns = layer === 'encoder' ? 8 : 6
      units[layer] = rows(sizes[layer], columns, y + 14)
      y += sizes[layer] / columns * 42
    }
  }
  return { width, height: y + 4, tall: true, pip, ring, jets, units, headings }
}

export function mapGeometry(width: number, shown: readonly Layer[] = layers): MapGeometry {
  return width < narrow ? tall(Math.max(240, width), shown) : wide(width)
}

/**
 * How the grid draws one weight. The area grows with its distance from zero. A negative too
 * small to stay hollow becomes a dash, so its shape still carries the sign without the colour.
 */
export function weightMark(weight: number, scale: number, room: number) {
  if (!weight) return
  const side = Math.sqrt(Math.min(1, Math.abs(weight) / scale)) * room
  if (weight > 0) return { shape: 'solid', width: Math.max(1, side), height: Math.max(1, side) } as const
  if (side < 4) return { shape: 'dash', width: Math.max(3, side), height: 1 } as const
  return { shape: 'hollow', width: side, height: side } as const
}

export const traces = { look: 6, memory: 21, jet: 24, caption: 18 } as const

/** Tops of the parts of the flight chart. Sensors come first, as they do in a decision. */
export function traceLayout(looks: boolean, chosen: boolean) {
  const gap = 12
  let y = 0
  const part = (height: number, caption: number = traces.caption) => {
    const top = y + caption
    y = top + height + gap
    return top
  }
  const own = chosen ? part(traces.jet) : undefined
  const short = looks ? part(16 * traces.look) : undefined
  const long = looks ? part(6 * traces.look) : undefined
  const memory = part(sizes.memory * traces.memory)
  const jets = part(sizes.output * traces.jet)
  return { own, short, long, memory, jets, height: y - gap + 4 }
}

/** A curve between two units, if the map draws both. Links inside the memory bend towards the middle of its ring. */
export function curve({ units, ring, tall }: MapGeometry, from: Unit, to: Unit): string | undefined {
  const a = units[from.layer][from.index]
  const b = units[to.layer][to.index]
  if (!a || !b) return
  const round = (n: number) => Math.round(n * 10) / 10
  const start = `M${round(a.x)} ${round(a.y)}`
  const end = `${round(b.x)} ${round(b.y)}`
  if (from.layer === to.layer) {
    if (from.index === to.index) {
      // A unit that feeds itself loops outside the ring.
      const out = (turn: number, reach: number) => {
        const angle = Math.atan2(a.y - ring.y, a.x - ring.x) + turn
        return `${round(ring.x + Math.cos(angle) * reach)} ${round(ring.y + Math.sin(angle) * reach)}`
      }
      return `${start}C${out(-0.35, ring.radius + 42)} ${out(0.35, ring.radius + 42)} ${end}`
    }
    return `${start}Q${round(ring.x + (a.x + b.x - 2 * ring.x) * 0.12)} ${round(ring.y + (a.y + b.y - 2 * ring.y) * 0.12)} ${end}`
  }
  const middle = tall ? (a.y + b.y) / 2 : (a.x + b.x) / 2
  return tall
    ? `${start}C${round(a.x)} ${round(middle)} ${round(b.x)} ${round(middle)} ${end}`
    : `${start}C${round(middle)} ${round(a.y)} ${round(middle)} ${round(b.y)} ${end}`
}
