import type { LevelView, Point } from './types'

const kinds: LevelView['rooms'][number]['kind'][] =
  ['hall', 'passage', 'shaft-up', 'shaft-down', 'hook-up', 'hook-down', 'zigzag', 'cavern']
const difficulties = ['easy', 'medium', 'hard']
const hazards = ['none', 'ice', 'magma', 'thorns']

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function point(value: unknown): value is Point {
  return Array.isArray(value) && value.length === 2 && Number.isFinite(value[0]) && Number.isFinite(value[1])
}

function axis(value: unknown) {
  return point(value) && ((value[0] === 0 && Math.abs(value[1]) === 1) || (value[1] === 0 && Math.abs(value[0]) === 1))
}

function oneOf(values: string[], value: unknown) {
  return typeof value === 'string' && values.includes(value)
}

/** Check the bounded drawing of a cave made of rooms. Only the engine
 * generates the cave and decides whether it can be flown. */
export function validLevelView(value: unknown): value is LevelView {
  if (!record(value) || value.layout !== 5) return false
  const { size, start, timeLimitMs, rings, rooms, gates, hazards: dangers, movers = [] } = value
  if (!point(size) || size[0] <= 0 || size[0] > 768 || size[1] <= 0 || size[1] > 560 ||
      !Array.isArray(rooms) || !integer(rooms.length, 2, 6) ||
      !integer(timeLimitMs, 9000 * rooms.length, 18000 * rooms.length) ||
      !Array.isArray(rings) || !integer(rings.length, 1, 19) ||
      !Array.isArray(gates) || !integer(gates.length, rooms.length, 3 * rooms.length) ||
      !Array.isArray(dangers) || dangers.length > rooms.length ||
      // The stage can't draw a moving obstacle yet. Never show a cave without it.
      !Array.isArray(movers) || movers.length > 0) return false

  const inside = (p: unknown) => point(p) && p[0] >= 0 && p[0] <= size[0] && p[1] >= 0 && p[1] <= size[1]
  const extent = (low: unknown, high: unknown, max: number) =>
    typeof low === 'number' && typeof high === 'number' && 0 <= low && low < high && high <= max
  if (!inside(start)) return false
  let walls = 0
  for (const ring of rings) {
    if (!Array.isArray(ring) || ring.length < 3) return false
    walls += ring.length
    if (walls > 640 || !ring.every(inside)) return false
  }

  let next = 0
  for (const [i, room] of rooms.entries()) {
    if (!record(room) || !oneOf(kinds, room.kind) || !oneOf(difficulties, room.difficulty) || !oneOf(hazards, room.hazard) ||
        !extent(room.x0, room.x1, size[0]) || !extent(room.y0, room.y1, size[1]) ||
        !Array.isArray(room.gates) || room.gates.length !== 2 || room.gates[0] !== next) return false
    const turns = room.kind === 'hook-up' || room.kind === 'hook-down' || room.kind === 'zigzag'
    const end = next + (turns ? 3 : 1)
    if (room.gates[1] !== end || end > gates.length) return false
    for (; next < end; next++) {
      const gate: unknown = gates[next]
      if (!record(gate) || gate.room !== i || gate.turn !== (next < end - 1) ||
          !inside(gate.a) || !inside(gate.b) || !axis(gate.dir) ||
          !Array.isArray(gate.span) || gate.span.length !== 2 || !gate.span.every(inside)) return false
    }
  }
  if (next !== gates.length) return false

  return dangers.every((danger: unknown) => record(danger) && integer(danger.room, 0, rooms.length - 1) &&
    danger.kind !== 'none' && danger.kind === rooms[danger.room].hazard &&
    Array.isArray(danger.shape) && danger.shape.length === 3 && danger.shape.every(inside))
}
