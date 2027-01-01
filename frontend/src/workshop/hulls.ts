import type { Chassis } from '../bot-ui/chassis'
import { angles, clay, oval, type Clay, type Point } from './clay'
import {
  copper, custard, faceY, feature, gold, honey, lilac, midnight, origins, paint, pipShell, pivot, plum, sun,
  surfaceOf, type Piece, type Section,
} from './sculpt'

export const seafoam = paint('satin', [[0, 0x07636f], [.4, 0x12c6ac], [1, 0x98ffcf]], .1)
export const coral = paint('gloss', [[0, 0xff2333], [.65, 0xff5132], [1, 0xffac4f]], .46)
export const rose = paint('gloss', [[0, 0x602190], [.55, 0xe84aea], [1, 0xffc7e9]], .34)
export const rubber = paint('satin', [[0, 0x110e2a], [.5, 0x242048], [1, 0x4c4874]])
export const pearl = paint('gloss', 0xfff4e3, .52)

type Model = Exclude<Chassis, 'pip'>
interface Hull {
  power: number
  visor: [width: number, height: number, center: number, taper: number]
  rim: Section[]
  case: Section[]
}

// Width, height, centre height, depth and cheek fullness at each station.
// The last stations narrow into a flat service hatch, a jet tail and a globe.
const hulls: Record<Model, Hull> = {
  scout: {
    power: 4.65, visor: [1.95, 1.055, -.065, 0],
    rim: [
      [2, 1.105, -.065, -1.32, 0, plum], [2.05, 1.16, -.065, -1.4, 0, seafoam],
      [2.11, 1.225, -.055, -1.435, 0, seafoam], [2.18, 1.28, -.05, -1.42, 0, custard],
    ],
    case: [
      [2.27, 1.37, -.035, -1.4, 0, sun], [2.44, 1.52, -.02, -1.29, 0, sun],
      [2.59, 1.6, 0, -1.1, 0, sun], [2.64, 1.62, 0, -.77, 0, sun],
      [2.64, 1.62, 0, -.54, 0, copper], [2.64, 1.62, 0, -.48, 0, sun],
      [2.64, 1.62, 0, .66, 0, sun], [2.62, 1.61, 0, .87, 0, seafoam],
      [2.62, 1.61, 0, .98, 0, seafoam], [2.59, 1.58, 0, 1.12, 0, sun],
      [2.45, 1.46, 0, 1.31, 0, sun], [2.1, 1.25, 0, 1.44, 0, sun],
      [1.6, .96, 0, 1.48, 0, sun], [.06, .04, 0, 1.49, 0, sun],
    ],
  },
  racer: {
    power: 2.85, visor: [1.935, 1.045, -.07, -.27],
    rim: [
      [1.98, 1.09, -.07, -1.375, -.27, plum], [2.02, 1.14, -.06, -1.4, -.27, coral],
      [2.065, 1.18, -.06, -1.39, -.265, custard],
    ],
    case: [
      [2.1, 1.24, -.03, -1.37, -.265, sun], [2.2, 1.34, 0, -1.24, -.26, sun],
      [2.26, 1.45, .05, -.9, -.24, sun], [2.24, 1.53, .08, -.4, -.205, sun],
      [2.15, 1.5, .1, .08, -.16, sun], [2.08, 1.44, .105, .29, -.14, copper],
      [2.055, 1.41, .105, .35, -.14, sun], [1.78, 1.23, .14, .94, -.12, sun],
      [1.32, .94, .12, 1.45, -.08, sun], [.93, .69, .08, 1.84, -.04, coral],
      [.86, .62, .08, 1.92, -.03, plum], [.72, .51, .08, 2.04, 0, plum],
      [.52, .38, .08, 2.085, 0, rubber], [.04, .03, .08, 2.095, 0, rubber],
    ],
  },
  acrobat: {
    power: 2, visor: [1.795, 1.535, .045, 0],
    rim: [
      [1.825, 1.58, .055, -1.28, 0, plum], [1.855, 1.625, .065, -1.27, 0, gold],
      [1.895, 1.675, .075, -1.265, 0, gold], [1.93, 1.71, .085, -1.23, 0, custard],
    ],
    case: [
      [1.97, 1.765, .09, -1.155, 0, sun], [2.025, 1.885, .115, -.92, 0, sun],
      [2.07, 1.99, .13, -.57, 0, sun], [2.085, 2.035, .14, -.25, 0, sun],
      [2.09, 2.055, .14, -.05, 0, gold], [2.09, 2.055, .14, .015, 0, rose],
      [2.085, 2.045, .14, .15, 0, gold], [2.08, 2.04, .14, .21, 0, sun],
      [2, 1.97, .14, .64, 0, sun], [1.77, 1.75, .14, 1.09, 0, sun],
      [1.425, 1.41, .14, 1.51, 0, sun], [1.015, 1.005, .14, 1.79, 0, sun],
      [.56, .555, .14, 1.965, 0, sun], [.03, .03, .14, 2.02, 0, sun],
    ],
  },
}

const fit = (id: Model) => surfaceOf(hulls[id].case, hulls[id].power)
export const surfaces = { pip: pipShell, scout: fit('scout'), racer: fit('racer'), acrobat: fit('acrobat') }

export function head(id: Model, decorate: (c: Clay) => void): Piece {
  const c = clay(pivot('head', origins.head))
  const hull = hulls[id], [w, h, z, taper] = hull.visor
  const outline = angles(72).map(a => oval(a, hull.power))
  // Follow the same optical surface under the eyes even as the visor's
  // silhouette changes. Expressions can slide across it on every chassis.
  const glass = [.01, .1, .21, .32, .44, .56, .68, .78, .87, .94, .98, 1].map(r =>
    outline.map(([u, v]): Point => {
      const x = r * w * u * (1 - taper * v * r), up = z + h * r * v
      return [x, faceY(x, up), up]
    }))
  const rows = [...hull.rim, ...hull.case]
  c.weave([...glass, ...rows.map(([rx, rz, high, y, full]) =>
    outline.map(([u, v]) => [rx * u * (1 - full * v), y, high + rz * v]))],
  [...glass.map(() => midnight), ...rows.slice(0, -1).map(row => row[5])], { reverse: true })
  const glint = id === 'acrobat' ? 1.085 : .755
  feature(c, -.98, glint, .305, .055, lilac, { roll: id === 'acrobat' ? 28 : 6, depth: .018 })
  feature(c, -.565, glint + (id === 'acrobat' ? .19 : .05), .055, .043, lilac, { depth: .018 })
  decorate(c)
  return { joint: 'head', parts: c.parts }
}
