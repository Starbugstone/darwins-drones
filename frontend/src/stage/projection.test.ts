import { beforeEach, expect, it, vi } from 'vitest'
import { mesh } from './mesh'
import { projection } from './projection'

// Keep Three's scene, geometry and cameras. Count submissions without a GPU.
const render = vi.fn()
const buffer = vi.fn()
vi.mock('three', async importOriginal => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: class {
    render = render
    setDrawingBufferSize = buffer
    clear = vi.fn()
    dispose = vi.fn()
    forceContextLoss = vi.fn()
  },
}))

beforeEach(() => {
  buffer.mockClear()
  render.mockClear()
})

function surface() {
  return { style: {}, getContext: () => ({ isContextLost: () => false }) } as unknown as HTMLCanvasElement
}

it('draws every wall tile without resetting the same viewport between tiles', () => {
  const gpu = projection(surface())!
  gpu.resize(968, 557, 1)
  for (let tile = 0; tile < 4; tile++) gpu.cavern(mesh())
  expect(render).toHaveBeenCalledTimes(4)
  expect(buffer.mock.calls).toEqual([[968, 557, 1]])

  gpu.resize(968, 557, 2)
  gpu.cavern(mesh())
  gpu.resize(336, 270, 2)
  gpu.cavern(mesh())
  gpu.pose(80, 120, 25, 0)
  gpu.cavern(mesh())
  expect(buffer.mock.calls.slice(1)).toEqual([
    [968, 557, 2], [336, 270, 2], [100, 100, 1], [336, 270, 2],
  ])
  gpu.dispose()
})

it('moves the retained portrait and restores it after the shared surface changes', () => {
  const canvas = surface()
  const gpu = projection(canvas)!
  gpu.resize(968, 557, 1)
  gpu.model(mesh())
  gpu.pose(120, 240, 58, 0)
  const initial = canvas.style.transform
  gpu.pose(180, 220, 58, .25)
  expect(canvas.style.transform).not.toBe(initial)
  expect(render).toHaveBeenCalledTimes(1)
  expect(buffer.mock.calls).toEqual([[116, 116, 1]])

  expect(gpu.cavern(mesh())).toBe(canvas)
  expect(buffer).toHaveBeenLastCalledWith(968, 557, 1)
  gpu.pose(180, 220, 58, .25)
  expect(render).toHaveBeenCalledTimes(3)
  expect(buffer).toHaveBeenLastCalledWith(116, 116, 1)

  gpu.clear()
  gpu.pose(180, 220, 58, .25)
  gpu.model(mesh())
  gpu.pose(180, 220, 58, .25)
  expect(render).toHaveBeenCalledTimes(5)

  gpu.resize(968, 557, 2)
  gpu.pose(180, 220, 58, .25)
  expect(buffer).toHaveBeenLastCalledWith(232, 232, 1)
  gpu.pose(180, 220, 120, .25)
  expect(buffer).toHaveBeenLastCalledWith(480, 480, 1)
  gpu.pose(484, 273, 384, .075)
  expect(buffer).toHaveBeenLastCalledWith(768, 768, 1)
  gpu.dispose()
})
