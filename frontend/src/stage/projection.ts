import {
  BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Mesh, MeshBasicMaterial,
  OrthographicCamera, Scene, SRGBColorSpace, WebGLRenderer,
} from 'three'
import type { MeshData } from './mesh'
import type { PipMesh } from './pip'
import { moveVertices, type PipPose } from './pipMotion'

function geometry(data: MeshData, dynamic = false) {
  const shape = new BufferGeometry()
  const rgb = new Color()
  const colors = new Float32Array(data.colors.length)
  for (let i = 0; i < colors.length; i += 3) {
    rgb.setRGB(data.colors[i]! / 255, data.colors[i + 1]! / 255, data.colors[i + 2]! / 255, SRGBColorSpace)
    rgb.toArray(colors, i)
  }
  const positions = new Float32BufferAttribute(data.positions, 3)
  if (dynamic) positions.setUsage(DynamicDrawUsage)
  shape.setAttribute('position', positions)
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
  const pip = new Mesh(new BufferGeometry(), material)
  pip.position.y = 100
  pip.scale.y = -1
  scene.add(pip)

  // The top layer displays Pip's 100 × 100 portrait. Walls use the same
  // drawing buffer temporarily, copied at full resolution before the next pose.
  canvas.style.width = canvas.style.height = '100px'
  let disposed = false
  let ratio = 1
  let portraitPixels = 0
  let rig: PipMesh | undefined, previous: PipPose | undefined
  let buffer: { width: number, height: number, scale: number } | undefined

  // Three resets both canvas dimensions even for an unchanged size. Each
  // wall tile needs a fresh render, but they share one viewport and DPR.
  function sizeBuffer(width: number, height: number, scale: number) {
    if (buffer?.width === width && buffer.height === height && buffer.scale === scale) return
    renderer.setDrawingBufferSize(width, height, scale)
    buffer = { width, height, scale }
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
      scene.remove(wall)
      wall.geometry.dispose()
      return canvas
    },
    model(data: MeshData | PipMesh) {
      pip.geometry.dispose()
      rig = 'parts' in data && data.parts.length ? data : undefined
      pip.geometry = geometry(data, !!rig)
      previous = undefined
      portraitPixels = 0
    },
    pose(x: number, y: number, size: number, angle: number, frame?: PipPose) {
      if (rig && frame && previous !== frame) {
        const positions = pip.geometry.getAttribute('position')
        moveVertices(rig, frame, positions.array)
        positions.needsUpdate = true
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
        portraitPixels = edge
      }
      canvas.style.transform = `translate(${x}px, ${y}px) rotate(${-angle}rad) scale(${size / 100}) translate(-50%, -50%)`
    },
    clear() {
      portraitPixels = 0
      renderer.clear()
    },
    dispose() {
      if (disposed) return
      disposed = true
      try {
        pip.geometry.dispose()
        material.dispose()
      } finally {
        release(gl, renderer)
      }
    },
  }
}
