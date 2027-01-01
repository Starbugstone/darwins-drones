import type { Chassis } from '../bot-ui/chassis'
import { surfaces } from './hulls'
import { angles, clay, cross, oval, plus, through, unit, type Clay, type Paint, type Placement, type Point } from './clay'
import {
  berry, butter, custard, gold, ice, origins, paint, pivot, plum, star, type Piece,
} from './sculpt'

// Accessories sit on the head's own surface, clear of the ears, and are
// closed on every side for a player who turns Pip round or looks from above.
type Shell = typeof surfaces.pip
const hat = (lift = 0) => clay(plus(pivot('hat', origins.head), [0, 0, -lift]))
const crownHeight = (shell: Shell) => shell.onHead([0, 0, 1], [0, -.77, 0])[2]
const height = crownHeight(surfaces.pip)

/** Horizontal bands that can be oval and lean as they rise. */
function turned(c: Clay, sections: [z: number, r: number, p: Paint][], depth: number, place: Placement, lean = 0) {
  c.weave(sections.map(([z, r]) => angles(56).map(a => [r * Math.cos(a) + lean * z, r * depth * Math.sin(a), z])),
    sections.slice(0, -1).map(section => section[2]), { refine: 2, place })
}

/** A flat ribbon laid along her head. `width` is half its width. */
function sash(c: Clay, path: { spot: Point; normal: Point }[], lift: number, width: (t: number) => number, p: Paint) {
  const last = path.length - 1
  c.weave(path.map(({ spot, normal }, i) => {
    const along = plus(path[Math.min(last, i + 1)].spot, path[Math.max(0, i - 1)].spot, -1)
    const across = unit(cross(along, normal))
    return angles(16).map(a => {
      const [u, v] = oval(a, 3)
      return plus(plus(spot, normal, lift + .02 * u), across, width(i / last) * v)
    })
  }), p, { refine: 0 })
}

function beret(_: Shell, lift: number) {
  const velvet = paint('satin', [[0, 0x2b1f6e], [.5, 0x5b52dc], [1, 0xa8a4ff]], .05), shade = paint('satin', 0x21134e)
  const c = hat(lift)
  const place: Placement = { at: [-.1, -.76, 1.6], turn: [13, -9, 0] }
  turned(c, [
    [-.02, .4, shade], [-.05, .68, shade], [-.03, .76, gold], [.05, .78, gold], [.09, .78, velvet], [.13, .98, velvet],
    [.24, 1.16, velvet], [.4, 1.12, velvet], [.53, .86, velvet], [.6, .46, velvet], [.61, .05, velvet],
  ], .7, place, -.16)
  c.bean([-.1, 0, .69], [.055, .055, .14], velvet, [0, -24, 0], place)
  star(c, .21, [{ at: [-.5, -.5, .06], turn: [0, 0, -38] }, place])
  return c
}

function bow({ onHead, outward }: Shell, lift: number) {
  const deep = paint('satin', 0x7a0840), silk = paint('satin', [[0, 0xa60049], [.45, 0xf4205f], [1, 0xff8fa0]], .05)
  const c = hat(lift)
  const place: Placement = { at: [-.6, -.9, 1.62], turn: [20, -13, -10] }
  // Distance from the knot, half height, half depth, and forward puff.
  const loop: Point[] = [[0, .11, .09, 0], [.16, .24, .16, -.02], [.42, .43, .23, -.05], [.68, .47, .23, -.05], [.88, .32, .17, -.02], [.95, .06, .05, 0]]
  for (const side of [-1, 1]) {
    c.weave(Array.from({ length: 15 }, (_, i) => {
      const [x, high, thick, y] = through(loop, i / 14)
      return angles(32).map(a => {
        const [u, v] = oval(a, 2.3)
        return [side * x, y + thick * u, high * v]
      })
    }), silk, { reverse: side < 0, place })
    c.bean([side * .34, -.2, .01], [.2, .075, .15], deep, [0, 0, side * 9], place)
    // Two short ends hang under the loops.
    c.weave([[.04, 0, .07, .05], [.2, -.2, .15, .06], [.36, -.42, .19, .06], [.45, -.54, .17, .04]].map(([x, z, w, d]) =>
      angles(24).map(a => { const [u, v] = oval(a, 3); return [side * (x + w * u), -.04 + d * v, z + .3 * w * u] })), silk, { reverse: side > 0, place })
  }
  // Two long ends run back beside her left ear and part behind it, so the bow
  // still shows from the back. They keep clear of the crest and the top light.
  const ends: [clearance: number, path: Point[]][] = [
    [.03, [[-.5, -.75, 1.65], [-.42, -.3, 1.8], [-.38, .15, 1.8], [-.42, .6, 1.6], [-.48, 1, 1.35], [-.52, 1.3, 1], [-.55, 1.45, .66]]],
    [.01, [[-.4, .3, 1.72], [-.46, .6, 1.58], [-.7, .95, 1.3], [-.95, 1.15, .95], [-1.1, 1.2, .6]]],
  ]
  for (const [clearance, keys] of ends) {
    sash(c, Array.from({ length: 29 }, (_, i) => {
      const d = through(keys, i / 28)
      return { spot: plus(onHead(d), [0, 0, -lift]), normal: outward(d) }
    }), clearance, t => .1 + .04 * t, silk)
  }
  c.bean([0, -.07, 0], [.2, .19, .23], berry, [0, 0, 0], place)
  star(c, .16, [{ at: [0, -.25, 0] }, place])
  return c
}

function crown(_: Shell, lift: number) {
  const velvet = paint('satin', [[0, 0x7a0840], [1, 0xf0245e]], .05)
  const c = hat(lift)
  const place: Placement = { at: [0, -.66, 1.66], turn: [11, -4, 0] }
  const band: Point[] = [[.6, -.1], [.665, -.1], [.7, -.04], [.67, .02], [.68, .1], [.7, .15], [.66, .2], [.6, .2], [.585, .05]]
  c.weave(band.map(([r, z]) => angles(56).map(a => [r * Math.cos(a), r * Math.sin(a), z])), gold, { loop: true, place })
  c.bean([0, 0, .08], [.6, .6, .3], velvet, [0, 0, 0], place)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6 - .25) * Math.PI * 2, tall = i ? .5 : .66
    const out: Point = [Math.cos(a), Math.sin(a), 0], side: Point = [-Math.sin(a), Math.cos(a), 0]
    const tip = plus([0, 0, .14 + tall], out, .84)
    c.weave([0, .3, .6, .85, 1].map(s => {
      const middle = plus([0, 0, .14 + tall * s], out, .645 + .195 * s * s)
      return angles(20).map(b => {
        const [u, v] = oval(b, 2.4)
        return plus(plus(middle, out, .055 * (1 - .5 * s) * u), side, (.3 * (1 - s) ** .85 + .025) * v)
      })
    }), gold, { place })
    c.bean(tip, [.095, .095, .095], butter, [0, 0, 0], place)
    c.bean(plus([0, 0, .05], out, .7), i ? [.055, .055, .075] : [.11, .09, .13], i ? ice : velvet, [0, 0, a * 180 / Math.PI + 90], place)
  }
  return c
}

function goggles({ onHead, around }: Shell, lift: number) {
  // The sphere's glass extends higher than the flatter three visors.
  const brow = Math.max(0, lift)
  const leather = paint('satin', [[0, 0x4a1c33], [1, 0x8a3f3f]]), brass = paint('gold', [[0, 0xb8660c], [.6, 0xf2a52c], [1, 0xffdf86]], .03)
  const amber = paint('glass', [[0, 0xff5a1f], [.55, 0xffa62b], [1, 0xffeb9e]], .28), shine = paint('gloss', 0xfffbe6, .8)
  const c = hat()
  for (const side of [-1, 1]) {
    const place: Placement = { at: plus(onHead([side * .5, -1.24, 1.34 + brow]), [0, -.02 - .33 * brow, .02]), turn: [-41, 0, side * 13] }
    const rim: [number, number, Paint][] = [
      [1.02, -.12, leather], [1.14, -.03, leather], [1.12, .06, brass], [1.08, .16, brass], [1, .2, brass], [.9, .17, brass],
      [.85, .11, amber], [.6, .15, amber], [.3, .17, amber], [.04, .175, amber],
    ]
    c.patch(angles(48).map(a => oval(a, 2.2)), (u, v, d) => [.43 * u, -d, .4 * v], rim, { place })
    c.bean([-.14, -.17, .15], [.11, .02, .045], shine, [0, -28, 0], place)
    for (const a of [.6, 2.2, 3.8, 5.4]) c.bean([.46 * Math.cos(a), -.13, .43 * Math.sin(a)], [.034, .034, .034], butter, [0, 0, 0], place)
  }
  c.bean(plus(onHead([0, -1.28, 1.3 + brow]), [0, -.08 - .2 * brow, .08]), [.15, .07, .07], brass, [-41, 0, 0])

  const n = 72
  const path = angles(n).map(a => around(a, .98 + brow, -.3))
  const loop = (thick: number, width: number, lift: number, p: Paint) => c.weave(angles(8).map(s => path.map(({ spot, normal }, j) => {
    const along = unit(plus(path[(j + 1) % n].spot, path[(j + n - 1) % n].spot, -1))
    const [u, v] = oval(s, 3)
    return plus(plus(spot, normal, lift + thick * u), cross(normal, along), width * v)
  })), p, { loop: true, refine: 0 })
  loop(.045, .12, .015, leather)
  loop(.012, .012, .064, custard)
  // The buckle at the back is the reason to turn her round.
  const { spot, normal } = around(Math.PI / 2, .98 + brow, -.3)
  const tilt = Math.asin(normal[2]) * 180 / Math.PI
  c.patch(angles(40).map(a => oval(a, 4)), (u, v, d) => [.2 * u, -d, .16 * v],
    [[1, -.04, brass], [1, .07, brass], [.92, .1, brass], [.66, .1, brass], [.6, .06, plum], [.05, .06, plum]],
    { place: { at: spot, turn: [-tilt, 0, 180] } })
  return c
}

function laurel({ around }: Shell, lift: number) {
  const height = 1.04 + 1.43 * Math.max(0, lift)
  const leaf = paint('gold', [[0, 0xd98a10], [1, 0xffdf6a]], .06), pale = paint('gold', [[0, 0xf2b435], [1, 0xfff1a8]], .08)
  const c = hat()
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + side * (.2 + i * .235)
      const { spot, normal } = around(a, height, -.24)
      const next = around(a + side * .03, height, -.24).spot
      const back = unit(plus(next, spot, -1)), up = unit(cross(normal, plus([0, 0, 0], back, side)))
      for (const row of i === 8 ? [0] : [-1, 1]) {
        const tip = unit(plus(plus(back, up, row * .62), normal, .34)), flat = unit(cross(tip, normal))
        const face = cross(flat, tip), long = .4 - .012 * i
        c.weave([0, .14, .34, .58, .8, 1].map(s => {
          const wide = .115 * Math.sin(Math.PI * Math.min(1, .06 + s * .94)) ** .8 + .006
          const middle = plus(plus(spot, normal, .04), tip, s * long)
          return angles(16).map(b => plus(plus(middle, face, .026 * Math.cos(b)), flat, wide * Math.sin(b)))
        }), row > 0 ? leaf : pale)
      }
    }
  }
  // A ribbon ties the two branches at the back, under her crest.
  sash(c, Array.from({ length: 33 }, (_, i) => around(Math.PI / 2 + 1.1 * (i / 16 - 1), height, -.24)), .015, () => .075, berry)
  const front = around(-Math.PI / 2, height, -.24)
  c.bean(plus(front.spot, front.normal, .09), [.13, .1, .13], berry)
  for (const side of [-1, 1]) c.bean(plus(plus(front.spot, front.normal, .06), [side * .17, 0, .01]), [.06, .06, .06], butter)
  return c
}

function sprout(_: Shell, lift: number) {
  const c = hat(lift)
  const stem = paint('satin', 0x168558)
  const leaf = paint('satin', [[0, 0x009465], [.5, 0x62db58], [1, 0xddff87]])
  c.bean([0, -.77, 1.65], [.39, .31, .12], gold, [18, 0, 0])
  c.bean([-.04, -.77, 1.88], [.068, .068, .3], stem, [3, -9, 0])
  for (const side of [-1, 1]) {
    const place: Placement = { at: [-.075, -.78, 2.03], turn: [side * 8, side < 0 ? -62 : 51, 0], scale: side < 0 ? .85 : 1 }
    c.bean([0, 0, .47], [.28, .14, .54], leaf, [0, 0, 0], place)
    c.bean([0, -.108, .39], [.03, .04, .35], stem, [0, 0, 0], place)
    c.bean([-.13, -.125, .64], [.035, .019, .13], custard, [0, 3, 0], place)
  }
  return c
}

function daisy(_: Shell, lift: number) {
  const c = hat(lift)
  const petal = paint('satin', [[0, 0xffc7d8], [.4, 0xffefd8], [1, 0xfffef3]], .1)
  const centre: Placement = { at: [0, -.99, 1.91], turn: [-16, 11, 0] }
  c.bean([0, -.82, 1.64], [.29, .23, .29], gold)
  for (let k = 0; k < 8; k++) {
    c.bean([0, k % 2 ? .05 : -.05, .43], [.209, .134, .365], petal, [0, 0, 0], [{ turn: [0, k * 45, 0] }, centre])
  }
  c.bean([0, -.14, 0], [.345, .185, .345], gold, [0, 0, 0], centre)
  c.bean([-.117, -.3, .11], [.079, .023, .044], custard, [0, 19, 0], centre)
  return c
}

const hats: Record<string, (shell: Shell, lift: number) => Clay> = { beret, bow, crown, sprout, daisy, goggles, laurel }

export function headwear(accessory: string, chassis: Chassis = 'pip'): Piece[] {
  const make = Object.hasOwn(hats, accessory) ? hats[accessory] : undefined
  const shell = surfaces[chassis]
  return make ? [{ joint: 'hat', parts: make(shell, crownHeight(shell) - height).parts }] : []
}
