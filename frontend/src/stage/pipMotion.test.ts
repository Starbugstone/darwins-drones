import { afterEach, expect, it, vi } from 'vitest'
import type { Mesh, Scene, ShaderMaterial } from 'three'
import * as mesh from './mesh'
import { makePip } from './pip'
import { posePip } from './pipMotion'
import { drawPortrait, pipActor } from './pipPortrait'
import { projection } from './projection'
import { pipSheet } from './pipSheet'
import { chassis } from '../bot-ui/chassis'
import { starters } from '../workshop/entitlements'
import type { PipMood, PipPerformance } from './reaction'

const moods: PipMood[] = ['focus', 'happy', 'surprised', 'sad', 'tired', 'proud']
const look = { name: 'Pip', palette: 'mint', accessory: 'bow', expression: 'wink' }
function frame(mood: PipMood, ageMs: number): PipPerformance {
  return { mood, timeMs: 2000 + ageMs, ageMs, animated: true, ended: false, intensity: 1 }
}

it('gives each new accessory its own relief without changing the face', () => {
  const outfits = ['none', 'scarf', 'goggles', 'laurel'].map(accessory => makePip({ ...look, accessory }, true, true))
  const eyes = outfits.map(model => {
    const eye = model.parts.find(part => part.joint === 'eyeL')!
    return model.positions.slice(eye.start, eye.end).filter((_, i) => i % 3 !== 2)
  })
  expect(new Set(outfits.map(model => model.positions.length)).size).toBe(outfits.length)
  for (const eye of eyes) expect(eye).toEqual(eyes[0])
})

it.each(chassis)('keeps animated %s ears, paws, scarf and accessories inside the measured disc at every roll', body => {
  for (const accessory of [...starters.accessory, 'scarf', 'goggles', 'laurel']) {
    for (const [i, expression] of starters.expression.entries()) {
      const model = makePip({ ...look, chassis: body, accessory, expression,
        scarf: starters.scarf[i], badge: starters.badge[i] }, true, true)
      const xyz = model.positions
      let smallest = Infinity, largest = 0
      for (const mood of moods) {
        for (const t of [0, 38, 95, 162, 234, 339, 470, 656, 1210]) {
          const pose = posePip(model, expression, { ...frame(mood, t), timeMs: t })
          let radius2 = 0
          // The disc is convex and roll preserves distance from its centre.
          // This bounds every drawn triangle for every possible angle.
          for (const { joint, start, end } of model.parts) {
            const transform = pose[joint]
            if (!transform) continue
            const [a, b, c, d, tx, ty] = transform
            for (let i = start; i < end; i += 3) {
              const x = xyz[i]!, y = xyz[i + 1]!
              radius2 = Math.max(radius2, (a * x + c * y + tx - 50) ** 2 + (b * x + d * y + ty - 50) ** 2)
            }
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

it('draws the selected body, pin and scarf independently, with the same grinning expression', () => {
  const poses = new Set<string>()
  for (const body of chassis) {
    const dressed = { ...look, chassis: body, expression: 'grin' }
    const actor = pipActor(dressed), pose = actor.frame(frame('focus', 0))
    expect(actor.model.chassis).toBe(body)
    expect(pose.lidL).toBeDefined()
    expect(pose.lidR).toBeDefined()
    expect(pose.laugh).toBeDefined()
    expect(pose.smile).toBeUndefined()
    expect(pipActor({ ...dressed, badge: 'gem' })).not.toBe(actor)
    expect(pipActor({ ...dressed, badge: 'gem', scarf: 'honey' }).model.colors).not.toEqual(actor.model.colors)
    poses.add(JSON.stringify(pose))
  }
  expect(poses.size).toBe(chassis.length)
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

it.each(['proud', 'sad', 'tired'] as const)('articulates the %s ending then settles to the seek pose', mood => {
  const actor = pipActor()
  const still = { ...frame(mood, 0), timeMs: 12000, ended: true }
  const first = actor.frame({ ...still, endingBeat: true })
  const second = actor.frame({ ...still, endingBeat: true, ageMs: 100 })
  expect(second).not.toEqual(first)
  expect(mood === 'proud' ? second.laugh : second.frown).not.toEqual(mood === 'proud' ? first.laugh : first.frown)
  const resting = actor.frame(still)
  expect(actor.frame({ ...still, animated: false, endingBeat: true, ageMs: 100 })).toBe(resting)
  expect(actor.frame({ ...still, endingBeat: true, ageMs: 600 })).toEqual(resting)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each(['bow', 'scarf', 'goggles', 'laurel'])('shares one set of %s parts between the fallback and portrait through seeks', accessory => {
  const worn = { ...look, accessory }
  const ctx = { clearRect() {}, setTransform() {}, save() {}, restore() {}, transform: vi.fn(), drawImage: vi.fn() }
  const canvas = { width: 192, height: 192, getContext: () => ctx } as unknown as HTMLCanvasElement
  vi.stubGlobal('document', { createElement: () => canvas })
  const bake = vi.spyOn(mesh, 'rasterize').mockReturnValue(canvas)
  const actor = pipActor(worn)
  const p = frame('surprised', 60)
  const pose = actor.frame(p)
  actor.image(pose)
  expect(bake).toHaveBeenCalledOnce()
  expect(ctx.transform.mock.calls).toEqual(actor.model.parts.flatMap(({ joint }) => pose[joint] ? [pose[joint]] : []))
  ctx.drawImage.mockClear()
  drawPortrait(canvas, worn, p)
  expect(ctx.drawImage).toHaveBeenCalledOnce()
  for (const mood of moods) drawPortrait(canvas, worn, frame(mood, 0))
  expect(bake).toHaveBeenCalledOnce()
  expect(pipActor({ ...worn, name: 'Nova' })).toBe(actor)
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

it.each(['crown', 'scarf', 'goggles', 'laurel'])('projects one %s sheet, then changes only the WebGL joint transforms in close-up', accessory => {
  render.mockClear()
  const surface = { style: {}, getContext: () => ({ isContextLost: () => false }) } as unknown as HTMLCanvasElement
  const copy = vi.fn()
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage: copy }) }) })
  const gpu = projection(surface)!
  const actor = pipActor({ ...look, accessory })
  gpu.model(actor.model)
  const tiles = pipSheet(actor.model)
  expect(copy).toHaveBeenCalledOnce()
  expect(tiles.width * tiles.scale).toBe(512)
  expect(tiles.height * tiles.scale).toBeLessThan(640)
  expect(tiles.parts.length).toBeLessThanOrEqual(30)
  render.mockClear()
  const pose = (ms: number, mood: PipMood = 'happy') => gpu.pose(50, 50, 145, ms / 200, actor.frame(frame(mood, ms)))
  pose(0)
  const scene: Scene = render.mock.calls[0]![0]
  const lead = scene.children[0] as Mesh
  const material = lead.material as ShaderMaterial
  const sheet = material.uniforms.sheet!.value
  const rows = material.uniforms.rows!.value as Float32Array
  const position = lead.geometry.getAttribute('position')
  const original = rows.slice()
  expect(sheet.image).toBe(tiles.image)
  expect(position.count).toBe(tiles.parts.length * 4)
  pose(15)
  expect(render).toHaveBeenCalledOnce()
  expect(surface.style.transform).toContain('rotate(-0.075rad)')
  pose(15, 'surprised')
  expect(render).toHaveBeenCalledTimes(2)
  expect(rows).not.toEqual(original)
  const gasp = tiles.parts.findIndex(t => t.joint === 'gasp')
  const [a, b, c, d, x, y] = actor.frame(frame('surprised', 15)).gasp!
  expect(rows.slice(gasp * 6, gasp * 6 + 6)).toEqual(new Float32Array([a, c, x, b, d, y]))
  pose(0)
  expect(rows).toEqual(original)
  expect(lead.geometry.getAttribute('position')).toBe(position)
  expect(position).toHaveProperty('version', 0)
  expect(sheet.version).toBe(1)
  expect(copy).toHaveBeenCalledOnce()
  const dispose = vi.spyOn(sheet, 'dispose')
  gpu.model(mesh.mesh())
  expect(dispose).toHaveBeenCalledOnce()
  gpu.dispose()
})
