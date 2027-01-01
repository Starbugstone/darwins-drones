import { describe, expect, it, vi } from 'vitest'
import type { Course, Sample } from '../types'
import { sceneryKey } from './cavern'
import { gateCue } from './gates'
import { flightRadius } from './hitbox'
import { crowdOpacity } from './markers'
import { insetFit, overview } from './overview'
import { emptyPose, fitCave, makeCamera, sectionCount } from './replay'
import { scrollingWalls, stripStart } from './scroll'

function route(screens: number): Course & Sample {
  const length = screens * 64
  const checkpoints = Array.from({ length: screens - 1 }, (_, i) => ({
    x: (i + 1) * 64, window: [12 + i, 20 + i] as [number, number],
  }))
  return {
    generation: 1, length, screenWidth: 64, height: 44, timeLimitMs: screens * 6000,
    checkpoints, gate: 64, gateWindow: checkpoints[0]!.window, finish: length - 5, finishWindow: [18, 30],
    floor: [[0, 3], [64, 5], [length, 2]], roof: [[0, 40], [64, 38], [length, 41]],
    tracks: [[[0, 5, 5, 0, 100]]],
  }
}

const layouts = [[280, 270], [335, 270], [968, 533], [1400, 480]] as const
const pose = (x: number, y = 22) => ({ ...emptyPose(), index: 0, x, y })

describe('section camera', () => {
  it('pulls back within the moving wall cache and restores the selected zoom', () => {
    const camera = makeCamera(fitCave(968, 557, route(4)))
    for (const follow of [true, false]) {
      camera.focus(pose(48), follow)
      const normal = camera.zoom
      camera.focus(pose(90), follow, false, 1)
      expect(camera.zoom).toBeLessThan(normal)
      expect(camera.scrolling).toBe(true)
      expect(camera.zoom).toBeGreaterThanOrEqual(.8)
      camera.focus(pose(132), follow)
      expect(camera.zoom).toBe(normal)
    }
  })

  it('keeps badge 01 on the same bank while passing the camera controls and reversing', () => {
    const camera = makeCamera(fitCave(968, 557, route(2)))
    const badge = camera.view.badges[0]!
    camera.focus(pose(31, 14))
    const y = badge.y
    expect(badge.opacity).toBe(0)
    for (const x of [36, 44, 49, 44, 36, 31]) {
      camera.focus(pose(x, 14))
      expect(badge.y).toBeCloseTo(y)
      expect(badge.x).toBeCloseTo(camera.view.x(64))
      if (x === 49) expect(badge.opacity).toBe(1)
    }
  })

  it('keeps scrolling badges on the roof and fades them under controls during pullback', () => {
    const camera = makeCamera(fitCave(968, 557, route(2)))
    for (const amount of [0, .01, .5, 1, .5, .01, 0]) {
      camera.focus(pose(48), false, false, amount)
      expect(camera.view.badges[0].y).toBeLessThan(camera.view.gates[0].floor)
      camera.focus(pose(31, 14), false, false, amount)
      if (amount <= .01) expect(camera.view.badges[0].opacity).toBe(0)
    }
  })

  it('only points beyond the right edge in Follow, using the nearest opening ahead', () => {
    for (const [width, height] of [...layouts, [320, 270] as const]) {
      const camera = makeCamera(fitCave(width, height, route(3)))
      const first = pose(5, 16)
      camera.focus(first)
      expect(gateCue(camera, first, 'en')).toBeUndefined()
      camera.focus(first, false, true)
      expect(gateCue(camera, first, 'fr')).toBeUndefined()
      camera.focus(first, true)
      const cue = gateCue(camera, first, 'en')!
      expect(cue.description).toBe('Checkpoint 01 off screen to the right.')
      expect(cue.angle).toBe(0)
      expect(cue.left).toBeGreaterThan(camera.view.x(first.x))
      expect(cue.left + cue.width).toBeLessThan(width)
      for (const [x, number] of [[66, '02'], [130, 'Arrivée'], [5, '01']] as const) {
        camera.focus(pose(x, 16), true)
        const hint = gateCue(camera, pose(x, 16), 'fr')!
        expect(hint.description).toContain(number)
        expect(hint.description).toContain('hors champ')
      }
      camera.focus(pose(60, 16), true)
      expect(gateCue(camera, pose(60, 16), 'en')).toBeUndefined()
      expect(gateCue(camera, emptyPose(), 'en')).toBeUndefined()
      camera.focus(pose(189), true)
      expect(gateCue(camera, pose(189), 'en')).toBeUndefined()
    }
  })

  it('points up or down for a completely cropped opening in horizontal range at section zoom', () => {
    const camera = makeCamera(fitCave(1280, 270, route(2)))
    const cue = (x: number, y: number, lang: 'en' | 'fr' = 'en') => {
      const pilot = pose(x, y)
      camera.focus(pilot)
      return gateCue(camera, pilot, lang)
    }
    expect(cue(5, 36)).toBeUndefined() // checkpoint still at the right edge
    const below = cue(60, 36)!
    expect(below.description).toBe('Checkpoint 01 off screen below.')
    expect(below.angle).toBeCloseTo(Math.PI / 2)
    expect(below.y + 14).toBeLessThan(270 - 73)
    expect(cue(60, 27)).toBeUndefined() // part of the window remains visible
    expect(cue(66, 36)).toBeUndefined() // the finish is still in the next view
    const above = cue(122, 5, 'fr')!
    expect(above.description).toBe('Arrivée hors champ en haut.')
    expect(above.angle).toBeCloseTo(-Math.PI / 2)
    expect(above.y - 14).toBeGreaterThan(73)
    camera.focus(pose(122, 5), false, true)
    expect(gateCue(camera, pose(122, 5), 'fr')).toBeUndefined()
    // The full map still fits the 44-unit plane with its original 64px borders.
    expect(camera.zoom).toBeCloseTo((270 - 108) / (44 * 20 + 2 * 64))
    expect(cue(60, 36)).toEqual(below)
  })

  it('identifies vertically cropped gates by their measured window, independently of badge visibility', () => {
    const camera = makeCamera(fitCave(968, 557, route(2)))
    for (const [y, sign] of [[36, 1], [3, -1]] as const) {
      const pilot = pose(60, y)
      camera.focus(pilot, true)
      const cue = gateCue(camera, pilot, 'en')!
      expect(cue.angle).toBeCloseTo(sign * Math.PI / 2)
      expect(cue.y - 14).toBeGreaterThan(66)
      expect(cue.y + 14).toBeLessThan(557 - 66)
      camera.focus(pose(5, y), true)
      expect(gateCue(camera, pose(5, y), 'en')!.angle).toBeCloseTo(sign * Math.PI / 4)
    }
  })

  it('keeps the finish indicator clear of Pip all the way to the end of the cave', () => {
    const seen = { follow: 0, section: 0, left: 0 }
    for (const [width, height, follow] of [[280, 270, true], [320, 270, true], [360, 480, true], [968, 557, true], [1280, 270, false]] as const) {
      const camera = makeCamera(fitCave(width, height, { ...route(2), finishWindow: [8, 14] }))
      for (const y of [16, 20, 26, 32]) for (let x = 66; x <= 126.75; x += .25) {
        const pilot = pose(x, y)
        camera.focus(pose(x, y + 2), follow)
        const cue = gateCue(camera, pilot, 'fr')
        if (!cue) continue
        expect(cue.label).toBe('Arrivée')
        const { view } = camera, radius = flightRadius(view), at = view.x(x)
        const beside = cue.left > at + radius || cue.left + cue.width < at - radius
        const above = Math.abs(view.y(y) - cue.y) > radius + 14
        expect(beside || above, `${width}x${height} at ${x}, ${y}`).toBe(true)
        expect(cue.left).toBeGreaterThanOrEqual(10)
        expect(cue.left + cue.width).toBeLessThanOrEqual(width - 10)
        seen[follow ? 'follow' : 'section']++
        if (cue.left + cue.width < at) seen.left++
      }
    }
    expect(seen.follow).toBeGreaterThan(0)
    expect(seen.section).toBeGreaterThan(0)
    // Without close-up the last screen stops at the wall, so the plate has to move over.
    expect(seen.left).toBeGreaterThan(0)
  })

  it('shows all of Pip with room around her in close-up, from one end wall to the other', () => {
    for (const [width, height] of [[280, 270], [320, 333], [360, 528], [390, 600], [740, 241], [968, 557], [1920, 900]] as const) {
      for (const n of [2, 6]) {
        const camera = makeCamera(fitCave(width, height, route(n)))
        for (let x = 1.25; x <= n * 64 - 1.25; x += .5) {
          camera.focus(pose(x), true)
          const { view } = camera, radius = flightRadius(view), at = view.x(x)
          const room = Math.min(at - radius, width - at - radius)
          expect(room, `${width}x${height}, ${n} sections, x ${x}`).toBeGreaterThanOrEqual(40)
          // She leaves the middle only near the ends, and the view stops there.
          expect(view.x(0)).toBeLessThanOrEqual(Math.max(56, width * .16) + .001)
          expect(view.x(n * 64)).toBeGreaterThanOrEqual(width - Math.max(56, width * .16) - .001)
        }
      }
    }
  })

  it('outlines only the current screen in either language, including after a backward seek', () => {
    const ink = {
      scale() {}, translate() {}, beginPath() {}, roundRect() {}, lineTo() {}, closePath() {}, clip() {},
      fill() {}, stroke() {}, strokeRect: vi.fn(), fillRect: vi.fn(),
    }
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ink }) })
    try {
      for (const [width, height, n] of [[320, 270, 2], [280, 270, 6], [968, 557, 4]] as const) {
        const tape = route(n)
        const camera = makeCamera(fitCave(width, height, tape))
        const draw = overview(tape, camera)
        const ctx = { ...ink, save() {}, restore() {}, drawImage() {}, rect() {}, arc() {},
          fillText: vi.fn(), strokeRect: vi.fn(), fillRect: vi.fn() }
        let start = 0
        for (const x of [5, 64, 5]) {
          const pilot = pose(x)
          camera.focus(pilot)
          const label = x === 5 ? `Screen 1/${n}` : `Écran 2/${n}`
          const language = x === 5 ? 'en' : 'fr'
          expect(draw(ctx as unknown as CanvasRenderingContext2D, [pilot], 1, false, language)).toBe(label)
          expect(ctx.fillText.mock.lastCall![0]).toBe(label)
          expect(ctx.fillRect).toHaveBeenCalledOnce() // only the camera footprint
          const [left, , w] = ctx.strokeRect.mock.calls[0]!
          if (!start) start = left
          if (x === 5) expect(left).toBe(start)
          else expect(left).toBeGreaterThan(start + w)
          ctx.fillRect.mockClear()
          ctx.strokeRect.mockClear()
        }
      }
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('softens close neighbours without hiding them or dimming the whole fleet', () => {
    for (const r of [6.25, 16, 41]) {
      expect(crowdOpacity(0, r)).toBeGreaterThan(0)
      expect(crowdOpacity(r, r)).toBeLessThan(crowdOpacity(2 * r, r))
      expect(crowdOpacity(2 * r, r)).toBeLessThan(1)
      expect(crowdOpacity(4 * r + 10, r)).toBe(1)
    }
  })

  it('limits Follow lag on a fast climb or descent without changing the displayed pose', () => {
    for (const [w, h] of [...layouts, [320, 270] as const]) {
      const camera = makeCamera(fitCave(w, h, route(2)))
      for (const sign of [-1, 1]) {
        const lead = pose(5, 22)
        const y = camera.followY(lead.y, lead.y + sign * 12 * .32)
        camera.focus({ ...lead, y }, true)
        const { view } = camera
        const radius = view.x(1.25) - view.x(0)
        expect(view.y(lead.y) - radius).toBeGreaterThan(76)
        expect(view.y(lead.y) + radius).toBeLessThan(h - 76)
        expect(camera.followY(22, 22.1)).toBe(22.1)
      }
    }
  })

  it('clears the portrait and inset on short stages without jumping at mid-height', () => {
    const tape = { ...route(2), floor: [[0, .5], [128, .5]], roof: [[0, 43.5], [128, 43.5]] }
    for (const [w, h] of [[844, 208], [844, 270], [1280, 270], [1920, 270], [1280, 379]] as const) {
      const camera = makeCamera(fitCave(w, h, tape))
      const { view } = camera
      for (const y of [1.75, 9, 22, 36, 42.25]) {
        for (const follow of [false, true]) {
          camera.focus(pose(5, follow ? camera.followY(y, 22) : y), follow)
          if (follow) expect(camera.zoom).toBeGreaterThan(1)
          else expect(view.x(64) - view.x(0)).toBeCloseTo(w)
          const r = view.x(1.25) - view.x(0)
          expect(view.y(y) - view.y(y + 1.25)).toBeCloseTo(r)
          expect(view.y(y) - r).toBeGreaterThan(76)
          expect(view.y(y) + r).toBeLessThan(h - 76)
          expect(camera.top).toBeGreaterThanOrEqual(0)
          expect(camera.top + h).toBeLessThanOrEqual(camera.base.worldHeight * camera.zoom)
        }
      }
      camera.focus(pose(5, 21.999))
      const before = camera.top
      camera.focus(pose(5, 22.001))
      expect(Math.abs(camera.top - before)).toBeLessThanOrEqual(.002 * w / 64 + 1e-8)
    }
  })

  it('extends the course by one screen per section and crosses a join continuously in either direction', () => {
    for (const [w, h] of layouts) {
      const first = makeCamera(fitCave(w, h, route(2)))
      first.focus(pose(49))
      for (const n of [2, 3, 6]) {
        const camera = makeCamera(fitCave(w, h, route(n)))
        const { base, view } = camera
        expect(base.worldWidth).toBe(w * n)
        camera.focus(pose(5))
        expect(camera.left).toBe(0)
        expect(view.x(64) - view.x(0)).toBeCloseTo(w)
        expect(view.y(0) - view.y(1)).toBeCloseTo(w / 64)
        camera.focus(pose(49))
        expect(camera.left).toBeCloseTo(first.left)
        expect(view.y(5)).toBeCloseTo(first.view.y(5))
        for (const x of [63.99, 64, 64.01, 64, 63.99]) {
          camera.focus(pose(x))
          expect(view.x(x)).toBeCloseTo(w * .36)
          expect(view.gates[0]!.x).toBeCloseTo(w * (.36 + (64 - x) / 64))
        }
        camera.focus(pose(n * 64 - 5))
        expect(camera.left).toBeCloseTo(w * (n - 1))
      }
    }
  })

  it('keeps the contact disc in frame and the measured openings aligned through zoom, full view and reverse seeks', () => {
    const tape = route(6)
    for (const [w, h] of layouts) {
      const camera = makeCamera(fitCave(w, h, tape))
      const { view } = camera
      const inset = insetFit(tape, camera.base)
      const gates = [...tape.checkpoints!, { x: tape.finish, window: tape.finishWindow }]
      expect(view.gates).toHaveLength(gates.length)
      for (const target of [pose(1.25, 4.5), pose(201, 37), pose(382.75, 4), pose(95, 34)]) {
        for (const mode of ['section', 'follow', 'full', 'section']) {
          camera.focus(target, mode === 'follow', mode === 'full')
          expect(camera.scrolling).toBe(mode !== 'full')
          const r = view.x(1.25) - view.x(0)
          expect(view.y(0) - view.y(1.25)).toBeCloseTo(r)
          expect(view.x(target.x) - r).toBeGreaterThanOrEqual(-1e-8)
          expect(view.x(target.x) + r).toBeLessThanOrEqual(w + 1e-8)
          expect(view.y(target.y) - r).toBeGreaterThan(0)
          expect(view.y(target.y) + r).toBeLessThan(h)
          if (mode === 'full') {
            expect(view.x(0)).toBeGreaterThan(0)
            expect(view.x(tape.length)).toBeLessThan(w)
          }
          for (const [i, gate] of gates.entries()) {
            const opening = view.gates[i]!
            expect(opening.x).toBeCloseTo(view.x(gate.x))
            expect(opening.top).toBeCloseTo(view.y(gate.window![1]))
            expect(opening.bottom).toBeCloseTo(view.y(gate.window![0]))
            expect(opening.finish).toBe(i === gates.length - 1)
            expect(view.badges[i]!.x).toBeCloseTo(opening.x)
            const ix = camera.base.x(gate.x) * inset.scale + inset.dx
            expect(ix).toBeGreaterThan(0)
            expect(ix).toBeLessThan(inset.w)
          }
        }
      }
    }
  })

  it('distinguishes later apertures on a reroll and respects starter and legacy openings', () => {
    const tape = route(3)
    const previous = sceneryKey(tape)
    tape.checkpoints![1]!.window = [23, 30]
    expect(sceneryKey(tape)).not.toBe(previous)
    const starter = { ...tape, gateWindow: undefined, finishWindow: undefined, checkpoints: [{ x: 64 }, { x: 128 }] }
    for (const g of fitCave(320, 270, starter).gates) {
      expect(g.top).toBe(g.roof)
      expect(g.bottom).toBe(g.floor)
    }
    const room = { ...tape, screenWidth: undefined, checkpoints: undefined }
    expect(sectionCount(room)).toBe(1)
    expect(fitCave(320, 270, room).gates).toHaveLength(2)
    expect(makeCamera(fitCave(320, 270, room)).scrolling).toBe(false)
  })
})

describe('rolling wall buffer', () => {
  it('covers the crop with two screens and does not refill on a reversal at a join', () => {
    for (const [w] of layouts) {
      let start: number | undefined
      for (const zoom of [1, 2.45, 1]) {
        for (const x of [0, .35, 1.01, 1, .99, 3.73, 4, .45, 0]) {
          const previous: number | undefined = start
          start = stripStart(start, w, 6 * w, w * x * zoom, zoom)
          expect(start).toBeGreaterThanOrEqual(0)
          expect(start).toBeLessThanOrEqual(4 * w)
          expect(start).toBeLessThanOrEqual(w * x)
          expect(start + 2 * w).toBeGreaterThanOrEqual(w * (x + 1 / zoom))
          if (x === .99 || x === 1) expect(start).toBe(previous)
        }
      }
    }
  })

  it('blits overlapping pixels exactly and repaints a fixed full view only once', () => {
    const camera = makeCamera(fitCave(335, 270, route(6)))
    const canvas = { width: 0, height: 0, style: {} }
    const tiles: number[] = [], shifts: number[] = []
    const noop = () => {}
    const ctx = {
      canvas, save: noop, restore: noop, beginPath: noop, rect: noop, clip: noop,
      setTransform: noop, resetTransform: noop, clearRect: noop,
      drawImage: (_: unknown, x: number) => shifts.push(x),
    } as unknown as CanvasRenderingContext2D
    let maps = 0
    const draw = scrollingWalls(ctx, camera, 1.75, (_, x) => tiles.push(x), () => maps++)
    for (const x of [5, 30, 63, 64, 65, 87, 90, 86]) {
      camera.focus(pose(x))
      draw()
    }
    expect(tiles).toEqual([0, 335, 670])
    expect(shifts).toEqual([-canvas.width / 4])
    expect(Number.isInteger(shifts[0])).toBe(true)
    camera.focus(pose(280), false, true)
    draw()
    draw()
    expect(maps).toBe(1)
    camera.focus(pose(5))
    draw()
    expect(tiles.slice(-2)).toEqual([0, 335])
  })
})
