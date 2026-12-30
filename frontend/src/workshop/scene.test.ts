import { Group, Mesh, Vector3, Vector4, type Camera, type Scene } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { bent, type Flex } from './finishes'
import { performer, reactions } from './performance'
import { createScene } from './scene'
import { views } from './turntable'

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
      // The real one brings both up to date as well.
      render(scene: Scene, camera: Camera) {
        scene.updateMatrixWorld()
        camera.updateMatrixWorld()
        Object.assign(drawn, { scene, camera })
      }
    },
    PMREMGenerator: class {
      fromScene() { return { texture: new three.Texture() } }
      dispose() {}
    },
  }
})

const wearing = { palette: 'sunrise', accessory: 'none' }
function open(size = 540, badge = false) {
  const scene = createScene({ getContext: () => ({}) } as unknown as HTMLCanvasElement)!
  scene.dress(wearing, false)
  scene.resize(size, size, 1, badge)
  return scene
}
const now = (yaw: number, animated = true) => ({ resting: 'smile', accessory: 'none', yaw, spin: 0, animated })
const resting = performer({ say: () => 0 }).advance(0, now(0, false))
// The stand is the lowest thing on the stage.
const groups = () => drawn.scene.children.filter(item => item instanceof Group).sort((a, b) => a.position.y - b.position.y)
function meshes(root: Group) {
  const found: Mesh[] = []
  root.traverse(part => { if (part instanceof Mesh) found.push(part) })
  return found
}

it.each([[0, 540], [45, 540], [200, 540], [0, 120]])('shows her whole stand at %s degrees on a stage of %s pixels', (yaw, size) => {
  const scene = open(size)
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

/** How far her ears and scarf reach, where 1 is the top edge of the picture. */
function reach(edge = ({ y }: Vector3) => y) {
  const spot = new Vector3()
  const ears = meshes(groups()[1]).filter(part => part.geometry.attributes.along).map(part => {
    const { position, along } = part.geometry.attributes
    const shader = { uniforms: {} as { flex: Flex }, vertexShader: '', fragmentShader: '' }
    const material = part.material as unknown as { onBeforeCompile(shader: unknown): void }
    material.onBeforeCompile(shader)
    return { part, flex: shader.uniforms.flex.value, spots: Array.from({ length: Math.ceil(position.count / 7) }, (_, i) => new Vector4(position.getX(i * 7), position.getY(i * 7), position.getZ(i * 7), along.getX(i * 7))) }
  })
  return () => {
    let top = -1
    for (const { part, flex, spots } of ears) {
      part.updateWorldMatrix(true, false)
      for (const at of spots) top = Math.max(top, edge(bent(at, flex, spot).applyMatrix4(part.matrixWorld).project(drawn.camera)))
    }
    return top
  }
}

describe('her ears stay in the picture', () => {
  // The named views, and the diagonals that leave the least room above her.
  const angles: [number, number][] = [...Object.values(views).map(([yaw, pitch]): [number, number] => [yaw, pitch]),
    [90, -15], [135, -20], [225, -45], [270, 20], [315, 45], [90, 45]]

  it.each(reactions)('through all of %s', name => {
    const scene = open()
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

  it.each(Object.entries(views))('in the badge beside the phone form, seen from %s', (_, [yaw, pitch]) => {
    const scene = open(80, true)
    scene.pose(resting, yaw, pitch)
    scene.render()
    expect(reach(({ x, y }) => Math.max(Math.abs(x), y))()).toBeLessThan(.985)
  })

  it('without moving her while she stands, or taking the hop out of her', () => {
    const scene = open()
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
