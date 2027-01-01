import {
  AddEquation, Color, CustomBlending, MeshBasicMaterial, MeshPhysicalMaterial, OneFactor, ShaderMaterial, ZeroFactor,
  type Material, type Texture, type Vector3, type Vector4,
} from 'three'
import type { Finish } from './clay'

// The body from its lowest band to its highest, then honey, burnt-sugar and
// custard trim. Sunrise keeps the paints of the original sculpt.
type Coat = [number, number, number, number, number, number, number]
const coats: Record<string, Coat> = {
  sunrise: [0xfb5d0e, 0xff910b, 0xffb909, 0xffda41, 0xff9e14, 0xbe430e, 0xffe98f],
  lagoon: [0x1c55dc, 0x0a94fa, 0x24c4ff, 0x86f2ff, 0x18a6ff, 0x1b3fae, 0xd2ffff],
  orchid: [0x7d2ad0, 0xb84df0, 0xd97bfb, 0xf6bbff, 0xc25cf5, 0x5e1c9c, 0xffe4ff],
  mint: [0x00948f, 0x16cda2, 0x4df0b2, 0xb6ffc2, 0x2ddcaa, 0x046c78, 0xeaffc9],

  cherry: [0x950831, 0xe6142a, 0xff3834, 0xff7752, 0xf92a39, 0x790d38, 0xffc898],
  peach: [0xda5151, 0xff8463, 0xffb086, 0xffd69a, 0xff9473, 0xbf3d50, 0xffefd0],
  lemon: [0xed9503, 0xffce02, 0xffed13, 0xfffb77, 0xffdc05, 0xca7500, 0xffffb3],
  lime: [0x488005, 0x8ed401, 0xc3ed07, 0xe3ff5e, 0xa2e512, 0x22713f, 0xf9ffc4],

  petal: [0xd05d8f, 0xff9aba, 0xffc2d3, 0xffdfdf, 0xff96c2, 0xb94383, 0xfff0e2],
  candy: [0xb10964, 0xf40c85, 0xff42af, 0xff8dd0, 0xe92095, 0x870968, 0xffd2fa],
  iris: [0x30148b, 0x5429d7, 0x7854ff, 0xa08aff, 0x7f5cf9, 0x25096e, 0xffbcf8],
  cobalt: [0x142386, 0x1440df, 0x306dff, 0x71a1ff, 0x2b57ec, 0x0d1b73, 0x9feaff],

  pearl: [0x777eae, 0xc4d2ec, 0xf6faff, 0xfffef5, 0xc7d7f0, 0x635c96, 0xfff6d4],
  cocoa: [0x56212b, 0x8a4026, 0xb86536, 0xde9258, 0xaa5231, 0x411728, 0xffdb9b],
  pine: [0x034438, 0x007547, 0x05a862, 0x4bce71, 0x0c9954, 0x043e37, 0xc9ffa4],
  onyx: [0x101025, 0x232b3e, 0x374463, 0x657590, 0x424e6b, 0x0b102b, 0xc2e8ff],
}
const tints = coats.sunrise.length

/** Adds light to whatever is behind it and leaves the page showing through. */
export const lightOnly = {
  transparent: true, depthWrite: false, toneMapped: false,
  blending: CustomBlending, blendEquation: AddEquation,
  blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
} as const

const looks: Record<Exclude<Finish, 'aura'>, ConstructorParameters<typeof MeshPhysicalMaterial>[0]> = {
  coat: { roughness: .34, clearcoat: .5, clearcoatRoughness: .22 },
  satin: { roughness: .47, clearcoat: .12, clearcoatRoughness: .4 },
  gloss: { roughness: .22, clearcoat: .25, clearcoatRoughness: .15 },
  gold: { roughness: .25, metalness: .58, clearcoat: .3, clearcoatRoughness: .2 },
  glass: { roughness: .16, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: .55 },
}

export type Flex = { value: Vector4 }

const bend = `
  attribute float along;
  uniform vec4 flex; // bend sideways, bend forwards, ripple size, ripple phase
  void bendAlong(inout vec3 v) {
    float a = flex.x * along, b = flex.y * along;
    v.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * v.xy;
    v.yz = mat2(cos(b), sin(b), -sin(b), cos(b)) * v.yz;
  }`
/** The same bend and ripple for one point, whose `w` is how far along it is. */
export function bent({ x, y, z, w }: Vector4, flex: Vector4, into: Vector3) {
  const a = flex.x * w, b = flex.y * w, wave = flex.z * w
  const up = Math.sin(a) * x + Math.cos(a) * y
  return into.set(
    Math.cos(a) * x - Math.sin(a) * y,
    Math.cos(b) * up - Math.sin(b) * z + wave * Math.sin(flex.w - 4.4 * w),
    Math.sin(b) * up + Math.cos(b) * z + wave * .8 * Math.cos(flex.w * .83 - 3.4 * w),
  )
}
const ripple = `
  bendAlong(transformed);
  transformed.y += flex.z * along * sin(flex.w - 4.4 * along);
  transformed.z += flex.z * along * .8 * cos(flex.w * .83 - 3.4 * along);`

export function createFinishes() {
  // The second half of the coat washes over the first from the ground up.
  const coat = { value: Array.from({ length: tints * 2 }, () => new Color()) }
  const wash = { value: 100 }
  const made = new Map<string, Material>()
  const flexible = new Set<Material>()
  let environment: Texture | null = null
  let worn = ''

  function build(finish: Finish, flex?: Flex) {
    if (finish === 'aura') return new MeshBasicMaterial({ vertexColors: true, ...lightOnly })
    const coated = finish === 'coat'
    const material = new MeshPhysicalMaterial({ ...looks[finish], vertexColors: !coated, envMap: environment })
    material.customProgramCacheKey = () => 'pip ' + (coated ? 'coat' : 'paint') + (flex ? ' flex' : '')
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, coated ? { coat, wash } : {}, flex ? { flex } : {})
      const own = coated ? 'tone' : 'gleam'
      shader.vertexShader = `
        attribute float ${own};
        varying float v_${own};
        ${coated ? 'varying float vHeight;' : ''}
        ${flex ? bend : ''}\n` + shader.vertexShader
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>' + (flex ? '\nbendAlong(objectNormal);' : ''))
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          v_${own} = ${own};
          ${flex ? ripple : ''}
          ${coated ? 'vHeight = (modelMatrix * vec4(transformed, 1.0)).y;' : ''}`)
      if (!coated) {
        shader.fragmentShader = 'varying float v_gleam;\n' + shader.fragmentShader
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * v_gleam;')
        return
      }
      shader.fragmentShader = `
        varying float v_tone;
        varying float vHeight;
        uniform vec3 coat[${tints * 2}];
        uniform float wash;
        vec3 paintAt(int first) {
          if (v_tone > 3.5) return coat[first + 6];
          if (v_tone > 2.5) return coat[first + 5];
          if (v_tone > 1.5) return coat[first + 4];
          vec3 low = mix(coat[first], coat[first + 1], clamp(v_tone / .38, 0.0, 1.0));
          vec3 mid = mix(low, coat[first + 2], clamp((v_tone - .38) / .36, 0.0, 1.0));
          return mix(mid, coat[first + 3], clamp((v_tone - .74) / .26, 0.0, 1.0));
        }\n` + shader.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          float washed = smoothstep(-.32, .32, wash - vHeight);
          // A finished coat is independent of the last palette, even after rounding.
          vec3 tint = paintAt(${tints});
          if (washed < 1.0) tint = mix(paintAt(0), tint, washed);
          diffuseColor.rgb *= tint;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float crest = 1.0 - abs(2.0 * washed - 1.0);
          totalEmissiveRadiance += tint * .045 + mix(tint, vec3(1.0), .6) * crest * crest * 1.7;`)
    }
    if (flex) flexible.add(material)
    return material
  }

  return {
    wash,
    get(finish: Finish, flex?: Flex) {
      if (flex) return build(finish, flex)
      let material = made.get(finish)
      if (!material) made.set(finish, material = build(finish))
      return material
    },
    light(texture: Texture) { environment = texture },
    /** Returns false if this palette is already on. */
    paint(palette: string) {
      const next = Object.hasOwn(coats, palette) ? palette : 'sunrise'
      if (next === worn) return false
      for (let i = 0; i < tints; i++) {
        coat.value[i].copy(coat.value[tints + i])
        coat.value[tints + i].setHex(coats[next][i])
      }
      worn = next
      return true
    },
    trim: () => coat.value[tints + 3],
    dispose() { for (const material of [...made.values(), ...flexible]) material.dispose() },
  }
}

/** A soft shell of light, brightest where it is thickest to look through. */
export function createGlow(color: number, strength: number, pulse: { value: number }) {
  return new ShaderMaterial({
    ...lightOnly,
    uniforms: { tint: { value: new Color(color) }, strength: { value: strength }, pulse },
    vertexShader: `
      varying vec3 facing;
      varying vec3 toEye;
      void main() {
        vec4 seen = modelViewMatrix * vec4(position, 1.0);
        facing = normalMatrix * normal;
        toEye = -seen.xyz;
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: `
      uniform vec3 tint;
      uniform float strength;
      uniform float pulse;
      varying vec3 facing;
      varying vec3 toEye;
      void main() {
        float k = pow(max(dot(normalize(facing), normalize(toEye)), 0.0), 2.6);
        gl_FragColor = vec4(tint * k * strength * pulse, 1.0);
      }`,
  })
}

const spark = `
  varying float fade;
  varying vec3 tint;
  void main() {
    vec2 p = 2.0 * gl_PointCoord - 1.0;
    float core = max(0.0, 1.0 - length(p));
    float rays = max(0.0, 1.0 - 9.0 * abs(p.x * p.y) - length(p));
    gl_FragColor = vec4(tint * fade * (pow(core, 3.0) + 1.5 * rays), 1.0);
  }`

/** Sparkles that fly out when something new lands on her. */
export function createBurst() {
  return new ShaderMaterial({
    ...lightOnly,
    uniforms: { age: { value: 9 }, from: { value: [0, 0, 0] }, size: { value: 1 }, first: { value: new Color() }, second: { value: new Color() } },
    vertexShader: `
      attribute vec4 seed;
      uniform float age;
      uniform float size;
      uniform vec3 from;
      uniform vec3 first;
      uniform vec3 second;
      varying float fade;
      varying vec3 tint;
      void main() {
        float t = clamp(age / (.75 + .65 * seed.w), 0.0, 1.0);
        float out_ = 1.0 - pow(1.0 - t, 3.0);
        vec3 p = from + seed.xyz * (.5 + (1.6 + 1.7 * seed.w) * out_) + vec3(0.0, .7 * t - 1.3 * t * t, 0.0);
        fade = t >= 1.0 ? 0.0 : smoothstep(0.0, .1, t) * (1.0 - t);
        tint = mix(first, second, fract(seed.w * 7.0));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        gl_PointSize = size * (.35 + .65 * fract(seed.w * 13.0)) * (.4 + .6 * fade) / gl_Position.w;
      }`,
    fragmentShader: spark,
  })
}

/** A few motes hang in the light around the plinth. */
export function createMotes() {
  return new ShaderMaterial({
    ...lightOnly,
    uniforms: { clock: { value: 0 }, size: { value: 1 } },
    vertexShader: `
      attribute vec4 seed;
      uniform float clock;
      uniform float size;
      varying float fade;
      varying vec3 tint;
      void main() {
        float life = fract(seed.w + clock * (.035 + .03 * fract(seed.w * 5.0)));
        float turn = clock * .12 + seed.w * 40.0;
        vec3 p = vec3(cos(turn), 0.0, sin(turn)) * (2.4 + 1.9 * fract(seed.w * 11.0));
        p.y = -3.7 + 7.0 * life;
        fade = .5 * sin(3.14159 * life) * (.6 + .4 * sin(clock * 2.0 + seed.w * 60.0));
        tint = mix(vec3(.35, .95, 1.0), vec3(1.0, .85, .5), step(.72, fract(seed.w * 3.0)));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        gl_PointSize = size * (.16 + .2 * fract(seed.w * 17.0)) / gl_Position.w;
      }`,
    fragmentShader: spark,
  })
}
