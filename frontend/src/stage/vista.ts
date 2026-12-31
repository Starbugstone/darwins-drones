import { mix } from './mesh'
import { clamp, type Camera } from './replay'
import type { Biome, Scenery } from './vista/biomes'
import { css, pen, stream, type Living, type Pen } from './vista/brush'
import { briar, glasshouse, stumpHome } from './vista/briar'
import { caldera } from './vista/caldera'
import { paintFar } from './vista/far'
import { drape, house, lantern, masses } from './vista/forms'
import { ammonite, colossus, fossil, leviathan, mesaTown } from './vista/fossil'
import { driftIsles, geode, geodeEgg, prismSpires, type Landmark } from './vista/geode'
import { glacier } from './vista/glacier'
import { capTown, glowcap, snail } from './vista/glowcap'
import { jellyArch, karst, stranded, terraces } from './vista/karst'
import { amberWing, mine, trestle, winchHouse } from './vista/mine'
import { plane, type Plane } from './vista/planes'

type Context = CanvasRenderingContext2D

// Four landmarks belong to each place. Three more travel, and take on the
// stone and light of wherever they are found. Seven cover the longest course.
const landmarks: Record<Biome, readonly [own: readonly Landmark[], guests: readonly Landmark[]]> = {
  geode: [geode, [amberWing, colossus, terraces]],
  glowcap: [glowcap, [stumpHome, glasshouse, jellyArch]],
  mine: [mine, [mesaTown, leviathan, geodeEgg]],
  karst: [karst, [ammonite, leviathan, driftIsles]],
  fossil: [fossil, [stranded, amberWing, trestle]],
  ice: [glacier, [stranded, driftIsles, leviathan]],
  magma: [caldera, [winchHouse, trestle, geodeEgg]],
  thorns: [briar, [snail, colossus, capTown]],
}

// Fractions of the camera's travel. Zoom follows the same order, so nearer
// planes both move and grow more.
export const depths = {
  far: { drift: .07, rise: .12, zoom: .2 },
  back: { drift: .36, rise: .22, zoom: .38 },
  near: { drift: .72, rise: .34, zoom: .6 },
}
type Depth = typeof depths[keyof typeof depths]
const margin = .035

// Rock that hangs in open air stays well behind the course. A dark point
// against the light looks solid.
const hanging: Partial<Record<Biome, number>> = { geode: .44, karst: .54, ice: .54, magma: .44 }

// Where a held picture gives way to the next. The join between two sections
// scrolls in from the right with the rock, and carries a checkpoint. Each
// picture keeps to its own side. The next one shows everything further left,
// by more than the feather for all but the shared far side, so nothing in
// front can appear twice, however long the replay is paused.
export const feather = .16
export function sectionsAt(left: number, zoom: number, w: number, screens: number) {
  const section = clamp(Math.floor(left / (w * zoom) + 1e-6), 0, screens - 1)
  const join = (section + 1) * w * zoom - left
  return section < screens - 1 && join < w - .5 ? { section, join } : { section }
}

interface Item { x: number, reach: number, depth: number, seed: number, draw: (p: Pen) => void, living?: Living[] }

// Open with two landmarks that say where this is, then mix in the travellers.
export function landmarkOrder(biome: Biome, random: () => number) {
  const shuffle = <T>(list: readonly T[]) => list.map(item => ({ item, k: random() })).sort((u, v) => u.k - v.k).map(({ item }) => item)
  const [own, guests] = landmarks[biome].map(shuffle) as [Landmark[], Landmark[]]
  return [own[0]!, own[1]!, ...shuffle([own[2]!, guests[0]!]), ...shuffle([own[3]!, guests[1]!]), guests[2]!]
}

// A design unit is 1/500 of the viewport height in both directions. Nothing
// is squeezed to fit a phone. It simply shows less of the same place.
function near(scenery: Scenery, seed: number, w: number, h: number, screens: number) {
  const { biome } = scenery
  const random = stream(seed ^ 0x51ce17)
  const ground = h / 2 + 168
  const items: Item[] = []
  const count = Math.max(screens, Math.round(w / 570)), pitch = w / count
  const deck = landmarkOrder(biome, random)
  const add = (x: number, reach: number, depth: number, draw: (p: Pen) => void) =>
    items.push({ x, reach, depth, seed: Math.floor(random() * 2 ** 32), draw: p => p.at(x, ground, 1, 1, () => draw(p)) })
  const size = clamp(pitch / 540, .7, .93)
  for (let i = 0; i <= count; i++) {
    // Between landmarks the hollow opens up. Keep these fillers low, or high.
    const x = i * pitch + (random() - .5) * 40, deep = random() * 60, wide = 70 + random() * 60, hang = 90 + random() * 100
    if (i) add(x, 140, .34, p => masses[biome](p, 0, -18 - deep, wide, 340))
    add(x + (random() - .5) * 90, 130, hanging[biome] ?? .26, p => drape(p, biome, 0, -h / 2 - 168 + (h - 500) / 2 + 34, wide * .9, hang))
  }
  for (let i = 0; i < count; i++) {
    const scene = deck[i % deck.length]!, lead = i % 2 === 0 || count === screens
    const flip = random() < .5 ? -1 : 1, s = size * (lead ? 1 : .86)
    add((i + .5) * pitch + (random() - .5) * pitch * .1, 300 * s, lead ? .06 : .15, p => p.at(0, (lead ? 6 : -10) + random7(p), s * flip, s, () => scene(p)))
  }
  return items
}
const random7 = (p: Pen) => p.span(-9, 9)

function back(scenery: Scenery, seed: number, w: number, h: number) {
  const { biome } = scenery
  const random = stream(seed ^ 0x7ab3f1)
  const items: Item[] = []
  for (let x = random() * 90; x < w + 60; x += 105 + random() * 120) {
    const top = h / 2 + 30 + random() * 90, wide = 80 + random() * 90, lit = random() < .42, hang = 70 + random() * 120
    items.push({ x, reach: wide + 60, depth: .56 + random() * .12, seed: Math.floor(random() * 2 ** 32), draw: p => {
      masses[biome](p, x, top, wide, 320)
      if (lit) {
        house(p, x + p.span(-8, 8), top + 2, .56, p.pick([p.mood.a, p.mood.b]))
        lantern(p, x + 18, top - 16, 3, .5)
      }
    } })
    items.push({ x: x + 60, reach: wide + 40, depth: .6, seed: Math.floor(random() * 2 ** 32), draw: p => drape(p, biome, x + 60, h / 2 - 240, wide * .7, hang) })
  }
  return items.sort((u, v) => v.depth - u.depth)
}

function paintItems(ctx: Context, items: Item[], scenery: Scenery, h: number, from: number, to: number, veil: number) {
  ctx.lineJoin = ctx.lineCap = 'round'
  for (const item of items) {
    if (item.x + item.reach < from || item.x - item.reach > to) continue
    const p = pen(ctx, scenery, item.seed, item.depth)
    ctx.save()
    item.draw(p)
    ctx.restore()
    item.living = p.living
  }
  // The air thickens towards the bottom and hides every foot. Dusk above and
  // below keeps the lit middle, where the bots fly, in front.
  const { haze, sky } = scenery.mood
  const band = (from: number, to: number, ...stops: [number, string][]) => {
    const air = ctx.createLinearGradient(0, h / 2 + from, 0, h / 2 + to)
    for (const [at, ink] of stops) air.addColorStop(at, ink)
    ctx.fillStyle = air
  }
  const width = to - from, night = mix(sky[0], 0x04061a, .3), deep = mix(sky[3], 0x04061a, .25)
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'
  band(50, 300, [0, css(haze, 0)], [.42, css(mix(haze, sky[3], .4), .5 * veil)], [1, css(deep, .96)])
  ctx.fillRect(from, h / 2 + 50, width, h / 2)
  band(-290, -90, [0, css(night, .9)], [.5, css(night, .42)], [1, css(night, 0)])
  ctx.fillRect(from, 0, width, h / 2 - 90)
  ctx.restore()
}

function enliven(ctx: Context, items: Item[], from: number, to: number, t: number) {
  for (const { x, reach, living } of items) {
    if (!living || x + reach < from || x - reach > to) continue
    for (const { at, draw } of living) {
      ctx.save()
      ctx.transform(at.a, at.b, at.c, at.d, at.e, at.f)
      draw(ctx, t)
      ctx.restore()
    }
  }
}

// The landing picture. Two landmarks frame the bot; the middle stays open.
export function paintPreview(ctx: Context, w: number, h: number, scenery: Scenery, seed: number) {
  if (w <= 0 || h <= 0) return
  const s = h / 500, wide = w / s
  ctx.save()
  ctx.scale(s, s)
  paintFar(pen(ctx, scenery, seed), scenery.biome, wide, 500)
  const edge = Math.max(150, wide * .17)
  const items: Item[] = [
    ...[.02, .36, .66, .99].map((x, i): Item => ({ x: x * wide, reach: 200, depth: .5, seed: seed + i, draw: p => masses.geode(p, x * wide, 330 - (i % 3 ? 0 : 90), 130, 300) })),
    { x: edge, reach: 300, depth: .14, seed: 3, draw: p => p.at(wide * .5 - edge * 1.95, 436, .96, .96, () => prismSpires(p)) },
    { x: wide - edge, reach: 300, depth: .14, seed: 8, draw: p => p.at(wide * .5 + edge * 1.95, 436, .96, .96, () => geodeEgg(p)) },
    { x: wide * .2, reach: 200, depth: .2, seed: 5, draw: p => drape(p, 'geode', wide * .24, -10, 110, 120) },
    { x: wide * .8, reach: 200, depth: .2, seed: 6, draw: p => drape(p, 'geode', wide * .74, -10, 90, 90) },
  ]
  paintItems(ctx, items, scenery, 500, 0, wide, 1)
  enliven(ctx, items, 0, wide, 0)
  ctx.restore()
}

export function makeVista(ctx: Context, camera: Camera, scenery: Scenery, seed: number, density: number) {
  const { width: w, height: h, worldWidth, route, level } = camera.base
  // The rock can rise for many screens. Keep the distant scenery close to
  // display resolution and map the vertical pan into its shorter travel.
  const worldHeight = level ? Math.min(h * 1.6, camera.base.worldHeight) : camera.base.worldHeight
  const rise = worldHeight / camera.base.worldHeight
  const s = h / 500
  const screens = Math.max(1, Math.round(worldWidth / w))
  const extent = ({ drift, rise }: Depth) => [
    w * (1 + 2 * margin) + drift * (worldWidth - w), h * (1 + 2 * margin) + rise * (worldHeight - h),
  ] as const
  const layer = (depth: Depth, ratio: number, paint: (ctx: Context, from: number, to: number, w: number, h: number) => void) => {
    const [width, height] = extent(depth)
    return plane(w, width, height, ratio, (target, from, to) => {
      target.scale(s, s)
      paint(target, from / s, to / s, width / s, height / s)
    })
  }
  const [backW, backH] = extent(depths.back), [nearW, nearH] = extent(depths.near)
  const rear = back(scenery, seed, backW / s, backH / s), front = near(scenery, seed, nearW / s, nearH / s, screens)
  // The soft planes are stored at a lower density. Scaling them up is the
  // depth of field, and costs nothing.
  const far = layer(depths.far, .5 * density, (target, _from, _to, width, height) => paintFar(pen(target, scenery, seed), scenery.biome, width, height))
  const middle = layer(depths.back, .75 * density, (target, from, to, _, height) => paintItems(target, rear, scenery, height, from, to, 1.2))
  const close = layer(depths.near, density, (target, from, to, _, height) => paintItems(target, front, scenery, height, from, to, .8))
  const { canvas } = ctx
  let still = ''
  let held: { ctx: Context, key: string }[] = []

  // The finished picture of one section. Two are kept, for either side of a
  // join. A third takes the place of the one that is out of sight.
  function picture(section: number, zoom: number, beside?: number) {
    const name = (n: number) => `${n} ${zoom}`, key = name(section)
    const ready = held.find(item => item.key === key)
    if (ready) return ready.ctx.canvas
    let slot = held.length < 2 ? undefined : held.find(item => beside === undefined || item.key !== name(beside))
    if (!slot) {
      slot = { ctx: document.createElement('canvas').getContext('2d')!, key }
      slot.ctx.canvas.width = canvas.width
      slot.ctx.canvas.height = canvas.height
      slot.ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
      held.push(slot)
    }
    slot.key = key
    compose(slot.ctx, (section + .5) * w, worldHeight / 2, zoom, 0, 0, 0, worldWidth / 2)
    return slot.ctx.canvas
  }

  // The next picture right of the join, over a soft edge in whole pixels.
  function join(ahead: HTMLCanvasElement, at: number) {
    const { width, height } = canvas, x = at / w * width
    const half = Math.min(feather / 2 * width, x, width - x)
    const from = Math.round(x - half), to = Math.round(x + half), steps = Math.min(64, to - from)
    ctx.save()
    ctx.resetTransform()
    for (let i = 0; i < steps; i++) {
      const u = from + Math.round((to - from) * i / steps), v = from + Math.round((to - from) * (i + 1) / steps), t = (i + .5) / steps
      ctx.globalAlpha = t * t * (3 - 2 * t)
      ctx.drawImage(ahead, u, 0, v - u, height, u, 0, v - u, height)
    }
    ctx.globalAlpha = 1
    if (to < width) ctx.drawImage(ahead, to, 0, width - to, height, to, 0, width - to, height)
    ctx.restore()
  }

  function place(depth: Depth, layer: Plane, cx: number, cy: number, zoom: number, dx: number, dy: number) {
    const z = 1 + (zoom - 1) * depth.zoom
    const x = w * (margin + .5) + depth.drift * (cx - w / 2) + dx * depth.drift
    const y = h * (margin + .5) + depth.rise * (cy - h / 2) + dy * depth.drift
    return {
      z,
      left: clamp(x * z - w / 2, 0, layer.width * z - w),
      top: clamp(y * z - h / 2, 0, layer.height * z - h),
    }
  }

  function compose(ctx: Context, cx: number, cy: number, zoom: number, dx: number, dy: number, t: number, farX = cx) {
    for (const [depth, layer, items] of [[depths.far, far, undefined], [depths.back, middle, rear], [depths.near, close, front]] as const) {
      const { left, top, z } = place(depth, layer, layer === far ? farX : cx, cy, zoom, dx, dy)
      layer.cover(left / z, (left + w) / z)
      layer.draw(ctx, left, top, z)
      if (!items) continue
      ctx.save()
      ctx.translate(-left, -top)
      ctx.scale(z * s, z * s)
      enliven(ctx, items, left / z / s, (left + w) / z / s, t)
      ctx.restore()
    }
  }

  // The whole route at once. A single picture, painted when it is asked for.
  function panorama() {
    far.cover(0, far.width)
    const fit = Math.max(w / far.width, h / far.height)
    far.draw(ctx, (far.width * fit - w) / 2, (far.height * fit - h) / 2, fit)
    for (const [items, width, height] of [[rear, backW, backH], [front, nearW, nearH]] as const) {
      // A course is a strip, and its rock hides where a layer ends. A cave of
      // rooms opens at every height, so there each layer fills the picture.
      const k = level ? Math.max(w / width, h / height) : w / width
      const left = (width - w / k) / 2 / s, right = (width + w / k) / 2 / s
      ctx.save()
      ctx.translate(0, (h - height * k) / 2)
      ctx.scale(k * s, k * s)
      ctx.translate(-left, 0)
      paintItems(ctx, items, scenery, height / s, left, right, 1)
      enliven(ctx, items, left, right, 0)
      ctx.restore()
    }
  }

  // `sway` is the pilot's offset from the centre of a fixed room, in pixels.
  // With effects off nothing slides against anything else. Each section has
  // one held picture over a far side that all of them share.
  return (effects: boolean, seconds: number, sway: { x: number, y: number }) => {
    const { left, top, zoom } = camera
    const full = route && !camera.scrolling
    const view = effects || full ? undefined : sectionsAt(route ? left : 0, zoom, w, screens)
    const key = full ? 'full' : view ? `${view.section} ${view.join} ${zoom}` : ''
    if (key && key === still) return
    still = key
    if (!view) held = []
    ctx.save()
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
    ctx.globalAlpha = 1
    if (full) panorama()
    else if (view) {
      const { section, join: at } = view
      ctx.drawImage(picture(section, zoom, at === undefined ? undefined : section + 1), 0, 0, w, h)
      if (at !== undefined) join(picture(section + 1, zoom, section), at)
    } else compose(ctx, (left + w / 2) / zoom, (top + h / 2) / zoom * rise, zoom, sway.x, sway.y, seconds)
    ctx.restore()
  }
}
