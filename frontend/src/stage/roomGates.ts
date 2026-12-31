import type { FlightEvent, LevelView } from '../types'
import { gateBand, medallion } from './gates'
import { clamp, frameIndex, gateScale, type Camera, type View } from './replay'
import { roomMask } from './roomGeometry'

const crossings = new WeakMap<FlightEvent[], FlightEvent[]>()

// Neither the pilot's x nor the room alone identifies a turn gate. A seek
// back over the crossing must restore the previous target immediately.
export function nextRoomGate(events: FlightEvent[] | undefined, ms: number) {
  if (!events) return -1
  let passed = crossings.get(events)
  if (!passed) {
    passed = events.filter(e => e.kind === 'checkpoint' || e.kind === 'finish')
    crossings.set(events, passed)
  }
  return frameIndex(passed, ms) + 1
}

type Gate = LevelView['gates'][number]

// The painted chevrons point along local +x. Invert y only at projection.
export function roomGateAngle({ dir }: Gate) {
  return Math.atan2(-dir[1], dir[0])
}

function badgeSpace(view: View, x: number, y: number, r: number, inset: boolean) {
  const left = x - r, top = y - r, right = view.width - x - r, bottom = view.height - y - r
  const controls = view.width <= 540 ? Math.max(right - 205, bottom - 60) : Math.max(right - 230, top - 66)
  let space = Math.min(left, right, top, bottom, controls, Math.max(left - 260, top - 78))
  if (inset && view.inset) space = Math.min(space,
    Math.max(left - view.inset.w - view.inset.pad, bottom - view.inset.h - view.inset.pad))
  for (const g of view.gates) {
    space = Math.min(space, Math.max(left - g.x - g.halfWidth!, g.x - g.halfWidth! - x - r, top - g.bottom, g.top - y - r) - 2)
  }
  return clamp(space / 6, 0, 1)
}

export function roomGates(level: LevelView, camera: Camera) {
  const { base, view } = camera
  const mask = roomMask(level)
  const unit = base.x(1) - base.x(0)
  const plates = level.gates.map((gate, i) => {
    const g = base.gates[i], angle = roomGateAngle(gate)
    const height = Math.hypot(g.bottom - g.top, 2 * g.halfWidth!)
    const scale = Math.min(gateScale(view.width, false), height / 30)
    // Clip once in the aperture's own coordinate system. The texture's
    // ends coincide with a and b even when the arrow points west or up.
    const image = gateBand(g.finish, height, scale, ctx => {
      ctx.translate(0, height / 2)
      ctx.rotate(-angle)
      ctx.translate(-g.x, -(g.top + g.bottom) / 2)
      ctx.transform(unit, 0, 0, -unit, base.x(0), base.y(0))
      ctx.clip(mask)
    })
    const [a, b] = gate.span
    const horizontal = !!gate.dir[1]
    const anchor = (horizontal ? a[0] < b[0] : a[1] > b[1]) ? a : b
    return { image, angle, scale, height, anchor, horizontal, badge: medallion(g.finish, i + 1) }
  })

  return (ctx: CanvasRenderingContext2D, next: number) => {
    const { zoom, scrolling } = camera
    ctx.save()
    for (let i = 0; i < plates.length; i++) {
      const p = plates[i], g = view.gates[i], badge = view.badges[i]
      badge.opacity = 0
      if (g.x + g.halfWidth! < -40 || g.x - g.halfWidth! > view.width + 40 || g.bottom < -40 || g.top > view.height + 40) continue
      const length = p.height * zoom
      const width = Math.min(72, 56 * p.scale * zoom)
      ctx.save()
      ctx.translate(g.x, (g.top + g.bottom) / 2)
      ctx.rotate(p.angle)
      ctx.globalAlpha = i < next ? .48 : next < 0 || i === next ? 1 : .8
      ctx.drawImage(p.image, -width / 2, -length / 2, width, length)
      ctx.restore()

      // The number stays upright on the solid bank. Omit a crowded
      // medallion on the map, never its measured window.
      const r = scrolling ? clamp(length * .3, 14, 20) : 11
      badge.x = view.x(p.anchor[0]) - (p.horizontal ? r + 4 : 0)
      badge.y = view.y(p.anchor[1]) - (p.horizontal ? 0 : r + 4)
      if (!scrolling && i !== next && !g.finish && length < 12) continue
      badge.opacity = badgeSpace(view, badge.x, badge.y, r, scrolling)
      if (!badge.opacity) continue
      ctx.globalAlpha = badge.opacity
      ctx.drawImage(p.badge, 42, 0, 120, 120, badge.x - r, badge.y - r, 2 * r, 2 * r)
    }
    ctx.restore()
  }
}
