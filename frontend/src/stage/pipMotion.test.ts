import { afterEach, expect, it, vi } from 'vitest'
import type { Mesh, Scene } from 'three'
import * as mesh from './mesh'
import { makePip } from './pip'
import { moveVertices, posePip } from './pipMotion'
import { drawPortrait, pipActor } from './pipPortrait'
import { projection } from './projection'
import type { PipMood, PipPerformance } from './reaction'

const moods: PipMood[] = ['focus', 'happy', 'surprised', 'sad', 'tired', 'proud']
const look = { name: 'Pip', palette: 'mint', accessory: 'bow', expression: 'wink' }
function frame(mood: PipMood, ageMs: number): PipPerformance {
  return { mood, timeMs: 2000 + ageMs, ageMs, animated: true, ended: false, intensity: 1 }
}

it('keeps animated ears, paws, scarf and accessories inside the measured disc at every roll', () => {
  for (const accessory of ['none', 'bow', 'crown', 'beret']) {
    for (const expression of ['smile', 'wow', 'wink']) {
      const model = makePip({ ...look, accessory, expression }, true, true)
      const xyz = new Float32Array(model.positions)
      let smallest = Infinity, largest = 0
      for (const mood of moods) {
        for (const t of [0, 38, 95, 162, 234, 339, 470, 656, 1210]) {
          const pose = posePip(model, expression, { ...frame(mood, t), timeMs: t })
          moveVertices(model, pose, xyz)
          let radius2 = 0
          // The disc is convex and roll preserves distance from its centre.
          // This bounds every drawn triangle for every possible angle.
          for (let i = 0; i < xyz.length; i += 3) {
            radius2 = Math.max(radius2, (xyz[i]! - 50) ** 2 + (xyz[i + 1]! - 50) ** 2)
          }
          smallest = Math.min(smallest, radius2)
          largest = Math.max(largest, radius2)
        }
      }
      expect(largest).toBeLessThan(50 ** 2)
      expect(smallest).toBeGreaterThan(45 ** 2)
    }
  }
})

it('preserves the base faces, blinks and looks around between reactions', () => {
  const actor = pipActor(look)
  const open = actor.frame(frame('focus', 0))
  expect(open.wink).toBeDefined()
  expect(open.eyeR).toBeUndefined()
  expect(open.smile).toBeDefined()
  expect(actor.frame({ ...frame('focus', 0), timeMs: 1210 }).lidL).toBeDefined()
  expect(actor.frame({ ...frame('focus', 0), timeMs: 610 }).eyeL).not.toEqual(open.eyeL)
  expect(actor.frame(frame('surprised', 35)).irisR).toBeDefined()
  expect(actor.frame(frame('focus', 0))).toEqual(open)
  const wow = pipActor({ ...look, expression: 'wow' }).frame(frame('focus', 0))
  expect(wow.gasp).toBeDefined()
  expect(wow.glintR).toBeDefined()
  expect(wow.irisR).toBeUndefined()
})

it('attacks on the cue, articulates two syllables, kicks, droops and recovers when seeking', () => {
  const actor = pipActor()
  const cheer = actor.frame(frame('happy', 0))
  expect(cheer.laugh).toBeDefined()
  expect(cheer.lidR).toBeDefined()
  const first = actor.frame(frame('happy', 35))
  const between = actor.frame(frame('happy', 75))
  const second = actor.frame(frame('happy', 135))
  expect(first.laugh![3]).toBeGreaterThan(between.laugh![3]!)
  expect(second.laugh![3]).toBeGreaterThan(between.laugh![3]!)
  expect(first.pawR).not.toEqual(second.pawR)
  expect(first.earR).not.toEqual(second.earR)
  expect(actor.frame(frame('happy', 450)).glintL).toBeDefined()
  const gasp = actor.frame(frame('surprised', 50))
  expect(gasp.gasp).toBeDefined()
  expect(gasp.irisR).toBeDefined()
  const glum = actor.frame(frame('sad', 140))
  expect(glum.frown).toBeDefined()
  expect(glum.tear).toBeDefined()
  const recovered = actor.frame(frame('sad', 700))
  expect(recovered.earR).not.toEqual(glum.earR)
  expect(recovered.tear).toBeUndefined()
  expect(actor.frame(frame('happy', 35))).toEqual(first)
})

it('holds the same distinct expression with effects disabled or at the end of the tape', () => {
  const actor = pipActor()
  const still = moods.map(mood => {
    const pose = actor.frame({ ...frame(mood, 0), animated: false })
    expect(actor.frame({ ...frame(mood, 400), animated: false })).toBe(pose)
    expect(actor.frame({ ...frame(mood, 832), ended: true })).toBe(pose)
    return JSON.stringify(pose)
  })
  expect(new Set(still).size).toBe(moods.length)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('shares one cropped set of parts between the fallback and portrait through seeks', () => {
  const ctx = { clearRect() {}, setTransform() {}, save() {}, restore() {}, transform: vi.fn(), drawImage: vi.fn() }
  const canvas = { width: 192, height: 192, getContext: () => ctx } as unknown as HTMLCanvasElement
  vi.stubGlobal('document', { createElement: () => canvas })
  const bake = vi.spyOn(mesh, 'rasterize').mockReturnValue(canvas)
  const actor = pipActor(look)
  const p = frame('surprised', 60)
  const pose = actor.frame(p)
  actor.image(pose)
  expect(bake).toHaveBeenCalledTimes(actor.model.parts.length)
  expect(ctx.transform.mock.calls).toEqual(actor.model.parts.flatMap(({ joint }) => pose[joint] ? [pose[joint]] : []))
  ctx.drawImage.mockClear()
  drawPortrait(canvas, look, p)
  expect(ctx.drawImage).toHaveBeenCalledOnce()
  for (const mood of moods) drawPortrait(canvas, look, frame(mood, 0))
  expect(bake).toHaveBeenCalledTimes(actor.model.parts.length)
  expect(pipActor({ ...look, name: 'Nova' })).toBe(actor)
  expect(pipActor({ ...look, accessory: 'beret' })).not.toBe(actor)
})

const render = vi.fn()
vi.mock('three', async original => ({
  ...await original<typeof import('three')>(),
  WebGLRenderer: class {
    render = render
    setDrawingBufferSize() {}
    dispose() {}
    forceContextLoss() {}
  },
}))

it('uploads new positions into the same WebGL mesh only when the acting frame changes', () => {
  const surface = { style: {}, getContext: () => ({ isContextLost: () => false }) } as unknown as HTMLCanvasElement
  const gpu = projection(surface)!
  const actor = pipActor(look)
  gpu.model(actor.model)
  const pose = (ms: number) => gpu.pose(50, 50, 35, ms / 200, actor.frame(frame('happy', ms)))
  pose(0)
  const scene: Scene = render.mock.calls[0]![0]
  const lead = scene.children[0] as Mesh
  const position = lead.geometry.getAttribute('position')
  const original = position.array.slice()
  pose(15)
  expect(render).toHaveBeenCalledOnce()
  pose(100)
  expect(render).toHaveBeenCalledTimes(2)
  expect(lead.geometry.getAttribute('position')).toBe(position)
  expect(position.array.some((value, i) => value !== original[i])).toBe(true)
  pose(0)
  expect(position.array.every((value, i) => value === original[i])).toBe(true)
  gpu.dispose()
})
