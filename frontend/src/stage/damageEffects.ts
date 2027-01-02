import { bodyAt, cueMs, puffMs, restingPuffOpacity, type Damage, type Hit } from './damage'
import type { SignedEvent } from './flightTimeline'
import { surpriseMs, type PipPerformance } from './reaction'
import { clamp, emptyPose, frameIndex, type Pose, type View } from './replay'
import { clearRoomPose } from './roomGeometry'

type Context = CanvasRenderingContext2D
type Performance = PipPerformance & { event?: Pick<SignedEvent, 't' | 'impact'> }

const ink = '#170f38'
const coral = '#ff7a4a'
const gold = '#ffb43d'
const cream = '#fff3c4'
const turn = Math.PI * 2

const starMs = 320
const sparkMs = 460
const smokeMs = 900
export const crashScale = 3.2

function noise(seed: number, k: number) {
  let n = Math.imul(seed ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b)
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

const settle = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 3
const power = (hit: Hit) => clamp(hit.loss / 45, 0, 1)

/** The lead shares the clock of Pip's face. After the last pose it only
 * runs for a natural ending, then rests exactly where a seek would land. */
export function effectClock(end: number, timeMs: number, performance?: Performance) {
  if (!performance || timeMs < end) return timeMs
  if (!performance.endingBeat || !performance.animated) return Infinity
  // The face counts from the hit while Pip gasps, then from the end of that
  // gasp. The hit can be on the last tick or shortly before it.
  const { event, ageMs } = performance
  return (event?.impact ? event.impact.t + surpriseMs : event?.t ?? end) + ageMs
}

type Ends = readonly [left: number, right: number]

// Scrolling artwork stops exactly at the end walls, and so does the camera.
// A mark on such a wall has to open into the cave, or half of it is cut off.
// Floors and roofs have rock to spill over, as do a cave in one view and
// every wall of a cave made of rooms.
function endWalls(view: View, { course }: Damage): Ends {
  return view.route && !('level' in course) ? [view.x(0), view.x(course.length)] : [-Infinity, Infinity]
}

function visible(view: View, x: number, y: number, margin: number) {
  return x > -margin && x < view.width + margin && y > -margin && y < view.height + margin
}

// Marks go all the way round a pilot in the open. Beside an end wall they
// fan out over the open side only, so that every one stays whole. `margin`
// is the size of each mark at `distance` from the centre.
function spread(x: number, distance: number, margin: number, ends: Ends): [start: number, half: number] {
  const left = x - ends[0], right = ends[1] - x
  const room = Math.min(left, right) - margin
  if (room >= distance) return [0, Math.PI]
  const half = Math.acos(-Math.max(0, room) / distance)
  return [(left < right ? 0 : Math.PI) - half, half]
}

function starPath(ctx: Context, x: number, y: number, size: number, points: number, seed: number, start: number, half: number) {
  const open = half < Math.PI ? 1 : 0
  if (!open) start = noise(seed, 90) * turn
  ctx.beginPath()
  // An open star begins and ends on a dip, which the pilot covers.
  for (let i = -open; i < points * 2; i++) {
    const a = start + (i + open) * half / points
    const r = size * (i % 2 ? .5 : .78 + .22 * noise(seed, i))
    ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a))
  }
  ctx.closePath()
}

// A comic-book star behind the pilot. It may spill over the rock, since
// the wall and the chassis would otherwise hide most of it. `full` is its
// final size, which keeps the spikes in place while it grows.
function star(ctx: Context, x: number, y: number, size: number, full: number, seed: number, points: number, ends: Ends) {
  const outline = clamp(size * .1, 2, 4)
  const [start, half] = spread(x, full, 4, ends)
  points = Math.round(points * half / Math.PI)
  starPath(ctx, x, y, size, points, seed, start, half)
  ctx.lineJoin = 'round'
  ctx.lineWidth = outline
  ctx.strokeStyle = ink
  ctx.stroke()
  ctx.fillStyle = coral
  ctx.fill()
  starPath(ctx, x, y, size * .7, points, seed, start, half)
  ctx.fillStyle = cream
  ctx.fill()
}

function grooves(ctx: Context, view: View, hits: Hit[], last: number, scale: number) {
  const gap = clamp(scale * .2, 2, 5)
  let any = false
  ctx.beginPath()
  for (let i = 0; i <= last; i++) {
    const hit = hits[i]!
    if (!hit.grooves || !visible(view, view.x(hit.x), view.y(hit.y), 80)) continue
    any = true
    for (let j = 0; j < hit.grooves.length; j++) {
      const line = hit.grooves[j]!
      const depth = gap * (j + .9)
      for (let k = 0; k < line.length; k += 2) {
        const u = view.x(line[k]!) - hit.nx * depth, v = view.y(line[k + 1]!) + hit.ny * depth
        if (k) ctx.lineTo(u, v)
        else ctx.moveTo(u, v)
      }
    }
  }
  if (!any) return
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.lineWidth = gap * .6 + 1.6
  ctx.strokeStyle = ink
  ctx.stroke()
  ctx.lineWidth = gap * .6
  ctx.strokeStyle = '#ffdca6'
  ctx.stroke()
}

function lobes(ctx: Context, x: number, y: number, scale: number, seed: number, p: number, count: number,
  grow: number, size: number, lift: number, ends: Ends) {
  const [start, half] = spread(x, scale * 1.9, scale * .52 + 3, ends)
  count = Math.round(count * half / Math.PI)
  ctx.beginPath()
  for (let i = 0; i < count; i++) {
    const a = start + (i + .25 * (half < Math.PI ? 1 : 0) + .5 * noise(seed, i)) / count * 2 * half
    const d = scale * (.6 + 1.1 * p) * (.88 + .24 * noise(seed, i + 20))
    const r = scale * (.68 + .18 * noise(seed, i + 40)) * (1 - .4 * p)
    // The first, larger lobes also need to clear an end wall.
    const u = clamp(x + d * Math.cos(a), ends[0] + r + 3, ends[1] - r - 3) - r * lift, v = y + d * Math.sin(a) - r * lift
    const edge = r * size + grow
    ctx.moveTo(u + edge, v)
    ctx.arc(u, v, edge, 0, turn)
  }
}

// A soft round poof with a ring of toy stars. `p` ends on the resting
// picture, which also stands for the crash whenever motion is off.
// `plain` keeps only the cloud when many pilots can crash together.
function poof(ctx: Context, x: number, y: number, scale: number, seed: number, age: number, count: number, plain: boolean,
  ends: Ends) {
  const p = settle(age / puffMs)
  const alpha = ctx.globalAlpha
  if (age < starMs && !plain) {
    ctx.globalAlpha = alpha * clamp((starMs - age) / 190, 0, 1)
    star(ctx, x, y, scale * (2.1 + 1.1 * settle(age / 210)), scale * crashScale, seed, 12, ends)
    ctx.globalAlpha = alpha
  }
  lobes(ctx, x, y, scale, seed, p, count, 2, 1, 0, ends)
  ctx.fillStyle = ink
  ctx.fill()
  lobes(ctx, x, y, scale, seed, p, count, 0, 1, 0, ends)
  ctx.fillStyle = '#b9a4ea'
  ctx.fill()
  lobes(ctx, x, y, scale, seed, p, count, 0, .74, .2, ends)
  ctx.fillStyle = '#fff0dc'
  ctx.fill()
  if (plain) return
  const [start, half] = spread(x, scale * 2.55, Math.max(3, scale * .36) + 2, ends)
  ctx.beginPath()
  for (let i = 0; i < 5; i++) {
    const a = start + (i + .3 + .4 * noise(seed, i + 60)) / 5 * 2 * half
    const d = scale * (1 + 1.55 * p)
    const r = Math.max(3, scale * .36 * (1 - .3 * p))
    for (let j = 0; j < 8; j++) {
      const b = a + p * 2 + j * Math.PI / 4, q = j % 2 ? r * .38 : r
      const u = x + d * Math.cos(a) + q * Math.cos(b), v = y + d * Math.sin(a) + q * Math.sin(b)
      if (j) ctx.lineTo(u, v)
      else ctx.moveTo(u, v)
    }
    ctx.closePath()
  }
  ctx.lineJoin = 'round'
  ctx.lineWidth = 2.5
  ctx.strokeStyle = ink
  ctx.stroke()
  ctx.fillStyle = gold
  ctx.fill()
}

// Scrapes throw a few long streaks the way the pilot was sliding. They keep
// the recorded sliding speed, or Pip would overtake and hide them. A blunt
// hit fans out on both sides. An unplaced hit simply rings the pilot.
function sparks(ctx: Context, view: View, hit: Hit, scale: number, radius: number, age: number, lead: boolean) {
  const x = view.x(hit.x), y = view.y(hit.y)
  const placed = !!hit.nx || !!hit.ny
  const skating = Math.abs(hit.slide) > .6
  const strength = power(hit)
  const count = !lead ? 4 : skating ? 5 + Math.round(3 * strength) : 7 + Math.round(7 * strength)
  const from = Math.exp(Math.min(0, 25 - age) / 170), to = Math.exp(-(age + 30) / 170)
  const carry = skating ? hit.drift * (view.x(1) - view.x(0)) : 0
  const drop = scale * 1.5 * (age / sparkMs) ** 2
  const alpha = ctx.globalAlpha
  ctx.beginPath()
  for (let k = 0; k < count; k++) {
    const u = noise(hit.seed, k), v = noise(hit.seed, k + 30)
    if (age > 280 + 180 * v) continue
    let dx: number, dy: number, start = 0
    if (placed) {
      const side = skating ? Math.sign(hit.slide) : k % 2 ? 1 : -1
      const rise = skating ? .12 + .8 * u : .12 + 1.15 * u
      const along = side * Math.cos(rise), away = Math.sin(rise)
      dx = hit.ny * along + hit.nx * away
      dy = hit.nx * along - hit.ny * away
    } else {
      const a = (k + u) / count * turn
      dx = Math.cos(a)
      dy = Math.sin(a)
      start = radius
    }
    const speed = scale * (2.8 + 2.4 * v) * (skating ? 1.25 : 1)
    const tail = start + speed * (1 - from), head = start + speed * (1 - to)
    const pushed = carry * (.75 + .5 * v)
    const back = pushed * Math.max(0, age - 25), front = pushed * age
    ctx.moveTo(x + dx * tail + hit.ny * back, y + dy * tail + hit.nx * back + drop * .8)
    ctx.lineTo(x + dx * head + hit.ny * front, y + dy * head + hit.nx * front + drop)
  }
  ctx.globalAlpha = alpha * clamp((sparkMs - age) / 170, 0, 1)
  ctx.lineCap = 'round'
  const width = clamp(scale * .2, 2.6, 6)
  ctx.lineWidth = width + 2.4
  ctx.strokeStyle = ink
  ctx.stroke()
  ctx.lineWidth = width
  ctx.strokeStyle = gold
  ctx.stroke()
  ctx.lineWidth = width * .5
  ctx.strokeStyle = cream
  ctx.stroke()
  ctx.globalAlpha = alpha
}

function cloud(ctx: Context, x: number, y: number, r: number, weary: boolean) {
  ctx.fillStyle = weary ? '#4f4377' : '#aaa0d6'
  ctx.beginPath()
  ctx.arc(x, y, r, 0, turn)
  ctx.fill()
  ctx.fillStyle = weary ? '#a99cd6' : '#f3efff'
  ctx.beginPath()
  ctx.arc(x - r * .16, y - r * .19, r * .72, 0, turn)
  ctx.fill()
}

// The still smoke cue: how far beside and above the pilot, and how big.
const wisps = [[1.05, .95, .42], [1.4, 1.6, .56]] as const

// It trails to the left unless rock there would hide it.
function wispSide(view: View, damage: Damage, lead: Pose, scale: number, count: number) {
  const { course } = damage
  if (!('level' in course)) return view.x(lead.x) - scale * 2 < endWalls(view, damage)[0] ? 1 : -1
  const unit = scale / (view.x(1) - view.x(0))
  const open = (side: number) => wisps.every(([along, above, r], i) => i >= count ||
    clearRoomPose(course.level, lead.x + side * along * unit, lead.y + above * unit, r * unit))
  return !open(-1) && open(1) ? 1 : -1
}

const emitted = emptyPose()

// Each puff leaves from where the pilot really was, so the smoke hangs in
// the cave and rewinds with the recording.
// Nobody moves after `until`, so nothing new leaves them and the rest clears.
function smoke(ctx: Context, view: View, damage: Damage, until: number, clock: number, scale: number, lead: boolean) {
  const { hits } = damage
  const end = Math.min(damage.end, until)
  const alpha = ctx.globalAlpha
  const step = lead ? 130 : 390
  const fade = clamp(1 - (clock - end) / puffMs, 0, 1)
  if (!fade) return
  for (let k = Math.floor(Math.min(clock, end) / step); k >= 0; k--) {
    const t = k * step
    const q = (clock - t) / smokeMs
    if (q >= 1) break
    const hit = hits[frameIndex(hits, t)]
    if (!hit || hit.hp > 60) break
    const weary = hit.hp <= 30
    if (!weary && lead && k % 2) continue
    bodyAt(emitted, damage, t)
    const x = view.x(emitted.x) + scale * (noise(k, 3) - .5) * (.6 + q)
    const y = view.y(emitted.y) - scale * (.35 + 1.9 * q)
    ctx.globalAlpha = alpha * fade * (weary ? .92 : .75) * (1 - q * q)
    cloud(ctx, x, y, scale * (.3 + .42 * q), weary)
  }
  ctx.globalAlpha = alpha
}

interface Flight { damage: Damage, last: number, clock: number, delay: number }

/** Paints recorded damage around the pilots. It keeps no particles: every
 * mark is worked out again from the recording at the displayed time.
 * With reduced motion or animated effects off, sparks and drifting smoke are
 * left out. A still star, grooves, scuffs, one resting smoke cue and the
 * settled poof keep the same meaning. */
export function damageEffects(flights: Flight[] = []) {
  let count = 0, time = 0, secondary = 0, moving = false, hurt = false

  return {
    /** Reuse one entry per displayed pilot, and let go of the recordings
     * of pilots that are no longer shown. */
    begin(timeMs: number, animated: boolean, pilots: number, secondaryTimeMs = timeMs) {
      if (flights.length > pilots) flights.length = pilots
      count = 0
      time = timeMs
      secondary = secondaryTimeMs
      moving = animated
      hurt = false
    },

    add(damage: Damage, performance?: PipPerformance) {
      const flight = flights[count] ??= { damage, last: -1, clock: 0, delay: 0 }
      count++
      flight.damage = damage
      flight.last = frameIndex(damage.hits, time)
      flight.clock = count === 1 ? effectClock(damage.end, time, performance) : secondary
      // The lead finishes gasping at the last contact before the poof.
      const hit = performance && damage.hits.at(-1)
      flight.delay = hit ? Math.max(0, hit.t + surpriseMs - damage.end) : 0
      hurt ||= flight.last >= 0
    },

    /** Behind every pilot and free to overlap the rock. */
    behind(ctx: Context, view: View, radius: number, opacity?: number[]) {
      if (!hurt) return
      const scale = Math.max(radius, 7)
      const ends = endWalls(view, flights[0]!.damage)
      ctx.save()
      for (let i = count - 1; i >= 0; i--) {
        const { damage, last, clock, delay } = flights[i]!
        if (last < 0) continue
        const { hits, end, crash } = damage
        const alpha = i ? opacity?.[i] ?? 1 : 1
        ctx.globalAlpha = 1
        if (!i) grooves(ctx, view, hits, last, scale)

        for (let k = last; k >= 0; k--) {
          const hit = hits[k]!
          const age = clock - hit.t
          if (age >= (moving ? starMs : cueMs)) break
          if (!(moving ? hit.burst : hit.cue)) continue
          // On an end wall, burst from where the body was at that contact.
          const x = clamp(view.x(hit.x), ends[0] + radius, ends[1] - radius), y = view.y(hit.y)
          const strength = power(hit)
          const full = scale * (hit.burst ? 1.75 + 1.05 * strength : 1.5) * (i ? .8 : 1)
          const size = full * (moving ? .74 + .26 * settle(age / 70) : 1)
          if (visible(view, x, y, size)) {
            ctx.globalAlpha = alpha * (moving ? clamp((starMs - age) / 170, 0, 1) : 1)
            star(ctx, x, y, size, full, hit.seed, 7 + Math.round(3 * strength), ends)
          }
          break
        }

        if (!crash || time < end) continue
        const x = view.x(damage.x), y = view.y(damage.y)
        const age = moving && clock < Infinity ? clock - end - delay : puffMs
        if (age < 0 || !visible(view, x, y, scale * 4)) continue
        const rest = restingPuffOpacity(i, count)
        ctx.globalAlpha = alpha * (1 + (rest - 1) * clamp((age - 330) / 270, 0, 1))
        if (ctx.globalAlpha > 0) poof(ctx, x, y, scale * (i ? .8 : 1), hits[last]!.seed, age, i ? 6 : 10, !rest, ends)
      }
      ctx.restore()
    },

    /** Inside the cave's clip, still behind the pilots. */
    around(ctx: Context, view: View, radius: number, lead: Pose, opacity?: number[]) {
      if (!hurt) return
      const scale = Math.max(radius, 7)
      ctx.save()
      for (let i = count - 1; i >= 0; i--) {
        const { damage, last, clock } = flights[i]!
        if (last < 0) continue
        const { hits, end } = damage
        ctx.globalAlpha = i ? opacity?.[i] ?? 1 : 1
        if (!moving) {
          if (!i && time < end && hits[last]!.hp <= 60) {
            const x = view.x(lead.x), y = view.y(lead.y), weary = hits[last]!.hp <= 30
            const count = weary ? 2 : 1
            const side = wispSide(view, damage, lead, scale, count)
            ctx.globalAlpha = .7
            for (const [along, above, r] of wisps.slice(0, count)) {
              cloud(ctx, x + side * scale * along, y - scale * above, scale * r, weary)
            }
          }
          continue
        }
        if (!i || count <= 16) smoke(ctx, view, damage, time, clock, scale * (i ? .8 : 1), !i)
        for (let k = last, shown = 0; k >= 0 && shown < (i ? 1 : 4); k--, shown++) {
          const hit = hits[k]!
          const age = clock - hit.t
          if (age >= sparkMs) break
          if (visible(view, view.x(hit.x), view.y(hit.y), scale * 5)) {
            sparks(ctx, view, hit, scale * (i ? .8 : 1), radius, age, !i)
          }
        }
      }
      ctx.restore()
    },

    /** Chips in the lead's contact outline at each struck side. Pip's face stays clean. */
    scuffs(ctx: Context, x: number, y: number, radius: number, angle: number) {
      if (!count || flights[0]!.last < 0) return
      const { damage, last } = flights[0]!
      const size = clamp(radius * .2, 2.2, 7)
      ctx.save()
      ctx.lineCap = 'round'
      for (const chip of [true, false]) {
        ctx.beginPath()
        for (let i = 0; i <= last; i++) {
          const hit = damage.hits[i]!
          if (hit.scuff === undefined) continue
          const a = hit.scuff - angle
          const half = size * (.8 + .7 * power(hit)) / radius
          if (chip) {
            ctx.moveTo(x + radius * Math.cos(a - half), y + radius * Math.sin(a - half))
            ctx.arc(x, y, radius, a - half, a + half)
          } else {
            for (let j = -1; j <= 1; j += 2) {
              const b = a + j * half * .5
              const inner = radius - size * .45, outer = radius + size * .6
              ctx.moveTo(x + inner * Math.cos(b - half * .3), y + inner * Math.sin(b - half * .3))
              ctx.lineTo(x + outer * Math.cos(b + half * .3), y + outer * Math.sin(b + half * .3))
            }
          }
        }
        ctx.lineWidth = chip ? size * .55 + 2 : clamp(size * .3, 1, 2)
        ctx.strokeStyle = chip ? ink : '#ffdca6'
        ctx.stroke()
      }
      ctx.restore()
    },
  }
}
