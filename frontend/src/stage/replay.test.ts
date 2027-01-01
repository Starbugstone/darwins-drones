import { describe, expect, it } from 'vitest'
import type { Frame, Sample } from '../types'
import {
  describeReplay, emptyPose, fitCave, frameIndex, gateScale, makeCamera, readPose, replayTags, visibleCount, wallAt,
} from './replay'
import { makePip } from './pip'
import { chassis } from '../bot-ui/chassis'
import { colours } from '../bot-ui/colours'
import { insetFit } from './overview'
import { comparisonTags, labelX } from './markers'

const track = [[0, 1, 3, 0, 100], [71, 2, 4, -.6, 90], [150, 1.5, 1, 2, 4]]
const frames: Frame[] = track.map(p => ({
  t: p[0]!, x: p[1]!, y: p[2]!, a: p[3]!, hp: p[4]!, memory: [], rays: [],
}))
const sample: Sample = {
  generation: 1, length: 22, height: 12, gate: 9, finish: 21,
  floor: [[0, 1], [6, 2], [12, 4], [22, 1]],
  roof: [[0, 8], [6, 9], [12, 11], [22, 9]],
  tracks: [track, track.slice(0, 2)],
}
const chamber: Sample = {
  ...sample, length: 96, height: 44, gate: 46, finish: 88,
  floor: [[0, 7], [45, 4], [96, 7]],
  roof: [[0, 29], [48, 37], [96, 31]],
  gateWindow: [20.7, 29.5], finishWindow: [12, 19.1],
}

describe('measured stage', () => {
  it('holds independent observations through irregular timestamps, seeking and end of tape', () => {
    for (const tape of [frames, track]) {
      expect(frameIndex(tape, -1)).toBe(-1)
      expect(frameIndex(tape, 0)).toBe(0)
      expect(frameIndex(tape, 70.99)).toBe(0)
      expect(frameIndex(tape, 71)).toBe(1)
      expect(frameIndex(tape, 5000)).toBe(2)
      expect(frameIndex(tape, 3)).toBe(0)
    }
    expect(frameIndex(sample.tracks[1]!, 5000)).toBe(1)
    expect(frameIndex([], 0)).toBe(-1)
  })

  it('bounds drawing by the visible count and by available tracks', () => {
    expect(visibleCount(sample, 0)).toBe(0)
    expect(visibleCount(sample, 1)).toBe(1)
    expect(visibleCount(sample, 8)).toBe(2)
    expect(visibleCount({ ...sample, tracks: Array(16).fill(track) })).toBe(12)
  })

  it('keeps gate endpoints on measured segments and both axes at the same scale', () => {
    expect(wallAt(sample.floor, sample.gate)).toBe(3)
    expect(wallAt(sample.roof, sample.gate)).toBe(10)
    for (const [w, h] of [[280, 270], [1400, 480]] as const) {
      const view = fitCave(w, h, sample)
      expect(view.x(0)).toBeGreaterThan(36)
      expect(view.x(sample.length)).toBeLessThan(w - 36)
      expect(view.y(11)).toBeGreaterThan(40)
      expect(view.y(1)).toBeLessThan(h - 40)
      expect(view.x(2) - view.x(1)).toBeCloseTo(view.y(1) - view.y(2))
    }
  })

  it.each(chassis)('shows every colour on %s in flight without reshaping the bot', body => {
    const look = { name: 'Pip', chassis: body, palette: 'sunrise', expression: 'smile', accessory: 'none' }
    const reference = makePip(look, true, true)
    expect(reference.parts.map(part => part.joint)).toEqual(expect.arrayContaining(['tail', 'scarf', 'pin']))
    for (const slot of ['palette', 'scarf'] as const) {
      const paints = new Set<string>()
      for (const value of colours[slot]) {
        const mesh = makePip({ ...look, [slot]: value }, true, true)
        expect(mesh.parts).toEqual(reference.parts)
        expect(mesh.positions.length).toBe(reference.positions.length)
        expect(mesh.positions.every((point, i) => point === reference.positions[i])).toBe(true)
        paints.add(Buffer.from(mesh.colors).toString('base64'))
      }
      expect(paints.size).toBe(colours[slot].length)
    }
  })

  it('keeps Pip and all accessories within the fallback portrait', () => {
    for (const accessory of ['none', 'crown', 'beret', 'bow']) {
      const m = makePip({ name: 'Pip', palette: 'sunrise', expression: 'smile', accessory })
      expect(m.positions.every((n, i) => Number.isFinite(n) && (i % 3 === 2 || (n >= 0 && n <= 100)))).toBe(true)
      expect(m.colors.length).toBe(m.positions.length)
      expect(m.indices.every(i => i >= 0 && i < m.positions.length / 3)).toBe(true)
    }
  })
})

describe('illuminated openings', () => {
  const layouts = [[280, 270], [296, 270], [320, 270], [490, 348], [968, 533], [1400, 480]] as const

  it('projects both measured windows without stretching, including Follow and a return to full view', () => {
    for (const [width, height] of layouts) {
      const camera = makeCamera(fitCave(width, height, chamber))
      const pose = { ...emptyPose(), index: 0, x: chamber.gate, y: 25 }
      for (const target of [undefined, pose, { ...pose, x: chamber.finish, y: 12 }, undefined]) {
        camera.focus(target)
        const { view } = camera
        for (const gate of view.gates) {
          const [low, high] = gate.finish ? chamber.finishWindow! : chamber.gateWindow!
          expect(gate.x).toBeCloseTo(view.x(gate.finish ? chamber.finish : chamber.gate))
          expect(gate.top).toBeCloseTo(view.y(high))
          expect(gate.bottom).toBeCloseTo(view.y(low))
          expect(gate.top).toBeGreaterThan(gate.roof)
          expect(gate.bottom).toBeLessThan(gate.floor)
          expect(gate.bottom - gate.top).toBeCloseTo(view.x(high) - view.x(low))
        }
      }
    }
  })

  const starter: Sample = {
    ...chamber, gate: 78, gateWindow: undefined, finishWindow: undefined,
    tracks: [[[0, 60, 21, 0, 100], [150, 59, 21, 0, 100]]],
  }
  const bend: Sample = { ...chamber, gate: 66, tracks: [[[0, 33, 21, 0, 100]]] }

  it('uses the entire local floor-to-roof interval when the course omits its windows', () => {
    const base = fitCave(320, 270, starter)
    for (const g of base.gates) {
      const x = g.finish ? starter.finish : starter.gate
      expect(g.top).toBe(base.y(wallAt(starter.roof, x)))
      expect(g.bottom).toBe(base.y(wallAt(starter.floor, x)))
    }
  })

  it('preserves the full course behind a short route in both the wide view and the inset', () => {
    for (const intro of [starter, bend]) {
      for (const [width, height] of layouts) {
        const base = fitCave(width, height, intro)
        const inset = insetFit(intro, base)
        for (const [x, y] of [...intro.floor, ...intro.roof]) {
          expect(base.x(x!)).toBeGreaterThan(36)
          expect(base.x(x!)).toBeLessThan(width - 36)
          expect(base.y(y!)).toBeGreaterThan(56)
          expect(base.y(y!)).toBeLessThan(height - 45)
          const ix = base.x(x!) * inset.scale + inset.dx, iy = base.y(y!) * inset.scale + inset.dy
          expect(ix).toBeGreaterThan(6)
          expect(ix).toBeLessThan(inset.w - 6)
          expect(iy).toBeGreaterThan(5)
          expect(iy).toBeLessThan(inset.h - 5)
        }
      }
    }
  })

  it('separates adjacent crests and keeps them clear of the viewport, controls and name plates', () => {
    for (const [width, height] of layouts) {
      const camera = makeCamera(fitCave(width, height, starter))
      for (const x of [undefined, 60, 78, 88]) {
        camera.focus(x === undefined ? undefined : { ...emptyPose(), index: 0, x, y: 21 })
        const { view, zoom } = camera
        const s = gateScale(width, zoom > 1) * zoom
        const [a, b] = view.badges
        expect(b!.x - a!.x >= 66 * s || Math.abs(b!.y - a!.y) >= 36 * s).toBe(true)
        for (const [i, badge] of view.badges.entries()) {
          expect(badge.x).toBeCloseTo(view.x(i ? starter.finish : starter.gate))
          if (zoom === 1) {
            expect(badge.opacity).toBeCloseTo(1)
            const label = labelX(camera, badge.x, badge.y)!
            expect(label).toBeGreaterThanOrEqual(38)
            expect(label).toBeLessThanOrEqual(width - 38)
            expect(Math.abs(label - badge.x)).toBeGreaterThan(36 + 33 * s)
          }
          if (!badge.opacity) continue
          expect(badge.x - 33 * s).toBeGreaterThan(0)
          expect(badge.x + 33 * s).toBeLessThan(width)
          expect(badge.y - 17 * s).toBeGreaterThan(0)
          expect(badge.y + 19 * s).toBeLessThan(height)
          if (width <= 320) {
            expect(badge.y - 17 * s).toBeGreaterThan(56)
            expect(badge.y + 19 * s).toBeLessThan(height - 48)
          }
        }
      }
    }
  })
})

describe('recorded comparison', () => {
  const en = { early: 'First', previous: 'Previous', latest: 'Latest', recorded: 'Recorded' }
  const fr = { early: 'Premier', previous: 'Précédent', latest: 'Dernier', recorded: 'Archivé' }
  const landed = { ...emptyPose(), index: 0, x: 10, y: 7 }

  it('updates both identities on the same paused scene, including archived and inherited comparisons', () => {
    const camera = makeCamera(fitCave(336, 270, chamber))
    const tags = comparisonTags()
    for (const words of [en, fr]) {
      for (const inherited of [false, true]) {
        for (const earlierReplay of [false, true, false]) {
          tags.layout(camera, replayTags({ inherited, earlierReplay, replayGeneration: 3 }, words), landed, landed)
          expect(tags.early.text).toBe(inherited ? words.previous : words.early)
          expect(tags.latest.text).toBe(earlierReplay ? words.recorded : words.latest)
        }
      }
    }
    expect(replayTags({}, en).latest).toBe('Recorded')
    tags.layout(camera, fr, landed, emptyPose())
    expect(tags.early.visible).toBe(false)
    expect(tags.latest.visible).toBe(true)
  })

  it('pairs each full title and line style with the final HP of that flight in both languages', () => {
    const run = { finished: false, checkpoint: false, progress: .2, ms: 150, hp: 0, tape: { ...chamber, frames } }
    const stats = { trials: 8, completion: 0, progress: .5, meanHp: 52, medianMs: null }
    const pair = { seed: 725, early: run, latest: { ...run, hp: 67.5 }, earlyStats: stats, latestStats: stats }
    const english = { early: 'First champion · Gen 1', latest: 'Latest champion · Gen 4' }
    const french = { early: 'Champion précédent', latest: 'Dernier vol enregistré · Gén. 3' }
    expect(describeReplay('en', 'Pip', pair, english)).toBe(
      'Recorded flights of Pip in cave 725. First champion · Gen 1, dashed, ended with 0 HP. Latest champion · Gen 4, solid, ended with 67.5 HP.',
    )
    expect(describeReplay('fr', 'Lune', pair, french)).toBe(
      'Vols enregistrés de Lune, grotte 725. Champion précédent en pointillés, 0 PV à la fin. Dernier vol enregistré · Gén. 3 en trait plein, 67,5 PV à la fin.',
    )
  })

  it('keeps both tags outside overlapping and crossing rings, controls and inset at phone widths', () => {
    const tags = comparisonTags()
    for (const width of [280, 296, 320, 336]) {
      const camera = makeCamera(fitCave(width, 270, chamber))
      for (const follow of [false, true]) {
        camera.focus(follow ? landed : undefined)
        const { view } = camera
        for (const dx of [-2, 0, 2]) {
          const other = { ...landed, x: landed.x + dx, y: landed.y + Math.abs(dx) }
          const names = replayTags({ inherited: !!dx, earlierReplay: !!dx, replayGeneration: 1 }, fr)
          tags.layout(camera, names, landed, other)
          const { early, latest } = tags
          expect(Math.abs(early.x - latest.x) >= early.half + latest.half || Math.abs(early.y - latest.y) >= 22).toBe(true)
          for (const tag of [early, latest]) {
            expect(tag.visible).toBe(true)
            expect(tag.x - tag.half).toBeGreaterThan(0)
            expect(tag.x + tag.half).toBeLessThan(width)
            expect(tag.y - 11).toBeGreaterThan(0)
            expect(tag.y + 11).toBeLessThan(270)
            if (tag.x - tag.half < 220) expect(tag.y - 11).toBeGreaterThan(56)
            if (tag.x + tag.half > width - 168) expect(tag.y + 11).toBeLessThan(215)
            if (follow && tag.x - tag.half < 114) expect(tag.y + 11).toBeLessThan(212)
            for (const pilot of [landed, other]) {
              const x = Math.max(0, Math.abs(view.x(pilot.x) - tag.x) - tag.half)
              const y = Math.max(0, Math.abs(view.y(pilot.y) - tag.y) - 11)
              expect(Math.hypot(x, y)).toBeGreaterThan(view.size * .68 + 2)
            }
          }
        }
      }
    }
  })

  it('clears tags for off-camera pilots and leaves identification to the legend when space runs out', () => {
    const tags = comparisonTags()
    const camera = makeCamera(fitCave(280, 270, chamber))
    camera.focus(landed)
    tags.layout(camera, en, landed, { ...landed, x: chamber.finish })
    expect(tags.early.visible).toBe(false)
    camera.focus()
    const atFinish = { ...landed, x: chamber.finish, y: 16 }
    tags.layout(camera, en, atFinish, atFinish)
    expect(tags.early.visible && tags.latest.visible).toBe(false)
  })
})

describe('visual playback', () => {
  it('blends sparse samples across the angular seam without changing input tracks', () => {
    const pose = emptyPose()
    const samples = [[0, 0, 1, 3.1, 100], [100, 4, 5, -3.1, 100]]
    readPose(pose, samples, 50, true)
    expect(pose).toMatchObject({ x: 2, y: 3, index: 0, ended: false })
    expect(pose.angle).toBeCloseTo(Math.PI)
    readPose(pose, samples, 5000, true)
    expect(pose).toEqual({ x: 4, y: 5, angle: -3.1, index: 1, ended: true })
    readPose(pose, samples, 0, true)
    expect(pose).toEqual({ x: 0, y: 1, angle: 3.1, index: 0, ended: false })
  })

  it('keeps exact observations when rays are shown and at damage or missing samples', () => {
    const pose = emptyPose()
    const pair = frames.map(p => ({ ...p, hp: 100 }))
    readPose(pose, pair, 35.5, true)
    expect(pose.x).toBe(1.5)
    readPose(pose, pair, 35.5, false)
    expect(pose.x).toBe(1)
    readPose(pose, frames, 35.5, true)
    expect(pose.x).toBe(1)
    readPose(pose, [[0, 1, 2, 0, 90], [300, 6, 8, .2, 90]], 200, true)
    expect(pose.x).toBe(1)
    readPose(pose, track, -1, true)
    expect(pose.index).toBe(-1)
  })

  it('applies one reversible crop to gates, walls and pilots at every viewport', () => {
    for (const [w, h] of [[280, 270], [336, 270], [968, 533], [1400, 640]] as const) {
      const base = fitCave(w, h, sample)
      const camera = makeCamera(base)
      const pose = emptyPose()
      pose.index = 0
      for (const x of [0, 11, 22, 11, 0]) {
        pose.x = x
        pose.y = wallAt(sample.floor, x)
        camera.focus(pose)
        expect(camera.left).toBeGreaterThanOrEqual(0)
        expect(camera.top).toBeGreaterThanOrEqual(0)
        expect(camera.left + w).toBeLessThanOrEqual(w * camera.zoom)
        expect(camera.top + h).toBeLessThanOrEqual(h * camera.zoom)
        expect(camera.view.x(x)).toBeCloseTo(base.x(x) * camera.zoom - camera.left)
        expect(camera.view.y(pose.y)).toBeCloseTo(base.y(pose.y) * camera.zoom - camera.top)
        expect(camera.view.badges[0]!.x).toBeCloseTo(camera.view.x(sample.gate))
        expect(camera.view.size).toBeGreaterThan(base.size)
      }
      camera.focus()
      expect(camera.zoom).toBe(1)
      expect(camera.view.x(2)).toBe(base.x(2))
      expect(camera.view.y(3)).toBe(base.y(3))
    }
  })
})
