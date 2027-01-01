// Official flights, as the server will run them. Node and the module worker
// both load this file, so it imports nothing.
export function fly({ OfficialCave, championBrain }, flights) {
  return flights.map(({ cave, save, brain }) => {
    let level, flight
    try {
      brain ??= championBrain(save)
      level = new OfficialCave(new TextEncoder().encode(JSON.stringify(cave)))
      flight = level.fly(brain)
      return { brain, summary: JSON.parse(flight.summary), recording: flight.recording }
    } catch (error) {
      return { error: String(error) }
    } finally {
      flight?.free()
      level?.free()
    }
  })
}

// A replay shows everything in its cave except how far along the way each gate
// is. That only decides how far a failed flight got, never how she flies.
export function caveFile({ timeLimitMs, size, start, rings, rooms, gates, movers, hazards }) {
  const middle = ({ a, b }) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  let s = 0
  let from = start
  return {
    version: 1, size, start, ticks: Math.round(timeLimitMs * 120 / 1000), rings, movers, hazards,
    rooms: rooms.map(({ kind, difficulty, hazard, mover, x0, x1, y0, y1, gates: [first, end] }, i) => ({
      spec: { kind, difficulty, hazard, mover, stamp: i + 1 }, x: [x0, x1], y: [y0, y1], gates: { start: first, end },
    })),
    gates: gates.map(gate => {
      const to = middle(gate)
      s += Math.hypot(to[0] - from[0], to[1] - from[1])
      from = to
      return { ...gate, s }
    }),
  }
}

// Twelve rooms in a row without a wall in the way, longer than practice ever is.
export function longHall() {
  const [low, high] = [4, 14]
  const ends = Array.from({ length: 12 }, (_, i) => 40 + 30 * i)
  const right = ends.at(-1) + 8
  return {
    version: 1, size: [right, 18], start: [5, 5.25], ticks: 14400,
    rings: [[[0, low], [right, low], [right, high], [0, high]]], movers: [], hazards: [],
    rooms: ends.map((x, i) => ({
      spec: { kind: 'hall', difficulty: 'easy', hazard: 'none', mover: 'none', stamp: 1 },
      x: [ends[i - 1] ?? 10, x], y: [low, high], gates: { start: i, end: i + 1 },
    })),
    gates: ends.map((x, i) => {
      const span = [[x, low], [x, high]]
      return { a: span[0], b: span[1], span, dir: [1, 0], s: x - 5, room: i, turn: false }
    }),
  }
}

// Every weight is zero but the last two biases: left jet off, right jet full.
export function straightOn() {
  const weights = new Float32Array(6688)
  weights.set([-100, 100], weights.length - 2)
  return new Uint8Array(weights.buffer)
}

// The recording's frames, in the order of a pose in the game.
export function readRecording(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (new TextDecoder().decode(bytes.subarray(0, 4)) !== 'PIPF' || bytes[4] !== 1) throw Error('Not a recording')
  const count = (bytes.length - 9) / 17
  return Array.from({ length: count }, (_, i) => {
    const at = 9 + 17 * i
    const t = i + 1 === count ? view.getUint32(5, true) : Math.round(i * 1000 / 15)
    return [t, ...[0, 4, 8].map(offset => view.getFloat32(at + offset, true)), ...bytes.subarray(at + 12, at + 17)]
  })
}
