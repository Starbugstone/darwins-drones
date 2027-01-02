import { describe, expect, it } from 'vitest'
import { firstBrainMark } from '../../src/bot-store/firstBrain.ts'
import { checkpointVersion } from '../../src/bot-store/metadata.ts'
import { longestFrames, longestMs } from '../../src/brain-data/comparison.ts'
import { dimensions, layout, parameterCount } from '../../src/brain-data/shape.ts'
import { copy } from '../../src/inspector/copy.ts'
import { extraPoints, spread } from '../../src/setup/extras.ts'
import { maximumRoomSeconds, roomKinds } from '../../src/rooms.ts'
import { points } from '../../src/cards/plan.ts'
import { flightRadius } from '../../src/stage/hitbox.ts'
import { makeCamera } from '../../src/stage/replay.ts'
import { words } from '../../src/cards/words.ts'
import { returnCost, screenMs } from '../parity/route.mjs'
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

  // The size of the memory is written once on each side. A brain of another size can't fly here.
  it('frontend/src/brain-data/shape.ts gives the network its engine flies', () => {
    const preset = 'engine/neural/src/lib.rs'
    const found = [...read(preset).matchAll(/\bpub type GameV\d+ = Preset<([\d, ]+), true>;/g)]
    expect(found, `Expected one game preset in ${preset}. Update the pattern if the code moved.`).toHaveLength(1)
    expect([layout, ...dimensions], `Give the game preset from ${preset}.`).toEqual(found[0][1].split(',').map(Number))
  })

  it('the browser only recovers bodies from the current save format', () => {
    const checkpoint = 'engine/experiment/src/checkpoint.rs'
    expect(checkpointVersion, `Give VERSION from ${checkpoint}, or an older bot opens as a damaged save.`)
      .toBe(engine(checkpoint, /\bconst VERSION: u8 = (\d+);/g))
  })

  it('the challenge request fixture uses the current brain size and kind', () => {
    const browser = 'backend/tests/Browser.php'
    const checkpoint = 'engine/experiment/src/checkpoint.rs'
    const motion = engine(checkpoint, /motion: (\d+),/g)
    const inputs = engine(checkpoint, /input_order: (\d+),/g)
    expect(engine(browser, /const BRAIN_BYTES = (\d+);/g)).toBe(parameterCount * 4)
    expect(read(browser)).toContain(`const BRAIN_KIND = 'motion ${motion}, inputs ${inputs}, network ${layout}'`)
  })

  it('the guide and the browser checks give the flight time of the engine', () => {
    const route = 'engine/experiment/src/game/route.rs'
    const seconds = engine(route, /\bconst SECONDS_PER_SCREEN: u32 = (\d+);/g)
    expect(screenMs, `Give the time from ${route} in frontend/verification/parity/route.mjs.`).toBe(seconds * 1000)
    const rows = [...read('docs/training/levels.md').matchAll(/^\| \d[^|]*\| (\d) \| \d \| (\d+) seconds \|$/gm)]
    expect(rows.map(([, screens, limit]) => [Number(screens), Number(limit)]),
      `Give ${seconds} seconds per screen in the table of docs/training/levels.md.`).toEqual([2, 3, 4, 5, 6].map(n => [n, n * seconds]))
  })

  it('room reward cards use the engine’s gate times and vertical course order', () => {
    const build = read('engine/experiment/src/game/rooms/build.rs')
    const plan = read('engine/experiment/src/game/rooms/plan.rs')
    const name = kind => kind.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()
    const easy = new Map()
    for (const [, kinds, base, step] of build.matchAll(/^ +([A-Za-z |]+) => (\d+) \+ (\d+) \* difficulty,/gm)) {
      for (const kind of kinds.trim().split(' | ').map(name)) {
        const gates = ['hook-up', 'hook-down', 'zigzag'].includes(kind) ? 3 : 1
        easy.set(kind, gates * Number(base))
        for (const [rank, difficulty] of ['easy', 'medium', 'hard'].entries()) {
          const room = { kind, difficulty }
          expect(maximumRoomSeconds({ rooms: 2, plan: [room, room] }), kind + ' ' + difficulty)
            .toBe(2 * gates * (Number(base) + rank * Number(step)))
        }
      }
    }
    expect([...easy.keys()].sort()).toEqual([...roomKinds].sort())
    const ladder = plan.match(/const KINDS: \[Kind; MAX_ROOMS\] = \[([^\]]+)\]/)[1]
    const times = [...ladder.matchAll(/Kind::(\w+)/g)].map(([, kind]) => easy.get(name(kind)))
    expect(times).toHaveLength(6)
    for (let rooms = 2; rooms <= times.length; rooms++) {
      expect(maximumRoomSeconds({ rooms })).toBe(times.slice(-rooms).reduce((sum, t) => sum + t, 0))
    }
  })

  it('frontend/src/brain-data/comparison.ts accepts the longest flight of the engine', () => {
    const route = 'engine/experiment/src/game/route.rs', game = 'engine/experiment/src/game.rs'
    const seconds = engine(route, /\bconst SECONDS_PER_SCREEN: u32 = (\d+);/g) * engine(route, /\bconst MAX_SCREENS: usize = (\d+);/g)
    const frames = engine(game, /\bconst FRAME_TICKS: u32 = TICKS_PER_SECOND \/ (\d+);/g)
    expect([longestMs, longestFrames], `Give the longest flight from ${route}, or the page refuses it as damaged.`)
      .toEqual([seconds * 1000, seconds * frames + 1])
  })

  it('frontend/src/bot-store/firstBrain.ts finds the first brain that the engine wrote', () => {
    const checkpoint = 'engine/experiment/src/checkpoint.rs'
    const mark = read(checkpoint).match(/\bconst FIRST_MARK: &\[u8; 4\] = b"(..)\\xff\\xff";/)
    expect(mark, `Expected FIRST_MARK in ${checkpoint}. Update the pattern if the code moved.`).not.toBeNull()
    expect(firstBrainMark, `Give FIRST_MARK from ${checkpoint}, or a full browser drops the training with the copy.`)
      .toEqual([...Buffer.from(mark[1]), 255, 255])
  })

  it.each(['en', 'fr'])('the %s reward text gives the checkpoint points', lang => {
    const score = 'engine/experiment/src/score.rs'
    const amount = engine(score, /\bweights\.checkpoint \* ([\d.]+) \*/g)
    const cost = engine(score, /\bconst BACKTRACK: f64 = ([\d.]+);/g)
    expect(returnCost).toBe(cost)
    expect(words[lang].backtrack).toContain(cost.toLocaleString(lang))
    const share = lang === 'en' ? 'shared between all gates' : 'à partager entre toutes les portes'
    expect(points('checkpoint', 1, lang, { version: 4, screens: 3, seed: 1 })).toBe(`+${amount} ${share}`)
  })

  it('frontend/src/setup/extras.ts gives the points of the extra rewards', () => {
    const score = 'engine/experiment/src/score.rs'
    const points = name => engine(score, new RegExp(`\\bconst ${name}: f64 = (-?[\\d.]+);`, 'g'))
    const jet = { points: points('JET'), limit: points('LIMIT') }
    const expected = {
      impact: { points: -points('TECHNIQUE') }, speed: { points: points('TECHNIQUE') }, launch: { points: points('TECHNIQUE') }, glide: { points: points('TECHNIQUE') }, turn: { points: -points('TECHNIQUE') }, clean: { points: points('TECHNIQUE') }, fast: { points: points('TECHNIQUE') },
      miss: { points: points('MISS') }, centre: { points: points('CENTRE') },
      near: { points: points('NEAR'), limit: points('LIMIT') }, idle: { points: points('IDLE'), limit: points('LIMIT') },
      detour: { points: points('DETOUR') }, up: jet, down: jet, left: jet, right: jet,
      jumpy: { points: points('JUMPY'), limit: points('LIMIT') },
      height: { points: points('HEIGHT') }, dance: { points: points('HOP'), limit: points('DANCE') },
    }
    const shown = Object.fromEntries(Object.entries(extraPoints).map(([key, { per: _, ...value }]) => [key, value]))
    expect(shown, `Give the points from ${score}, or the page promises other ones.`).toEqual(expected)
  })

  it('frontend/src/setup/extras.ts spreads the points over the reward reference duration of the engine', () => {
    const game = 'engine/experiment/src/game'
    const usual = engine(`${game}/habits.rs`, /\bconst USUAL_SECONDS: f32 = (\d+)\.0;/g)
    const single = engine(`${game}.rs`, /\bconst TIMEOUT_TICKS: u32 = (\d+) \* TICKS_PER_SECOND;/g)
    const screen = engine(`${game}/habits.rs`, /\bconst REFERENCE_SCREEN_SECONDS: u32 = (\d+);/g)
    // An engine test compares this one with the caves it draws.
    const room = engine(`${game}/room_trial/tests/habits.rs`, /\bconst SECONDS_PER_ROOM: f32 = (\d+)\.0;/g)
    expect([undefined, { screens: 2 }, { screens: 6 }, { rooms: 2 }, { rooms: 6 }].map(spread),
      `Give the flight times from ${game}, or the page promises other points.`)
      .toEqual([single, 2 * screen, 6 * screen, 2 * room, 6 * room].map(seconds => usual / seconds))
  })

  it.each([['en', /From −([\d.]+)/], ['fr', /Entre −([\d,]+)/]])('the %s jet text gives the answer that starts a jet', (lang, limit) => {
    const motion = 'engine/experiment/src/game/motion.rs'
    const neutral = engine(motion, /const NEUTRAL: f32 = ([\d.]+)/g)
    expect(Number(copy[lang].about.output.match(limit)?.[1].replace(',', '.')),
      `Give the limit from thrust() in ${motion} in frontend/src/inspector/copy.ts.`).toBe(neutral)
  })
})

it('offers exactly the bodies and handling values that fly in Rust', async () => {
  const { robots } = await import('../../src/bot-ui/chassis.ts')
  const rows = [...read('engine/experiment/src/game/motion.rs').matchAll(/Self::(\w+) => \(([\d.]+), ([\d.]+), ([\d.]+)\),/g)]
  expect(rows).toHaveLength(Object.keys(robots).length)
  for (const [, id, push, response, harm] of rows) {
    expect(robots[id.toLowerCase()]).toMatchObject({ push: +push, response: +response, harm: +harm })
  }
})
