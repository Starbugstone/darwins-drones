import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, ShaderMaterial } from 'three'
import type { PipPose } from './pipMotion'
import type { pipSheet } from './pipSheet'

// One indexed quad per joint. Geometry, paint and UVs are static until a
// cosmetic changes. A new performance frame needs only two rows per joint.
export function projectPip({ image, parts, width, height }: ReturnType<typeof pipSheet>) {
  const geometry = new BufferGeometry()
  const vertices: number[] = [], uv: number[] = [], indices: number[] = []
  for (const { x, y, u, v, width: w, height: h } of parts) {
    const n = vertices.length / 3
    vertices.push(x, y, 0, x + w, y, 0, x + w, y + h, 0, x, y + h, 0)
    uv.push(u / width, v / height, (u + w) / width, v / height,
      (u + w) / width, (v + h) / height, u / width, (v + h) / height)
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)

  // The sheet already contains the artist's sRGB values. Filter and blend
  // premultiplied colours just as the Canvas portrait does at soft edges.
  const sheet = new CanvasTexture(image)
  sheet.flipY = false
  sheet.premultiplyAlpha = true
  const rows = new Float32Array(parts.length * 6)
  const material = new ShaderMaterial({
    transparent: true, premultipliedAlpha: true, side: DoubleSide, forceSinglePass: true,
    depthTest: false, depthWrite: false,
    uniforms: { sheet: { value: sheet }, rows: { value: rows } },
    vertexShader: `
      uniform vec3 rows[${parts.length * 2}];
      varying vec2 texcoord;
      void main() {
        int i = (gl_VertexID / 4) * 2;
        vec3 p = vec3(position.xy, 1.0);
        vec2 point = vec2(dot(rows[i], p), dot(rows[i + 1], p));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 0.0, 1.0);
        texcoord = uv;
      }`,
    fragmentShader: `
      uniform sampler2D sheet;
      varying vec2 texcoord;
      void main() {
        gl_FragColor = texture2D(sheet, texcoord);
      }`,
  })
  return {
    geometry, material,
    pose(frame: PipPose) {
      for (let i = 0; i < parts.length; i++) {
        const transform = frame[parts[i]!.joint]
        const j = i * 6
        if (!transform) {
          rows.fill(0, j, j + 6)
          continue
        }
        rows[j] = transform[0]
        rows[j + 1] = transform[2]
        rows[j + 2] = transform[4]
        rows[j + 3] = transform[1]
        rows[j + 4] = transform[3]
        rows[j + 5] = transform[5]
      }
    },
    dispose() {
      sheet.dispose()
      material.dispose()
    },
  }
}
