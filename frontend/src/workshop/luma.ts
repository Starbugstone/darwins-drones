import { angles, clay, oval, type Clay, type Paint, type Placement, type Point } from './clay'
import { head, pearl, rose } from './hulls'
import { butter, custard, gold, honey, ice, paint, plum, sparkle, sun, turnedShape, type Piece } from './sculpt'

const opal = paint('gloss', [[0, 0x2a228f], [.38, 0x613cee], [.75, 0x25d1f6], [1, 0xaaffff]], .31)
const dusk = paint('satin', [[0, 0x130c43], [.58, 0x392075], [1, 0x97378e]], .12)
const blush = paint('gloss', [[0, 0x8c259f], [.6, 0xff70bc], [1, 0xffc7cf]], .33)
const orbit = paint('gloss', 0x6bfdff, .81)

function globe(c: Clay) {
  // A little planetarium inset in the back of the globe.
  const back: Placement = { at: [0, 1.83, .14], turn: [0, 0, 180] }
  c.patch(angles(56).map(a => oval(a)), (u, v, d) => [u, -d, v], [
    [1.13, -.28, honey], [1.085, -.076, gold], [1.05, -.018, gold], [1.01, -.018, rose],
    [.95, -.016, rose], [.92, -.008, gold], [.865, .029, plum], [.81, .08, dusk],
    [.59, .156, dusk], [.3, .226, dusk], [.04, .24, dusk],
  ], { place: back })
  c.bean([-.122, -.219, .037], [.402, .144, .408], opal, [0, 0, 0], back)
  c.bean([-.145, -.311, -.045], [.415, .06, .16], rose, [-12, -24, 0], back)
  c.bean([-.25, -.351, .219], [.067, .031, .056], pearl, [0, 0, 0], back)
  for (const [x, z, r] of [[-.62, .185, .091], [.44, .36, .142], [.56, -.265, .08], [.1, -.62, .075]]) {
    sparkle(c, r, [{ at: [x, -.156, z] }, back], butter)
  }
  for (const s of [-1, 1]) {
    const hinge: Placement = { at: [2.023 * s, .05, .14], turn: [0, 0, 90 * s] }
    c.patch(angles(32).map(a => oval(a)), (u, v, d) => [u, -d, v], [
      [.435, -.18, honey], [.47, .061, gold], [.403, .127, custard], [.364, .14, plum],
      [.314, .145, rose], [.25, .234, rose], [.04, .257, blush],
    ], { place: hinge })
    sparkle(c, .176, [{ at: [0, -.242, 0] }, hinge], pearl)
    for (const i of [-1, 1]) c.bean([1.972 * s, .065, .14 + i * .63], [.112, .104, .11], pearl)
  }
}

function core(): Piece[] {
  const c = clay(), gyroscope = clay()
  turnedShape(c, [
    [-.405, .06, ice], [-.378, .29, plum], [-.343, .431, gold], [-.288, .51, gold],
    [-.228, .542, rose], [-.114, .702, rose], [-.06, .74, custard], [.012, .79, sun],
    [.169, .864, sun], [.4, .916, honey], [.55, .077, honey],
  ], 40)
  // Two rounded shoulders above the facets of a hovering crystal.
  turnedShape(gyroscope, [
    [-.547, .019, ice], [-.46, .104, ice], [-.04, .389, opal], [.118, .454, opal],
    [.183, .44, rose], [.296, .305, rose], [.359, .035, pearl],
  ], 7)
  const hoop = (r: number, tube: number, tone: Paint, place: Placement) => {
    gyroscope.weave(angles(10).map(a => angles(56).map(b => [
      (r + tube * Math.cos(a)) * Math.cos(b), (r + tube * Math.cos(a)) * Math.sin(b), tube * Math.sin(a),
    ])), tone, { loop: true, place, refine: 0 })
  }
  const plane: Placement = { at: [0, 0, .043], turn: [8, 17, 0] }
  hoop(.891, .052, gold, plane)
  hoop(.656, .029, orbit, { turn: [-12, -26, 0] })
  for (const s of [-1, 1]) {
    gyroscope.bean([s * .891, 0, 0], s === 1 ? [.149, .15, .152] : [.109, .11, .112],
      s === 1 ? rose : ice, [0, 0, 0], plane)
  }
  sparkle(gyroscope, .121, [{ at: [.375, -.82, 0] }, plane], pearl)
  return [{ joint: 'body', parts: c.parts }, { joint: 'ringB', parts: gyroscope.parts }]
}

// Both wing pairs hinge independently. Each lobe curves through its depth,
// with the inset and all the inlays following that same bowed surface.
function wing(sign: -1 | 1, high: boolean): Piece[] {
  const c = clay()
  const outline = high ? [
    [-1.57, -1.96], [-.66, -1.75], [.09, -1.48], [.789, -1.06], [1.03, -.55],
    [.84, -.32], [1.12, .15], [1.205, .91], [1.07, 1.67], [.77, 1.97], [.34, 1.76],
    [-.327, 1.16], [-.935, .06], [-1.38, -1.16],
  ] : [
    [-1.265, .907], [-1.019, -.45], [-.609, -1], [.081, -1.51], [.387, -1.51],
    [.49, -.945], [.97, -.74], [1.244, -.25], [1.244, .16], [.96, .51],
    [.222, .77], [-.59, .89],
  ]
  if (sign < 0) outline.reverse()
  const cx = high ? 1.395 : 1.123, cz = high ? 1.88 : -.663
  const point = (x: number, z: number, d: number): Point =>
    [sign * (cx + x), .092 * (x * x + .42 * z * z) - .042 * z - d, cz + z]
  const panel = high ? opal : rose
  c.patch(outline, point, [
    [.045, -.232, panel], [.52, -.208, panel], [.7, -.176, dusk], [.776, -.166, custard],
    [.814, -.177, sun], [.954, -.145, sun], [1, -.071, sun], [1, .075, sun],
    [.954, .162, sun], [.84, .2, custard], [.8, .203, custard], [.775, .18, dusk],
    [.719, .16, dusk], [.67, .157, panel], [.438, .209, panel], [.056, .226, panel],
  ], { round: 2 })
  // Large eyespots at the apex, with a bright centre and a trail of pearls.
  const jewel = (x: number, z: number, r: number, tone: Paint) => {
    c.patch(angles(32).map(a => oval(a)), (u, v, d) => point(x + sign * r * u, z + 1.21 * r * v, d), [
      [1, .11, dusk], [1, .24, pearl], [.919, .248, pearl], [.815, .262, tone],
      [.62, .274, tone], [.125, .29, tone],
    ])
    sparkle(c, .56 * r, { at: point(x, z, .29) }, pearl)
  }
  if (high) {
    jewel(.398, .556, .345, blush)
    for (const [x, z, r] of [[.475, -.197, .098], [.245, -.504, .079], [.015, -.747, .059]]) {
      c.bean(point(x, z, .198), [r, r * .476, r], pearl)
    }
    c.bean(point(-.191, -.232, .218), [.078, .041, .483], orbit, [0, sign * 27, 0])
  } else {
    jewel(.229, -.206, .275, opal)
    c.bean(point(.652, .024, .193), [.085, .06, .085], pearl)
    c.bean(point(.528, .236, .205), [.068, .059, .068], pearl)
  }
  return [{ joint: high ? sign < 0 ? 'wingL' : 'wingR' : sign < 0 ? 'pawL' : 'pawR', parts: c.parts }]
}

export const luma = [() => [head('acrobat', globe)], core, () => wing(-1, true), () => wing(1, true), () => wing(-1, false), () => wing(1, false)]
