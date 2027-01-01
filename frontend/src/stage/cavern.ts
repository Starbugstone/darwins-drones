import type { Course, Tape, Sample } from '../types'
import type { MeshData } from './mesh'
import { makeGate } from './gates'
import { fitCave, makeCamera, startX, wallAt, type Pose, type View } from './replay'
import { roomArt } from './roomArt'
import { roomGates } from './roomGates'
import { resetWalls, scrollingWalls } from './scroll'
import { makeVista, paintPreview } from './vista'
import { hash, moods, sceneryFor } from './vista/biomes'
import { css } from './vista/brush'
import { wallPainter } from './walls'
import { endWalls } from './walls/end'
import { minerals } from './walls/paint'

type Context = CanvasRenderingContext2D
type Recording = Tape | Sample
type Projection = (model: MeshData) => HTMLCanvasElement

export function sceneryKey(course?: Recording) {
  if (!course) return 'portrait'
  if ('level' in course) return JSON.stringify(course.level)
  const { length, height, gate, finish, floor, roof, hazards, gateWindow, finishWindow } = course
  const room = [length, height, gate, finish, floor, roof, hazards, gateWindow, finishWindow, startX(course)]
  return JSON.stringify(course.screenWidth || course.checkpoints ? [...room, course.screenWidth, course.checkpoints] : room)
}

function lamp(color: string) {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 96
  const ctx = sprite.getContext('2d')!
  const halo = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
  halo.addColorStop(0, '#fffdec')
  halo.addColorStop(.08, color)
  halo.addColorStop(.28, color + '88')
  halo.addColorStop(1, color + '00')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, 96, 96)
  return sprite
}

const sides = [-1, 1]
const colors = { crystal: '#70ebff', ice: '#a3f8ff', magma: '#ff8238', thorns: '#b2ff86' }

function portrait(ctx: Context, w: number, h: number) {
  const size = Math.min(w * .54, h * .69)
  const x = w * .5, y = h * .49
  const aura = ctx.createRadialGradient(x, y, 0, x, y, size * .78)
  aura.addColorStop(0, '#7bffffac')
  aura.addColorStop(.58, '#41dfff40')
  aura.addColorStop(1, '#0864fe00')
  ctx.fillStyle = aura
  ctx.fillRect(0, 0, w, h)
  ctx.save()
  ctx.translate(x, y + size * .57)
  ctx.scale(1, .12)
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, size * .58)
  light.addColorStop(0, '#bbffffa3')
  light.addColorStop(.38, '#39c6ff6b')
  light.addColorStop(1, '#5257ff00')
  ctx.fillStyle = light
  ctx.fillRect(-size, -size, size * 2, size * 2)
  ctx.restore()
  const speck = lamp(colors.crystal)
  for (let i = 1; i <= 42; i++) {
    const r = 5 + i * 7 % 14
    const px = x + w * .46 * Math.sin(i * 7.83)
    const py = y + h * .41 * Math.cos(i * 5.2)
    if (Math.hypot(px - x, py - y) > size * .52) ctx.drawImage(speck, px, py, r, r)
  }
  for (const sign of sides) {
    for (let i = 0; i < 3; i++) {
      const px = x + sign * size * (.56 + .068 * i)
      const py = y - sign * size * (.12 + (i % 2) * .1)
      ctx.fillStyle = i === 1 ? '#ffeaa1' : '#ddffff'
      ctx.beginPath()
      for (let j = 0; j < 8; j++) {
        const a = j * Math.PI / 4
        const r = size * (j % 2 ? .008 : .042) / (1 + i)
        ctx.lineTo(px + Math.sin(a) * r * .72, py + Math.cos(a) * r)
      }
      ctx.fill()
    }
  }
}

function layer(canvas: HTMLCanvasElement, scale: number, x: number, y: number) {
  canvas.style.transform = scale === 1 ? '' : `matrix(${scale},0,0,${scale},${-x},${-y})`
}

// On a short introduction much of the visible cave precedes the launch.
// Light the active stretch behind the stone, never masking a track or edge.
function launchLight(ctx: Context, course: Course & Recording, view: View) {
  const start = startX(course)
  if (start <= course.length * .2) return
  const x = view.x(start)
  const y = view.y((wallAt(course.roof, start) + wallAt(course.floor, start)) / 2)
  const shade = ctx.createLinearGradient(0, 0, x, 0)
  shade.addColorStop(0, '#060a25aa')
  shade.addColorStop(.64, '#13103473')
  shade.addColorStop(1, '#16093a00')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, x, view.height)
  const radius = (view.x(course.finish) - x) * .75
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius)
  glow.addColorStop(0, '#8efaff40')
  glow.addColorStop(1, '#7969ff00')
  ctx.fillStyle = glow
  ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
  ctx.translate(x - view.size, y)
  ctx.scale(view.size / 50, view.size / 50)
  ctx.lineWidth = 3
  for (const color of ['#d3fbffc9', '#b0faff78', '#94bfff48']) {
    ctx.strokeStyle = color
    ctx.beginPath()
    ctx.moveTo(-9, -11)
    ctx.lineTo(0, 0)
    ctx.lineTo(-9, 11)
    ctx.stroke()
    ctx.translate(-14, 0)
  }
}

// The stage sizes the background to the display. Remember that density while
// a course holds the canvas at its own, so the preview and walls get it back.
const sized = new WeakMap<HTMLCanvasElement, { w: number, h: number, soft: number, native: number }>()

function displayDensity(canvas: HTMLCanvasElement, w: number, h: number) {
  const held = sized.get(canvas)
  return held && held.w === w && held.h === h && canvas.width === Math.round(w * held.soft) ? held.native : canvas.width / w
}

export function paintCavern(vista: Context, walls: Context, w: number, h: number, project: Projection, key: string, course?: Recording) {
  const seed = hash(key)
  layer(vista.canvas, 1, 0, 0)
  const native = displayDensity(vista.canvas, w, h)
  const density = Math.max(1.6, native)
  if (!course) {
    resetWalls(walls, w, h, density)
    resetWalls(vista, w, h, native)
    paintPreview(vista, w, h, { biome: 'geode', mood: moods.geode[0] }, seed)
    portrait(walls, w, h)
    return
  }

  const scenery = sceneryFor('level' in course ? course.level.hazards : course.hazards ?? [], seed)
  const base = fitCave(w, h, course)
  const camera = makeCamera(base)
  const ink = minerals(scenery)
  // Three planes are composited on every frame. Past this density they only
  // cost fill rate: the air already softens them.
  const soft = Math.min(native, 1.5)
  resetWalls(vista, w, h, soft)
  sized.set(vista.canvas, { w, h, soft, native })
  const backdrop = makeVista(vista, camera, scenery, seed, vista.canvas.width / w)
  if ('level' in course) {
    const gates = roomGates(course.level, camera)
    const rock = roomArt(walls, course.level, camera, scenery, seed, density)
    const still = { x: 0, y: 0 }
    return {
      camera,
      draw(ctx: Context, target: Pose, follow: boolean, effects: boolean, ms: number, full = false, next = -1, pullback = 0) {
        camera.focus(target, follow, full, pullback)
        backdrop(effects, ms * .001, still)
        gates(ctx, next)
        rock(ctx, ms, effects)
      },
    }
  }

  const cave = course, hazards = course.hazards ?? []
  let scroll: (() => void) | undefined
  if (base.route) {
    let paint: ReturnType<typeof wallPainter> | undefined
    scroll = scrollingWalls(walls, camera, density, (ctx, left, from, to) => {
      paint ??= wallPainter(project, course, base, scenery, seed, true)
      paint(ctx, left, from, to)
    }, () => wallPainter(project, course, camera.view, scenery, seed)(walls))
  } else {
    resetWalls(walls, w, h, density)
    walls.save()
    launchLight(walls, course, base)
    walls.restore()
    wallPainter(project, course, base, scenery, seed)(walls)
  }
  const gates = base.gates.map((_, i) => makeGate(course, base, i))
  const mote = lamp(css(scenery.mood.glow).slice(0, 7))
  const lamps = { crystal: lamp(colors.crystal), ice: lamp(colors.ice), thorns: lamp(colors.thorns), magma: lamp(colors.magma) }
  const gold = lamp('#ffcb6b')
  const sources = hazards.map(hazard => ({
    kind: hazard.kind,
    x: base.x(hazard.tip),
    y: base.y(wallAt(course[hazard.side], hazard.tip)),
    direction: hazard.side === 'roof' ? 1 : -1,
    radius: Math.min(42, (base.x(hazard.end) - base.x(hazard.start)) * .4),
  }))
  const phase = (seed % 631) * .01
  const dust = Array.from({ length: Math.ceil(w / 23) }, (_, i) => ({
    x: (.5 + .48 * Math.sin(i * 83.3 + phase)) * w,
    y: (.5 + .45 * Math.cos(i * 51.2 - phase)) * h,
    size: 5 + (i * 13) % 12,
    depth: .18 + .72 * ((i * 17) % 53) / 53,
  }))

  // All layers use the same replay clock. Pausing and seeking need no
  // separate animation or particle simulation.
  function draw(ctx: Context, target: Pose, follow: boolean, effects: boolean, ms: number, full = false, _next = -1, pullback = 0) {
    camera.focus(target, follow, full, pullback)
    const { left, top, zoom } = camera
    if (scroll) scroll()
    else layer(walls.canvas, zoom, left, top)
    if (scroll && follow && !full) endWalls(ctx, camera.view, cave, ink, seed)
    for (const drawGate of gates) drawGate(ctx, camera.view, zoom)
    const dx = target.index < 0 || base.route ? 0 : (base.x(target.x) - w / 2) * .035
    const dy = target.index < 0 || base.route ? 0 : (base.y(target.y) - h / 2) * .035
    backdrop(effects, ms * .001, { x: dx, y: dy })
    if (!effects) return

    const t = ms * .001
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    for (let i = 0; i < dust.length; i++) {
      const p = dust[i]!
      const scale = 1 + (zoom - 1) * p.depth
      let x = p.x * scale - (left + dx) * p.depth + Math.sin(t * .6 + i) * 9
      let y = p.y * scale - (top + dy) * p.depth + Math.sin(t * .9 + i * 2.71) * 12
      if (base.route) {
        x -= Math.floor((x + 32) / (w + 64)) * (w + 64)
        y -= Math.floor((y + 32) / (h + 64)) * (h + 64)
      }
      const r = p.size * scale
      if (x < -r || x > w + r || y < -r || y > h + r) continue
      ctx.globalAlpha = .34 + .23 * Math.sin(t + i * 2.1)
      ctx.drawImage(mote, x - r / 2, y - r / 2, r, r)
    }
    ctx.translate(-left, -top)
    ctx.scale(zoom, zoom)
    const pulse = .5 - .5 * Math.cos(t * 2.3)
    for (const g of base.gates) {
      if (g.x * zoom - left < -64 || g.x * zoom - left > w + 64) continue
      const light = g.finish ? gold : lamps.crystal
      const gap = g.bottom - g.top
      const r = Math.min(14, gap * .5)
      const width = Math.min(46, base.spacing)
      ctx.globalAlpha = .5 + pulse * .32
      ctx.drawImage(light, g.x - width / 2, g.top, width, r)
      ctx.drawImage(light, g.x - width / 2, g.bottom - r, width, r)
      ctx.globalAlpha = .45
      ctx.drawImage(light, g.x - 10, g.top + (gap - 2 * r) * pulse, 20, 2 * r)
    }
    for (const p of sources) {
      if (p.x * zoom - left < -120 || p.x * zoom - left > w + 120) continue
      const ice = p.kind === 'ice', magma = p.kind === 'magma'
      const light = lamps[p.kind]
      const r = p.radius
      ctx.globalAlpha = .42 + Math.sin(t * 1.9 + p.x) * .1
      ctx.drawImage(light, p.x - r, p.y - r * .7, 2 * r, 1.4 * r)
      if (magma) {
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.scale(r, p.direction * r)
        ctx.fillStyle = '#ff703e'
        for (const sign of sides) {
          const swirl = .32 * Math.sin(2.4 * t + sign)
          ctx.globalAlpha = .17 + sign * .07 * Math.cos(t * 2.4)
          ctx.beginPath()
          ctx.moveTo(-.22, 0)
          ctx.bezierCurveTo(swirl + sign * .56, .42, -swirl, .97, .43 * sign, 1.45)
          ctx.bezierCurveTo(.18 * sign - swirl, .84, swirl + sign * .69, .58, .22, 0)
          ctx.fill()
        }
        ctx.restore()
      }
      for (let i = 0; i < 9; i++) {
        const age = (t * (ice ? .42 : magma ? .55 : .29) + i * .618 + phase) % 1
        const x = p.x + r * (.58 * Math.cos(i * 7.5) + age * .44 * Math.sin(t * 1.5 + i))
        const y = p.y + p.direction * r * (age * (ice ? 2 : 1.6) - .16)
        const alpha = Math.sin(age * Math.PI)
        ctx.globalAlpha = alpha * .79
        ctx.drawImage(light, x - 6, y - 6, 12, 12)
        if (magma && i % 3 === 0) {
          ctx.globalAlpha = alpha * .29
          ctx.drawImage(light, x - 12, y - 16, 24, 32)
        } else if (ice) {
          ctx.fillStyle = '#c9ffff'
          ctx.fillRect(x - .5, y - 2, 1, 4)
          if (i % 3 === 0) ctx.fillRect(x - 2, y - .5, 4, 1)
        } else if (!magma && i % 2 === 0) {
          ctx.fillStyle = '#d7ffaf'
          ctx.beginPath()
          ctx.ellipse(x, y, 1, 2.6, Math.sin(t * 2 + i), 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
    ctx.restore()
  }

  return { camera, draw }
}
