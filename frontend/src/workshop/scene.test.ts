import { Group, Matrix4, Mesh, Raycaster, Vector3, Vector4, type Camera, type Object3D, type PerspectiveCamera, type Scene } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { bent, type Flex } from './finishes'
import { headwear } from './outfits'
import { performer, reactions, type ActName, type Pose, type Reaction } from './performance'
import { createScene } from './scene'
import { sculptors as models } from './bodies'
import { views } from './turntable'

const drawn = vi.hoisted(() => ({ count: 0 }) as { scene: Scene; camera: Camera; count: number })
const prepared = vi.hoisted(() => new Set<unknown>())
vi.mock('three', async original => {
  const three = await original<typeof import('three')>()
  return {
    ...three,
    WebGLRenderer: class {
      shadowMap = {}
      debug = {}
      info = { programs: [] }
      setClearColor() {}
      setRenderTarget() {}
      compile(item: Mesh) { prepared.add(item.material) }
      setPixelRatio() {}
      setSize() {}
      // The real one brings both up to date as well.
      render(scene: Scene, camera: Camera) {
        drawn.count++
        scene.updateMatrixWorld()
        camera.updateMatrixWorld()
        Object.assign(drawn, { scene, camera })
      }
    },
    PMREMGenerator: class {
      fromScene() { return { texture: new three.Texture(), dispose() {} } }
      dispose() {}
    },
  }
})

const wearing = { palette: 'sunrise', accessory: 'none' }
const gl = { isContextLost: () => false, fenceSync: () => ({}), flush() {}, clientWaitSync: () => 1, deleteSync() {} }
vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => setTimeout(() => run(performance.now())))
async function open(size = 540, badge = false) {
  const canvas = { getContext: () => gl } as unknown as HTMLCanvasElement
  const scene = (await createScene(canvas, { look: wearing, wanted: () => true }))!
  scene.resize(size, size, 1, badge)
  return scene
}
const now = (yaw: number, animated = true) => ({ resting: 'smile', accessory: 'none', yaw, spin: 0, animated })
const resting = performer({ say: () => 0 }).advance(0, now(0, false))
// The stand is the lowest thing on the stage.
const groups = () => drawn.scene.children.filter(item => item instanceof Group).sort((a, b) => a.position.y - b.position.y)
function meshes(root: Object3D) {
  const found: Mesh[] = []
  root.traverse(part => { if (part instanceof Mesh) found.push(part) })
  return found
}

it('draws a held reply once and redraws any change to the view, look, face or moving parts', async () => {
  const scene = await open()
  const player = performer({ say: () => 0 })
  player.react('shine', false)
  const start = drawn.count
  function draw(pose: Pose, yaw = 0, elapsed = 0) {
    scene.advance(elapsed, pose)
    scene.pose(pose, yaw, 0)
    scene.render()
  }
  for (let i = 0; i < 20; i++) draw(player.advance(16, now(0, false)))
  expect(drawn.count - start).toBe(1)
  draw(player.advance(1200, now(0, false)))
  draw(resting, 45)
  scene.dress({ ...wearing, chassis: 'racer', badge: 'gem' }, false)
  draw(resting, 45)
  scene.resize(240, 240, 1, false)
  draw(resting, 45)
  draw(resting, 45, 16)
  expect(drawn.count - start).toBe(6)
})

it('prepares the current robot and accessories when switching to simpler shaders', async () => {
  const scene = await open()
  scene.dress({ ...wearing, chassis: 'acrobat', accessory: 'goggles' }, false)
  scene.render()
  prepared.clear()
  await scene.lighten()
  for (const mesh of meshes(drawn.scene)) expect(prepared.has(mesh.material)).toBe(true)
})

it('lets the page answer between any two parts of her while it builds them', async () => {
  const sculptors = models.pip
  const order: string[] = [], real = [...sculptors], frame = requestAnimationFrame
  // Each part takes longer than a step may.
  let clock = 0
  const time = vi.spyOn(performance, 'now').mockImplementation(() => clock)
  real.forEach((sculpt, i) => {
    sculptors[i] = () => {
      order.push('part')
      clock += 9
      return sculpt()
    }
  })
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    if (order.at(-1) === 'part') order.push('pause')
    return frame(run)
  })
  try {
    await open()
  } finally {
    sculptors.splice(0, Infinity, ...real)
    vi.stubGlobal('requestAnimationFrame', frame)
    time.mockRestore()
  }
  expect(real.length).toBeGreaterThan(5)
  expect(order).toEqual(real.flatMap(() => ['part', 'pause']))
})

it.each([[0, 540], [45, 540], [200, 540], [0, 120]])('shows her whole stand at %s degrees on a stage of %s pixels', async (yaw, size) => {
  const scene = await open(size)
  scene.pose(resting, yaw, 0)
  scene.render()

  // From -1 to 1, bottom to top and left to right.
  const spots = meshes(groups()[0]).flatMap(part => {
    const { position } = part.geometry.attributes
    return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld).project(drawn.camera))
  })
  expect(spots.length).toBeGreaterThan(1000)
  expect(Math.min(...spots.map(({ y }) => y))).toBeGreaterThan(-.98)
  expect(Math.max(...spots.map(({ x }) => Math.abs(x)))).toBeGreaterThan(.7)
})

/** Some points of each part she is made of, and the bend it is drawn with. */
function samples(root: Object3D, every: number) {
  return meshes(root).filter(part => part.geometry.attributes.gleam || part.geometry.attributes.tone).map(part => {
    const { position, along } = part.geometry.attributes
    const shader = { uniforms: {} as { flex?: Flex }, vertexShader: '', fragmentShader: '' }
    const material = part.material as unknown as { onBeforeCompile(shader: unknown): void }
    material.onBeforeCompile(shader)
    const spots = Array.from({ length: Math.ceil(position.count / every) }, (_, i) => i * every)
      .map(i => new Vector4(position.getX(i), position.getY(i), position.getZ(i), along?.getX(i) ?? 0))
    return { part, flex: shader.uniforms.flex?.value ?? new Vector4(), spots }
  })
}

/** How far her ears and scarf reach, where 1 is the top edge of the picture. */
function reach(edge = ({ y }: Vector3) => y, whole = false) {
  const spot = new Vector3()
  const ears = samples(groups()[1], whole ? 29 : 7).filter(({ part }) =>
    whole || part.geometry.attributes.along || part.parent?.name.startsWith('ear') || part.parent?.name === 'hat')
  return () => {
    let top = -1
    for (const { part, flex, spots } of ears) {
      part.updateWorldMatrix(true, false)
      for (const at of spots) top = Math.max(top, edge(bent(at, flex, spot).applyMatrix4(part.matrixWorld).project(drawn.camera)))
    }
    return top
  }
}

it('reties the scarf outside Miso’s bumper when switching from Pip', async () => {
  const scene = await open()
  for (const accessory of ['none', 'scarf']) {
    scene.dress({ ...wearing, accessory }, false)
    scene.dress({ ...wearing, accessory, chassis: 'scout' }, false)
    scene.pose(resting, 0, 0)
    scene.render()
    const depth = (joint: string) => {
      let back = Infinity
      for (const mesh of meshes(drawn.scene).filter(item => item.parent?.name === joint)) {
        const { position } = mesh.geometry.attributes
        const point = new Vector3()
        for (let i = 0; i < position.count; i++) {
          back = Math.min(back, point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).z)
        }
      }
      return back
    }
    expect(depth('body') - depth('wrap')).toBeGreaterThan(.3)
  }
})

it.each(['racer', 'acrobat'] as const)('keeps both eyes and the mouth clear of the %s wings during a peek', async chassis => {
  const scene = await open()
  scene.dress({ ...wearing, chassis }, false)
  scene.pose(resting, 0, 0)
  scene.render()
  const sides = meshes(drawn.scene).filter(mesh => /^(wing|paw|ring)[LR]$/.test(mesh.parent!.name))
  expect(sides.length).toBeGreaterThan(0)
  for (const yaw of [120, 179, 180, 181, 240]) {
    const player = performer({ say: () => 0 }, () => .1, () => chassis)
    const view = now(yaw)
    player.advance(2600, view)
    expect(player.doing).toBe('peek')
    for (let t = 50; t <= 1900; t += 50) {
      const pose = player.advance(50, view)
      scene.advance(50, pose)
      if (t < 500 || t % 200) continue
      scene.pose(pose, yaw, 0)
      scene.render()
      const from = drawn.camera.position
      for (const joint of ['eyeL', 'eyeR', 'hum']) {
        const to = drawn.scene.getObjectByName(joint)!.getWorldPosition(new Vector3()).sub(from)
        const ray = new Raycaster(from, to.clone().normalize(), 0, to.length())
        expect(ray.intersectObjects(sides, false).length, joint + ' at ' + yaw + '°, ' + t + ' ms').toBe(0)
      }
    }
  }
})

describe('her ears stay in the picture', () => {
  it.each(['scout', 'racer', 'acrobat'] as const)('frames the entire %s body with hats and in motion', async chassis => {
    const scene = await open()
    for (const accessory of ['none', 'crown', 'beret', 'bow', 'sprout', 'daisy', 'goggles', 'laurel', 'scarf']) {
      scene.dress({ ...wearing, chassis, accessory }, false)
      scene.pose(resting, 0, 0)
      scene.render()
      const extent = reach(({ x, y }) => Math.max(Math.abs(x), Math.abs(y)), true)
      for (const [yaw, pitch] of Object.values(views)) {
        scene.pose(resting, yaw, pitch)
        expect(extent(), `${accessory} at ${yaw}°, ${pitch}°`).toBeLessThan(.99)
      }
    }
    scene.dress({ ...wearing, chassis, scarf: 'honey', badge: 'gem', accessory: 'daisy' }, false)
    const edge = reach(({ x, y }) => Math.max(Math.abs(x), Math.abs(y)), true)
    for (const name of reactions) {
      const player = performer({ say: () => 0 }, () => .2, () => chassis)
      player.react(name, true)
      while (player.doing) {
        const pose = player.advance(80, now(0))
        scene.advance(80, pose)
        for (const yaw of [0, 25, 125, 180, 203]) {
          scene.pose(pose, yaw, 0)
          expect(edge(), name + ' at ' + yaw).toBeLessThan(1)
        }
      }
    }
  }, 15_000)

  // The named views, and the diagonals that leave the least room above her.
  const angles: [number, number][] = [...Object.values(views).map(([yaw, pitch]): [number, number] => [yaw, pitch]),
    [90, -15], [135, -20], [225, -45], [270, 20], [315, 45], [90, 45]]

  it.each(reactions)('through all of %s', async name => {
    const scene = await open()
    scene.pose(resting, 0, 0)
    scene.render()
    const top = reach()
    for (const [yaw, pitch] of angles) for (const side of [.2, .8]) {
      const pip = performer({ say: () => 0 }, () => side)
      pip.advance(700, now(yaw))
      pip.react(name, true)
      for (let t = 0; pip.doing === name; t += 40) {
        scene.pose(pip.advance(40, now(yaw)), yaw, pitch)
        expect(top(), `${yaw}°, ${pitch}°, ${t} ms`).toBeLessThan(.985)
      }
    }
  })

  it.each(Object.entries(views))('in the badge beside the phone form, seen from %s', async (_, [yaw, pitch]) => {
    const scene = await open(80, true)
    scene.pose(resting, yaw, pitch)
    scene.render()
    expect(reach(({ x, y }) => Math.max(Math.abs(x), y))()).toBeLessThan(.985)
  })

  it.each(['pip', 'scout', 'racer', 'acrobat'] as const)('shows all of %s in the badge beside the phone form', async chassis => {
    const scene = await open(80, true)
    scene.dress({ ...wearing, chassis, accessory: 'sprout', badge: 'bolt' }, false)
    scene.pose(resting, 0, 0)
    scene.render()
    const extent = reach(({ x, y }) => Math.max(Math.abs(x), Math.abs(y)), true)
    for (const [view, [yaw, pitch]] of Object.entries(views)) {
      scene.pose(resting, yaw, pitch)
      expect(extent(), view).toBeLessThan(.99)
    }
    expect(groups()[0].visible).toBe(false)
    scene.resize(320, 320, 1, false)
    scene.render()
    expect(groups()[0].visible).toBe(true)
  })

  it('without moving her while she stands, or taking the hop out of her', async () => {
    const scene = await open()
    scene.pose(resting, 0, 0)
    scene.render()
    const her = groups()[1], home = her.position.y
    for (const [yaw, pitch] of [views.front, views.back, views.top, views.under]) {
      scene.pose(resting, yaw, pitch)
      expect(her.position.y).toBe(home)
    }
    for (const [name, height] of [['wow', .4], ['cheer', .36], ['twirl', .42]] as const) {
      const pip = performer({ say: () => 0 }, () => .2)
      pip.react(name, true)
      let highest = 0
      while (pip.doing === name || !highest) {
        const pose = pip.advance(10, now(0))
        scene.pose(pose, 0, 0)
        highest = Math.max(highest, pose.lift + her.position.y - home)
      }
      expect(highest, name).toBeGreaterThan(.9 * height)
    }
  })
})

interface Shape { positions: ArrayLike<number>; indices: ArrayLike<number> }
/** Tells which spots are inside closed shapes. A line straight up from inside
 * leaves them once more often than it enters. */
function solid(shapes: Iterable<Shape>) {
  const step = .05, shift = .137
  const columns = new Map<number, [height: number, leaving: number][]>()
  const column = (i: number, k: number) => i * 1000 + k
  for (const { positions, indices } of shapes) {
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map(n => [0, 1, 2].map(axis => positions[indices[t + n] * 3 + axis]))
      const area = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])
      if (!area) continue
      const [[west, east], [north, south]] = [0, 2].map(axis => [Math.min(a[axis], b[axis], c[axis]), Math.max(a[axis], b[axis], c[axis])])
      for (let i = Math.ceil(west / step - shift); (i + shift) * step <= east; i++) {
        for (let k = Math.ceil(north / step - shift); (k + shift) * step <= south; k++) {
          const x = (i + shift) * step - a[0], z = (k + shift) * step - a[2]
          const v = (x * (c[2] - a[2]) - z * (c[0] - a[0])) / area, w = ((b[0] - a[0]) * z - (b[2] - a[2]) * x) / area
          if (v < 0 || w < 0 || v + w > 1) continue
          const key = column(i, k)
          if (!columns.has(key)) columns.set(key, [])
          columns.get(key)!.push([a[1] + v * (b[1] - a[1]) + w * (c[1] - a[1]), -Math.sign(area)])
        }
      }
    }
  }
  return ({ x, y, z }: Vector3) => {
    let inside = 0
    for (const [height, leaving] of columns.get(column(Math.round(x / step - shift), Math.round(z / step - shift))) ?? []) {
      if (height > y) inside += leaving
    }
    return inside > 0
  }
}

const acts: Record<ActName, true> = {
  listen: true, dash: true, flourish: true, snuggle: true, shine: true,
  wow: true, cheer: true, admire: true, bare: true, wish: true, twirl: true, boop: true, dizzy: true, glance: true,
  twitch: true, wonder: true, show: true, wiggle: true, wave: true, stretch: true, hiccup: true, peek: true,
}
const parts = ['head', 'body', 'tail', 'pawL', 'pawR', 'ringL', 'ringR', 'ringB']
const silent = { say: () => 0 }

/** Everything she does: each reaction to either side, each thing she does
 * when left alone, fast spins, and standing still. */
function* everyPose(): Generator<[doing: string, pose: Pose, ms: number]> {
  for (const name of reactions) for (const side of [.2, .8]) {
    const pip = performer(silent, () => side)
    pip.react(name, true)
    while (pip.doing) yield [name, pip.advance(70, now(0)), 70]
  }
  let seed = 1
  const left = new Set<string>(Object.keys(acts).filter(name => !(reactions as readonly string[]).includes(name)))
  // With her back turned she looks over the shoulder that is nearer.
  for (const yaw of [0, 0, 0, 160, 200]) {
    const pip = performer(silent, () => (seed = seed * 16807 % 2147483647) / 2147483647)
    for (let t = 0; t < 70000; t += 160) {
      const look = { x: Math.sin(t / 3700), y: Math.cos(t / 5100) }
      const pose = pip.advance(160, { ...now(yaw), accessory: 'crown', look })
      left.delete(pip.doing ?? '')
      if (pip.doing || t % 640 === 0) yield [pip.doing ?? 'breathing', pose, 160]
    }
  }
  expect([...left], 'never seen').toEqual([])
  for (const spin of [-800, 800]) {
    const pip = performer(silent, () => .5)
    for (let t = 0; t < 1500; t += 100) yield ['spinning', pip.advance(100, { ...now(0), spin }), 100]
  }
  // The scarf can stop at any point of its ripple.
  for (let i = 0; i < 12; i++) yield ['standing still', resting, 220]
}

/** Every act, cut short by every reaction. Her paws then cross from one to the other. */
function* everyChange(): Generator<[doing: string, pose: Pose, ms: number]> {
  for (const first of Object.keys(acts) as ActName[]) for (const next of reactions) for (const [side, other] of [[.2, .2], [.2, .8]]) {
    let turn = side
    const pip = performer(silent, () => turn)
    // Any act can be started by name, though the page only asks for reactions.
    pip.react(first as Reaction, true)
    for (let t = 0; t < 360; t += 40) pip.advance(40, now(0))
    turn = other
    if (!pip.react(next, true)) continue
    for (let t = 0; t < 250; t += 50) yield [`${first}, then ${next}`, pip.advance(50, now(0)), 50]
  }
}

/** Her parts in the scene, dressed and drawn at rest. */
async function dressed(accessory: string) {
  const scene = await open()
  scene.dress({ ...wearing, accessory }, false)
  scene.pose(resting, 0, 0)
  scene.render()
  const joint = (name: string) => drawn.scene.getObjectByName(name)!
  // The joints that hang from one are parts of their own.
  const own = (name: string, every: number) => samples(joint(name), every).filter(({ part }) => part.parent === joint(name))
  const shape = (name: string) => ({
    name, joint: joint(name),
    inside: solid(own(name, 1).map(({ part: { geometry } }) => ({ positions: geometry.attributes.position.array, indices: geometry.index!.array }))),
  })
  const cloth = ['wrap', 'flutter', 'curl'].flatMap(name => own(name, 7).map(sample => ({ name, ...sample })))
  return { scene, joint, own, shape, cloth }
}

describe('her scarf', () => {
  it.each(['none', 'scarf'])('lies round her neck and never passes through her (%s)', async accessory => {
    const { scene, joint, own, shape, cloth } = await dressed(accessory)
    const ears = ['earL', 'earR'].flatMap(name => own(name, 1))
    const solids = parts.map(shape)
    // The locked scarf takes the place of a hat.
    for (const hat of accessory === 'none' ? ['beret', 'bow', 'crown', 'sprout', 'daisy', 'goggles', 'laurel'] : []) {
      solids.push({ name: hat, joint: joint('hat'), inside: solid(headwear(hat).find(piece => piece.joint === 'hat')!.parts.values()) })
    }
    const through: Record<string, string> = {}
    const local = new Vector3(), spot = new Vector3(), into = new Matrix4(), toNeck = new Matrix4()
    let before = ''
    for (const [doing, pose, ms] of everyPose()) {
      // A scarf that has just arrived puffs up.
      if (accessory === 'scarf' && doing !== before && (doing === 'wow' || doing === 'wish')) {
        scene.dress(wearing, false)
        scene.dress({ ...wearing, accessory }, true)
      }
      before = doing
      scene.advance(ms, pose)
      scene.pose(pose, 0, 0)
      drawn.scene.updateMatrixWorld()
      toNeck.copy(joint('wrap').matrixWorld).invert()
      const reached = cloth.map(({ name, part, flex, spots }) => ({
        name,
        loose: spots.map(at => bent(at, flex, new Vector3()).applyMatrix4(part.matrixWorld)).filter(at => {
          // The collar rests on her shoulders and tucks in under her chin.
          const { x, y, z } = spot.copy(at).applyMatrix4(toNeck)
          return Math.hypot(x, z) > 1.3 || y > .5
        }),
      }))
      for (const { name, joint, inside } of solids) {
        into.copy(joint.matrixWorld).invert()
        for (const cloth of reached) {
          if (cloth.loose.some(at => inside(local.copy(at).applyMatrix4(into)))) through[`${cloth.name} in ${name}`] ??= doing
        }
      }
      // Her ears bend, so their shape is only worked out when the scarf flies that high.
      const high = Math.max(...reached.flatMap(({ loose }) => loose.map(({ y }) => y)))
      for (const { part, flex, spots } of ears) {
        const drawnAt = (at: Vector4) => bent(at, flex, spot).applyMatrix4(part.matrixWorld)
        if (spots.every((at, i) => i % 11 || drawnAt(at).y > high)) continue
        const inside = solid([{ positions: spots.flatMap(at => drawnAt(at).toArray()), indices: part.geometry.index!.array }])
        for (const cloth of reached) if (cloth.loose.some(inside)) through[`${cloth.name} in ${part.parent!.name}`] ??= doing
      }
    }
    expect(through).toEqual({})
  }, 30_000)

  it.each(['none', 'scarf'])('trails from the back of her neck, in sight from the front and inside the picture (%s)', async accessory => {
    const { scene, joint, own, cloth } = await dressed(accessory)
    const toNeck = joint('wrap').matrixWorld.clone().invert()
    const spots = cloth.flatMap(({ part, flex, spots }) => spots.map(at => bent(at, flex, new Vector3()).applyMatrix4(part.matrixWorld)))
    const loose = spots.map(at => at.clone().applyMatrix4(toNeck)).filter(({ x, z }) => Math.hypot(x, z) > 1.35)
    expect(loose.length).toBeGreaterThan(100)
    expect(Math.max(...loose.map(({ z }) => z))).toBeLessThan(-.4)

    const across = (at: Vector3) => at.project(drawn.camera).x
    const cheek = Math.max(...own('head', 3).flatMap(({ part, spots }) => spots.map(({ x, y, z }) => across(new Vector3(x, y, z).applyMatrix4(part.matrixWorld)))))
    expect(Math.max(...spots.map(across))).toBeGreaterThan(cheek + .05)

    const side = reach(({ x }) => Math.abs(x))
    for (let yaw = 0; yaw < 360; yaw += 20) for (const pitch of [-45, 0, 45]) {
      scene.pose(resting, yaw, pitch)
      expect(side(), `${yaw}°, ${pitch}°`).toBeLessThan(.985)
    }
  }, 30_000)
})

describe('her paws and their hover rings', () => {
  const arms = ['pawL', 'ringL', 'pawR', 'ringR']
  const bending = ['earL', 'earR', 'flutter', 'curl']

  it.each([['in everything she does', everyPose], ['when one act cuts another short', everyChange]])('pass all the rest of her and stay in the picture %s', async (_, poses) => {
    const { scene, own, shape } = await dressed('none')
    const solids = [...parts, 'wrap', 'pin'].map(shape)
    // The paws are tried against her solid parts, and her bending parts against the paws.
    const moving = [...arms, ...bending].map(name => ({ name, samples: own(name, name.startsWith('ring') ? 9 : 19) }))
    const camera = drawn.camera as PerspectiveCamera, half = Math.tan(camera.fov * Math.PI / 360)
    const through: Record<string, string> = {}
    const local = new Vector3()
    const widths: Record<string, number> = {}
    for (const [doing, pose, ms] of poses()) {
      scene.advance(ms, pose)
      scene.pose(pose, 0, 0)
      drawn.scene.updateMatrixWorld()
      const into = solids.map(({ joint }) => joint.matrixWorld.clone().invert())
      for (const { name, samples } of moving) {
        const arm = arms.includes(name)
        const spots = samples.flatMap(({ part, flex, spots }) => spots.map(at => bent(at, flex, new Vector3()).applyMatrix4(part.matrixWorld)))
        for (const [i, other] of solids.entries()) {
          // A paw and its own ring belong together.
          if (arm ? /^(paw|ring)[LR]$/.test(other.name) && other.name.at(-1) === name.at(-1) : !arms.includes(other.name)) continue
          if (spots.some(at => other.inside(local.copy(at).applyMatrix4(into[i])))) through[`${name} in ${other.name}`] ??= doing
        }
        if (!arm) continue
        // The furthest a spot comes to the side as she is turned all the way round, where 1 is the edge.
        let widest = widths[doing] ?? 0
        for (const { x, z } of spots) widest = Math.max(widest, Math.hypot(x, z) / Math.sqrt(camera.position.z ** 2 - x * x - z * z) / half)
        widths[doing] = widest
      }
    }
    expect(through).toEqual({})
    expect(Object.keys(widths).filter(name => widths[name] >= 1)).toEqual([])
  }, 30_000)
})
