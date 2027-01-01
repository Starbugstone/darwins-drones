import type { Comparison, Course, Frame, Geometry, LevelView, Sample, Tape } from '../types'
import type { Look } from '../guest'

export type { Look }

export interface StageProps {
  comparison?: Comparison
  inherited?: boolean
  earlierReplay?: boolean
  replayGeneration?: number
  sample?: Sample
  transition?: { from: number; fraction: number }
  highlight?: number
  visible?: number
  timeMs: number
  /** Other pilots' effects can finish while all recorded poses stand still. */
  secondaryTimeMs?: number
  lang: 'en' | 'fr'
  reduced: boolean
  showRays: boolean
  showTrail: boolean
  look?: Look
}

export interface ReplayNames {
  early: string
  latest: string
}

export function replayTags(
  { inherited, earlierReplay, replayGeneration }: Pick<StageProps, 'inherited' | 'earlierReplay' | 'replayGeneration'>,
  words: ReplayNames & { previous: string, recorded: string },
): ReplayNames {
  return {
    early: inherited ? words.previous : words.early,
    latest: earlierReplay || !replayGeneration ? words.recorded : words.latest,
  }
}

export function describeReplay(lang: StageProps['lang'], name: string, pair: Comparison, titles: ReplayNames) {
  const hp = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 })
  const first = hp.format(pair.early.hp), last = hp.format(pair.latest.hp)
  return lang === 'fr'
    ? `Vols enregistrés de ${name}, grotte ${pair.seed}. ${titles.early} en pointillés, ${first} PV à la fin. ${titles.latest} en trait plein, ${last} PV à la fin.`
    : `Recorded flights of ${name} in cave ${pair.seed}. ${titles.early}, dashed, ended with ${first} HP. ${titles.latest}, solid, ended with ${last} HP.`
}

export const cyan = '#6de8ff'
export const amber = '#ffce75'
export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))

function equalNumbers(a?: number[], b?: number[]) {
  return a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]))
}

// The engine can send one flight in both roles on the same cave. Only the
// solid tape has impact events. A tied result or generation number alone
// cannot tell us whether the dashed tape took that same flight.
export function sameRecording({ early, latest }: Comparison) {
  const a = early.tape.frames, b = latest.tape.frames
  return early.ms === latest.ms && early.hp === latest.hp && early.finished === latest.finished &&
    early.progress === latest.progress && early.checkpoint === latest.checkpoint &&
    early.passedCheckpoints === latest.passedCheckpoints && early.checkpointCount === latest.checkpointCount &&
    a.length === b.length && a.every((p, i) => {
      const q = b[i]!
      return p.t === q.t && p.x === q.x && p.y === q.y && p.a === q.a && p.hp === q.hp &&
        equalNumbers(p.choices, q.choices) && equalNumbers(p.jets, q.jets) &&
        equalNumbers(p.memory, q.memory) &&
        p.rays.length === q.rays.length && p.rays.every((ray, j) => equalNumbers(ray, q.rays[j]))
    })
}

// Find the recorded observation, independently for each tape.
export function frameIndex(frames: { t: number }[] | number[][], ms: number) {
  let lo = 0, hi = frames.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    const frame = frames[mid]!
    if ((Array.isArray(frame) ? frame[0]! : frame.t) <= ms) lo = mid + 1
    else hi = mid
  }
  return lo - 1
}

export function wallAt(edge: number[][], x: number) {
  for (let i = 1; i < edge.length; i++) {
    const a = edge[i - 1]!, b = edge[i]!
    if (x <= b[0]!) {
      const t = clamp((x - a[0]!) / (b[0]! - a[0]!), 0, 1)
      return a[1]! + t * (b[1]! - a[1]!)
    }
  }
  return edge[edge.length - 1]![1]!
}

export function gateScale(width: number, close: boolean) {
  return (width < 460 ? .74 : 1) * (close ? .58 : 1)
}

// All views use the same measured apertures. Convert from y-up only
// here, without rounding the endpoints or padding a small target for art.
function opening(course: Course, at: number, range: [number, number] | undefined,
  finish: boolean, x: (n: number) => number, y: (n: number) => number) {
  const roof = y(wallAt(course.roof, at)), floor = y(wallAt(course.floor, at))
  return {
    x: x(at), roof, floor, finish,
    top: range ? y(range[1]) : roof,
    bottom: range ? y(range[0]) : floor,
  }
}
export type Opening = ReturnType<typeof opening> & { halfWidth?: number }

// For horizontal as well as vertical windows, keep the full measured
// rectangle for off-screen tests and label clearance. The art uses dir.
function roomOpening(gate: LevelView['gates'][number], finish: boolean,
  x: (n: number) => number, y: (n: number) => number): Opening {
  const { a, b, span } = gate
  return {
    x: (x(a[0]) + x(b[0])) / 2, halfWidth: Math.abs(x(b[0]) - x(a[0])) / 2,
    top: Math.min(y(a[1]), y(b[1])), bottom: Math.max(y(a[1]), y(b[1])),
    roof: Math.min(y(span[0][1]), y(span[1][1])), floor: Math.max(y(span[0][1]), y(span[1][1])), finish,
  }
}

export function startX(course: Tape | Sample) {
  return ('tracks' in course ? course.tracks[0]?.[0]?.[1] : course.frames[0]?.x) ?? 0
}

export function sectionCount(course?: Tape | Sample) {
  if (course && 'level' in course) return course.level.rooms.length
  return course?.screenWidth ? Math.max(1, Math.ceil(course.length / course.screenWidth)) : 1
}

// Keep the crest out of the airspace. Switch banks on the shortest courses
// instead of sliding either symbol away from its measured centreline.
function placeBadge(badge: { x: number, y: number, opacity: number }, gate: Opening, spacing: number,
  width: number, height: number, zoom: number, route: boolean, full = false, pilotY = height / 2) {
  if (route) {
    const r = crestRadius(width, zoom, spacing)
    badge.x = gate.x
    // Keep a scrolling badge on the same bank throughout a pan. Fade it
    // under the fixed controls instead of jumping to the opposite bank.
    if (!full) {
      badge.y = Math.max(r + 6, gate.roof - r - 5)
      const top = badge.y - r, bottom = height - badge.y - r
      const left = gate.x - 1.7 * r, right = width - gate.x - 1.7 * r
      const controls = width <= 540 ? Math.max(right - 205, bottom - 60) : Math.max(right - 230, top - 66)
      const room = Math.min(gate.x - r, width - gate.x - r, bottom, gate.top - badge.y - r,
        Math.max(left - (width <= 540 ? 210 : 260), top - 60),
        Math.max(left - clamp(width * .27, 105, 228) - 15, bottom - 76), controls)
      badge.opacity = clamp(room / 6, 0, 1)
      return
    }
    const top = gate.x < 260 || (width > 540 && gate.x > width - 210) ? 61 : 6
    const bottom = height - (gate.x < 280 ? 76 : (width <= 540 && gate.x > width - 186) ? 54 : 6)
    const above = gate.roof - top, below = bottom - gate.floor
    badge.y = above >= 2 * r + 5 || (below < 2 * r + 5 && pilotY >= height * .38)
      ? clamp(gate.roof - r - 5, top + r, bottom - r)
      : clamp(gate.floor + r + 5, top + r, bottom - r)
    badge.opacity = clamp((Math.min(gate.x, width - gate.x) - r) / 5, 0, 1)
    return
  }
  const s = gateScale(width, zoom > 1) * zoom
  const below = gate.finish && spacing < 69 * s
  badge.x = gate.x
  badge.y = below ? gate.floor + 25 * s : gate.roof - 25 * s
  const left = badge.x - 33 * s, right = width - badge.x - 33 * s
  const top = badge.y - 17 * s, bottom = height - badge.y - 19 * s
  // Fade a cropped crest before it intersects the scene title, camera
  // buttons or Follow inset. The opening itself never shifts or fades.
  const buttons = width <= 540 ? Math.max(right - 150, bottom - 48) : Math.max(right - 190, top - 56)
  let room = Math.min(left, right, top, bottom, Math.max(left - 260, top - 56), buttons)
  if (zoom > 1) {
    const inset = clamp(width * .27, 105, 228)
    room = Math.min(room, Math.max(left - inset - 16, bottom - inset * .47 - 16))
  }
  badge.opacity = clamp(room / 6, 0, 1)
}

export function crestRadius(width: number, zoom: number, spacing: number) {
  return Math.min(20 * gateScale(width, zoom > 1) * Math.max(1, zoom), spacing * .44)
}

function roomFit(width: number, height: number, tape: Course & (Tape | Sample)) {
  let low = Infinity, high = -Infinity
  for (const edge of [tape.floor, tape.roof]) {
    for (const p of edge) {
      low = Math.min(low, p[1]!)
      high = Math.max(high, p[1]!)
    }
  }
  const span = Math.max(tape.length, tape.finish)
  const margin = Math.min(width * .25, clamp(width * .066, 42, 94))
  const crest = gateScale(width, false)
  const padding = clamp(height * .18, 54, 94)
  const above = Math.max(padding + 6, 62 + 42 * crest)
  let below = Math.max(padding - 6, width <= 540 ? 54 : 0)
  const fit = () => Math.min((width - 2 * margin) / span, (height - above - below) / (high - low))
  if ((tape.finish - tape.gate) * fit() < 69 * crest) {
    below = Math.max(below, (width <= 540 ? 54 : 6) + 44 * crest)
  }
  const scale = fit()
  // Spend spare horizontal room on centring short introductions, while
  // preserving the entire recorded cave, including any backwards travel.
  const start = startX(tape)
  const centre = Math.max(span, start + tape.finish) / 2
  const left = Math.max(margin, width / 2 - centre * scale)
  const bottom = (height + above - below + (high + low) * scale) / 2
  return { left, bottom, scale, worldWidth: width, worldHeight: height, mapHeight: height }
}

// The portrait and route inset each reach 73px in from their edge.
const hudMargin = 80
// Units across one screen of a cave made of rooms, as on a scrolling course.
const roomScreen = 64

// How much closer the close view is, where there is room for it.
const preferredZoom = (width: number) => width < 500 ? 2.45 : 2.2

// In close-up Pip keeps this far from the edge of the screen, with her jets, even against the end of the cave.
const clearOf = (width: number) => Math.max(56, width * .16)

function routeFit(width: number, height: number, tape: Geometry) {
  // Neither later terrain extremes nor the number of sections may change
  // the scale of a screen. Allow a vertical crop on shallow displays.
  const level = 'level' in tape ? tape.level : undefined
  const [length, tall] = level ? level.size : [(tape as Course).length, (tape as Course).height]
  const scale = width / (level ? roomScreen : (tape as Course).screenWidth!)
  const plane = tall * scale
  // The rock around the rooms goes on past both ends, so the close view can
  // look at it there instead of stopping with Pip against its edge.
  const left = level ? clearOf(width) / preferredZoom(width) : 0
  // Give the scrolling walls room to travel past a low floor or a high
  // ceiling. This extra backing must not shrink the fixed view of the whole cave.
  const mapHeight = Math.max(height, plane + 2 * Math.max(64, height * .18))
  const worldHeight = Math.max(mapHeight, plane + 2 * hudMargin)
  return { left, bottom: (worldHeight + plane) / 2, scale, worldWidth: length * scale + 2 * left, worldHeight, mapHeight }
}

// A vertical route needs more height than the long, low section strip.
// Share its footprint with cues and labels so they leave the map clear.
function roomInset(width: number, height: number, level: LevelView) {
  const w = Math.round(clamp(width * .27, 105, 228))
  const header = w < 144 ? 27 : 18
  const h = Math.round(clamp((w - 16) * level.size[1] / level.size[0] + header + 12,
    header + 28, Math.min(140, height * .25)))
  return { w, h, header, pad: width < 540 ? 9 : 15 }
}

export function fitCave(width: number, height: number, tape: Tape | Sample) {
  const rooms = 'level' in tape
  const level = rooms ? tape.level : undefined
  const route = rooms || sectionCount(tape) > 1
  const { left, bottom, scale, worldWidth, worldHeight, mapHeight } = route
    ? routeFit(width, height, tape)
    : roomFit(width, height, tape)
  const x = (n: number) => left + n * scale
  const y = (n: number) => bottom - n * scale
  const gates: Opening[] = []
  if (rooms) {
    for (const [i, gate] of tape.level.gates.entries()) gates.push(roomOpening(gate, i === tape.level.gates.length - 1, x, y))
  } else {
    const checkpoints = tape.checkpoints ?? [{ x: tape.gate, window: tape.gateWindow }]
    for (const g of checkpoints) gates.push(opening(tape, g.x, g.window, false, x, y))
    gates.push(opening(tape, tape.finish, tape.finishWindow, true, x, y))
  }
  let spacing = Infinity
  for (let i = 1; i < gates.length; i++) {
    const a = gates[i - 1], b = gates[i]
    spacing = Math.min(spacing, level ? Math.hypot(b.x - a.x, (b.top + b.bottom - a.top - a.bottom) / 2) : b.x - a.x)
  }
  const badges = gates.map(g => {
    const badge = { x: 0, y: 0, opacity: 0 }
    if (!level) placeBadge(badge, g, spacing, width, height, 1, route)
    return badge
  })
  return {
    x, y, gates, badges, spacing, width, height, worldWidth, worldHeight, mapHeight, route, level,
    inset: level && roomInset(width, height, level),
    size: clamp(Math.min(width, height * 2) * .06, 34, 64),
  }
}

export type View = ReturnType<typeof fitCave>

export function visibleCount(sample: Sample, visible = 12) {
  return clamp(Math.floor(visible), 0, sample.tracks.length)
}

export function emptyPose() {
  return { index: -1, x: 0, y: 0, angle: 0, ended: false }
}
export type Pose = ReturnType<typeof emptyPose>

// Only presentation coordinates can blend. Never interpolate telemetry,
// a contact that changed HP, or a gap longer than the sparse sample cadence.
export function readPose(out: Pose, track: Frame[] | number[][], ms: number, smooth: boolean) {
  const i = frameIndex(track, ms)
  out.index = i
  const p = track[i]
  if (!p) return
  const compact = Array.isArray(p)
  out.x = compact ? p[1]! : p.x
  out.y = compact ? p[2]! : p.y
  out.angle = compact ? p[3]! : p.a
  const next = track[i + 1]
  out.ended = !next
  if (!next || !smooth) return
  const t = compact ? p[0]! : p.t
  const dt = (Array.isArray(next) ? next[0]! : next.t) - t
  if (dt <= 0 || dt > 200 || ms === t) return
  if ((compact ? p[4] : p.hp) !== (Array.isArray(next) ? next[4] : next.hp)) return
  const f = (ms - t) / dt
  out.x += ((Array.isArray(next) ? next[1]! : next.x) - out.x) * f
  out.y += ((Array.isArray(next) ? next[2]! : next.y) - out.y) * f
  const delta = (Array.isArray(next) ? next[3]! : next.a) - out.angle
  out.angle += Math.atan2(Math.sin(delta), Math.cos(delta)) * f
}

function ramp(distance: number, ease: number) {
  return distance >= ease ? distance : Math.max(0, distance + ease) ** 2 / (4 * ease)
}

// A soft stop near either edge, deterministic even when seeking backwards.
function pan(offset: number, span: number, screen = span) {
  if (span <= 0) return 0
  const ease = Math.min(screen, span) * .12
  const distance = Math.min(offset, span - offset)
  const d = ramp(distance, ease)
  return offset < span / 2 ? d : span - d
}

export function makeCamera(base: View) {
  const { width, height, worldWidth, worldHeight, route, level } = base
  const radius = base.x(1.25) - base.x(0)
  const preferred = preferredZoom(width)
  const closeUp = route ? clamp((height / 2 - hudMargin) / radius, 1, preferred) : preferred
  // Limit only the trailing camera offset. Leave room for the scene title,
  // pointer and inset when a fast climb or descent outruns the average.
  const maxLag = Math.max(0, (height / 2 - 82) / closeUp - radius) / (base.x(1) - base.x(0))
  // The rock past the ends of the rooms already holds this distance.
  const clear = level ? 0 : clearOf(width)
  let zoom = 1, left = 0, top = 0, moving = false
  const view: View = {
    ...base,
    gates: base.gates.map(g => ({ ...g })),
    badges: base.badges.map(b => ({ ...b })),
    x: n => base.x(n) * zoom - left,
    y: n => base.y(n) * zoom - top,
  }
  return {
    base,
    view,
    get zoom() { return zoom },
    get left() { return left },
    get top() { return top },
    get scrolling() { return route && (zoom >= 1 || moving) },
    followY(y: number, average: number) {
      return route ? clamp(average, y - maxLag, y + maxLag) : average
    },
    focus(target?: Pose, follow = !route, full = false, pullback = 0) {
      moving = !full && pullback > 0
      if (level && full) {
        // Fit both extremes of a shaft, with room for the portrait above
        // and for the compact camera controls below. Use the same scale on x and y.
        const below = width <= 540 ? 54 : 14
        zoom = Math.min((width - 32) / (base.x(level.size[0]) - base.x(0)), (height - hudMargin - below) / (base.y(0) - base.y(level.size[1])))
        left = (worldWidth * zoom - width) / 2
        top = (worldHeight * zoom - height - hudMargin + below) / 2
      } else if (route && full) {
        const margin = Math.min(width * .09, 42)
        zoom = Math.min((width - 2 * margin) / worldWidth, Math.max(height * .5, height - 108) / base.mapHeight)
        left = (worldWidth * zoom - width) / 2
        top = (worldHeight * zoom - height) / 2
      } else if (route) {
        const active = target && target.index >= 0
        zoom = follow && active ? closeUp : 1
        // Keep the entire viewport inside the two-screen wall cache.
        if (moving) zoom -= pullback * (zoom - Math.max(.8, height / worldHeight, width / worldWidth))
        const px = active ? base.x(target.x) : level ? base.x(level.start[0]) : 0
        const py = active ? base.y(target.y) : level ? base.y(level.start[1]) : worldHeight / 2
        // Passages double back within one room. Keep as much sight behind Pip
        // as ahead, so the camera never swings when she turns around.
        const ahead = level ? .5 : follow ? .44 : .36
        left = follow && active
          ? pan(px * zoom - width * ahead + clear, worldWidth * zoom - width + 2 * clear, width) - clear
          : pan(px * zoom - width * ahead, worldWidth * zoom - width, width)
        // Let Pip move within the central band before tracking a climb.
        // The soft limits depend on one viewport, never the route length.
        const offset = (py - worldHeight / 2) * zoom
        const room = Math.max(0, height / 2 - hudMargin - radius * zoom)
        const band = Math.min(height * (level ? .1 : .34), room)
        // Blend both sides even when the band is shorter than the easing
        // distance, so crossing the midline never jumps on a shallow stage.
        const ease = height * .08
        const drift = follow ? offset : ramp(offset - band, ease) - ramp(-offset - band, ease)
        const span = worldHeight * zoom - height
        const centre = span / 2 + offset
        top = clamp(pan(span / 2 + drift, span, height), centre - room, centre + room)
      } else if (follow && target && target.index >= 0) {
        zoom = closeUp - (closeUp - 1) * pullback
        left = pan(base.x(target.x) * zoom - width * .44, width * (zoom - 1))
        top = pan(base.y(target.y) * zoom - height * .52, height * (zoom - 1))
      } else {
        zoom = 1
        left = top = 0
      }
      view.size = Math.min(base.size * zoom, height * .27)
      view.spacing = base.spacing * zoom
      const pilotY = !full && target && target.index >= 0 ? view.y(target.y) : height / 2
      for (let i = 0; i < base.gates.length; i++) {
        const source = base.gates[i]!, g = view.gates[i]!
        g.x = source.x * zoom - left
        g.top = source.top * zoom - top
        g.bottom = source.bottom * zoom - top
        g.roof = source.roof * zoom - top
        g.floor = source.floor * zoom - top
        if (level) g.halfWidth = source.halfWidth! * zoom
        else placeBadge(view.badges[i]!, g, view.spacing, width, height, zoom, route, full, pilotY)
      }
    },
  }
}
export type Camera = ReturnType<typeof makeCamera>
