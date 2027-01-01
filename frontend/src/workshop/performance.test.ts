import { expect, it, vi } from 'vitest'
import { lineMs, lines, mouthAt, type Line } from './lines'
import { performer, reactions, reactionTo, type Pose, type Scene } from './performance'

const scene = (change: Partial<Scene> = {}): Scene => ({ resting: 'smile', accessory: 'none', yaw: 0, spin: 0, animated: true, ...change })
/** Repeatable draws, so a failure names the same moment every time. */
function dice(seed = 7) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647
}
function play(pip: ReturnType<typeof performer>, ms: number, now = scene(), each?: (pose: Pose, t: number) => void) {
  for (let t = 16; t <= ms; t += 16) {
    const pose = pip.advance(16, now)
    each?.(pose, t)
  }
}
const moving: (keyof Pose)[] = ['lift', 'sway', 'leanX', 'leanZ', 'spin', 'stretch', 'nod', 'turn', 'tilt', 'earL', 'earR',
  'foldL', 'foldR', 'pawLX', 'pawLY', 'pawLZ', 'pawLR', 'pawRX', 'pawRY', 'pawRZ', 'pawRR', 'tail', 'breeze', 'hat', 'light']

it('reacts to what changed, and to nothing else', () => {
  const look = { palette: 'mint', expression: 'smile', accessory: 'none' }
  expect(reactionTo(look, { ...look })).toBeUndefined()
  expect(reactionTo(look, { ...look, accessory: 'crown' })).toBe('wow')
  expect(reactionTo({ ...look, accessory: 'crown' }, look)).toBe('bare')
  expect(reactionTo(look, { ...look, palette: 'orchid' })).toBe('admire')
  expect(reactionTo(look, { ...look, expression: 'wink' })).toBe('cheer')
  expect(reactionTo(look, { ...look, expression: 'wow' })).toBe('wow')
})

it.each(reactions)('speaks once during %s, and her mouth follows the words', name => {
  const said: [Line, number][] = []
  const pip = performer({ say(line, startIn) { said.push([line, startIn]); return 60 } }, dice())
  expect(pip.react(name, true)).toBe(true)
  expect(said).toHaveLength(1)
  const [line, startIn] = said[0]
  let widest = 0
  play(pip, 3000, scene(), (pose, t) => {
    for (const value of Object.values(pose)) expect(Number.isFinite(value)).toBe(true)
    if (pip.doing !== name) return
    // The speaker is 60 ms behind, so the act waits for it.
    const heard = mouthAt(line, t - 60 - startIn)
    if (t > 200) expect(pose.open).toBeCloseTo(heard, 5)
    widest = Math.max(widest, heard)
  })
  expect(widest).toBeGreaterThan(.05)
  expect(said).toHaveLength(1)
  expect(pip.doing).toBeUndefined()
})

it('uses the take the speaker chose for every new phrase and pause', () => {
  for (const body of ['pip', 'scout', 'racer', 'acrobat'] as const) {
    const timings = new Set<string>()
    for (const take of [0, 1, 2]) {
      const pip = performer({ say: () => 0, take }, dice(), () => body)
      pip.react('wow', true)
      const shapes: number[] = []
      play(pip, 625, scene(), (pose, t) => {
        if (t <= 200) return
        expect(pose.open).toBeCloseTo(mouthAt('wow', t - 70, body, take), 5)
        shapes.push(pose.open)
      })
      timings.add(shapes.join(','))
    }
    expect(timings.size).toBe(3)
  }
})

it('sounds delighted by every real change, and only curious about a locked reward', () => {
  const plain = { palette: 'mint', expression: 'smile', accessory: 'none' }, crowned = { ...plain, accessory: 'crown' }
  const changes = [reactionTo(plain, crowned), reactionTo(crowned, plain), reactionTo(plain, { ...plain, palette: 'orchid' }),
    reactionTo(plain, { ...plain, expression: 'wink' }), 'twirl'] as const
  const perform = (name: typeof changes[number]) => {
    const said: Line[] = []
    const pip = performer({ say(line) { said.push(line); return 0 } }, dice())
    let beaming = 0
    pip.react(name!, true)
    play(pip, 2000, scene(), pose => { if (pip.doing === name) beaming = Math.max(beaming, Math.min(pose.arcL, pose.arcR, pose.laugh)) })
    return { said, beaming }
  }
  for (const name of changes) {
    const { said, beaming } = perform(name)
    expect(['wow', 'happy', 'giggle', 'proud'], name).toContain(said[0])
    expect(beaming, name).toBeGreaterThan(.9)
  }
  expect(perform('wish')).toEqual({ said: ['curious'], beaming: 0 })
})

it('lets a new change interrupt, but not a poke in the middle of her delight', () => {
  const pip = performer({ say: () => 0 }, dice())
  pip.react('wow', true)
  play(pip, 200)
  expect(pip.react('boop', true)).toBe(false)
  expect(pip.react('dizzy', true)).toBe(false)
  expect(pip.react('admire', true)).toBe(true)
  expect(pip.doing).toBe('admire')
})

it('keeps herself busy when left alone without chattering', () => {
  const say = vi.fn(() => 0)
  const pip = performer({ say }, dice())
  const seen = new Set<string>()
  let blinks = 0, shut = false
  play(pip, 5 * 60_000, scene({ accessory: 'crown' }), pose => {
    if (pip.doing) seen.add(pip.doing)
    const closed = pose.shutL > .9
    if (closed && !shut) blinks++
    shut = closed
  })
  expect(seen.size).toBeGreaterThan(5)
  expect(blinks).toBeGreaterThan(40)
  // At most one remark every 24 seconds, and never at full volume.
  expect(say.mock.calls.length).toBeGreaterThan(2)
  expect(say.mock.calls.length).toBeLessThanOrEqual(13)
  for (const [, , idle] of say.mock.calls as unknown as [Line, number, boolean][]) expect(idle).toBe(true)
})

it('looks over her shoulder instead of waving at the wall', () => {
  const pip = performer({ say: () => 0 }, dice())
  const seen = new Set<string>()
  play(pip, 3 * 60_000, scene({ yaw: 180 }), () => { if (pip.doing) seen.add(pip.doing) })
  expect(seen).toContain('peek')
  for (const name of ['wave', 'glance', 'show', 'stretch']) expect(seen).not.toContain(name)
})

it.each([120, 180, 240])('shows her face when she peeks with the turntable at %i degrees', yaw => {
  const pip = performer({ say: () => 0 }, dice())
  let away = 180, last = 0, fastest = 0
  play(pip, 3 * 60_000, scene({ yaw }), pose => {
    if (pip.doing === 'peek') {
      const face = Math.cos(yaw * Math.PI / 180 + pose.spin + pose.turn)
      away = Math.min(away, Math.acos(face) * 180 / Math.PI)
    }
    fastest = Math.max(fastest, Math.abs(pose.turn - last))
    last = pose.turn
  })
  expect(away).toBeLessThan(45)
  // She turns her head. It never snaps round between two frames.
  expect(fastest).toBeLessThan(.12)
})

it.each(['pip', 'scout', 'racer', 'acrobat'] as const)('lets the player interrupt a %s peek without snapping back', body => {
  const player = performer({ say: () => 0 }, () => .1, () => body)
  const rear = scene({ yaw: 180 })
  player.advance(2600, rear)
  expect(player.doing).toBe('peek')
  let last = player.advance(700, rear)
  expect(last.spin + last.turn).toBeLessThan(-2.3)
  player.touch()
  play(player, 500, rear, pose => {
    expect(Math.abs(pose.spin - last.spin)).toBeLessThan(.18)
    expect(Math.abs(pose.turn - last.turn)).toBeLessThan(.12)
    last = pose
  })
  expect(last.spin).toBe(0)
})

it('looks towards the cursor only while she faces the player', () => {
  const gaze = (yaw: number) => {
    const pip = performer({ say: () => 0 }, dice())
    let last = 0
    play(pip, 1200, scene({ yaw, look: { x: 1, y: 0 } }), pose => { last = pose.gazeX })
    return last
  }
  expect(gaze(0)).toBeGreaterThan(.6)
  expect(Math.abs(gaze(180))).toBeLessThan(.05)
})

it('changes only her face when motion is off, then returns to the chosen expression', () => {
  const say = vi.fn(() => 90)
  const pip = performer({ say }, dice())
  const quiet = scene({ animated: false, resting: 'wink' })
  play(pip, 60_000, quiet, pose => { for (const key of moving) expect(pose[key]).toBe(0) })
  expect(say).not.toHaveBeenCalled()

  pip.react('wow', false)
  expect(say).toHaveBeenCalledWith('wow', 0, false)
  let surprised = false
  play(pip, 2000, quiet, pose => {
    for (const key of moving) expect(pose[key]).toBe(0)
    surprised ||= pose.wow > .5
  })
  expect(surprised).toBe(true)
  expect(pip.doing).toBeUndefined()
  expect(pip.advance(16, quiet)).toMatchObject({ arcR: 1, wow: 0 })
})

it('finishes a twirl where it began, even when it is cut short', () => {
  const pip = performer({ say: () => 0 }, dice())
  pip.react('twirl', true)
  play(pip, 640)
  pip.react('cheer', true)
  let spin = 9
  play(pip, 200, scene(), pose => { spin = pose.spin })
  expect(spin).toBe(0)
})

it('closes her mouth before and after each line', () => {
  for (const line of Object.keys(lines) as Line[]) {
    expect(mouthAt(line, -1)).toBe(0)
    expect(mouthAt(line, lineMs(line) + 1)).toBe(0)
    for (let t = 0; t < lineMs(line); t += 5) {
      const open = mouthAt(line, t)
      expect(open >= 0 && open <= 1).toBe(true)
    }
  }
})

it('responds to a scarf, a pin and a change of body independently', () => {
  const look = { palette: 'sunrise', expression: 'grin', accessory: 'daisy' }
  expect(reactionTo(look, { ...look, scarf: 'honey' })).toBe('snuggle')
  expect(reactionTo(look, { ...look, badge: 'gem' })).toBe('shine')
  expect(reactionTo(look, { ...look, scarf: 'raspberry', badge: 'star', chassis: 'pip' })).toBeUndefined()
  expect(reactionTo(look, { ...look, chassis: 'scout' })).toBe('listen')
  expect(reactionTo(look, { ...look, chassis: 'racer' })).toBe('dash')
  expect(reactionTo(look, { ...look, chassis: 'acrobat' })).toBe('flourish')
})

it('keeps three gestures and three words between repeats, even when changing hats quickly', () => {
  for (const body of ['pip', 'scout', 'racer', 'acrobat'] as const) {
    const heard: Line[] = [], seen: string[] = []
    const pip = performer({ say(line) { heard.push(line); return 0 } }, dice(), () => body)
    for (let i = 0; i < 25; i++) {
      pip.react(i % 5 ? 'wow' : 'cheer', true)
      seen.push(pip.doing!)
      play(pip, 120)
      const distinct = Math.min(4, i + 1)
      expect(new Set(seen.slice(-4)).size).toBe(distinct)
      expect(new Set(heard.slice(-4)).size).toBe(distinct)
    }
  }
})

it('gives each body a different idle and returns to a still grin with both smiling eyes', () => {
  const poses = new Set<string>()
  for (const body of ['pip', 'scout', 'racer', 'acrobat'] as const) {
    const pip = performer({ say: () => 0 }, dice(), () => body)
    poses.add(JSON.stringify(pip.advance(510, scene())))
    const still = pip.advance(250, scene({ animated: false, resting: 'grin' }))
    expect(still).toMatchObject({ arcL: 1, arcR: 1, laugh: 1 })
    for (const key of moving) expect(still[key]).toBe(0)
  }
  expect(poses.size).toBe(4)
})
