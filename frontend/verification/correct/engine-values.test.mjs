import { describe, expect, it } from 'vitest'
import { copy } from '../../src/inspector/copy.ts'
import { labels } from '../../src/setup/labels.ts'
import { flightRadius } from '../../src/stage/hitbox.ts'
import { makeCamera } from '../../src/stage/replay.ts'
import { read } from './sources.mjs'

// The game uses these values. Read them from Rust so a check needs no Wasm build.
function engine(path, pattern) {
  const found = [...read(path).matchAll(pattern)]
  expect(found, `Expected one match for ${pattern} in ${path}. Update the pattern if the code moved.`).toHaveLength(1)
  return Number(found[0][1])
}

const plain = n => n
const world = width => ({ width, height: 600, worldWidth: 6000, worldHeight: 600, route: true, gates: [], badges: [], x: plain, y: plain })

// The camera lags behind a climb by its half height at the current zoom, less Pip's radius.
// Two zooms give two equations, which leave the radius without repeating the camera's own numbers.
function cameraRadius() {
  const [near, far] = [400, 900].map(width => {
    const camera = makeCamera(world(width))
    const pilot = { index: 0, x: 3000, y: 300, angle: 0, ended: false }
    camera.focus(pilot, true)
    return { zoom: camera.zoom, lag: 300 - camera.followY(300, -Infinity) }
  })
  return (near.zoom * near.lag - far.zoom * far.lag) / (far.zoom - near.zoom)
}

describe('values copied from the engine', () => {
  const cave = 'engine/experiment/src/game/cave.rs'
  it.each([
    ['frontend/src/stage/hitbox.ts', () => flightRadius({ x: plain })],
    ['frontend/src/stage/replay.ts', cameraRadius],
  ])('%s uses the contact radius', (path, drawn) => {
    const radius = engine(cave, /\bconst RADIUS: f32 = ([\d.]+);/g)
    expect(drawn(), `${path} must use RADIUS from ${cave}, or Pip draws through the rock. If the camera's vertical limit changed instead, update cameraRadius().`).toBeCloseTo(radius, 6)
  })

  it.each(['en', 'fr'])('the %s reward text gives the checkpoint points', lang => {
    const score = 'engine/experiment/src/score.rs'
    const points = engine(score, /\bweights\.checkpoint \* ([\d.]+) \*/g)
    expect(labels[lang].guide.match(/(\d+) points/)?.[1],
      `Give the checkpoint points from ${score} in frontend/src/setup/labels.ts.`).toBe(String(points))
  })

  it.each([['en', /\boff up to ([\d.]+)/], ['fr', /éteints jusqu’à ([\d,]+)/]])('the %s jet text gives the answer that starts a side jet', (lang, limit) => {
    const motion = 'engine/experiment/src/game/motion.rs'
    const slope = engine(motion, /\bchoice: f32\| \(([\d.]+) \* choice - 1\.0\)\.max\(0\.0\)/g)
    expect(Number(copy[lang].about.output.match(limit)?.[1].replace(',', '.')),
      `Give the limit from powers() in ${motion} in frontend/src/inspector/copy.ts.`).toBe(1 / slope)
  })
})
