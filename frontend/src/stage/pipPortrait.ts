import { rasterize } from './mesh'
import { makePip, type PipMesh } from './pip'
import { posePip, type PipPose } from './pipMotion'
import type { PipPerformance } from './reaction'
import type { Look } from './replay'

// Bake just the occupied rectangle of each part once. Even at 4x there is
// no full-size canvas per joint, expression, time step or pilot.
function bakeParts(model: PipMesh) {
  return model.parts.map(({ joint, start, end, firstIndex, endIndex }) => {
    const positions = model.positions.slice(start, end)
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
    for (let i = 0; i < positions.length; i += 3) {
      left = Math.min(left, positions[i]!)
      top = Math.min(top, positions[i + 1]!)
      right = Math.max(right, positions[i]!)
      bottom = Math.max(bottom, positions[i + 1]!)
    }
    const x = Math.floor(left) - 1, y = Math.floor(top) - 1
    const width = Math.ceil(right) + 1 - x, height = Math.ceil(bottom) + 1 - y
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] -= x
      positions[i + 1] -= y
    }
    const image = rasterize({
      positions, colors: model.colors.slice(start, end),
      indices: model.indices.slice(firstIndex, endIndex).map(index => index - start / 3),
    }, width, height, 4)
    return { joint, image, x, y, width, height }
  })
}

function createActor(look?: Look) {
  const { palette, expression, accessory } = look ?? {}
  const model = makePip(look, true, true)
  let last: PipPerformance | undefined, pose: PipPose
  let tiles: ReturnType<typeof bakeParts> | undefined
  let image: HTMLCanvasElement | undefined, painted: PipPose | undefined
  return {
    palette, expression, accessory, model,
    frame(p: PipPerformance) {
      // Sample at 30 fps relative to the cue, starting on its first frame.
      // The camera and recorded flight still update on every animation frame.
      const animated = p.animated && !p.ended
      const elapsed = p.mood === 'focus' ? p.timeMs : p.ageMs
      const subframe = elapsed - Math.floor(elapsed * 30 / 1000) * (1000 / 30)
      const timeMs = animated ? Math.round(p.timeMs - subframe) : 0
      const ageMs = animated && p.mood !== 'focus' ? Math.round(p.ageMs - subframe) : 0
      if (!last || timeMs !== last.timeMs || ageMs !== last.ageMs || animated !== last.animated
        || last.mood !== p.mood || last.intensity !== p.intensity) {
        last = { mood: p.mood, intensity: p.intensity, ended: p.ended, animated, timeMs, ageMs }
        pose = posePip(model, expression, last)
      }
      return pose
    },
    image(frame: PipPose) {
      if (!image) {
        tiles = bakeParts(model)
        image = document.createElement('canvas')
        image.width = image.height = 256
      }
      if (painted !== frame) {
        const ctx = image.getContext('2d')!
        ctx.setTransform(image.width / 100, 0, 0, image.height / 100, 0, 0)
        ctx.imageSmoothingQuality = 'high'
        ctx.clearRect(0, 0, 100, 100)
        for (const tile of tiles!) {
          const transform = frame[tile.joint]
          if (!transform) continue
          ctx.save()
          ctx.transform(...transform)
          ctx.drawImage(tile.image, tile.x, tile.y, tile.width, tile.height)
          ctx.restore()
        }
        painted = frame
      }
      return image
    },
  }
}

// The course and the close-up share a single current look and sampled pose.
let current: ReturnType<typeof createActor> | undefined
export function pipActor(look?: Look) {
  if (!current || current.palette !== look?.palette || current.expression !== look?.expression
    || current.accessory !== look?.accessory) current = createActor(look)
  return current
}

const portraits = new WeakMap<HTMLCanvasElement, PipPose>()
export function drawPortrait(canvas: HTMLCanvasElement, look: Look | undefined, performance: PipPerformance): void {
  const actor = pipActor(look)
  const pose = actor.frame(performance)
  if (portraits.get(canvas) === pose) return
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(actor.image(pose), 0, 0, canvas.width, canvas.height)
  portraits.set(canvas, pose)
}
