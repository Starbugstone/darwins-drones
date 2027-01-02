import { toRaw } from 'vue'
import { appearanceKey } from '../bot-ui/look'
import { paintCavern, sceneryKey } from './cavern'
import { readDamage } from './damage'
import { crashScale, damageEffects } from './damageEffects'
import { drawGateCue, gateCue } from './gates'
import { caveMask, clipFlight, flightRadius, radius as bodyRadius, readFlightPose } from './hitbox'
import { hasPuffs, jetEffects, nozzles, puffRoom } from './jetEffects'
import { hasJets } from './jets'
import { comparisonTags, crowdOpacity, marker, rays, smaller, sprite, stamp, stopped, trail } from './markers'
import { rasterize } from './mesh'
import { overview } from './overview'
import { makePip } from './pip'
import { pipActor } from './pipPortrait'
import { projection } from './projection'
import type { PipPerformance } from './reaction'
import { groupRays } from './groupRays'
import { nextRoomGate } from './roomGates'
import { clearRoomPose, roofOver } from './roomGeometry'
import { amber, clamp, emptyPose, sameRecording, visibleCount, wallAt, type Pose, type ReplayNames, type StageProps } from './replay'
import type { Sample, Tape } from '../types'

export type StageRenderer = 'webgl2' | '2d'

// The pilots who aren't followed step back further in a busy group.
const othersAlpha = (count: number) => count > 48 ? .68 : .87

export function createStage(background: HTMLCanvasElement, foreground: HTMLCanvasElement, overlay: HTMLCanvasElement,
  surface: HTMLCanvasElement, options: { use2d?: boolean; onLoss?: () => void } = {}) {
  const vista = background.getContext('2d')!
  const walls = foreground.getContext('2d')!
  const ctx = overlay.getContext('2d')!
  let gpu: ReturnType<typeof projection>
  let w = 0, h = 0, ratio = 1
  let course: Tape | Sample | undefined
  let pair: StageProps['comparison']
  let sharedRecording = false
  let key = ''
  let scene: ReturnType<typeof paintCavern>
  let mask: Path2D | undefined
  let inset: ReturnType<typeof overview> | undefined
  const poses: Pose[] = [emptyPose(), emptyPose()]
  const opacity: number[] = []
  const tags = comparisonTags()
  const damage = damageEffects()
  const jets = jetEffects()
  const focus = emptyPose(), previous = emptyPose()
  let pip: HTMLCanvasElement | undefined, ghost: HTMLCanvasElement | undefined
  let actor: ReturnType<typeof pipActor> | undefined
  const fleet: HTMLCanvasElement[][] = []
  let flight: boolean | undefined
  let style: string | undefined

  try {
    if (!options.use2d) gpu = projection(surface)
  } catch {
    // A browser can provide a context but fail to initialise the renderer.
  }
  surface.hidden = !gpu
  if (gpu) surface.addEventListener('webglcontextlost', lost, { once: true })

  function lost() {
    releaseProjection()
    options.onLoss?.()
  }

  function releaseProjection() {
    const previous = gpu
    gpu = undefined
    surface.hidden = true
    try {
      previous?.dispose()
    } catch {
      // Disposing a lost context must not prevent the 2D redraw.
    }
  }

  function pose(x: number, y: number, size: number, angle: number, performance?: PipPerformance) {
    const frame = performance && actor?.frame(performance)
    if (gpu && (!frame || size * ratio > 128 + 1e-6)) {
      gpu.pose(x, y, size, angle, frame)
    } else {
      // The 256px portrait already supersamples these flights at least
      // twice. Composite the same pose once on the current overlay.
      gpu?.clear()
      stamp(ctx, frame ? actor!.image(frame) : pip!, x, y, size, angle)
    }
  }

  function resize(width: number, height: number, density: number) {
    w = width
    h = height
    ratio = density
    for (const canvas of [background, foreground, overlay]) {
      const scale = canvas === foreground ? Math.max(ratio, 1.6) : ratio
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
      canvas.getContext('2d')!.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
    }
    gpu?.resize(w, h, ratio)
  }

  function render(props: StageProps, width: number, height: number, density: number, follow: boolean, effects: boolean,
    names: ReplayNames, full = false, performance?: PipPerformance) {
    if (!width || !height) return
    const sample = toRaw(props.sample), runs = toRaw(props.comparison)
    const terrain = sample ?? runs?.latest.tape
    if (runs !== pair) {
      pair = runs
      sharedRecording = !!runs && sameRecording(runs)
    }
    const dpr = clamp(density, 1, 2)
    const resized = w !== width || h !== height || ratio !== dpr
    if (resized) resize(width, height, dpr)
    if (resized || course !== terrain) {
      course = terrain
      const next = sceneryKey(course)
      if (resized || key !== next) {
        key = next
        scene = paintCavern(vista, walls, w, h, m => gpu?.cavern(m) ?? rasterize(m, w, h, ratio), key, course)
        mask = course && caveMask(course)
        inset = undefined
      }
    }
    const look = props.look
    const acting = !!terrain && !!performance
    const appearance = appearanceKey(look)
    const changed = flight !== !!terrain || acting !== !!actor || style !== appearance
    // The comparison ghost keeps the chosen base face, independent of
    // anything happening to the lead. All crowd sprites stay on their cache.
    const needsPortrait = (!gpu && !acting) || !!runs
    if (changed || (needsPortrait && !pip)) {
      const still = !acting || needsPortrait ? makePip(look, !!terrain) : undefined
      if (changed) {
        flight = !!terrain
        style = appearance
        actor = acting ? pipActor(look) : undefined
        gpu?.model(actor?.model ?? still!)
        ghost = undefined
        fleet.length = 0
      }
      pip = needsPortrait ? rasterize(still!, 100, 100, 5) : undefined
    }
    ctx.clearRect(0, 0, w, h)
    const pilots = sample ? visibleCount(sample, props.visible) : !runs ? 0 : sharedRecording ? 1 : 2
    damage.begin(props.timeMs, effects && !props.reduced, pilots, props.secondaryTimeMs)
    if (!scene || !terrain || !mask) {
      pose(w * .5, h * .49, Math.min(w * .54, h * .69), .075)
      return
    }

    const { timeMs, reduced, showRays, showTrail } = props
    const n = sample ? pilots : 2
    if (sample && n > 1 && !fleet.length) {
      for (const [tone, rim] of [['orchid', '#d2bcff'], ['mint', '#7effcf'], ['lagoon', '#89f1ff'], ['sunrise', '#ffe494']] as const) {
        if (tone === (look?.palette ?? 'sunrise')) continue
        const avatar = makePip({ name: '', expression: 'smile', accessory: 'none', ...look, palette: tone }, true)
        fleet.push([sprite(rasterize(avatar, 100, 100, 1.28), rim, fleet.length)])
        // One sprite per marker shape, even when the lead wears a different paint.
        if (fleet.length === 3) break
      }
    }
    const smooth = !reduced && (!!sample || !showRays)
    while (poses.length < n) poses.push(emptyPose())
    for (let i = 0; i < n; i++) {
      const track = sample ? sample.tracks[i]! : (i ? runs!.early : runs!.latest).tape.frames
      const events = !i || (!sample && sharedRecording) ? terrain.leadEvents : sample?.otherEvents?.[i - 1]
      readFlightPose(poses[i]!, track, timeMs, smooth, terrain, events)
    }
    const { camera } = scene
    const { view } = camera
    const lead = poses[0]!
    if (!n) {
      scene.draw(ctx, lead, false, false, 0, full)
      gpu?.clear()
      return
    }
    // A short trailing camera average, recomputed from the tape on every
    // seek. The selected pilot and all telemetry retain their own timestamp.
    if (follow && !reduced) {
      const track = sample ? sample.tracks[0]! : runs!.latest.tape.frames
      const end = track.at(-1)
      const t = end ? Math.min(timeMs, Array.isArray(end) ? end[0]! : end.t) : timeMs
      readFlightPose(focus, track, t, true, terrain, terrain.leadEvents)
      readFlightPose(previous, track, Math.max(0, t - 120), true, terrain, terrain.leadEvents)
      if (previous.index >= 0) {
        focus.x += (previous.x - focus.x) * .32
        focus.y += (previous.y - focus.y) * .32
      }
      if (lead.index >= 0) focus.y = camera.followY(lead.y, focus.y)
    }
    const level = 'level' in terrain ? terrain.level : undefined
    const next = level ? nextRoomGate(terrain.leadEvents, timeMs) : -1
    let target = follow && !reduced ? focus : lead
    let pullback = 0
    const pan = props.transition
    if (sample && pan && !reduced && !full && pan.from > 0 && pan.from < n) {
      const from = poses[pan.from], t = pan.fraction
      const ease = t * t * (3 - 2 * t)
      const dx = from.x - target.x, dy = from.y - target.y
      // With effects off, keep the cached section backdrops at their fixed zoom.
      if (effects) {
        const { base } = camera
        const gap = Math.hypot((base.x(dx) - base.x(0)) / w, (base.y(dy) - base.y(0)) / h)
        pullback = Math.sin(Math.PI * t) ** 2 * clamp((gap - .22) / .55, 0, 1)
      }
      target = { ...target, x: target.x + dx * (1 - ease), y: target.y + dy * (1 - ease) }
    }
    scene.draw(ctx, target, follow, effects && !reduced, timeMs, full, next, pullback)
    const radius = flightRadius(view)
    const crowd = !!sample && n > 1 && camera.scrolling && lead.index >= 0
    if (crowd) {
      const x = view.x(lead.x), y = view.y(lead.y)
      for (let i = 1; i < n; i++) {
        const p = poses[i]!
        opacity[i] = crowdOpacity(Math.hypot(view.x(p.x) - x, view.y(p.y) - y), radius)
      }
    }
    for (let i = 0; i < n; i++) {
      const track = sample ? sample.tracks[i]! : (i ? runs!.early : runs!.latest).tape.frames
      // One recording in both roles was hit once. A second set of marks
      // would start its poof behind Pip while she is still gasping.
      if (i && !sample && sharedRecording) continue
      if (i) damage.add(readDamage(track, terrain, sample?.otherEvents?.[i - 1]))
      else damage.add(readDamage(track, terrain, terrain.leadEvents), performance)
    }
    const dim = crowd ? opacity : undefined
    damage.behind(ctx, view, radius, dim)
    ctx.save()
    clipFlight(ctx, view, mask)
    // With her sensors shown, Pip stays on each recorded sample, and so do her puffs.
    jets.begin(ctx, view, radius, terrain, timeMs, effects && smooth)
    // The replay stops with the lead, and so do the jets of anyone still flying.
    for (let i = 0; i < n && !lead.ended; i++) {
      // The same flight in both roles would blow the same puffs twice.
      if (sample ? !hasPuffs(i, n) : i && sharedRecording) continue
      const track = sample ? sample.tracks[i]! : (i ? runs!.early : runs!.latest).tape.frames
      if (!i) jets.add(track, poses[i]!, 'latest', 1, terrain.leadEvents)
      else if (sample) jets.add(track, poses[i]!, 'other', othersAlpha(n) * (crowd ? opacity[i]! : 1))
      else jets.add(track, poses[i]!, 'early', .84)
    }
    jets.end()
    if (showRays && lead.index >= 0) {
      // Group tracks only carry poses. Compare has measured rays except between samples at contact.
      if (sample) {
        const gate = level ? next : nextRoomGate(sample.leadEvents, timeMs)
        rays(ctx, view, groupRays(sample, lead, gate, sample.trackHeadings?.[0]?.[lead.index]))
      } else if (runs && !performance?.contact) rays(ctx, view, runs.latest.tape.frames[lead.index]!)
    }
    const lift = hasJets(sample ? sample.tracks[0]! : runs!.latest.tape.frames) ? puffRoom(radius) : 0
    if (showTrail) {
      // Her own trail runs along the puff that pushes her forward. Keep it below
      // the puffs, like them under what is there already, the front pilot first.
      const under = lift > 0
      ctx.save()
      if (under) ctx.globalCompositeOperation = 'destination-over'
      for (let k = 0; k < n; k++) {
        const i = under ? k : n - 1 - k
        if (crowd) ctx.globalAlpha = i ? opacity[i]! : 1
        if (sample) trail(ctx, view, sample.tracks[i]!, poses[i]!, false, i === 0 ? 0 : n > 48 ? 4 : 16, under)
        else trail(ctx, view, (i ? runs!.early : runs!.latest).tape.frames, poses[i]!, !!i, 0, under)
      }
      ctx.restore()
    }

    damage.around(ctx, view, radius, lead, dim)

    const size = 2 * radius
    for (let i = n - 1; i >= 0; i--) {
      const p = poses[i]!
      if (p.index < 0) continue
      const x = view.x(p.x), y = view.y(p.y)
      if (x < -size || x > w + size || y < -size || y > h + size) {
        if (!i) gpu?.clear()
        continue
      }
      if (i === 0) {
        const roof = view.y('level' in terrain ? roofOver(terrain.level, p.x, p.y) : wallAt(terrain.roof, p.x))
        const headroom = y - (camera.scrolling ? Math.max(60, roof) : roof) - radius
        marker(ctx, x, y, radius, headroom < lift + (crowd ? 15 : 10) ? 'below' : 'above', reduced, crowd, lift)
        if (lift) nozzles(ctx, x, y, radius)
        damage.scuffs(ctx, x, y, radius, p.angle)
        pose(x, y, size, p.angle, performance)
      } else if (sample) {
        const alpha = crowd ? opacity[i]! : 1
        ctx.globalAlpha = alpha * (p.ended ? .54 : othersAlpha(n))
        stamp(ctx, smaller(fleet[(i - 1) % fleet.length]!, size * ratio), x, y, size, p.angle, 'low')
        ctx.globalAlpha = alpha
        if (i === props.highlight && !reduced) {
          ctx.save()
          ctx.globalAlpha = .8
          ctx.strokeStyle = amber
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.arc(x, y, radius + 5, 0, Math.PI * 2)
          ctx.stroke()
          ctx.restore()
        }
      } else {
        const shared = lead.index >= 0 && Math.hypot(view.x(lead.x) - x, view.y(lead.y) - y) < 3
        marker(ctx, x, y, radius, shared ? 'overlap' : 'early', reduced)
        if (!sharedRecording && hasJets(runs!.early.tape.frames)) nozzles(ctx, x, y, radius)
        ctx.globalAlpha = .84
        ghost ??= sprite(pip!, amber, -1)
        stamp(ctx, ghost, x, y, size, p.angle)
      }
      if (sample && p.ended) {
        stopped(ctx, x, y, radius, 'level' in terrain
          ? !clearRoomPose(terrain.level, p.x + bodyRadius, p.y, .3)
          : p.x > terrain.length / 2)
      }
      ctx.globalAlpha = 1
    }
    ctx.restore()
    const cue = gateCue(camera, lead, props.lang, next)
    if (!sample && runs) {
      const sharedCrash = sharedRecording && lead.ended && runs.latest.tape.frames[lead.index]?.hp === 0
      tags.layout(camera, names, lead, poses[1]!, cue, sharedCrash ? Math.max(radius, 7) * crashScale : 0, lift)
      tags.draw(ctx)
    }
    if (lead.index < 0) gpu?.clear()
    if (camera.zoom > 1 || camera.scrolling) {
      inset ??= overview(terrain, camera)
      const label = inset(ctx, poses, n, !sample, props.lang, props.highlight)
      if (cue) drawGateCue(ctx, cue)
      if (label) return cue ? `${label}. ${cue.description}` : `${label}.`
    }
  }

  return {
    render,
    get renderer(): StageRenderer { return gpu ? 'webgl2' : '2d' },
    dispose() {
      // Releasing Three's resources may itself trigger context loss.
      surface.removeEventListener('webglcontextlost', lost)
      releaseProjection()
    },
  }
}
