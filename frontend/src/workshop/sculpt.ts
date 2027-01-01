import type { Chassis } from '../bot-ui/chassis'
import { angles, clay, cross, oval, plus, through, unit, type Clay, type Paint, type Parts, type Placement, type Point } from './clay'

// Pip in the round. The front follows arcade-source/pip/pip.py section by
// section. The back, sides, crown and underside use the same materials for
// the parts that the illustration never shows.

const coat = (tone: 'body' | 'honey' | 'copper' | 'custard'): Paint => ({ finish: 'coat', tone })
type Fixed = Exclude<Paint, { finish: 'coat' }>
export const paint = (finish: Fixed['finish'], color: number | Fixed['ramp'], gleam = 0): Fixed =>
  ({ finish, gleam, ramp: typeof color === 'number' ? [[0, color]] : color })

export const sun = coat('body'), honey = coat('honey'), copper = coat('copper'), custard = coat('custard')
const petal = paint('satin', [[0, 0xe0363a], [.65, 0xff7355], [1, 0xffb877]])
export const midnight = paint('glass', [[0, 0x5041a1], [.42, 0x141545], [.68, 0x180f47], [1, 0x6851b4]], .1)
export const plum = paint('satin', 0x190c37)
export const ice = paint('gloss', [[0, 0x17abff], [.58, 0x35ffff], [1, 0xa5ffff]], .95)
const shine = paint('gloss', 0xf9ffff, 1.1)
const pink = paint('gloss', 0xff5878, .42)
const sugar = paint('gloss', 0xffccb2, .4)
const lip = paint('gloss', 0xff936f, .36)
const jam = paint('satin', 0x540b3b)
const tongue = paint('gloss', 0xff456a, .3)
const raspberry = paint('satin', [[0, 0x87034f], [.5, 0xf20459], [1, 0xff426e]], .03)
export const berry = paint('satin', 0xda065a, .04)
const stripe = paint('satin', 0xffad69)
export const gold = paint('gold', [[0, 0xf08a0a], [.6, 0xffb31c], [1, 0xffe05c]], .05)
export const butter = paint('gold', 0xffe349, .08)
const glint = paint('gloss', 0xfff9d6, .5)
export const lilac = paint('gloss', 0x9ea5ff, .32)
export const gleam = paint('gloss', 0xffeda6, .32)
const blackberry = paint('satin', [[0, 0x28115f], [.34, 0x302475], [.77, 0x5543aa], [1, 0x6e66ff]], .06)
const ocean = paint('gloss', 0x079be8, .55)
const mint = paint('gloss', 0x2afaff, 1)
const frost = paint('gloss', 0xc6ffff, 1.2)
const glow: Paint = { ...paint('aura', [[0, 0], [.35, 0x00203f], [1, 0x0074c4]]), radial: true }

// L and R are the viewer's left and right when Pip faces the front.
const at = {
  body: [0, .03, -2.12], ringB: [0, .03, -3.26], tail: [0, 1, -2.14],
  wrap: [0, 0, -1.77], pin: [.36, -1.2, -1.95], flutter: [.76, .97, -1.85], curl: [.76, .97, -1.95],
  head: [0, .05, -1.41], earL: [-.82, .03, 1.32], earR: [.83, .13, 1.25], hat: [0, -.6, 1.62],
  eyeL: [-.87, -1.76, .06], eyeR: [.87, -1.76, .06], auraL: [-.87, -1.76, .06], auraR: [.87, -1.76, .06],
  starL: [-.8, -1.85, .02], starR: [.94, -1.85, .02], arcL: [-.87, -1.76, .06], arcR: [.87, -1.76, .06],
  browL: [-.87, -1.7, .66], browR: [.87, -1.7, .66],
  cheekL: [-1.26, -1.7, -.5], cheekR: [1.26, -1.7, -.5],
  smile: [0, -1.78, -.44], laugh: [0, -1.78, -.42], wow: [0, -1.78, -.46], hum: [0, -1.78, -.46],
  aerial: [1.57, .14, 1.53],
  wingL: [-1.23, .65, -.72], wingR: [1.23, .65, -.72],
  pawL: [-2.36, -.55, -2.6], pawR: [2.36, -.55, -2.6],
  ringL: [-2.36, -.55, -1.88], ringR: [2.36, -.55, -1.88],
} satisfies Record<string, Point>
export type Joint = keyof typeof at

const parents: Partial<Record<Joint, Joint>> = {
  aerial: 'head', ringB: 'body', tail: 'body', pin: 'wrap', flutter: 'wrap', curl: 'wrap', ringL: 'pawL', ringR: 'pawR',
}
for (const joint of Object.keys(at) as Joint[]) {
  if (/^(ear|eye|aura|star|arc|brow|cheek)|^(hat|smile|laugh|wow|hum)$/.test(joint)) parents[joint] = 'head'
}
/** Where each joint turns, from its parent's pivot, in Three's axes. */
export const skeleton = (Object.keys(at) as Joint[]).map(joint => {
  const parent = parents[joint]
  const [x, y, z] = at[joint].map((v, i) => v - (parent ? at[parent][i] : 0))
  return { joint, parent, position: [x, z, -y] as const }
})

export interface Piece { joint: Joint; parts: Parts; /** Bends along its length instead of staying rigid. */ flexible?: boolean }

// The assemblies keep the origins of the original scene, less its pose.
export const origins = { head: [0, 0, .04], body: at.body, wrap: at.wrap } satisfies Record<string, Point>
export const pivot = (joint: Joint, from: Point) => at[joint].map((v, i) => v - from[i])

export const faceY = (x: number, z: number) =>
  -1.8 + .34 * (Math.abs(x / 1.885) ** 2.5 + Math.abs((z + .125) / 1.16) ** 2.5) ** .8
const onFace = (x: number, z: number, offset = 0): Point => [x, faceY(x, z) - offset, z]

/** How far the glass falls away when a feature slides sideways or up on it. */
export function faceSlope(joint: Joint, dx: number, dy: number) {
  const [x, , z] = pivot(joint, origins.head)
  return faceY(x, z) - faceY(x + dx, z + dy)
}

interface Feature { roll?: number; depth?: number; offset?: number; power?: number }
export function feature(c: Clay, x: number, z: number, rx: number, rz: number, p: Paint, o: Feature = {}) {
  const { roll = 0, depth = .053, offset = 0, power = 2 } = o
  const cos = Math.cos(roll * Math.PI / 180), sin = Math.sin(roll * Math.PI / 180)
  c.patch(angles(36).map(a => oval(a, power)),
    (u, v, d) => onFace(x + rx * u * cos - rz * v * sin, z + rx * u * sin + rz * v * cos, offset + d),
    [[1, -.014, p], [1, depth * .49, p], [.92, depth * .84, p], [.68, depth, p], [.2, depth, p], [.04, depth, p]])
}

export function sparkle(c: Clay, radius: number, place: Placement | Placement[], p: Paint = glint) {
  const outline = angles(24).map(a => {
    const r = 1 - .574 * Math.abs(Math.sin(2 * a)) ** .84
    return [r * Math.cos(a) * .805, r * Math.sin(a)]
  })
  c.patch(outline, (u, v, d) => [u * radius, -d, v * radius],
    [[1.2, -.028, p], [1.2, .016, p], [.91, .033, p], [.35, .038, p], [.04, .038, p]], { refine: 2, place })
}

export function star(c: Clay, radius: number, place: Placement | Placement[]) {
  const outline = Array.from({ length: 10 }, (_, i) => {
    const a = i * Math.PI / 5 + Math.PI / 2, r = i % 2 ? .57 : 1, spread = i % 2 ? .125 : .087
    return [-spread, spread].map(da => [r * Math.cos(a + da), r * Math.sin(a + da)])
  }).flat()
  c.patch(outline, (u, v, d) => [u * radius, -d * radius, v * radius],
    [[1, -.35, gold], [1, -.15, gold], [.974, .019, gold], [.875, .11, butter], [.74, .16, butter], [.44, .23, butter], [.06, .28, butter]],
    { round: 1, place })
}

/** Turned like a sweet on a lathe, from its lowest band to the top. */
export function turnedShape(c: Clay, sections: [z: number, r: number, p: Paint][], n: number, place: Placement | Placement[] = []) {
  c.weave(sections.map(([z, r]) => angles(n).map(a => [r * Math.cos(a), r * Math.sin(a), z])),
    sections.slice(0, -1).map(section => section[2]), { refine: 2, place })
}

function halo(c: Clay, radius: number, weight: number, place: Placement[]) {
  const section: [number, number, Paint][] = [
    [.56, -1.19, blackberry], [.99, -.82, ocean], [1.11, -.07, mint], [1.08, .27, mint], [.84, .62, frost], [.52, .81, frost],
    [-.55, .81, mint], [-.94, .64, mint], [-1, -.19, ocean], [-.86, -.82, ocean], [-.5, -1.19, blackberry],
  ]
  c.weave(section.map(([dr, dz]) => angles(64).map(a =>
    [(radius + weight * dr) * Math.cos(a), (radius + weight * dr) * Math.sin(a), weight * dz])),
  section.map(row => row[2]), { loop: true, place })
}

// Half width, half height, middle height, depth and cheek fullness.
export type Section = [rx: number, rz: number, h: number, y: number, full: number, p: Paint]
const shell: Section[] = [
  [1.90, 1.17, -.125, -1.429, 0, plum], [1.92, 1.19, -.125, -1.416, 0, copper], [1.95, 1.22, -.125, -1.458, 0, honey],
  [1.98, 1.25, -.125, -1.477, 0, sun], [2.04, 1.31, -.12, -1.479, 0, sun], [2.15, 1.43, -.08, -1.407, .01, sun],
  [2.27, 1.58, -.02, -1.22, .028, sun], [2.36, 1.67, .005, -.92, .048, sun], [2.405, 1.725, .02, -.53, .052, sun],
  [2.42, 1.76, .03, -.09, .06, sun], [2.38, 1.74, .04, .42, .055, sun], [2.22, 1.61, .06, .93, .05, sun],
  [1.92, 1.41, .07, 1.3, .035, sun], [1.41, 1.05, .08, 1.57, .025, sun], [.8, .61, .09, 1.72, .01, sun],
  [.18, .16, .09, 1.78, 0, sun], [.04, .04, .09, 1.78, 0, sun],
]
/** Fit straps, ribbons and leaves to the particular cross sections of a
 * chassis, including the taper of the cockpit and the corners of the rover. */
export function surfaceOf(sections: Section[], power: number) {
  // The smoothed surface passes through these rows, not the drawn ones.
  const skin = sections.map((row, i, rows) => {
    const a = rows[Math.max(0, i - 1)], b = rows[Math.min(rows.length - 1, i + 1)]
    return [0, 1, 2, 3, 4].map(k => ((a[k] as number) + 4 * (row[k] as number) + (b[k] as number)) / 6)
  })

  function inHead(x: number, y: number, z: number) {
    let i = 0
    while (i < skin.length && skin[i][3] < y) i++
    if (!i || i === skin.length) return false
    const a = skin[i - 1], b = skin[i]
    const f = (y - a[3]) / (b[3] - a[3])
    const v = (z - a[2] - f * (b[2] - a[2])) / (a[1] + f * (b[1] - a[1]))
    const width = (a[0] + f * (b[0] - a[0])) * (1 - (a[4] + f * (b[4] - a[4])) * v)
    return Math.abs(x / width) ** power + Math.abs(v) ** power < 1
  }

  /** The point on the head's shell seen from inside in one direction. */
  function onHead(direction: Point, from: Point = [0, 0, 0]): Point {
    const d = unit(direction)
    let near = 0, far = 4.5
    for (let i = 0; i < 24; i++) {
      const t = (near + far) / 2
      if (inHead(from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t)) near = t
      else far = t
    }
    return plus(from, d, near)
  }

  function outward(direction: Point, from: Point = [0, 0, 0]) {
    const d = unit(direction)
    const side = unit(cross(Math.abs(d[2]) > .8 ? [0, 1, 0] : [0, 0, 1], d)), up = cross(d, side)
    const e = .04
    const span = (axis: Point) => plus(onHead(plus(d, axis, e), from), onHead(plus(d, axis, -e), from), -1)
    return unit(cross(span(side), span(up)))
  }

  /** A level path around the head that rises by `slope` towards the back. */
  function around(theta: number, height: number, slope: number) {
    const ray: Point = [Math.cos(theta), Math.sin(theta), 0]
    let z = height, spot: Point = [0, 0, height]
    for (let i = 0; i < 6; i++) {
      spot = onHead(ray, [0, 0, z])
      z = height + slope * spot[1]
    }
    return { spot, normal: outward(ray, [0, 0, z]) }
  }

  return { onHead, outward, around, inHead, front: skin[0][3] }
}

export const pipShell = surfaceOf(shell.slice(4), 2.5)
const { outward } = pipShell
export const { onHead } = pipShell

const [, neckY, neckZ] = pivot('head', origins.head)
/** Whether a spot, in Three's axes from her head's joint, is inside her head or
 * close to it. The visor bulges out in front of the shell. */
export function nearHead(x: number, up: number, front: number) {
  const [a, y, z] = [x, neckY - front, neckZ + up].map(v => v / 1.07)
  return y < pipShell.front ? faceY(a, z) < y : pipShell.inHead(a, y, z)
}

/** Lays an embossed motif over the shell. (u, v) reads right and up from outside. */
function decal(c: Clay, direction: Point, curve: Point[], layers: Parameters<Clay['patch']>[2], u0 = 0, v0 = 0) {
  const d = unit(direction), middle = onHead(d), out = outward(d)
  const side = unit(cross(Math.abs(d[2]) > .8 ? [0, 1, 0] : [0, 0, 1], d)), up = cross(d, side)
  c.patch(curve, (u, v, depth) => plus(onHead(plus(plus(middle, side, u + u0), up, v + v0)), out, depth), layers)
}

type EarKey = Point
const hiccup: EarKey[] = [
  [-.82, .03, 1.28, .31, .035, .27], [-.94, .02, 1.84, .405, .055, .345], [-1.02, .02, 2.38, .492, .066, .405],
  [-1.1, .02, 2.91, .53, .08, .445], [-1.232, -.02, 3.265, .548, .205, .437], [-1.465, -.094, 3.56, .461, .283, .395],
  [-1.683, -.14, 3.718, .302, .225, .298], [-1.775, -.183, 3.779, .146, .115, .165], [-1.806, -.203, 3.802, .024, .023, .034],
]
const flop: EarKey[] = [
  [.83, .13, 1.21, .315, -.152, .302], [1.145, .09, 1.81, .417, -.273, .355], [1.51, .04, 2.25, .412, -.425, .411],
  [1.96, .02, 2.496, .235, -.543, .457], [2.403, -.025, 2.52, .005, -.578, .455], [2.77, -.09, 2.333, -.18, -.543, .436],
  [2.984, -.163, 2.004, -.214, -.397, .38], [3.085, -.213, 1.789, -.138, -.261, .274], [3.128, -.235, 1.669, -.068, -.136, .164],
  [3.161, -.24, 1.615, -.018, -.025, .04],
]

export function pipEar(joint: 'earL' | 'earR'): Piece {
  const keys = joint === 'earL' ? hiccup : flop
  const c = clay(pivot(joint, origins.head))
  const point = (a: number, t: number, d = 0) => {
    const [x, y, z, u, v, r] = through(keys, t)
    return [x + u * Math.sin(a), y - r * Math.cos(a) - d, z + v * Math.sin(a), t]
  }
  c.weave(Array.from({ length: 45 }, (_, i) => angles(40).map(a => point(a, i / 44))), sun, { refine: 0 })
  // The insert curves back under the fold, so its edge stays inside the ear.
  c.patch(angles(48).map(a => oval(a, 2.1)), (u, v, d) => point(.775 * u, .48 + .365 * v, d), [
    [.25, -.036, honey], [.6, -.036, honey], [1, -.036, honey],
    [1.04, -.01, honey], [1.02, .022, custard], [.985, .037, custard], [.94, .031, custard], [.918, .022, petal],
    ...[.88, .76, .64, .5, .36, .22, .08].map((scale): [number, number, Paint] => [scale, .017, petal]),
  ])
  return { joint, parts: c.parts, flexible: true }
}

function mouthPiece(joint: 'smile' | 'laugh', wide: number, deep: number, curl: number): Piece {
  const [x, , z] = pivot(joint, origins.head)
  const c = clay([x, faceY(x, z), z])
  const rim = angles(48).map(a => {
    const u = Math.cos(a)
    return [u * wide, (Math.sin(a) > 0 ? .079 : deep) * Math.sin(a) + curl * u * u + (joint === 'smile' ? .03 * u : 0)]
  })
  c.patch(rim, (u, v, d) => onFace(x + u, z + .06 + v, d), [
    [1.05, -.018, lip], [1.05, .029, lip], [.98, .048, lip], [.86, .032, jam], [.83, .025, jam], [.68, .024, jam], [.32, .024, jam], [.04, .024, jam],
  ])
  c.patch(angles(36).map(a => oval(a, 2.25)),
    (u, v, d) => onFace(x + .01 + .53 * wide * u, z + .06 - .48 * deep + .36 * deep * v + .05 * u * u, d),
    [[1, .02, tongue], [1, .037, tongue], [.83, .042, tongue], [.15, .043, tongue]])
  return { joint, parts: c.parts }
}

export function sharedParts(): Piece[] {
  const pieces: Piece[] = []
  const on = (joint: Joint, shape: (c: Clay, x: number, z: number) => void) => {
    const [x, , z] = pivot(joint, origins.head)
    const c = clay([x, faceY(x, z), z])
    shape(c, x, z)
    pieces.push({ joint, parts: c.parts })
  }
  for (const side of [-1, 1]) {
    const name = side < 0 ? 'L' as const : 'R' as const
    on(`eye${name}`, (c, x, z) => {
      feature(c, x, z, .236, .432, ice, { roll: side * 3, power: 2.26, depth: .093 })
      feature(c, x - .055, z + .191, .073, .094, shine, { offset: .093, depth: .012 })
    })
    on(`aura${name}`, (c, x, z) => c.patch(angles(36).map(a => oval(a)), (u, v) => onFace(x + .52 * u, z + .7 * v, .012),
      [[1, 0, glow], [.8, 0, glow], [.6, 0, glow], [.4, 0, glow], [.2, 0, glow], [.03, 0, glow]]))
    on(`star${name}`, (c, x, z) => sparkle(c, .16, { at: onFace(x, z, .12) }, shine))
    // A closed, smiling eye. The same shape is Pip's wink.
    on(`arc${name}`, (c, x, z) => c.patch(angles(40).map(a => [Math.cos(a), Math.sin(a)]),
      (u, v, d) => onFace(x + .29 * u, z + .1 - .2 * u * u + .062 * v * (1.15 - .45 * u * u), d),
      [[1, -.014, ice], [1, .045, ice], [.8, .078, ice], [.4, .084, ice], [.05, .084, ice]]))
    on(`brow${name}`, (c, x, z) => feature(c, x, z, .19, .034, ice, { roll: -side * 7, power: 2.6, depth: .05 }))
    on(`cheek${name}`, (c, x, z) => {
      feature(c, x, z, .242, .126, pink, { roll: side * 5, depth: .03 })
      for (const dx of [-.058, .058]) feature(c, x + dx, z + .005, .023, .063, sugar, { roll: -23, offset: .031, depth: .008 })
    })
  }
  on('wow', (c, x, z) => {
    c.patch(angles(40).map(a => [.215 * Math.cos(a), .275 * Math.sin(a)]), (u, v, d) => onFace(x + u, z + v, d), [
      [1.12, -.018, lip], [1.12, .03, lip], [1, .05, lip], [.84, .034, jam], [.8, .025, jam], [.4, .024, jam], [.05, .024, jam],
    ])
    feature(c, x, z - .13, .12, .085, tongue, { offset: .02, depth: .024 })
  })
  on('hum', (c, x, z) => c.patch(angles(36).map(a => [Math.cos(a), Math.sin(a)]),
    (u, v, d) => onFace(x + .2 * u, z + .1 * u * u - .03 + .048 * v, d),
    [[1, -.014, lip], [1, .03, lip], [.7, .05, lip], [.1, .052, lip]]))
  return [...pieces, mouthPiece('smile', .398, .24, .137), mouthPiece('laugh', .5, .38, .1)]
}

export function pipHead(): Piece {
  const c = clay(pivot('head', origins.head))
  const outline = angles(72).map(a => oval(a, 2.5))
  const glass = [.012, .12, .23, .35, .45, .55, .65, .75, .85, .91, .96, .987, 1]
    .map((r): typeof shell[number] => [1.885 * r, 1.16 * r, -.125, -1.8 + .34 * r * r, 0, midnight])
  const rows = [...glass, ...shell]
  c.weave(rows.map(([rx, rz, h, y, full]) => outline.map(([x, z]) => [rx * x * (1 - full * z), y, h + rz * z])),
    rows.slice(0, -1).map(row => row[5]), { reverse: true })

  // Reflections on the glass, and the painted flecks above it.
  c.patch(angles(36).map(a => oval(a, 2.12)), (u, v, d) => onFace(-1.042 + .362 * u, .751 + .092 * u - .037 * u * u + .058 * v, d),
    [[1, -.017, lilac], [1, .011, lilac], [.86, .018, lilac], [.14, .018, lilac]])
  feature(c, -.548, .842, .05, .044, lilac, { offset: .004, depth: .011 })
  c.bean([-.92, -1.387, 1.305], [.176, .048, .057], gleam, [-34, -6, -7])
  c.bean([-.623, -1.383, 1.36], [.055, .041, .052], gleam, [-34, -6, -7])
  sparkle(c, .224, { at: [2.268, -1.186, .289], turn: [-12, -9, 63] })
  c.bean([2.271, -1.097, .588], [.056, .031, .053], glint, [-13, -9, 54])
  c.bean([2.249, -1.218, -.012], [.034, .032, .036], glint)

  // A seam behind the cheeks closes the shell in two halves.
  const { 0: rx, 1: rz, 2: h, 3: y, 4: full } = shell[11]
  c.weave(angles(6).map(s => outline.map(([x, z]) => {
    const r = .024 * Math.cos(s)
    return [(rx + r) * x * (1 - full * z), y - .024 * Math.sin(s), h + (rz + r) * z]
  })), copper, { loop: true, refine: 0 })

  const round = angles(40).map(a => oval(a))
  for (const side of [-1, 1]) {
    decal(c, [side, .24, -.02], round.map(([u, v]) => [.37 * u, .37 * v]), [
      [1.14, -.05, copper], [1.14, .028, honey], [1.04, .055, honey], [.97, .034, plum], [.82, .016, plum], [.76, .036, ice],
      [.62, .036, ice], [.56, .016, plum], [.47, .05, sun], [.3, .09, sun], [.04, .1, sun],
    ])
  }
  // The breathing vents on the back glow with her hover rings. The panel is
  // flat between its rows, so it stands high enough for the shell to curve below.
  decal(c, [0, 1, .03], angles(48).map(a => { const [u, v] = oval(a, 2.7); return [.72 * u, .43 * v] }), [
    [1.1, -.05, copper], [1.1, .036, honey], [1.03, .064, honey], [.97, .046, plum], [.92, .03, plum], [.5, .03, plum], [.05, .03, plum],
  ])
  for (const [i, tall] of [.17, .25, .25, .17].entries()) {
    decal(c, [0, 1, .03], angles(28).map(a => { const [u, v] = oval(a, 2.6); return [.07 * u, tall * v] }),
      [[1, -.02, ice], [1, .05, ice], [.75, .07, ice], [.1, .072, ice]], (i - 1.5) * .28)
  }
  const crest = onHead([0, 1, .52])
  star(c, .2, { at: crest, turn: [-32, 0, 180] })
  decal(c, [0, .3, 1], round.map(([u, v]) => [.17 * u, .17 * v]),
    [[1.2, -.04, copper], [1.2, .03, honey], [1.02, .05, honey], [.86, .036, mint], [.6, .07, mint], [.06, .09, frost]])
  return { joint: 'head', parts: c.parts }
}

export function pipTorso(): Piece[] {
  const c = clay()
  turnedShape(c, [
    [-.814, .04, frost], [-.791, .296, mint], [-.74, .478, ocean], [-.695, .547, blackberry], [-.654, .676, blackberry],
    [-.555, .791, blackberry], [-.498, .847, plum], [-.444, .892, honey], [-.365, .975, sun], [-.182, 1.043, sun],
    [.067, 1.08, sun], [.373, .947, sun], [.462, .809, honey], [.481, .047, honey],
  ], 48)
  for (const a of angles(8)) c.bean([.74 * Math.cos(a), .74 * Math.sin(a), -.61], [.045, .045, .045], gold)
  for (const [x, y, z, size] of [[1.36, -.9, -.86, .134], [-1.33, -.94, -.5, .134]]) {
    sparkle(c, size, { at: [x, y, z], turn: [0, 7, 5] })
    c.bean([x - Math.sign(x) * .26, y + .1, z + .1], [.05, .043, .054], ice)
  }

  const ring = clay()
  halo(ring, .613, .054, [])
  sparkle(ring, .164, { at: [-.159, -.6, -.02], turn: [6, 6, 7] })

  return [{ joint: 'body', parts: c.parts }, { joint: 'ringB', parts: ring.parts }]
}

export function pipPaw(side: -1 | 1): Piece[] {
  const c = clay()
  const pod: Placement = { turn: [6, 0, -side * 9] }
  turnedShape(c, [
    [-.524, .045, frost], [-.492, .257, mint], [-.438, .388, ocean], [-.396, .435, blackberry], [-.386, .485, blackberry],
    [-.31, .586, blackberry], [-.227, .647, honey], [-.171, .698, sun], [-.069, .742, sun], [.057, .74, sun], [.235, .68, sun],
    [.398, .56, sun], [.58, .341, sun], [.634, .071, sun],
  ], 40, pod)
  const crest: Placement = { at: [0, -.673, .095], turn: [-18, 0, 0] }
  c.bean([0, 0, 0], [.342, .107, .308], plum, [0, 0, 0], [crest, pod])
  c.bean([0, -.109, -.073], [.146, .029, .12], ice, [0, 0, 0], [crest, pod])
  for (const [x, z] of [[-.157, .08], [0, .145], [.157, .08]]) c.bean([x, -.092, z], [.059, .024, .073], ice, [0, 0, 0], [crest, pod])
  c.bean([.39 * side, -.397, .361], [.095, .039, .048], gleam, [-43, 29 * side, 33 * side], pod)

  const ring = clay()
  halo(ring, .966, .092, [])
  sparkle(ring, .205, { at: [.856 * side, -.626, .091], turn: [-8, 2, 9] })
  return [
    { joint: side < 0 ? 'pawL' : 'pawR', parts: c.parts },
    { joint: side < 0 ? 'ringL' : 'ringR', parts: ring.parts },
  ]
}

// Middle of the ribbon, then half its width, half its thickness and its twist.
// Both tails leave the knot low, pass under the back of her head and only
// rise once they are behind it.
type TailKey = Point
const flutter: TailKey[] = [
  [.76, .97, -.08, .2, .1, 0], [1.1, 1.58, -.14, .32, .12, .12], [1.54, 2.06, .04, .42, .12, .12],
  [2, 2.32, .52, .46, .13, -.03], [2.4, 2.42, .9, .44, .1, -.13], [2.7, 2.38, .95, .35, .1, -.14],
  [2.92, 2.28, 1.24, .23, .08, -.11], [3.06, 2.16, 1.62, .03, .03, -.02],
]
const curl: TailKey[] = [
  [.76, .97, -.18, .18, .09, 0], [1, 1.56, -.4, .22, .09, .04], [1.3, 2.08, -.44, .28, .08, .05],
  [1.68, 2.42, -.2, .3, .1, .09], [2.06, 2.6, .02, .28, .09, .11], [2.38, 2.63, .01, .2, .08, .09],
  [2.62, 2.58, .11, .12, .06, .05], [2.86, 2.5, .35, .03, .02, .01],
]

// Thread the ends between Zip's exhausts and behind Luma's wing roots.
// A knot and both loose ends still move independently on all four bodies.
const tucked = [
  [[.76, .97, -.08, .2, .1, 0], [.72, 1.36, -.12, .261, .105, -.14], [.55, 1.915, -.34, .334, .104, -.02],
    [.48, 2.364, -.29, .346, .089, .1], [.64, 2.711, -.042, .283, .085, .06], [1.035, 2.945, .148, .206, .073, -.06],
    [1.317, 3.065, .541, .03, .03, -.025]],
  [[.76, .97, -.18, .18, .09, 0], [.59, 1.379, -.362, .197, .085, .085], [.37, 1.881, -.655, .258, .09, .12],
    [.29, 2.236, -.77, .248, .088, .09], [.43, 2.554, -.691, .21, .08, .048],
    [.667, 2.846, -.472, .143, .075, -.047], [.826, 2.943, -.199, .034, .032, -.01]],
]
function ends(body: Chassis) {
  return body === 'racer' || body === 'acrobat' ? tucked : [flutter, curl]
}

function ribbon(joint: 'flutter' | 'curl', keys: TailKey[], colour: (t: number) => Paint, end?: Paint): Piece {
  const c = clay(pivot(joint, origins.wrap))
  const rows = 64
  c.weave(Array.from({ length: rows + 1 }, (_, i) => {
    const t = i / rows
    const [x, y, z, h, depth, twist] = through(keys, t)
    const ahead = plus(through(keys, t + .01), through(keys, t - .01), -1).slice(0, 3)
    const side = unit(cross([0, 0, 1], ahead)), up = unit(cross(ahead, side))
    return angles(20).map(a => {
      const [u, v] = oval(a, 2.8)
      return [...plus(plus([x, y, z], up, h * u), side, twist * u + depth * v - .065 * (1 - u * u)), t]
    })
  }), Array.from({ length: rows }, (_, i) => colour((i + .5) / rows)), { refine: 0, reverse: true })
  if (end) {
    const [x, y, z] = keys[keys.length - 1]
    for (const [i, a] of angles(6).entries()) {
      c.bean([x + .11 * Math.cos(a), y + (i % 2 ? .07 : -.07), z + .11 * Math.sin(a)], [.15, .15, .15], end, [0, 0, 0], [], 1)
    }
  }
  return { joint, parts: c.parts, flexible: true }
}

export function collar(c: Clay, sections: [z: number, rx: number, ry: number][], p: Paint | Paint[], tilt: number, phase: number, ribs = 0) {
  c.weave(sections.map(([z, rx, ry]) => angles(ribs ? 144 : 48).map(a => {
    const k = 1 + (ribs ? .016 * Math.cos(ribs * a) : 0)
    return [k * rx * Math.cos(a), k * ry * Math.sin(a), z + tilt * Math.cos(a) + .086 * Math.sin(2 * a + phase)]
  })), p, { refine: ribs ? 1 : 2 })
}

export function pin(badge = 'star'): Piece {
  const c = clay()
  const place: Placement = { turn: [2, -8, 16] }
  const outline = badge === 'heart' ? angles(40).map(a => [-.46 * Math.sin(a) ** 3,
    .026 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 1)])
    : badge === 'gem' ? [[-.28, .34], [-.48, .09], [0, -.45], [.48, .09], [.28, .34]]
    : badge === 'bolt' ? [[-.08, .5], [-.36, -.08], [-.08, -.08], [-.26, -.52], [.38, .11], [.09, .11], [.32, .5]] : undefined
  if (outline) {
    const enamel = badge === 'heart' ? pink : badge === 'gem' ? ice : gold
    c.patch(outline, (u, v, d) => [u, -d, v], [
      [1, -.17, plum], [1.05, -.06, gold], [1.04, .02, gold], [.98, .075, butter],
      [.87, .082, butter], [.8, .075, enamel], [.71, .105, enamel], [.15, .16, enamel],
    ], { place, round: badge === 'heart' ? 1 : 0 })
    sparkle(c, .093, [{ at: [badge === 'bolt' ? .06 : -.19, -.145, .15] }, place])
  } else {
    star(c, .54, place)
    c.bean([-.2, -.12, .17], [.068, .026, .03], glint, [-12, 14, -13])
  }
  return { joint: 'pin', parts: c.parts }
}

const scarves: Record<string, [Paint, Paint, Paint]> = {
  raspberry: [raspberry, berry, stripe],
  clover: [paint('satin', [[0, 0x134958], [.5, 0x069676], [1, 0x4defa6]]), paint('satin', 0x007e69), paint('satin', 0xceff89)],
  violet: [paint('satin', [[0, 0x441478], [.5, 0x8744ed], [1, 0xc28bff]]), paint('satin', 0x6527ae), paint('satin', 0xffc7ea)],
  honey: [paint('satin', [[0, 0xba4200], [.45, 0xff9a0a], [1, 0xffe235]]), paint('satin', 0xe8750d), paint('satin', 0xfffcd4)],
  sky: [paint('satin', [[0, 0x14569a], [.5, 0x02b8e3], [1, 0x7effff]]), paint('satin', 0x007eae), paint('satin', 0xfaff8c)],
  bubble: [paint('satin', [[0, 0xb53278], [.5, 0xff78bd], [1, 0xffccdc]]), paint('satin', 0xd74796), paint('satin', 0xfff0af)],
  snow: [paint('satin', [[0, 0x867a9f], [.5, 0xfff1de], [1, 0xffffff]]), paint('satin', 0xbca7b4), paint('satin', 0xf79723)],
  ink: [paint('satin', [[0, 0x0d0926], [.5, 0x29294a], [1, 0x595c90]]), paint('satin', 0x161530), paint('satin', 0xf174bc)],
}

// Miso's padded bumper is deeper than the collar. Tie the tails on the
// outside of the case so the knot stays visible as the suspension moves.
function knot(c: Clay, body: Chassis, fabric: Paint, knit = false) {
  const at = body === 'scout' ? [.76, 1.423, -.045] : knit ? [.78, .95, -.2] : [.76, .92, -.18]
  c.bean(at, knit ? [.43, .39, .37] : [.42, .38, .36], fabric, [10, 8, -40])
}

/** Free scarves share the same two overlapping folds and contrasting stripes. */
export function ownScarf(name = 'raspberry', body: Chassis = 'pip'): Piece[] {
  const [long, short] = ends(body)
  const [fabric, shadow, trim] = Object.hasOwn(scarves, name) ? scarves[name] : scarves.raspberry
  const c = clay()
  collar(c, [[-.407, .69, .66], [-.401, .94, .893], [-.331, 1.097, 1.014], [-.215, 1.155, 1.068], [-.073, 1.17, 1.124], [.123, 1.13, 1.06], [.163, .78, .68]], shadow, .09, 1.7)
  collar(c, [[-.217, .813, .865], [-.176, 1.052, 1.124], [-.095, 1.153, 1.188], [.066, 1.21, 1.239], [.228, 1.167, 1.184], [.306, 1.06, 1.056], [.361, .807, .738]], fabric, -.032, -.12)
  knot(c, body, fabric)
  const striped = (base: Paint) => (t: number) => (t > .7375 && t < .7875) || (t > .825 && t < .85) ? trim : base
  return [{ joint: 'wrap', parts: c.parts }, ribbon('flutter', long, striped(fabric)), ribbon('curl', short, striped(shadow))]
}

/** The locked reward. Blue ribbed knit with cyan and cream bands, and a pompom on each end. */
export function knitScarf(body: Chassis = 'pip'): Piece[] {
  const [long, short] = ends(body)
  const navy = paint('satin', [[0, 0x15215f], [1, 0x35509f]]), cyan = paint('satin', [[0, 0x1596c4], [1, 0x5fe4ee]], .08)
  const cream = paint('satin', [[0, 0xe6cfa8], [1, 0xfff6df]], .04)
  const c = clay()
  collar(c, [[-.44, .7, .68], [-.43, .98, .93], [-.35, 1.14, 1.07], [-.25, 1.2, 1.13], [-.14, 1.2, 1.15], [-.03, 1.13, 1.09], [.02, .8, .72]],
    [navy, navy, cyan, cyan, navy, navy], .07, 1.7, 36)
  collar(c, [[-.12, .84, .88], [-.09, 1.08, 1.13], [0, 1.2, 1.23], [.12, 1.27, 1.29], [.24, 1.24, 1.25], [.34, 1.1, 1.1], [.38, .82, .76]],
    [navy, navy, cream, cream, navy, navy], -.03, -.12, 36)
  knot(c, body, navy, true)
  const stripes = (t: number) => [navy, cyan, navy, cream][Math.floor(t * 11) % 4]
  return [{ joint: 'wrap', parts: c.parts }, ribbon('flutter', long, stripes, cream), ribbon('curl', short, stripes, cream)]
}
