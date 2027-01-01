import { expect, it } from 'vitest'
import type { Parts } from './clay'
import { rewards, starters } from './entitlements'
import { bodyParts } from './bodies'
import { chassis } from '../bot-ui/chassis'
import { surfaces } from './hulls'
import { createFinishes } from './finishes'
import { headwear } from './outfits'
import { knitScarf, onHead, origins, ownScarf, pin, pivot, sharedParts, skeleton, type Joint, type Piece } from './sculpt'

const accessories = [...starters.accessory, ...rewards.filter(({ slot }) => slot === 'accessory').map(({ value }) => value)]
const models = chassis.map(bodyParts)
const pip = [...sharedParts(), ...models[0]]
const everything: [string, Piece[]][] = [
  ['Pip', pip], ['striped scarf', knitScarf()],
  ...chassis.slice(1).map((id, i): [string, Piece[]] => [id, models[i + 1]]),
  ...accessories.filter(id => id !== 'none' && id !== 'scarf').map((id): [string, Piece[]] => [id, headwear(id)]),
  ...starters.scarf.map((id): [string, Piece[]] => [id, ownScarf(id)]),
  ...starters.badge.map((id): [string, Piece[]] => [id, [pin(id)]]),
]

// Compare the width along twelve axes in both views. Translation, uniform
// scaling, paint, ears, wheels, wings and outfits cannot pass this check.
it.each(['head', 'body'])('gives each bare %s its own outline', joint => {
  const outlines = models.map(pieces => {
    const { parts } = pieces.find(part => part.joint === joint)!
    const widths = Array.from({ length: 24 }, (_, i) => {
      const x = i < 12 ? 0 : 2, c = Math.cos(i * Math.PI / 12), s = Math.sin(i * Math.PI / 12)
      let low = Infinity, high = -Infinity
      for (const { positions: p } of parts.values()) for (let k = 0; k < p.length; k += 3) {
        const d = c * p[k + x] + s * p[k + 1]
        low = Math.min(d, low)
        high = Math.max(d, high)
      }
      return high - low
    })
    return widths.map(w => w / Math.max(...widths))
  })
  for (const [i, outline] of outlines.entries()) for (let j = 0; j < i; j++) {
    const differences = outline.map((v, k) => Math.abs(v - outlines[j][k]))
    expect(Math.max(...differences), chassis[i] + ' and ' + chassis[j]).toBeGreaterThan(.08)
  }
})

it.each(chassis)('lays both bow ribbons against the %s shell over the crown', body => {
  const { positions: p } = headwear('bow', body)[0].parts.get('satin')!
  const [dx, dy, dz] = pivot('hat', origins.head)
  const gaps: number[] = []
  for (let i = 0; i < p.length; i += 3) {
    const at = [p[i] + dx, dy - p[i + 2], p[i + 1] + dz]
    if (at[1] < -.25 || at[1] > .8) continue
    const skin = surfaces[body].onHead(at)
    gaps.push(Math.hypot(...at) - Math.hypot(...skin))
  }
  expect(gaps.length).toBeGreaterThan(12 * 16)
  expect(Math.min(...gaps)).toBeGreaterThan(-.025)
  expect(Math.max(...gaps)).toBeLessThan(.075)
})

/** Joins vertices that share a place, whatever they are painted with. */
function weld(parts: Parts, light = true) {
  const ids = new Map<string, number>(), spots: number[][] = [], faces: number[][] = []
  for (const [finish, { positions, indices }] of parts) {
    if (finish === 'aura' && !light) continue
    const local = Array.from({ length: positions.length / 3 }, (_, i) => {
      const spot = positions.slice(i * 3, i * 3 + 3)
      const key = spot.map(v => Math.round(v * 1e5)).join()
      if (!ids.has(key)) ids.set(key, spots.push(spot) - 1)
      return ids.get(key)!
    })
    for (let i = 0; i < indices.length; i += 3) faces.push([local[indices[i]], local[indices[i + 1]], local[indices[i + 2]]])
  }
  return { spots, faces }
}

it.each(everything)('models %s with usable numbers', (_, pieces) => {
  const joints = new Set<string>(skeleton.map(({ joint }) => joint))
  expect(pieces.length).toBeGreaterThan(0)
  for (const { joint, parts } of pieces) {
    expect(joints).toContain(joint)
    for (const [finish, part] of parts) {
      const count = part.positions.length / 3
      expect(part.normals).toHaveLength(count * 3)
      expect(finish === 'coat' ? part.tones : part.gleams).toHaveLength(count)
      if (finish !== 'coat') expect(part.colors).toHaveLength(count * 3)
      for (const values of [part.positions, part.normals, part.colors, part.gleams, part.tones, part.along]) {
        expect(values.every(Number.isFinite)).toBe(true)
      }
      expect(part.indices.every(i => Number.isInteger(i) && i >= 0 && i < count)).toBe(true)
    }
  }
})

// The illustration shows neither side, so each needs details of its own.
it('puts glowing vents and a tail on her back, and lights underneath her', () => {
  const pieces = new Map(pip.map(({ joint, parts }) => [joint, parts]))
  // Three's axes: 1 points up and 2 towards the player.
  function lit(joint: Joint, axis: 1 | 2, beyond: number) {
    const { positions, normals } = pieces.get(joint)!.get('gloss')!
    return normals.some((n, i) => i % 3 === axis && n < -.5 && positions[i] < beyond)
  }
  expect(lit('head', 2, -1.5)).toBe(true)
  expect(skeleton.find(({ joint }) => joint === 'tail')!.position[2]).toBeLessThan(-.9)
  for (const joint of ['body', 'pawL', 'pawR'] as const) expect(lit(joint, 1, -.4), joint).toBe(true)
})

it('keeps the dark vent panel on her back clear of the shell', () => {
  const { positions, indices } = pip.find(({ joint }) => joint === 'head')!.parts.get('satin')!
  const [px, py, pz] = pivot('head', origins.head)
  const gaps: number[] = []
  for (let i = 0; i < indices.length; i += 3) {
    const [x, y, z] = [0, 1, 2].map(k => (positions[indices[i] * 3 + k] + positions[indices[i + 1] * 3 + k] + positions[indices[i + 2] * 3 + k]) / 3)
    // Back to the axes that the head was drawn in.
    const middle = [x + px, py - z, y + pz]
    if (middle[1] > 1.5) gaps.push(Math.hypot(...middle) - Math.hypot(...onHead(middle)))
  }
  expect(gaps.length).toBeGreaterThan(100)
  expect(Math.min(...gaps)).toBeGreaterThan(.004)
})

it('gives every starter a distinct coat and scarf on the turntable', () => {
  const finishes = createFinishes()
  const paints = starters.palette.map(palette => {
    finishes.paint(palette)
    return finishes.trim().getHex()
  })
  expect(new Set(paints).size).toBe(16)
  finishes.paint('future-coat')
  expect(finishes.trim().getHex()).toBe(paints[0])
  const collars = starters.scarf.map(id => ownScarf(id)[0].parts.get('satin')!.colors.join())
  expect(new Set(collars).size).toBe(8)
  finishes.dispose()
})

// Pip starts with a red scarf of her own. The locked one must not pass for it.
it.each<[string, number[]]>([
  ['front', [0, 0, 1]], ['back', [0, 0, -1]], ['left', [-1, 0, 0]], ['right', [1, 0, 0]], ['underside', [0, -1, 0]],
])('keeps her own scarf red and the locked one blue on the %s', (_, [x, y, z]) => {
  /** Whether each painted point that faces this way is more blue than red. */
  const blue = (accessory: string) => [...(accessory === 'scarf' ? knitScarf() : ownScarf()).find(({ joint }) => joint === 'wrap')!.parts.values()]
    .flatMap(({ normals: n, colors }) => Array.from({ length: n.length / 3 }, (_, i) => i * 3)
      .filter(i => n[i] * x + n[i + 1] * y + n[i + 2] * z > .5)
      .map(i => colors[i + 2] > colors[i]))
  const own = blue('none'), locked = blue('scarf')
  expect(own.length).toBeGreaterThan(0)
  expect(own).not.toContain(true)
  expect(locked.filter(Boolean).length).toBeGreaterThan(locked.length / 2)
})

// The player can look from any side, so nothing may be open at the back.
it.each(everything)('closes every surface of %s', (_, pieces) => {
  for (const { joint, parts } of pieces) {
    const edges = new Map<string, number>()
    for (const [a, b, c] of weld(parts).faces) {
      for (const [from, to] of [[a, b], [b, c], [c, a]]) {
        if (from === to) continue
        const key = Math.min(from, to) + '-' + Math.max(from, to)
        edges.set(key, (edges.get(key) ?? 0) + (from < to ? 1 : -1))
      }
    }
    expect([...edges.values()].filter(Boolean).length, joint).toBe(0)
  }
})

it.each(everything)('turns every surface of %s outwards', (_, pieces) => {
  for (const { joint, parts } of pieces) {
    // Patches of light lie flat on the glass and have no inside.
    const { spots, faces } = weld(parts, false)
    if (!faces.length) continue
    const group = spots.map((_, i) => i)
    const root = (i: number): number => {
      while (group[i] !== i) i = group[i] = group[group[i]]
      return i
    }
    for (const [a, b, c] of faces) {
      group[root(b)] = root(a)
      group[root(c)] = root(a)
    }
    const volumes = new Map<number, number>()
    for (const [a, b, c] of faces) {
      const [p, q, r] = [spots[a], spots[b], spots[c]]
      const volume = p[0] * (q[1] * r[2] - q[2] * r[1]) + p[1] * (q[2] * r[0] - q[0] * r[2]) + p[2] * (q[0] * r[1] - q[1] * r[0])
      volumes.set(root(a), (volumes.get(root(a)) ?? 0) + volume / 6)
    }
    expect(Math.min(...volumes.values()), joint).toBeGreaterThan(-1e-5)
  }
})
