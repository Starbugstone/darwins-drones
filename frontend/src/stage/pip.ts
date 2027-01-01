import { mesh, mix, vertex } from './mesh'
import { clamp, type Look } from './replay'
import { bodyOf } from '../bot-ui/chassis'
import { flightBody, hubs } from './flightBody'

const sunrise = [0x982134, 0xe5500b, 0xff921f, 0xffc545, 0xffed96]
const palettes: Record<string, number[]> = {
  sunrise,
  lagoon: [0x2b166e, 0x1952d9, 0x0eaeff, 0x45ebff, 0xcaffff],
  orchid: [0x481679, 0x842cce, 0xc65af7, 0xee96ff, 0xffe2ff],
  mint: [0x114375, 0x009491, 0x25deae, 0x78ffbd, 0xe2ffbc],
}
const berry = [0x590740, 0xb00043, 0xee144e, 0xff4868, 0xffad98]
const clover = [0x054254, 0x007e69, 0x1ecc91, 0x7dffb4, 0xe2ffbc]
const violet = [0x461878, 0x7935b5, 0x9953f7, 0xcd93ff, 0xfad7ff]
const amber = [0x982713, 0xe47100, 0xffaa0c, 0xffdb2f, 0xffffac]
const rose = [0x632baa, 0xcc48d3, 0xff78ca, 0xffd0ed]
const glass = [0x5634a3, 0x261366, 0x080536, 0x0a0636, 0x2b1d68]
const ice = [0x488eff, 0x44daff, 0x70fffb, 0xf0ffff]
const gold = [0xde6810, 0xffb521, 0xffdf5b, 0xfff9b9]
const white = [0xfffbdc, 0xffffff]
const coral = [0xe4275a, 0xff7c73, 0xffc28f]
const ink = [0x230f40, 0x441456]
const navy = [0x0c1041, 0x163467, 0x255399, 0x4d83bb]
const wool = [0xc88852, 0xffde9a, 0xfff7ce, 0xfffbed]
const turn = Math.PI * 2

function shade(ramp: number[], light: number) {
  const t = clamp(light, 0, 1) * (ramp.length - 1)
  const i = Math.min(Math.floor(t), ramp.length - 2)
  return mix(ramp[i]!, ramp[i + 1]!, t - i)
}

type Curve = [number, number, number, number, number, number, number, number]

export type Joint = 'rotorL' | 'rotorR' | 'tail' | 'scarf' | 'earL' | 'earR' | 'motor' | 'shell' | 'hat' | 'pin' | 'pawL' | 'pawR'
  | 'eyeL' | 'eyeR' | 'irisL' | 'irisR' | 'glintL' | 'glintR' | 'lidL' | 'lidR' | 'browL' | 'browR' | 'cheekL' | 'cheekR'
  | 'wink' | 'tear' | 'smile' | 'laugh' | 'gasp' | 'frown' | 'shineL' | 'shineR'

// Modelled in a 100 × 100 portrait box. Curved shells and swept ribbons
// share a baked key light so the facial features stay legible at any roll.
function relief() {
  const m = mesh()
  let z = 0

  // Contiguous ranges let both renderers articulate the same relief. The
  // still portraits (including the entire fleet) omit unused facial shapes.
  const parts: { joint: Joint; start: number; end: number }[] = []
  function part(joint: Joint) {
    const start = m.positions.length
    parts.push({ joint, start, end: start })
  }

  function surface(cols: number, rows: number, point: (u: number, v: number) => void) {
    z += 2
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        point(i / cols, j / rows)
        if (!i || !j) continue
        const d = m.positions.length / 3 - 1, a = d - cols - 2
        m.indices.push(a, a + 1, d, a, d, d - 1)
      }
    }
  }

  function dome(x: number, y: number, w: number, h: number, ramp: number[], tilt = 0, power = 1, taper = 0) {
    const n = Math.max(w, h) > 10 ? 48 : 20
    const cs = Math.cos(tilt), sn = Math.sin(tilt)
    surface(n, n / 4, (u, v) => {
      const a = u * turn, r = Math.sin(v * Math.PI / 2), nz = Math.cos(v * Math.PI / 2)
      const nx = Math.cos(a) * r, ny = Math.sin(a) * r
      const dx = Math.sign(nx) * Math.abs(nx) ** power * w * (1 - taper * ny)
      const dy = Math.sign(ny) * Math.abs(ny) ** power * h
      const color = shade(ramp, .32 + .3 * nz - .5 * ny - .21 * nx)
      const rim = Math.max(0, nx * .9 - ny * .1 - nz) ** 3
      vertex(m, x + dx * cs - dy * sn, y + dy * cs + dx * sn, z + nz, mix(color, 0xaeffff, rim))
    })
  }

  function ribbon(curve: Curve, radius: number, ramp: number[], taper = 0, stripes?: number[][]) {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = curve
    surface(12, 24, (u, t) => {
      const s = 1 - t
      const x = s ** 3 * x0 + 3 * s * s * t * x1 + 3 * s * t * t * x2 + t ** 3 * x3
      const y = s ** 3 * y0 + 3 * s * s * t * y1 + 3 * s * t * t * y2 + t ** 3 * y3
      const dx = s * s * (x1 - x0) + 2 * s * t * (x2 - x1) + t * t * (x3 - x2)
      const dy = s * s * (y1 - y0) + 2 * s * t * (y2 - y1) + t * t * (y3 - y2)
      const d = Math.hypot(dx, dy), side = Math.cos(u * Math.PI), nz = Math.sin(u * Math.PI)
      const nx = -dy / d * side, ny = dx / d * side
      const r = radius * Math.sqrt(1 - t ** 6) * (1 - taper * t)
      const thread = stripes?.[Math.floor(t * stripes.length)] ?? ramp
      vertex(m, x + r * nx, y + r * ny, z + nz, shade(thread, .32 + .34 * nz - .44 * ny - .2 * nx))
    })
  }

  function star(x: number, y: number, size: number, points = 4) {
    z += 2
    const center = vertex(m, x, y, z + 1, 0xfff2ab)
    for (let i = 0; i <= points * 2; i++) {
      const a = i * Math.PI / points, r = i % 2 ? size * (points === 4 ? .28 : .54) : size
      const p = vertex(m, x + r * Math.sin(a), y - r * Math.cos(a), z,
        points === 4 ? 0xffffff : i % 2 ? 0xffac20 : 0xffec6a)
      if (i) m.indices.push(center, p - 1, p)
    }
  }

  function ornament(x: number, y: number, shape: [number, number][], ramp: number[], scale = 1) {
    z += 2
    const center = vertex(m, x, y, z + 1, ramp.at(-1)!)
    for (const [i, [dx, dy]] of [...shape, shape[0]].entries()) {
      const point = vertex(m, x + dx * scale, y + dy * scale, z, shade(ramp, .55 - dy * .04 - dx * .012))
      if (i) m.indices.push(center, point - 1, point)
    }
  }

  function halo(x: number, y: number, w: number, tilt: number) {
    surface(40, 8, (u, v) => {
      const a = turn * u, s = Math.cos(v * Math.PI), dx = (w + 1.15 * s) * Math.cos(a)
      vertex(m, x + dx, y + (.255 * w + 1.15 * s) * Math.sin(a) + dx * tilt,
        z + Math.sin(v * Math.PI), shade(ice, .62 - .47 * s * Math.sin(a)))
    })
  }

  return { m, parts, part, surface, dome, ribbon, star, ornament, halo, layer: () => z, ice, glass, clover, coral, gold, white, rose }
}

export type Relief = ReturnType<typeof relief>

export function makePip(look?: Look, flight = false, articulated = false) {
  const palette = palettes[look?.palette ?? 'sunrise']
  const body = Array.isArray(palette) ? palette : sunrise
  const chassis = bodyOf(look?.chassis)
  const tools = relief()
  const { m, parts, part, surface, dome, ribbon, star, ornament, halo } = tools
  const alternate = flightBody(chassis, body, tools)

  const knit = look?.accessory === 'scarf'
  const cloth = look?.scarf === 'clover' ? clover : look?.scarf === 'honey' ? amber : look?.scarf === 'violet' ? violet : berry
  part('tail')
  if (knit) {
    const stripes = [navy, wool, ice, navy, wool, ice, navy, ice]
    ribbon([42, 68, 27, 74, 22, 62, 9, 66], 5.3, navy, 0, stripes)
    dome(9, 66, 4.6, 4.6, wool)
    part('scarf')
    ribbon([39, 67, 28, 48, 12, 62, 6, 43], 6.9, navy, 0, stripes)
    dome(6, 43, 5, 5, wool)
  } else {
    ribbon([42, 68, 23, 76, 20, 54, 4, 56], 6, cloth, .7)
    part('scarf')
    ribbon([39, 67, 25, 50, 12, 70, 3, 45], 6.7, cloth, .25)
    ribbon([7, 59, 9, 55, 10, 53, 14, 52], 1, gold)
    ribbon([5, 56, 6, 53, 9, 51, 12, 50], .56, gold)
  }
  if (chassis === 'pip') {
    part('earL')
    ribbon([40, 35, 38, 12, 20, 7, 15, 25], 7.5, body)
    ribbon([38, 31, 33, 17, 24, 11, 16, 25], 4.1, coral)
    part('earR')
    ribbon([66, 34, 69, 24, 68, 5, 85, 7.5], 7.2, body, .03)
    ribbon([69, 29, 71, 21, 70, 8, 83.5, 8], 4.7, coral)
    part('motor')
    dome(50, 81, 13, 9, body)
    dome(50, 87, 10, 3.2, glass)
    dome(50, 89, 7.6, 1.5, ice)
    halo(50, 94, 8.3, .04)
  } else alternate.back()
  part('shell')
  if (knit) {
    dome(51, 74, 19, 6.4, navy, .03, .76)
    dome(51, 74, 18.5, 4, ice, .03, .76)
    dome(51, 73, 18.5, 2.4, wool, .03, .76)
  } else dome(51, 73, 18, 5.7, cloth, .03, .76)
  if (chassis === 'pip') {
    dome(54, 50, 32, 23, body, .02, .87)
    dome(59, 50, 24.9, 16.9, [0xffdb65, body[0]!, body[1]!], .015, .77)
    dome(59, 49.6, 24.1, 16, glass, .015, .77)
    dome(39, 30.8, 4.1, .9, white, -.29)
  } else alternate.screen()
  // The new visors look straight ahead. Pip keeps her original three-quarter
  // view. Carry the offset to the rig so blinks still pivot about each eye.
  const faceStart = m.positions.length
  const screenX = chassis === 'pip' ? 0 : -5
  dome(45, 37.1, 3.8, .72, [0x8679d6, 0xe8e4ff], -.3)
  dome(50.2, 36, .86, .65, white)
  if (chassis === 'pip') star(28, 46, 2.45)
  const wow = look?.expression === 'wow'
  const grin = look?.expression === 'grin'
  for (const x of [49, 70]) {
    const left = x === 49
    const wink = !left && look?.expression === 'wink'
    if (wink) {
      part('wink')
      ribbon([73, 44, 71, 45, 66, 46, 66, 48], flight ? 2 : 1.3, ice)
      ribbon([66, 48, 69, 48, 73, 50, 74, 51], flight ? 2 : 1.35, ice)
    }
    if (!(wink || grin) || articulated) {
      part(left ? 'eyeL' : 'eyeR')
      const eye = flight ? 1.25 : 1
      const wide = wow && !articulated
      dome(x, 47.5, eye * (wide ? 4.8 : 3.25), eye * (wide ? 6.5 : 5.7), ice, 0, .9)
      dome(x - 1, 45, 1.12, 1.52, white)
      if (wide) star(x + 1.4, 49.4, 1.6)
    }
    if (articulated) {
      part(left ? 'irisL' : 'irisR')
      dome(x, 47.5, 2.3, 3.8, glass)
      dome(x - .8, 46, .71, 1, white)
      part(left ? 'glintL' : 'glintR')
      star(x + 1.3, 49.1, 2.2)
    }
    if (grin || articulated) {
      part(left ? 'lidL' : 'lidR')
      ribbon([x - 5, 49, x - 2, 43.5, x + 3, 43.5, x + 5.5, 49.6], 1.9, ice)
      dome(x - 5, 49, 1.8, 1.8, ice)
    }
    if (articulated) {
      part(left ? 'browL' : 'browR')
      ribbon([x - 4.5, 40, x - 2, 38.3, x + 1, 38, x + 5, 39.9], 1.15, ice)
    }
    part(left ? 'cheekL' : 'cheekR')
    const cheek = x < 60 ? 44.6 : 74
    dome(cheek, 55.8, 3.1, 1.63, berry, -.1)
    dome(cheek - .6, 55.5, .42, .78, coral, .27)
  }
  if (wow || articulated) {
    part('gasp')
    dome(59.5, 55, 3.3, 4.2, coral)
    dome(59.5, 55, 2.5, 3.3, ink)
    dome(59.5, 56.9, 1.9, 1.25, berry)
  }
  if (!(wow || grin) || articulated) {
    part('smile')
    ribbon([54.8, 53, 56, 60.3, 64.2, 59.4, 64.8, 52.3], flight ? 1.65 : .94, coral)
    dome(59.65, 55.2, 4.15, 2.34, ink, -.09)
    dome(60.2, 56.2, 2.7, 1.19, berry, -.17)
  }
  if (grin || articulated) {
    part('laugh')
    // Grin with turned-up corners, a dark cavity and a glossy tongue.
    for (const inner of [false, true]) {
      surface(24, 12, (u, v) => {
        const x = 2 * u - 1, depth = 1 - x * x
        const y = 52 + (inner ? 1 : 0) + depth * (1.1 + v * (inner ? 6 : 8))
        vertex(m, 59.5 + x * (inner ? 6.4 : 8), y, tools.layer(), shade(inner ? ink : coral, .85 - .67 * v))
      })
    }
    dome(59.8, 58.2, 3.5, 1.65, berry, -.1)
    dome(58.7, 57.4, 1.15, .46, coral)
  }
  if (articulated) {
    part('frown')
    ribbon([54, 59.5, 56.9, 54.4, 62.9, 54.4, 65.6, 60.2], 1.5, coral)
    dome(54, 59.5, 1.5, 1.5, coral)
    part('tear')
    dome(44, 53.1, 1.72, 2.7, ice, .36)
    dome(43.6, 52.2, .54, .82, white)
    part('shineL')
    star(24, 37, 5)
    star(19, 44, 2)
    part('shineR')
    star(87, 52, 4)
    star(85, 60, 2.3)
  }
  if (screenX) for (let i = faceStart; i < m.positions.length; i += 3) m.positions[i] += screenX
  part('pin')
  if (look?.badge === 'heart') {
    dome(43.6, 74, 4, 6.8, gold, -.71)
    dome(48.4, 74, 4, 6.8, gold, .71)
    dome(44, 74, 3.1, 5.7, berry, -.71)
    dome(48, 74, 3.1, 5.7, berry, .71)
    dome(43, 71.9, 1.15, .7, white, -.45)
  } else if (look?.badge === 'bolt') {
    ornament(46, 75, [[-1, -7], [5, -7], [1, -1.5], [6, -1.5], [-4, 8], [-1, 1], [-5, 1]], gold)
  } else if (look?.badge === 'gem') {
    const rim: [number, number][] = [[-4, -5], [4, -5], [7, -1], [0, 7], [-7, -1]]
    ornament(46, 75, rim, gold)
    ornament(46, 75, rim, ice, .78)
    star(44, 73, 1.9)
  } else star(46, 75.5, 7.25, 5)

  part('hat')
  if (look?.accessory === 'sprout') {
    dome(53, 28, 5, 1.8, gold)
    dome(52, 23, 1.1, 5, clover, -.2)
    dome(46, 18, 4.3, 7.9, clover, -.95)
    dome(57.5, 16, 5.1, 9.2, clover, .9)
    dome(54, 19, .7, 5.5, white, .92)
  } else if (look?.accessory === 'daisy') {
    for (let i = 0; i < 8; i++) {
      const a = i * turn / 8
      dome(54 + 6 * Math.sin(a), 23 - 6 * Math.cos(a), 3.4, 5.2, wool, a)
    }
    dome(54, 23, 5, 5, gold)
    dome(52.6, 21.7, 1.2, .92, white)
  } else if (look?.accessory === 'beret') {
    dome(49, 25, 13, 4, glass)
    dome(45, 18, 1.65, 6, glass, -.45)
    dome(48, 21, 16, 7, [0x231655, 0x5341cd, 0x9a98ff], -.12, .8)
    star(56, 19, 4, 5)
  } else if (look?.accessory === 'bow') {
    dome(34, 25, 8, 6.5, berry, .42, .7)
    dome(47, 22, 8, 6.5, berry, -.65, .7)
    dome(40, 24, 4.4, 4.8, berry)
    star(40, 24, 3.1, 5)
  } else if (look?.accessory === 'crown') {
    for (const i of [-1, 0, 1]) {
      const y = i ? 15 : 10
      ribbon([50 + i * 7, 27, 50 + i * 8, 24, 50 + i * 11, 23, 50 + i * 14, y], 6.4, gold, 1)
      dome(50 + i * 14, y, 2.05, 2.05, gold)
    }
    dome(50, 26, 13, 3.3, gold, 0, .54)
    dome(50, 23, 3, 4, berry)
  } else if (look?.accessory === 'goggles') {
    dome(54, 29, 24, 3.8, [0x230f40, 0x753552, 0x98485f], -.05, .6)
    dome(54, 26, 10, 2.6, gold, -.05)
    for (const sign of [-1, 1]) {
      const x = 54 + 10 * sign, y = 25 - .6 * sign
      dome(x, y, 9.4, 8.6, ink)
      dome(x, y, 8.5, 7.7, gold)
      dome(x, y, 6.1, 5.6, [0x341841, 0x692346, 0xd56521, 0xffca56])
      dome(x - 1.6, y - 2, 3.2, 1.1, white, -.54)
    }
  } else if (look?.accessory === 'laurel') {
    for (const side of [-1, 1]) {
      ribbon([53, 29, 53 + side * 12, 29, 53 + side * 18, 21, 53 + side * 21, 12], 1.35, gold)
      for (let i = 0; i < 3; i++) {
        const x = 53 + side * (6 + i * 5), y = 28 - i * (i + 1)
        dome(x, y - 3.2, 2.1, 5.3, gold, side * (.18 - .2 * i))
        dome(x + side * 4, y + 1, 5.6, 2.2, gold, side * (.21 - .28 * i))
      }
      dome(53 + side * 20, 14, 2.6, 6.2, gold, side * .56)
    }
    dome(53, 28, 5.4, 5.4, gold)
    dome(53, 28, 3.9, 3.9, berry)
    dome(52, 26.4, 1.3, .85, white, -.5)
  }

  if (chassis === 'pip') {
    for (const sign of [-1, 1]) {
      part(sign < 0 ? 'pawL' : 'pawR')
      const x = 50 + 31 * sign
      dome(x, 85.4, 9.3, 6.4, body, -.18 * sign)
      dome(x, 85.5, 4.7, 4.5, glass)
      dome(x, 86.8, 2.16, 1.63, ice)
      for (const i of [-1, 0, 1]) dome(x + i * 2.1, 83.3 + Math.abs(i), .84, 1.05, ice)
      halo(x, 76.2, 12, -.22 * sign)
      star(x + sign * 10, 75, 2.4)
    }
  } else alternate.front()
  // Fit the square illustration into the round chassis once, before either
  // renderer caches it. Fold the corners in so the ears and feet stay inside
  // at every roll while the middle of the face keeps its full width.
  const p = m.positions
  for (const [i, part] of parts.entries()) {
    part.end = parts[i + 1]?.start ?? p.length
    if (!flight) continue
    const hub = (chassis === 'racer' || chassis === 'scout') && /^(paw|rotor)/.test(part.joint) ? hubs[chassis] : undefined
    const sign = part.joint.endsWith('L') ? -1 : 1
    for (let j = part.start; j < part.end; j += 3) {
      const x = p[j]! - 50, y = p[j + 1]! - 50
      if (hub) {
        p[j] = 50 + sign * hub.radius + hub.scale * (x - sign * hub.x)
        p[j + 1] = hub.height + hub.scale * (p[j + 1]! - hub.y)
      } else if (chassis === 'scout' && part.joint === 'earR') {
        p[j] = 72.5 + .94 * (x - 28)
        p[j + 1] = 14 + .94 * (y + 40.5)
      } else {
        p[j] = 50 + x * Math.sqrt(1 - .5 * (y / 50) ** 2)
        p[j + 1] = 50 + y * Math.sqrt(1 - .5 * (x / 50) ** 2)
      }
    }
  }
  return { ...m, chassis, screenX, parts: articulated ? parts.filter(p => p.end > p.start) : [] }
}

export type PipMesh = ReturnType<typeof makePip>
