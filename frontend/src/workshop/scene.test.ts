import { Group, Mesh, Vector3, type Camera, type Scene } from 'three'
import { expect, it, vi } from 'vitest'
import { performer } from './performance'
import { createScene } from './scene'

const drawn = vi.hoisted(() => ({}) as { scene: Scene; camera: Camera })
vi.mock('three', async original => {
  const three = await original<typeof import('three')>()
  return {
    ...three,
    WebGLRenderer: class {
      shadowMap = {}
      setClearColor() {}
      setPixelRatio() {}
      setSize() {}
      render(scene: Scene, camera: Camera) { Object.assign(drawn, { scene, camera }) }
    },
    PMREMGenerator: class {
      fromScene() { return { texture: new three.Texture() } }
      dispose() {}
    },
  }
})

it.each([0, 45, 200])('shows her whole stand at %s degrees', yaw => {
  const scene = createScene({ getContext: () => ({}) } as unknown as HTMLCanvasElement)!
  const pose = performer({ say: () => 0 }).advance(0, { resting: 'smile', accessory: 'none', yaw, spin: 0, animated: false })
  scene.resize(540, 540, 1)
  scene.pose(pose, yaw, 0)
  scene.render()
  drawn.scene.updateMatrixWorld()
  drawn.camera.updateMatrixWorld()

  // The stand is the lowest thing on the stage. From -1 to 1, bottom to top and left to right.
  const stand = drawn.scene.children.filter(item => item instanceof Group).sort((a, b) => a.position.y - b.position.y)[0]
  const spots: Vector3[] = []
  stand.traverse(part => {
    if (!(part instanceof Mesh)) return
    const { position } = part.geometry.attributes
    for (let i = 0; i < position.count; i++) spots.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld).project(drawn.camera))
  })
  expect(spots.length).toBeGreaterThan(1000)
  expect(Math.min(...spots.map(({ y }) => y))).toBeGreaterThan(-.98)
  expect(Math.max(...spots.map(({ x }) => Math.abs(x)))).toBeGreaterThan(.7)
})
