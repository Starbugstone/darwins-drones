import { angles, clay, oval, type Clay, type Paint, type Placement, type Point } from './clay'
import { coral, head, pearl, rubber, surfaces } from './hulls'
import { copper, custard, gold, honey, ice, paint, pivot, plum, sun, turnedShape, type Piece } from './sculpt'

const ember = paint('satin', [[0, 0x830d45], [.4, 0xe82a40], [1, 0xff753a]], .18)
const blade = paint('satin', [[0, 0x292460], [1, 0x917dcc]], .08)
const spinner = paint('gloss', 0xffef87, .7)

function cockpit(c: Clay) {
  // A pair of racing stripes follows the changing section all the way from
  // the brow to the exhaust. They converge as the cabin narrows.
  for (const sign of [-1, 1]) {
    const sections = Array.from({ length: 28 }, (_, i) => {
      const t = i / 27
      const ray = [sign * .38, -1.26 + 3.17 * t, 1.41 - .92 * t * t]
      const spot = surfaces.racer.onHead(ray), normal = surfaces.racer.outward(ray)
      return angles(16).map(a => {
        const [u, v] = oval(a, 3.8)
        return [spot[0] + (.13 - .058 * t) * u, spot[1] + .029 * normal[1] * v, spot[2] + .029 * normal[2] * v]
      })
    })
    c.weave(sections, custard, { reverse: true })
    const cheek = (u: number, v: number, d: number) => {
      const y = -.404 + sign * u, z = .336 + v
      const x = surfaces.racer.onHead([sign, 0, 0], [0, y, z])[0]
      return [x + sign * d, y, z]
    }
    c.patch(angles(36).map(a => oval(a, 3)), (u, v, d) => cheek(.646 * u, .293 * v, d), [
      [1, -.072, copper], [1, .054, honey], [.9, .084, custard], [.84, .076, plum], [.67, .06, plum], [.06, .06, plum],
    ])
    for (const x of [-.21, 0, .21]) {
      c.patch(angles(16).map(a => oval(a)), (u, v, d) => cheek(x + .05 * u + .07 * sign * v, .155 * v, d),
        [[1, .041, coral], [1, .082, coral], [.84, .102, coral], [.05, .109, coral]])
    }
  }
  // The dorsal stabiliser is swept into a point behind the canopy.
  const spine: Placement = { at: [0, .98, 1.43], turn: [0, 0, 90] }
  const ridge = [[-1.08, -.045], [.66, -.92], [1.32, -.78], [1.41, -.71],
    [1.23, .08], [1.3, .92], [1.265, .976], [1.13, .934], [.21, .5]]
  c.patch(ridge, (u, v, d) => [u, -d, v], [
    [.09, -.216, coral], [.59, -.208, ember], [.84, -.157, custard], [.9, -.13, sun],
    [1, -.062, sun], [1, .062, sun], [.9, .13, custard], [.84, .157, ember], [.59, .208, coral], [.09, .216, coral],
  ], { place: spine, round: 2 })
  // Three hot bars in the flat recess behind the cockpit.
  for (const i of [-1, 0, 1]) c.bean([i * .286, 2.084, .08], [.078, .049, i ? .213 : .31], coral, [0, -15, 0])
}

function fuselage(): Piece[] {
  const c = clay()
  // A V-shaped keel with a forward lip and a single vectored lift jet.
  const prow = [[-1.73, .44], [-.36, -.81], [0, -1.035], [.36, -.81], [1.73, .44], [1.41, .675], [-1.41, .675]]
  c.patch(prow, (u, v, d) => [u, -d - .35 * Math.max(0, -v), v], [
    [.31, -1.18, rubber], [.71, -1.05, ember], [.95, -.68, sun], [1, .26, sun],
    [.95, .74, custard], [.88, .851, ember], [.78, .88, ember], [.71, .91, sun], [.11, .958, sun],
  ], { round: 2 })
  for (const s of [-1, 1]) {
    c.bean([s * .68, -.939, -.27], [.085, .066, .405], pearl, [0, s * 48, 0])
    c.bean([s * 1.385, .045, .426], [1.01, .705, .295], rubber, [0, -s * 11, 0])
    c.bean([s * 1.425, .17, .52], [.9, .61, .22], coral, [0, -s * 11, 0])
  }
  turnedShape(c, [
    [-.94, .05, pearl], [-.925, .34, coral], [-.91, .42, plum], [-.887, .48, rubber], [-.83, .517, coral],
    [-.78, .54, rubber], [-.72, .573, rubber], [-.47, .622, honey], [.15, .55, sun],
  ], 32, { at: [0, .335, 0] })
  return [{ joint: 'body', parts: c.parts }]
}

// The cross-section twists from a horizontal swept wing into a vertical
// winglet. At the tip its chord is almost entirely behind the engines.
function foil(sign: -1 | 1): Piece[] {
  const joint = sign === -1 ? 'wingL' : 'wingR'
  const c = clay(pivot(joint, [0, 0, 0]))
  const stations: [x: number, y: number, z: number, chord: number, thickness: number, angle: number, colour: Paint][] = [
    [1.16, -.09, -1.38, 1.12, .29, 6, sun],
    [1.77, .135, -1.32, 1.38, .47, 21, sun],
    [2.41, .33, -1.058, 1.356, .59, 33, sun],
    [2.965, .56, -.64, 1.255, .54, 50, sun],
    [3.3, .74, -.155, 1.12, .408, 61, sun],
    [3.485, .884, .205, 1.012, .302, 70, custard],
    [3.557, .962, .45, .885, .24, 73, ember],
    [3.6, 1.064, .594, .791, .211, 76, custard],
    [3.629, 1.143, .73, .708, .184, 78, sun],
    [3.664, 1.215, 1.13, .497, .137, 81, sun],
    [3.694, 1.416, 1.589, .206, .089, 83, coral],
    [3.71, 1.533, 1.85, .039, .031, 84, coral],
  ]
  c.weave(stations.map(([x, y, z, chord, thick, angle]) => angles(32).map(a => {
    const [u, v] = oval(a, 2.4), r = angle * Math.PI / 180, d = v * thick * (1 - .345 * u)
    return [sign * (x - d * Math.sin(r)), y + chord * u, z + d * Math.cos(r)]
  })), stations.slice(0, -1).map(s => s[6]), { reverse: sign < 0, refine: 2 })
  // Running lights are visible head on and from astern.
  c.bean([sign * 3.39, -.205, -.002], [.086, .12, .303], pearl, [-31, sign * 28, 0])
  c.bean([sign * 3.43, 1.831, .063], [.115, .138, .358], coral, [-4, sign * 19, 0])
  return [{ joint, parts: c.parts }]
}

function turbine(side: -1 | 1): Piece[] {
  const c = clay(), fan = clay()
  const nozzle: [depth: number, radius: number, colour: Paint][] = [
    [-1.68, .04, plum], [-1.67, .636, plum], [-1.71, .739, coral], [-1.78, .773, coral],
    [-1.835, .77, rubber], [-1.844, .814, rubber], [-1.794, .856, custard], [-1.66, .912, sun],
    [-1.49, .928, sun], [-1.35, .932, coral], [-1.245, .939, coral], [-1.13, .941, sun],
    [-.39, .923, sun], [.48, .823, sun], [1.02, .715, honey], [1.15, .662, rubber],
    [1.245, .64, rubber], [1.3, .675, coral], [1.38, .67, rubber], [1.58, .62, rubber],
    [1.63, .633, coral], [1.7, .633, rubber], [1.9, .592, rubber], [2, .597, gold],
    [2.035, .545, coral], [1.976, .47, ember], [1.874, .436, coral], [1.865, .283, spinner], [1.885, .04, spinner],
  ]
  c.weave(nozzle.map(([d, r]) => angles(48).map(a => [r * Math.cos(a), d, r * Math.sin(a)])),
    nozzle.slice(0, -1).map(row => row[2]), { reverse: true })
  for (const k of [-1, 0, 1]) {
    c.bean([.872 * side - side * .046 * k, -.114 + .262 * k, -.1], [.054, .069, .285], rubber, [-24, -4 * side, 4 * side])
  }
  for (const a of angles(8)) {
    const bladeAt: Placement = { at: [0, -1.69, 0], turn: [0, a * 180 / Math.PI, 0] }
    // Cambered blades have a bright edge and a darker root.
    const curve: Point[] = [[-.08, .167], [.02, .164], [.24, .38], [.25, .6], [.136, .688], [-.06, .695], [.011, .53]]
    fan.patch(curve, (u, v, d) => [u, -d - .09 * v + .12 * u, v],
      [[1, -.037, rubber], [1, .012, blade], [.86, .034, blade], [.73, .046, coral], [.44, .068, coral], [.25, .076, coral]],
      { place: bladeAt, round: 1 })
  }
  fan.patch(angles(32).map(a => oval(a)), (u, v, d) => [u, -d, v], [
    [.27, 1.65, rubber], [.31, 1.748, rubber], [.28, 1.83, gold], [.246, 1.88, gold],
    [.19, 1.912, coral], [.135, 1.963, spinner], [.04, 1.98, spinner],
  ])
  return [
    { joint: side < 0 ? 'pawL' : 'pawR', parts: c.parts },
    { joint: side < 0 ? 'ringL' : 'ringR', parts: fan.parts },
  ]
}

export const zip = [() => [head('racer', cockpit)], fuselage, () => foil(-1), () => foil(1), () => turbine(-1), () => turbine(1)]
