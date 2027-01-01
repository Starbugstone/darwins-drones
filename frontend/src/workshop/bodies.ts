import type { Chassis } from '../bot-ui/chassis'
import { angles, clay, type Clay, type Paint, type Placement, type Point } from './clay'
import {
  custard, honey, ice, origins, paint, paw, pipEar, pipHead, pipTorso, pivot, plum, sparkle, sun, type Piece,
} from './sculpt'

const seafoam = paint('satin', [[0, 0x087078], [.4, 0x11cda9], [1, 0x8dffce]], .1)
const coral = paint('gloss', [[0, 0xff442a], [.65, 0xff6742], [1, 0xffc257]], .56)
const rose = paint('gloss', [[0, 0x6622aa], [.5, 0xe75bdb], [1, 0xffadcd]], .36)
const accent = { pip: custard, scout: seafoam, racer: coral, acrobat: rose }
type Side = -1 | 1

// Miso's little listening dishes have a soft bumper and a recessed, lit sensor.
// The grille on the reverse makes the thickness of the cups visible in profile.
function dish(c: Clay, side: Side) {
  const place: Placement = { at: [1.61 * side, .27, 1.99], turn: [-8, 0, 18 * side] }
  c.bean([0, 0, 0], [.98, .5, .99], sun, [0, 0, 0], place)
  c.patch(angles(40).map(a => [Math.cos(a), Math.sin(a)]), (u, v, d) => [u, -d, v], [
    [.85, .17, honey], [.84, .31, custard], [.77, .44, custard], [.7, .46, plum],
    [.65, .49, plum], [.61, .52, seafoam], [.5, .55, seafoam], [.43, .56, plum],
    [.37, .54, plum], [.32, .56, ice], [.26, .63, ice], [.06, .67, ice],
  ], { place })
  sparkle(c, .12, [{ at: [-.13, -.64, .12], turn: [-11, -9, -10] }, place])
  for (const k of [-1, 0, 1]) {
    c.bean([.21 * k, .48 - .01 * Math.abs(k), .06], [.064, .052, k ? .18 : .28], plum, [0, 0, 0], place)
  }
}

// Zip's swept ears are hollow-looking, with a second hot edge down the inlet.
// Paired points round each corner without taking the point off the tip.
function intake(c: Clay, side: Side) {
  const place: Placement = { at: [1.75 * side, .27, 2.14], turn: [-14, 0, 13 * side] }
  const outline = [[-.93, -.66], [-.81, -.48], [-.11, .38], [.78, 1.16], [.96, 1.25],
    [1, 1.08], [.95, .15], [.77, -.79], [.64, -1.02], [-.66, -.86]]
  if (side > 0) outline.reverse()
  c.patch(outline, (u, v, d) => [side * u, -d, v], [
    [.04, -.44, sun], [.58, -.37, sun], [.94, -.24, sun], [1, -.06, sun],
    [.995, .09, sun], [.94, .19, sun], [.81, .27, custard], [.73, .29, custard],
    [.69, .28, plum], [.61, .21, plum], [.54, .23, coral], [.42, .25, coral],
    [.38, .25, plum], [.14, .21, plum], [.03, .23, plum],
  ], { place, round: 2 })
  for (const k of [0, 1]) {
    c.bean([side * (.02 + .16 * k), -.251, -.175 + .205 * k], [.05, .035, .21 - .054 * k], coral, [0, -side * 57, 0], place)
    c.bean([side * (.01 + .2 * k), .418 - k * .022, -.13 + .24 * k], [.059, .038, .29 - k * .06], plum, [0, -side * 55, 0], place)
  }
}

// Luma steers with a fan of three petals. Each blade has a luminous vein
// on the front and a little dewdrop at the tip, visible from both sides.
function fan(c: Clay, side: Side) {
  for (const [i, [angle, length, radius]] of [[12, 1.07, .37], [43, 1.13, .39], [76, .93, .33]].entries()) {
    const place: Placement = { at: [1.4 * side, .18 + .12 * i, 1.19], turn: [-9, angle * side, 4 * side] }
    const tone = i === 1 ? ice : rose
    c.bean([0, 0, length], [radius, .26, length], sun, [0, 0, 0], place)
    c.bean([0, -.18, length * 1.1], [radius * .72, .12, length * .73], tone, [0, 0, 0], place)
    c.bean([-.035 * side, -.29, length * 1.21], [.044, .02, length * .38], custard, [0, 0, 0], place)
    c.bean([0, .23, length * 1.25], [radius * .45, .05, length * .47], tone, [0, 0, 0], place)
    c.bean([0, 0, length * 1.97], [.131, .131, .13], tone, [0, 0, 0], place)
  }
}

function antenna(body: Chassis, side: Side): Piece {
  const joint = side < 0 ? 'earL' : 'earR'
  if (body === 'pip') return pipEar(joint)
  const c = clay(pivot(joint, origins.head))
  const build = { scout: dish, racer: intake, acrobat: fan }
  build[body](c, side)
  return { joint, parts: c.parts }
}

function tail(body: Chassis): Piece {
  const c = clay(pivot('tail', origins.body))
  if (body === 'racer') {
    // A stubby striped afterburner, pointing away from the head and scarf.
    const sections: [number, number, Paint][] = [
      [.91, .21, honey], [1.05, .34, sun], [1.25, .35, plum], [1.32, .32, coral],
      [1.39, .31, plum], [1.48, .29, coral], [1.52, .23, coral], [1.55, .05, ice],
    ]
    c.weave(sections.map(([y, r]) => angles(24).map((a): Point => [r * Math.cos(a), y, -.12 - r * Math.sin(a)])),
      sections.slice(0, -1).map(row => row[2]))
  } else if (body === 'acrobat') {
    for (const side of [-1, 1]) c.bean([.18 * side, 1.26, -.08], [.18, .24, .38], rose, [0, side * 34, 0])
    c.bean([0, 1.41, -.08], [.12, .12, .17], ice)
  } else if (body === 'scout') {
    c.bean([0, 1.19, -.04], [.38, .29, .33], seafoam)
    c.bean([0, 1.41, -.02], [.2, .08, .18], custard)
  } else {
    c.bean([0, 1.2, .03], [.33, .27, .32], custard)
    for (const a of angles(7)) c.bean([.2 * Math.cos(a), 1.23 + .05 * Math.cos(3 * a), .03 + .2 * Math.sin(a)], [.17, .19, .17], custard)
    c.bean([0, 1.4, .06], [.17, .13, .16], custard)
  }
  return { joint: 'tail', parts: c.parts }
}

type Sculptor = () => Piece[]
function parts(body: Chassis): Sculptor[] {
  return [
    () => [pipHead()], () => [antenna(body, -1)], () => [antenna(body, 1)],
    pipTorso, () => [tail(body)], () => paw(-1, body, accent[body]), () => paw(1, body, accent[body]),
  ]
}

export const sculptors = { pip: parts('pip'), scout: parts('scout'), racer: parts('racer'), acrobat: parts('acrobat') }

export function bodyParts(body: Chassis): Piece[] {
  return sculptors[body].flatMap(make => make())
}
