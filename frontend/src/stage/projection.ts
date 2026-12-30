import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, type ShaderMaterial,
  OrthographicCamera, Scene, SRGBColorSpace, WebGLRenderer,
} from 'three'
import type { MeshData } from './mesh'
import type { PipMesh } from './pip'
import type { PipPose } from './pipMotion'
import { pipSheet } from './pipSheet'
import { projectPip } from './pipProjection'

function geometry(data: MeshData) {
  const shape = new BufferGeometry()
  const rgb = new Color()
  const colors = new Float32Array(data.colors.length)
  for (let i = 0; i < colors.length; i += 3) {
    rgb.setRGB(data.colors[i]! / 255, data.colors[i + 1]! / 255, data.colors[i + 2]! / 255, SRGBColorSpace)
    rgb.toArray(colors, i)
  }
  shape.setAttribute('position', new Float32BufferAttribute(data.positions, 3))
  shape.setAttribute('color', new Float32BufferAttribute(colors, 3))
  shape.setIndex(data.indices)
  return shape
}

function release(gl: WebGL2RenderingContext, renderer?: WebGLRenderer) {
  try {
    renderer?.dispose()
  } finally {
    if (!gl.isContextLost()) {
      // Three can throw before its constructor returns a renderer.
      if (renderer) renderer.forceContextLoss()
      else gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
}

export function projection(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!gl) return
  let renderer: WebGLRenderer | undefined
  try {
    renderer = new WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
    return setup(canvas, gl, renderer)
  } catch (error) {
    try {
      release(gl, renderer)
    } catch {
      // Keep the original setup failure for the stage's 2D fallback.
    }
    throw error
  }
}

function setup(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, renderer: WebGLRenderer) {
  const camera = new OrthographicCamera(0, 1, 1, 0, .1, 2000)
  const portrait = new OrthographicCamera(0, 100, 100, 0, .1, 2000)
  camera.position.z = portrait.position.z = 1000
  const scene = new Scene()
  const material = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })
  const pip = new Mesh<BufferGeometry, MeshBasicMaterial | ShaderMaterial>(new BufferGeometry(), material)
  pip.position.y = 100
  pip.scale.y = -1
  scene.add(pip)

  // The top layer displays Pip's 100 × 100 portrait. Walls use the same
  // drawing buffer temporarily, copied at full resolution before the next pose.
  canvas.style.width = canvas.style.height = '100px'
  let disposed = false
  let ratio = 1
  let portraitPixels = 0, cleared = false
  let rig: ReturnType<typeof projectPip> | undefined, previous: PipPose | undefined
  let buffer: { width: number, height: number, scale: number } | undefined

  // Three resets both canvas dimensions even for an unchanged size. Each
  // wall tile needs a fresh render, but they share one viewport and DPR.
  function sizeBuffer(width: number, height: number, scale: number) {
    if (buffer?.width === width && buffer.height === height && buffer.scale === scale) return
    renderer.setDrawingBufferSize(width, height, scale)
    buffer = { width, height, scale }
  }

  // Project every shaded part together on a look change. Copy once for the
  // portrait and for small on-course views, without reading any live frame.
  function bake(data: MeshData, width: number, height: number, scale: number) {
    const view = new OrthographicCamera(0, width, height, 0, .1, 2000)
    view.position.z = 1000
    const parts = new Mesh(geometry(data), material)
    parts.position.y = height
    parts.scale.y = -1
    pip.visible = false
    scene.add(parts)
    sizeBuffer(width, height, scale)
    renderer.render(scene, view)
    cleared = false
    scene.remove(parts)
    parts.geometry.dispose()
    const result = document.createElement('canvas')
    result.width = canvas.width
    result.height = canvas.height
    result.getContext('2d')!.drawImage(canvas, 0, 0)
    return result
  }

  return {
    resize(width: number, height: number, scale: number) {
      ratio = scale
      camera.right = width
      camera.top = height
      camera.updateProjectionMatrix()
    },
    // The background is static for a course. Composite it once at layout time.
    cavern(data: MeshData) {
      const wall = new Mesh(geometry(data), material)
      wall.position.y = camera.top
      wall.scale.set(1, -1, .25)
      pip.visible = false
      scene.add(wall)
      portraitPixels = 0
      sizeBuffer(camera.right, camera.top, ratio)
      renderer.render(scene, camera)
      cleared = false
      scene.remove(wall)
      wall.geometry.dispose()
      return canvas
    },
    model(data: MeshData | PipMesh) {
      pip.geometry.dispose()
      rig?.dispose()
      rig = 'parts' in data && data.parts.length ? projectPip(pipSheet(data, bake)) : undefined
      pip.geometry = rig?.geometry ?? geometry(data)
      pip.material = rig?.material ?? material
      previous = undefined
      portraitPixels = 0
    },
    pose(x: number, y: number, size: number, angle: number, frame?: PipPose) {
      if (rig && frame && previous !== frame) {
        rig.pose(frame)
        previous = frame
        portraitPixels = 0
      }
      // Supersample small sprites for rotation, keeping large previews at
      // least at native resolution. Retain the buffer across pose changes.
      const pixels = size * ratio
      // Subtracting two panned coordinates can put an integral diameter a
      // fraction of a floating-point unit above the next buffer boundary.
      const edge = Math.ceil(Math.max(pixels, Math.min(2 * pixels, 512)) - 1e-6)
      if (portraitPixels !== edge) {
        pip.visible = true
        sizeBuffer(edge, edge, 1)
        renderer.render(scene, portrait)
        cleared = false
        portraitPixels = edge
      }
      canvas.style.transform = `translate(${x}px, ${y}px) rotate(${-angle}rad) scale(${size / 100}) translate(-50%, -50%)`
    },
    clear() {
      if (cleared) return
      portraitPixels = 0
      sizeBuffer(1, 1, 1)
      renderer.clear()
      cleared = true
    },
    dispose() {
      if (disposed) return
      disposed = true
      try {
        pip.geometry.dispose()
        rig?.dispose()
        material.dispose()
      } finally {
        release(gl, renderer)
      }
    },
  }
}
