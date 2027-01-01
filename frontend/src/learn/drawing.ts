import type { InjectionKey, Ref } from 'vue'
import type { Look } from '../guest'
import { drawPortrait } from '../stage/pipPortrait'
import { appearanceKey } from '../bot-ui/look'
import type { PipMood, PipPerformance } from '../stage/reaction'
import type { Cave, Flight, Point } from './lesson'

/** Every Pip on this page wears the look of the bot that the page explains. */
export const wornLook: InjectionKey<Ref<Look>> = Symbol('look')

export const still = (mood: PipMood): PipPerformance =>
  ({ mood, timeMs: 0, ageMs: 0, animated: false, ended: false, intensity: 1 })

export const ink = {
  cyan: '#6de8ff', rose: '#ff8ea8', gold: '#ffc95c', violet: '#c3a6ff', plus: '#7affcf', deep: '#0a1533', rock: '#2b2350', edge: '#8d7bd0',
}

const faces = new Map<string, HTMLCanvasElement>()
let worn = ''
export function face(context: CanvasRenderingContext2D, look: Look, mood: PipMood, x: number, y: number, size: number) {
  const style = appearanceKey(look)
  if (style !== worn) { faces.clear(); worn = style }
  let image = faces.get(mood)
  if (!image) {
    image = document.createElement('canvas')
    image.width = image.height = 192
    drawPortrait(image, look, still(mood))
    faces.set(mood, image)
  }
  context.drawImage(image, x - size / 2, y - size * .52, size, size)
}

/** Draws the cave from `left` on, and gives the pixel of a point in it. */
export function drawCave(context: CanvasRenderingContext2D, cave: Cave, width: number, height: number, left = 0, scale = width / cave.length, names?: [gate: string, finish: string], text = 12) {
  const X = (x: number) => (x - left) * scale
  const Y = (y: number) => height - y * height / cave.height
  context.fillStyle = ink.deep
  context.fillRect(0, 0, width, height)
  context.fillStyle = ink.rock
  context.strokeStyle = ink.edge
  context.lineWidth = 2
  context.lineCap = context.lineJoin = 'round'
  for (const [outline, edge] of [[cave.roof, 0], [cave.floor, height]] as const) {
    context.beginPath()
    context.moveTo(X(outline[0]![0]), edge)
    for (const [x, y] of outline) context.lineTo(X(x), Y(y))
    context.lineTo(X(outline.at(-1)![0]), edge)
    context.fill()
    line(context, outline, X, Y)
  }
  if (left < 0) context.fillRect(0, 0, X(0), height)
  if (X(cave.length) < width) context.fillRect(X(cave.length), 0, width, height)
  cave.gates.forEach(({ x, window: [low, high] = [0, cave.height] }, i) => {
    const last = i === cave.gates.length - 1
    context.strokeStyle = context.fillStyle = last ? ink.gold : ink.cyan
    context.lineWidth = 4
    line(context, [[x, low], [x, high]], X, Y)
    if (!names) return
    context.font = `800 ${text}px Manrope, sans-serif`
    context.textAlign = 'center'
    context.fillText(names[last ? 1 : 0], X(x), Math.max(text + 2, Y(high) - 8))
  })
  return { X, Y }
}

export function line(context: CanvasRenderingContext2D, points: readonly Point[], X: (x: number) => number, Y: (y: number) => number) {
  context.beginPath()
  for (const [x, y] of points) context.lineTo(X(x), Y(y))
  context.stroke()
}

/** Where Pip was at one decision. Poses come at every other decision. */
export function poseAt({ path }: Flight, decision: number): Point {
  const before = path[Math.min(path.length - 1, Math.floor(decision / 2))]!
  const after = path[Math.min(path.length - 1, Math.ceil(decision / 2))]!
  return [(before[1] + after[1]) / 2, (before[2] + after[2]) / 2]
}

/** Canvas text follows the page's text size. */
export const textSize = (rem: number) => rem * parseFloat(getComputedStyle(document.documentElement).fontSize)
