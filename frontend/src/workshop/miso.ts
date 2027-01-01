import { angles, clay, oval, type Clay, type Placement } from './clay'
import { head, pearl, rubber, seafoam } from './hulls'
import { copper, custard, gold, honey, ice, paint, plum, sparkle, sun, turnedShape, type Piece } from './sculpt'

const grip = paint('satin', [[0, 0x23254f], [1, 0x555d8a]])
const lamp = paint('gloss', [[0, 0xff743a], [.5, 0xffbf42], [1, 0xffffac]], .82)
const soot = paint('satin', 0x083855)
const disc = angles(32).map(a => oval(a))

function casing(c: Clay) {
  // Rubber corner guards wrap around a hard flight case. The recessed
  // headphones sit between them, in line with the axle on each side.
  for (const s of [-1, 1]) {
    const place: Placement = { at: [s * 2.56, .06, -.025], turn: [0, 0, s * 90] }
    c.patch(disc, (u, v, d) => [u, -d, v], [
      [.72, -.17, rubber], [.8, .005, rubber], [.81, .21, rubber], [.76, .33, seafoam],
      [.69, .41, seafoam], [.58, .435, seafoam], [.53, .42, custard], [.49, .405, plum],
      [.43, .39, plum], [.39, .404, ice], [.31, .46, ice], [.27, .49, sun], [.04, .51, sun],
    ], { place })
    for (const high of [-1, 1]) {
      c.bean([s * 2.35, 0, high * 1.16], [.335, 1.16, .43], seafoam, [0, high * s * 27, 0])
      c.bean([s * 2.29, -1.215, high * .94], [.11, .069, .11], copper, [-high * 18, 0, s * 23])
      c.bean([s * 2.29, -1.272, high * .94], [.069, .035, .069], pearl, [-high * 18, 0, s * 23])
    }
    for (const k of [-1, 0, 1]) c.bean([s * 2.35, -1.295, k * .22], [.087, .035, .05], soot, [0, 0, s * 24])
    c.bean([s * 1.83, 1.403, -.21], [.27, .12, .68], seafoam)
    for (const h of [-.24, 0, .24]) c.bean([s * 1.83, 1.51, h - .21], [.134, .035, .054], soot)
  }
  const back: Placement = { at: [0, 1.45, -.06], turn: [0, 0, 180] }
  c.patch(angles(48).map(a => oval(a, 5)), (u, v, d) => [1.32 * u, -d, .82 * v], [
    [1, -.14, copper], [1, .075, honey], [.95, .15, custard], [.9, .14, plum],
    [.86, .1, rubber], [.8, .096, soot], [.04, .096, soot],
  ], { place: back })
  // Three charge cells and a tiny handle on the service hatch.
  for (let k = -1; k < 2; k++) {
    c.patch(angles(24).map(a => oval(a, 4)), (u, v, d) => [k * .59 + .23 * u, -d, .41 * v],
      [[1, .07, seafoam], [1, .125, seafoam], [.9, .156, ice], [.05, .16, ice]], { place: back })
  }
  c.bean([0, 1.385, 1.012], [.67, .156, .126], honey)
  for (const k of [-1, 0, 1]) c.bean([-1.38 + k * .25, .12, 1.604], [.065, .42, .07], rubber)
}

function feeler(): Piece[] {
  const c = clay()
  turnedShape(c, [
    [-.18, .16, rubber], [-.055, .38, rubber], [.085, .35, seafoam], [.18, .28, seafoam],
    [.2, .22, rubber], [.21, .098, rubber], [.87, .084, rubber], [1.04, .062, rubber],
  ], 28)
  for (const z of [.265, .385, .505]) c.bean([0, 0, z], [.154, .154, .072], gold)
  c.bean([0, 0, 1.075], [.353, .353, .353], seafoam)
  c.bean([0, -.22, 1.09], [.224, .155, .224], ice)
  c.bean([-.115, -.314, 1.205], [.061, .041, .058], pearl)
  return [{ joint: 'aerial', parts: c.parts }]
}

function chassis(): Piece[] {
  const c = clay()
  c.patch(angles(48).map(a => oval(a, 5)), (u, v, d) => [u * 2.38, -d, v * .725 - .12], [
    [.8, -1.05, seafoam], [.97, -.98, honey], [1, -.8, sun], [1, .66, sun],
    [.96, .91, honey], [.85, .954, sun], [.04, .961, sun],
  ])
  c.patch(angles(40).map(a => oval(a, 5)), (u, v, d) => [u * 1.77, -d, v * .345 - .495], [
    [1, .61, rubber], [1, .94, rubber], [.95, 1.06, seafoam], [.88, 1.13, seafoam],
    [.83, 1.15, seafoam], [.78, 1.126, soot], [.74, 1.1, rubber], [.04, 1.11, rubber],
  ])
  for (const k of [-2, -1, 0, 1, 2]) c.bean([.184 * k, -1.087, -.51], [.05, .055, .124], grip, [0, 13, 0])
  for (const s of [-1, 1]) {
    const x = .97 * s
    c.bean([x, -1.1, -.515], [.223, .09, .227], gold)
    c.bean([x, -1.176, -.515], [.168, .083, .17], lamp)
    c.bean([x - .046, -1.24, -.457], [.063, .032, .05], pearl)
    c.bean([s * .97, .993, -.285], [.32, .103, .14], lamp)
    c.bean([s * 1.87, .06, -.23], [.91, .755, .54], rubber)
    const strut: Placement = { at: [s * 1.52, -.29, -.465], turn: [0, -s * 27, 0] }
    turnedShape(c, [[-.13, .15, rubber], [.1, .156, seafoam], [.51, .16, gold], [.74, .11, gold]], 20, strut)
  }
  // Twin lifting jets underneath the skid plate.
  for (const s of [-1, 1]) turnedShape(c, [
    [-.953, .062, ice], [-.968, .29, seafoam], [-.965, .36, rubber], [-.89, .421, rubber], [-.59, .407, rubber],
  ], 28, { at: [s * .65, .015, 0] })
  return [{ joint: 'body', parts: c.parts }]
}

function wheel(side: -1 | 1): Piece[] {
  const c = clay(), hub = clay()
  // Each spring carries a self-levelling hub. The tread is a separate
  // rotating piece, so the illuminated paw stays upright when Miso rolls.
  c.patch(disc, (u, v, d) => [u, -d, v], [
    [.06, -.94, seafoam], [.4, -.94, seafoam], [.53, -.89, honey], [.72, -.84, rubber],
    [.742, .79, seafoam], [.701, .915, seafoam], [.6, .96, custard], [.56, .977, plum],
    [.5, .99, plum], [.43, .992, soot], [.05, 1, soot],
  ])
  c.bean([0, -1, -.095], [.222, .058, .17], ice)
  for (const [x, z] of [[-.245, .115], [0, .205], [.245, .115]]) {
    c.bean([x, -.999, z], [.091, .043, .109], ice, [0, 34 * x, 0])
  }
  for (const k of [0, 1, 2]) c.bean([(k - 1) * .19, .936, 0], [.05, .042, .21], plum)
  // The arched mudguard clears even the thickest block of tread.
  c.weave(Array.from({ length: 21 }, (_, i) => {
    const a = (i - 10) * .112
    return angles(24).map(t => {
      const [u, v] = oval(t, 4)
      const r = 1.112 + .068 * v
      return [r * Math.sin(a), .865 * u, r * Math.cos(a)]
    })
  }), sun)
  for (const s of [-1, 1]) c.bean([s * .97, -.025, .537], [.105, .84, .104], custard)
  sparkle(c, .119, { at: [-.43, -.925, .468], turn: [-12, 11, -11] })

  hub.patch(angles(48).map(a => oval(a)), (u, v, d) => [u, -d, v], [
    [.57, -.842, rubber], [.84, -.83, rubber], [.939, -.708, rubber], [.95, .59, rubber],
    [.94, .72, rubber], [.887, .83, rubber], [.77, .887, rubber], [.64, .869, rubber],
  ])
  for (const a of angles(16)) {
    const place: Placement = { turn: [0, 180 * a / Math.PI, 0] }
    hub.patch(angles(12).map(t => oval(t, 4)), (u, v, d) => [.141 * u, -d, .948 + v * .073],
      [[1, -.68, grip], [1.08, -.536, grip], [1.08, .55, grip], [1, .737, grip], [.56, .783, rubber]], { place })
  }
  return [
    { joint: side < 0 ? 'pawL' : 'pawR', parts: c.parts },
    { joint: side < 0 ? 'ringL' : 'ringR', parts: hub.parts },
  ]
}

export const miso = [() => [head('scout', casing)], feeler, chassis, () => wheel(-1), () => wheel(1)]
