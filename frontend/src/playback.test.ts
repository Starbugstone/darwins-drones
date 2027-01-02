import { createPinia, setActivePinia } from 'pinia'
import { expect, it, onTestFinished, vi } from 'vitest'
import { effectScope, h, nextTick, ref, toRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { frameAt } from './activity/measurements'
import Activity from './components/Activity.vue'
import GroupControls from './components/GroupControls.vue'
import ReplayTimeline from './components/ReplayTimeline.vue'
import LatestReplay from './components/LatestReplay.vue'
import Results from './components/Results.vue'
import Stage from './components/Stage.vue'
import { usePlayback } from './playback'
import { replayLabels, stillFlying } from './replayLabels'
import { startTraining } from './runtime'
import { useSession } from './session'
import { watchFlightAudio } from './stage/flightAudio'
import type { StageProps } from './stage/replay'
import { defaultConfig, type Comparison, type Frame, type Run } from './types'

vi.mock('./runtime', () => ({
  startTraining: vi.fn(() => ({ setVisible: vi.fn(), stop: vi.fn(), pause: vi.fn(), resume: vi.fn() })),
}))
vi.mock('./stage/stage', () => ({ createStage: vi.fn() }))

function pair(ms: number, hp: number): Comparison {
  const flight = (hp: number, ms: number): Run => ({
    finished: false, checkpoint: false, progress: hp / 100, hp, ms,
    tape: {
      length: 128, screenWidth: 64, height: 44, gate: 64, finish: 123, roof: [], floor: [],
      frames: [0, ms / 2, ms].map((t): Frame => ({
        t, x: t / 10, y: 1, a: 0, hp, rays: [], memory: [hp / 100], choices: t ? [hp / 100, .2] : [0, 0],
      })),
    },
  })
  const stats = { trials: 8, meanHp: hp, medianMs: null, progress: .5, completion: 0 }
  return {
    seed: 51, early: flight(hp + 1, ms / 2), latest: flight(hp, ms),
    earlyStats: { ...stats, meanHp: hp + 1 }, latestStats: stats,
  }
}

function setup() {
  let frame: FrameRequestCallback | undefined
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    expect(frame).toBeUndefined()
    frame = callback
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => { frame = undefined })
  const tick = (now: number) => {
    const callback = frame!
    frame = undefined
    callback(now)
  }
  setActivePinia(createPinia())
  const session = useSession()
  const scope = effectScope()
  onTestFinished(() => {
    scope.stop()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })
  const reduced = ref(false)
  const screen = ref(true)
  const auto = ref(true)
  const view = scope.run(() => usePlayback(session, toRef(session, 'visible'), reduced, screen, false, auto))!
  session.start(defaultConfig())
  const send = (generation: number, comparison?: Comparison, done = false) => {
    vi.mocked(startTraining).mock.lastCall![2]({
      generation, evaluated: 0, population: 256, done, comparison,
      summary: { best: generation * 10, median: 1, meanHp: 1, progress: .1, completion: 0, terms: {} },
    })
  }
  const first = pair(1000, 72)
  send(2, first)
  view.comparing.value = true
  return { view, session, first, send, tick, screen, reduced, auto, scope, queued: () => !!frame }
}

function group(generation: number) {
  return {
    generation, length: 128, screenWidth: 64, height: 44, gate: 64, finish: 123, roof: [], floor: [],
    tracks: [[[0, 0, 1, 0, 100], [1000, 60, 1, 0, 72]]],
  }
}

async function openGroup() {
  const playback = setup()
  playback.session.sample = group(2)
  playback.view.comparing.value = false
  await nextTick()
  return playback
}

it('holds a group scrubbed to the last frame until Replay or Show latest group', async () => {
  const { view, session, reduced, queued, tick } = await openGroup()
  const first = session.sample
  view.camera.value.follow = true
  view.seek(view.duration.value)
  await nextTick()
  session.sample = group(3)
  await nextTick()
  expect(view.sample.value).toBe(first)
  expect(view.pending.value).toBe(true)
  for (const enabled of [true, false]) {
    reduced.value = enabled
    await nextTick()
    expect(view.sample.value).toBe(first)
    expect(view.timeMs.value).toBe(1000)
    expect(view.camera.value.follow).toBe(true)
    expect(queued()).toBe(false)
  }

  view.toggle()
  await nextTick()
  expect(view.timeMs.value).toBe(0)
  tick(0)
  tick(250)
  expect(view.sample.value).toBe(first)
  expect(view.timeMs.value).toBe(250)
  view.seek(view.duration.value)
  session.sample = group(4)
  await nextTick()
  expect(view.sample.value).toBe(first)
  view.latest()
  await nextTick()
  expect(view.sample.value?.generation).toBe(4)
  expect(view.pending.value).toBe(false)
  expect(view.timeMs.value).toBe(0)
  expect(queued()).toBe(false)
})

it.each([false, true])('advances to a late group after a natural finish with training pause set to %s', async paused => {
  const { view, session, queued, tick } = await openGroup()
  tick(0)
  tick(500)
  tick(1000)
  await nextTick()
  expect(queued()).toBe(false)
  if (paused) session.pause()
  session.sample = group(3)
  await nextTick()
  if (paused) {
    expect(view.sample.value?.generation).toBe(2)
    expect(view.timeMs.value).toBe(1000)
    expect(queued()).toBe(false)
    session.resume()
    await nextTick()
  }
  expect(view.sample.value?.generation).toBe(3)
  expect(view.timeMs.value).toBe(0)
  expect(queued()).toBe(true)
})

it('shows a lead finish before the next group and cancels the handover on a seek', async () => {
  const { view, session, queued, tick } = await openGroup()
  session.sample = { ...group(3), leadEvents: [{ t: 1000, kind: 'finish' }] }
  view.latest()
  await nextTick()
  session.sample = group(4)
  await nextTick()
  tick(0)
  tick(500)
  tick(1000)
  await nextTick()
  expect(view.sample.value?.generation).toBe(3)
  expect(view.timeMs.value).toBe(1000)
  expect(view.playing.value).toBe(false)
  expect(queued()).toBe(true)
  tick(1250)
  expect(view.endingAge.value).toBe(250)
  expect(view.timeMs.value).toBe(1000)
  view.seek(300)
  await nextTick()
  expect(view.endingAge.value).toBeUndefined()
  expect(queued()).toBe(false)
  expect(view.sample.value?.generation).toBe(3)
  expect(view.timeMs.value).toBe(300)
  view.toggle()
  await nextTick()
  tick(3000)
  tick(3700)
  await nextTick()
  tick(3900)
  tick(4100)
  tick(4299)
  await nextTick()
  expect(view.sample.value?.generation).toBe(3)
  session.sample = group(5)
  await nextTick()
  tick(4300)
  await nextTick()
  expect(view.sample.value?.generation).toBe(5)
  expect(view.timeMs.value).toBe(0)
  tick(4400)
  tick(4500)
  expect(view.timeMs.value).toBe(100)
})

it('ends the replay with the first pilot and hands over after that ending, while a longer flight is still going', async () => {
  const { view, session, tick, queued } = await openGroup()
  const last = group(3)
  session.sample = { ...last, tracks: [...last.tracks, [[0, 0, 1, 0, 100], [4000, 10, 0, 0, 100]]],
    leadEvents: [{ t: 1000, kind: 'impact', hp: 72 }, { t: 1000, kind: 'timeout' }] }
  view.latest()
  view.speed.value = 2
  session.setVisible(2)
  await nextTick()
  expect(view.sample.value?.tracks).toHaveLength(2)
  expect(view.duration.value).toBe(1000)
  tick(0)
  tick(510)
  const frame = () => view.timeline.value!.at(view.timeMs.value, true, view.endingAge.value)
  expect(frame()).toMatchObject({ timeMs: 1000, mood: 'surprised', ageMs: 0, hp: 72, thrust: 0 })
  expect(view.playing.value).toBe(false)
  tick(729)
  expect(frame().mood).toBe('surprised')
  tick(730)
  expect(frame()).toMatchObject({ timeMs: 1000, mood: 'tired', ageMs: 0, endingBeat: true })
  session.sample = group(4)
  tick(930)
  tick(1130)
  // The other pilots' effects are over. Her ending still plays.
  expect(view.secondaryTimeMs.value).toBe(Infinity)
  expect(frame().endingBeat).toBe(true)
  tick(1329)
  await nextTick()
  // The gasp and the expression take 820 ms. The other flight never adds to that.
  expect(view.sample.value?.generation).toBe(3)
  expect(view.timeMs.value).toBe(1000)
  tick(1330)
  await nextTick()
  expect(view.sample.value?.generation).toBe(4)
  expect(view.timeMs.value).toBe(0)
  view.seek(9000)
  expect(view.timeMs.value).toBe(1000)
  await nextTick()
  expect(queued()).toBe(false)
})

function crash(run: Run) {
  run.hp = 0
  run.tape.frames.at(-1)!.hp = 0
  return run
}

it.each([950, 1600])('ends a comparison with the solid flight when the dashed one crashes at %i ms', async ms => {
  const { view, send, tick, queued, scope } = setup()
  const comparison = pair(1000, 72)
  comparison.early = crash(pair(ms * 2, 72).early)
  comparison.latest.finished = true
  send(3, comparison)
  view.loadLatestComparison()
  const sound = { flight: vi.fn(), stop: vi.fn(), play: vi.fn() }
  scope.run(() => watchFlightAudio(sound, () => ({
    track: view.timeline.value!.track, frame: view.timeline.value!.at(view.timeMs.value, true, view.endingAge.value),
    follow: false, speed: 1, comparison: true,
  })))
  await nextTick()
  expect(view.duration.value).toBe(1000)
  for (const t of [0, 350, 700, 1000]) {
    tick(t)
    await nextTick()
  }
  expect(view.playing.value).toBe(false)
  expect(view.endingAge.value).toBe(0)
  // The hum stops with Pip, even if the other flight goes on.
  expect(sound.flight).toHaveBeenLastCalledWith(false, 1, -1)
  expect(sound.play).toHaveBeenCalledExactlyOnceWith('finish', 0, true)
  // Smoke and sparks clear during the ending, while every pose holds still.
  for (const t of [1000, 1200, 1400, 1599]) {
    if (t > 1000) tick(t)
    await nextTick()
    expect(view.timeMs.value).toBe(1000)
    expect(view.secondaryTimeMs.value).toBe(t)
    expect(queued()).toBe(true)
  }
  tick(1600)
  await nextTick()
  expect(view.secondaryTimeMs.value).toBe(Infinity)
  expect(queued()).toBe(false)
  view.toggle()
  await nextTick()
  expect(view.secondaryTimeMs.value).toBe(0)
  tick(2000)
  tick(2500)
  tick(3000)
  expect(view.secondaryTimeMs.value).toBe(1000)
  view.seek(1000)
  await nextTick()
  expect(view.secondaryTimeMs.value).toBe(Infinity)
  expect(queued()).toBe(false)
})

async function crashGroup() {
  const playback = await openGroup()
  const sample = group(3)
  for (const ms of [900, 1000]) sample.tracks.push([[0, 0, 1, 0, 100], [ms, 10, 1, 0, 0]])
  playback.session.sample = sample
  playback.view.latest()
  await nextTick()
  return playback
}

it('holds the displayed group until the effects around the other pilots settle', async () => {
  const { view, session, tick } = await crashGroup()
  session.setVisible(2)
  session.sample = group(4)
  await nextTick()
  for (const t of [0, 500, 1000, 1599]) tick(t)
  await nextTick()
  expect(view.secondaryTimeMs.value).toBe(1599)
  expect(view.sample.value?.generation).toBe(3)
  tick(1600)
  await nextTick()
  expect(view.sample.value?.generation).toBe(4)
  expect(view.secondaryTimeMs.value).toBe(0)
})

it.each(['seek', 'hide', 'fewer pilots', 'pause', 'effects off', 'reduced'])('settles the group on %s and stops drawing', async reason => {
  const { view, session, tick, queued, screen, reduced } = await crashGroup()
  for (const t of [0, 500, 1000, 1100]) tick(t)
  expect(view.secondaryTimeMs.value).toBe(1100)
  if (reason === 'seek') view.seek(1000)
  if (reason === 'hide') screen.value = false
  if (reason === 'fewer pilots') session.setVisible(1)
  if (reason === 'pause') session.pause()
  if (reason === 'effects off') view.camera.value.effects = false
  if (reason === 'reduced') reduced.value = true
  await nextTick()
  expect(view.secondaryTimeMs.value).toBe(Infinity)
  expect(queued()).toBe(false)
  screen.value = true
  view.camera.value.effects = true
  reduced.value = false
  await nextTick()
  expect(queued()).toBe(false)
})

it.each(['effects off', 'reduced'])('skips the group ending with %s', async reason => {
  const { view, tick, queued, reduced } = await crashGroup()
  if (reason === 'effects off') view.camera.value.effects = false
  else {
    reduced.value = true
    view.toggle()
  }
  await nextTick()
  for (const t of [0, 500, 1000]) tick(t)
  await nextTick()
  expect(view.secondaryTimeMs.value).toBe(Infinity)
  expect(queued()).toBe(false)
})

it.each([.25, 1, 2])('keeps a full gasp before a finish at %s× when one paint crosses both', async speed => {
  const { view, session, tick } = await openGroup()
  session.sample = { ...group(3), leadEvents: [{ t: 1000, kind: 'impact', hp: 72 }, { t: 1000, kind: 'finish' }] }
  view.latest()
  view.speed.value = speed
  view.seek(988)
  await nextTick()
  view.toggle()
  await nextTick()
  const frame = () => view.timeline.value!.at(view.timeMs.value, true, view.endingAge.value)
  const end = 12 / speed
  tick(0)
  tick(end)
  expect(frame()).toMatchObject({ mood: 'surprised', ageMs: 0, hp: 72 })
  tick(end + 219)
  expect(frame().mood).toBe('surprised')
  tick(end + 220)
  expect(frame()).toMatchObject({ mood: 'proud', ageMs: 0, timeMs: 1000 })
})

it.each(['seek', 'hide', 'graphics off', 'switch', 'pause', 'replay'])('cancels the ending on %s', async reason => {
  const { view, session, tick, screen } = await openGroup()
  session.sample = { ...group(3), leadEvents: [{ t: 1000, kind: 'impact', hp: 72 }, { t: 1000, kind: 'finish' }] }
  view.latest()
  await nextTick()
  tick(0)
  tick(500)
  tick(1000)
  tick(1100)
  expect(view.endingAge.value).toBe(100)
  if (reason === 'seek') view.seek(1000)
  if (reason === 'hide') screen.value = false
  if (reason === 'graphics off') session.setVisible(0)
  if (reason === 'switch') view.comparing.value = true
  if (reason === 'pause') session.pause()
  if (reason === 'replay') view.toggle()
  await nextTick()
  expect(view.endingAge.value).toBeUndefined()
  if (reason === 'replay') expect(view.timeMs.value).toBe(0)
  if (reason === 'seek') expect(view.timeMs.value).toBe(1000)
})

it.each(['natural finish', 'training pause'])('keeps Follow through motion changes after a %s', async reason => {
  const { view, session, reduced, queued, tick } = await openGroup()
  view.camera.value.follow = true
  tick(0)
  tick(500)
  if (reason === 'natural finish') tick(1000)
  else session.pause()
  await nextTick()
  for (const enabled of [true, false]) {
    reduced.value = enabled
    await nextTick()
    expect(view.camera.value.follow).toBe(true)
    expect(view.timeMs.value).toBe(reason === 'natural finish' ? 1000 : 500)
    expect(queued()).toBe(false)
  }
  if (reason === 'training pause') {
    session.resume()
    await nextTick()
    expect(queued()).toBe(false)
  }
  view.toggle()
  await nextTick()
  expect(queued()).toBe(true)
})

it.each([
  ['comparison', 'pause'], ['comparison', 'seek'],
  ['group', 'pause'], ['group', 'seek'],
])('keeps the %s paused after a %s when reduced motion changes', async (mode, action) => {
  const { view, first, session, send, reduced, tick, queued } = setup()
  const sample = group(2)
  session.sample = sample
  view.comparing.value = mode === 'comparison'
  await nextTick()
  tick(0)
  tick(300)
  if (action === 'pause') view.toggle()
  else view.seek(600)
  const held = action === 'pause' ? 300 : 600
  view.camera.value = { follow: true, full: true, effects: false }
  send(3, pair(100, 8))
  session.sample = group(3)
  await nextTick()
  expect(queued()).toBe(false)

  for (const enabled of [true, false]) {
    reduced.value = enabled
    await nextTick()
    expect(queued()).toBe(false)
    expect(view.playing.value).toBe(false)
    expect(view.timeMs.value).toBe(held)
    expect(view.camera.value).toEqual({ follow: true, full: true, effects: false })
    if (mode === 'comparison') {
      expect(view.comparison.value).toBe(first)
      expect(view.replayGeneration.value).toBe(2)
    } else expect(view.sample.value).toBe(sample)
  }

  view.toggle()
  await nextTick()
  expect(queued()).toBe(true)
  tick(5000)
  tick(5100)
  expect(view.timeMs.value).toBe(held + 100)
})

it('pauses moving playback on a reduced motion request and honours Play through its release', async () => {
  const { view, reduced, tick, queued } = setup()
  await nextTick()
  tick(0)
  tick(250)
  reduced.value = true
  await nextTick()
  expect(queued()).toBe(false)
  expect(view.timeMs.value).toBe(250)
  view.toggle()
  await nextTick()
  tick(1000)
  tick(1100)
  expect(view.timeMs.value).toBe(350)
  reduced.value = false
  await nextTick()
  tick(1200)
  expect(view.timeMs.value).toBe(450)
})

it('uses the current motion default while waiting for the first group and when opening a view', async () => {
  const { view, session, reduced, queued } = setup()
  reduced.value = true
  view.comparing.value = false
  await nextTick()
  reduced.value = false
  session.sample = group(3)
  await nextTick()
  expect(queued()).toBe(true)

  reduced.value = true
  view.toggle()
  expect(view.playing.value).toBe(true)
  view.comparing.value = true
  await nextTick()
  expect(queued()).toBe(false)

  reduced.value = false
  expect(view.playing.value).toBe(false)
  view.comparing.value = false
  await nextTick()
  expect(queued()).toBe(true)
})

it('holds both pilots, commands and time through a pause, a seek and the final update', async () => {
  const { view, session, first, send, tick, queued } = setup()
  await nextTick()
  tick(0)
  tick(750)
  view.toggle()
  send(3, pair(100, 8))
  await nextTick()
  expect(queued()).toBe(false)
  expect(view.timeMs.value).toBe(750)
  expect(view.duration.value).toBe(1000)
  expect(view.replayGeneration.value).toBe(2)
  expect(view.pendingReplayGeneration.value).toBe(3)
  view.seek(600)
  const last = pair(200, 15)
  send(4, last, true)
  await nextTick()
  expect(view.comparison.value).toBe(first)
  expect(view.timeMs.value).toBe(600)
  expect(view.earlierReplay.value).toBe(true)
  expect(view.pendingReplayGeneration.value).toBe(4)
  expect(view.activitySnapshot.value?.generation).toBe(4)
  expect(view.activitySnapshot.value?.summary?.best).toBe(40)
  expect(view.activitySnapshot.value?.comparison).toBe(first)
  for (const pilot of ['early', 'latest'] as const) {
    const frames = view.activitySnapshot.value!.comparison![pilot].tape.frames
    expect(frameAt(frames, view.timeMs.value)).toEqual(expect.objectContaining({
      t: 500, choices: [first[pilot].hp / 100, .2], memory: [first[pilot].hp / 100],
    }))
  }
  expect(session.snapshot?.comparison).toBe(last)
  expect(session.history.every(entry => !entry.comparison)).toBe(true)
  view.loadLatestComparison()
  await nextTick()
  expect(view.comparison.value).toBe(last)
  expect(view.activitySnapshot.value).toBe(session.snapshot)
  expect(view.pendingReplayGeneration.value).toBeUndefined()
  expect(view.replayGeneration.value).toBe(4)
  expect(view.earlierReplay.value).toBe(false)
  expect(view.timeMs.value).toBe(0)
  expect(view.duration.value).toBe(200)
  expect(view.playing.value).toBe(false)
})

it('offers the replay of an exam winner beside the one from the same generation', async () => {
  const { view, first, send } = setup()
  const winner = pair(800, 90)
  expect(view.earlierReplay.value).toBe(false)
  send(2, winner, true)
  await nextTick()
  expect(view.comparison.value).toBe(first)
  expect(view.earlierReplay.value).toBe(true)
  expect(view.pendingReplayGeneration.value).toBe(2)
  view.loadLatestComparison()
  expect(view.comparison.value).toBe(winner)
  expect(view.earlierReplay.value).toBe(false)
  expect(view.pendingReplayGeneration.value).toBeUndefined()
})

it('plays the selected tape to its own end at quarter speed and returns to live data in group view', async () => {
  const { view, first, session, send, tick, queued } = setup()
  view.speed.value = .25
  await nextTick()
  tick(0)
  tick(400)
  session.setVisible(0)
  send(3)
  await nextTick()
  expect(view.earlierReplay.value).toBe(true)
  expect(view.pendingReplayGeneration.value).toBeUndefined()
  session.setVisible(1)
  send(4, pair(90, 2))
  await nextTick()
  tick(800)
  expect(view.timeMs.value).toBe(200)
  expect(view.comparison.value).toBe(first)
  expect(view.playing.value).toBe(true)
  // The last two frames let the effects around the dashed pilot settle.
  for (let now = 1200; now <= 4800; now += 400) tick(now)
  send(5, pair(2000, 19))
  await nextTick()
  expect(queued()).toBe(false)
  expect(view.timeMs.value).toBe(1000)
  expect(view.comparison.value).toBe(first)
  expect(view.replayGeneration.value).toBe(2)
  view.comparing.value = false
  const newer = pair(600, 20)
  send(6, newer)
  await nextTick()
  expect(view.comparison.value).toBeUndefined()
  expect(view.pendingReplayGeneration.value).toBeUndefined()
  expect(view.activitySnapshot.value?.comparison).toBe(newer)
  expect(view.replayGeneration.value).toBe(6)
  view.comparing.value = true
  expect(view.comparison.value).toBe(newer)
  expect(view.timeMs.value).toBe(0)
})

it('starts the requested recording on a fresh clock without changing slow motion or training', async () => {
  const { view, session, send, tick } = setup()
  view.speed.value = .5
  await nextTick()
  tick(0)
  tick(650)
  expect(view.fps.value).toBeDefined()
  const next = pair(1800, 40)
  send(3, next)
  view.loadLatestComparison()
  await nextTick()
  tick(1250)
  expect(view.fps.value).toBeUndefined()
  expect(view.timeMs.value).toBe(0)
  tick(1450)
  expect(view.timeMs.value).toBe(100)
  expect(view.comparison.value).toBe(next)
  expect(view.replayGeneration.value).toBe(3)
  expect(session.phase).toBe('running')
})

it('releases the old pair on a new level or bot, including a same-tick restart', async () => {
  const { session, view, send } = setup()
  view.seek(450)
  session.cancel()
  session.start(defaultConfig())
  const other = pair(250, 9)
  send(2, other, true)
  await nextTick()
  expect(view.comparing.value).toBe(false)
  expect(view.timeMs.value).toBe(0)
  expect(view.activitySnapshot.value?.comparison).toBe(other)
  view.comparing.value = true
  expect(view.comparison.value).toBe(other)
  await session.chooseBot('')
  expect(view.comparison.value).toBeUndefined()
  expect(view.replayGeneration.value).toBe(0)
  expect(view.activitySnapshot.value).toBeUndefined()
})

it.each(['en', 'fr'] as const)('labels the selected and available generations separately in %s', async lang => {
  const { view, session, send } = setup()
  view.seek(600)
  send(3, pair(90, 2))
  send(4)
  const fr = lang === 'fr'
  const generation = view.replayGeneration.value
  const earlierReplay = view.earlierReplay.value
  const pending = view.pendingReplayGeneration.value
  const pinned = !!pending
  const comparison = view.comparison.value!
  const title = fr ? 'Champion enregistré · Gén. 2' : 'Recorded champion · Gen 2'
  const labels = replayLabels(lang, generation, false, earlierReplay, pinned)
  expect(labels.latest).toBe(title)
  const stage = await renderToString(h(Stage, {
    lang, comparison, earlierReplay, pinned, replayGeneration: generation, timeMs: view.timeMs.value,
    reduced: true, showTrail: true, showRays: true,
  }))
  const results = await renderToString(h(Results, { lang, comparison, earlierReplay, pinned, generation }))
  const activity = await renderToString(h(Activity, {
    lang, snapshot: view.activitySnapshot.value, history: session.history, timeMs: view.timeMs.value,
    reduced: true, earlierReplay, replayGeneration: generation,
  }))
  expect(stage).toContain(title + (fr ? ' en trait plein, 72 PV' : ', solid, ended with 72 HP'))
  expect(results).toContain(title)
  expect(activity.replace(/<!--.*?-->/g, '')).toContain(fr ? 'Mémoire en rediffusion · Gén. 2' : 'Replay memory · Gen 2')
  const button = await renderToString(h(LatestReplay, { lang, generation: pending }))
  expect(button).toContain('data-testid="load-latest-replay"')
  expect(button).toContain('data-generation="3"')
  expect(button).toContain(fr ? 'Charger la dernière rediffusion · Gén. 3' : 'Load latest replay · Gen 3')
  view.loadLatestComparison()
  expect(view.replayGeneration.value).toBe(3)
  expect(view.earlierReplay.value).toBe(true)
  expect(view.pendingReplayGeneration.value).toBeUndefined()
  expect(await renderToString(h(LatestReplay, { lang }))).not.toContain('button')
})

it.each(['en', 'fr'] as const)('explains the crash puff in %s only when a displayed flight ends without HP', async lang => {
  const puff = lang === 'fr' ? 'Un nuage rond signale un crash à zéro PV.' : 'A round puff marks a crash at zero HP.'
  const show = (props: Partial<StageProps>) => renderToString(h(Stage, {
    lang, timeMs: 0, reduced: true, showRays: false, showTrail: false, ...props,
  }))
  const flight = (hp: number) => [[0, 5, 5, 0, 100], [900, 9, 5, 0, hp]]
  const group = {
    generation: 1, length: 96, height: 44, gate: 78, finish: 88, floor: [[0, 4], [96, 4]], roof: [[0, 35], [96, 35]],
    tracks: [flight(20), flight(0)],
  }
  expect(await show({ sample: group, visible: 2 })).toContain(puff)
  // The crashed pilot is hidden here, and the first one only ran out of time.
  expect(await show({ sample: group, visible: 1 })).not.toContain(puff)
  const crowd = { ...group, tracks: [...group.tracks, ...Array.from({ length: 23 }, () => flight(0))] }
  expect(await show({ sample: crowd, visible: 24 })).toContain(puff)
  expect(await show({ sample: crowd, visible: 25 })).not.toContain(puff)
  crowd.tracks[0] = flight(0)
  expect(await show({ sample: crowd, visible: 25 })).toContain(puff)
  // The replay ends with the first pilot, before this crash.
  const ends = lang === 'fr' ? 'La rediffusion suit le pilote sélectionné.' : 'The replay follows the selected pilot.'
  const later = { ...group, tracks: [flight(20), [...flight(20), [901, 9, 4, 0, 0]]] }
  expect(await show({ sample: later, visible: 2 })).not.toContain(puff)
  expect(await show({ sample: later, visible: 2 })).toContain(ends)
  expect(await show({ sample: later, visible: 1 })).not.toContain(ends)

  // The jets of everyone, up to 128 pilots. In a larger group nobody can see the others' puffs.
  const jets = { ...group, tracks: Array.from({ length: 129 }, () => flight(20).map(row => [...row, 50, 0, 0, 20])) }
  const everyone = lang === 'fr' ? 'Des bouffées montrent chaque propulseur actif et sa puissance.' : 'Puffs show each working jet and its power.'
  const across = lang === 'fr' ? 'Des bouffées montrent les propulseurs actifs du pilote suivi et de 127 autres dans tout le groupe.'
    : 'Puffs show the working jets of the followed pilot and 127 others across the group.'
  expect(await show({ sample: jets, visible: 128 })).toContain(everyone)
  const large = await show({ sample: jets, visible: 129 })
  expect(large).toContain(across)
  expect(large).not.toContain(everyone)
  expect(await show({ sample: group, visible: 2 })).not.toMatch(/Puffs show|Des bouffées/)
  const alive = pair(250, 72)
  expect(await show({ comparison: { ...alive, early: { ...alive.early, hp: 20 }, latest: { ...alive.latest, hp: 72 } } })).not.toContain(puff)
  expect(await show({ comparison: { ...alive, early: { ...alive.early, hp: 20 }, latest: { ...alive.latest, hp: 0 } } })).toContain(puff)
  const still = lang === 'fr' ? 'La rediffusion s’arrête là, alors que l’autre pilote vole encore.' : 'The replay ends there, while the other pilot is still flying.'
  for (const [ms, goesOn] of [[249, false], [250, false], [251, true]] as const) {
    const html = await show({ comparison: { ...alive, early: { ...alive.early, hp: 0, ms } } })
    expect(html.includes(puff)).toBe(!goesOn)
    expect(html.includes(still)).toBe(goesOn)
  }
  expect(await show({})).not.toContain(puff)
})

it('keeps the viewed run and camera across fresh stages in both graphics modes', async () => {
  const { view, screen, queued, reduced, tick, send, first } = setup()
  const stage = (use2d: boolean) => renderToString(h(Stage, {
    lang: 'en', comparison: view.comparison.value, timeMs: view.timeMs.value, use2d,
    reduced: reduced.value, showRays: false, showTrail: true, camera: view.camera.value,
  }))
  await nextTick()
  tick(0)
  tick(400)
  for (const follow of [false, true]) {
    view.camera.value = { follow, full: true, effects: false }
    const before = await stage(false)
    screen.value = false
    await nextTick()
    expect(queued()).toBe(false)
    send(follow ? 4 : 3, pair(90, 8))
    screen.value = true
    await nextTick()
    tick(8000)
    expect(view.timeMs.value).toBe(400)
    const after = await stage(true)
    expect(view.comparison.value).toBe(first)
    expect(startTraining).toHaveBeenCalledOnce()
    expect(after).toBe(before)
    expect(await stage(false)).toBe(before)
    expect(after).toContain(`aria-pressed="${follow}" aria-label="Follow Pip"`)
    expect(after).toContain(`aria-pressed="${!follow}" aria-label="Whole cave"`)
    expect(after).toContain('aria-pressed="false" aria-label="Animated effects"')
  }
  screen.value = false
  reduced.value = true
  await nextTick()
  expect(view.camera.value.follow).toBe(false)
  expect(view.camera.value.effects).toBe(false)
  expect(queued()).toBe(false)
})

it('says that an earlier champion flies on only when her flight outlasts the replay', () => {
  const flights = (early: number, latest: number) => ({ early: { ms: early }, latest: { ms: latest } })
  expect(stillFlying('en', flights(4000, 3999))).toBe('the replay is shorter')
  expect(stillFlying('fr', flights(12_000, 4000))).toBe('rediffusion plus courte')
  for (const lang of ['en', 'fr'] as const) for (const early of [4000, 900]) expect(stillFlying(lang, flights(early, 4000))).toBeUndefined()
})

// Pilot 1 jitters at launch, 4 stalls in front, 3 is catching up. The
// horizontal position deliberately disagrees with valid course progress.
function race() {
  const ticks = Array.from({ length: 101 }, (_, i) => i * 100)
  const tracks = [0, 1, 2, 3].map(i => ticks.map(t => [t, 80 - i, 5, 0, i === 2 && t >= 2900 ? 63 : 100]))
  return {
    ...group(3), tracks, pilots: tracks.map((_, i) => ({ slot: i * 5, origin: 'fresh' as const })),
    leadEvents: [{ t: 10_000, kind: 'timeout' as const }],
    otherEvents: [[], [{ t: 2870, kind: 'impact' as const, hp: 63 }], []],
    trackHeadings: tracks.map((_, i) => ticks.map((): [number, number] => i === 3 ? [-32767, 0] : [32767, 0])),
    trackProgress: [ticks.map(t => Math.floor(t / 500)), ticks.map(t => t / 10),
      ticks.map(t => Math.min(t, 3000) / 5), ticks.map(t => Math.min(t, 1000))],
  }
}

async function startRace() {
  const playback = await openGroup()
  const { session, view } = playback
  session.sample = race()
  session.setVisible(4)
  view.latest()
  await nextTick()
  return playback
}

it('previews the moving contender and hands over at three seconds on the same clock', async () => {
  const { view, tick, session } = await startRace()
  const { focus } = view
  tick(0)
  for (const ms of [500, 1000, 1500, 1999]) tick(ms)
  expect(focus.canWatchLeader.value).toBe(true)
  expect(focus.highlight.value).toBeUndefined()
  tick(2000)
  expect(focus.highlight.value).toBe(2)
  tick(2500)
  tick(2999)
  expect(focus.number.value).toBe(1)
  tick(3000)
  expect(focus.number.value).toBe(11)
  expect(focus.rank.value).toBe(2)
  expect(view.timeMs.value).toBe(3000)
  expect(view.timeline.value!.at(3000, true).hp).toBe(63)
  expect(view.timeline.value!.track).toBe(session.sample!.tracks[2])
  expect(focus.focused.value!.leadEvents).toBe(session.sample!.otherEvents![1])
  expect(focus.transition.value).toEqual({ from: 2, fraction: 0 })
  tick(3300)
  expect(focus.transition.value?.fraction).toBe(.5)
  tick(3600)
  expect(focus.transition.value).toBeUndefined()
  for (let ms = 4000; ms < 8000; ms += 500) tick(ms)
  expect(focus.number.value).toBe(11)
  tick(8000)
  expect(focus.number.value).toBe(6)
  view.seek(4000)
  expect(focus.transition.value).toBeUndefined()
  expect(focus.number.value).toBe(6)
})

it('cycles through every active pilot at the same time, skipping ended tracks and wrapping around', async () => {
  const { view, session, auto } = await startRace()
  auto.value = false
  session.sample!.tracks[1].splice(10)
  view.seek(2200)
  for (const pilot of [11, 16, 1]) {
    expect(view.focus.canSwitch.value).toBe(true)
    view.nextPilot()
    expect(view.focus.number.value).toBe(pilot)
    expect(view.focus.canWatchLeader.value).toBe(pilot !== 16)
    expect(view.timeMs.value).toBe(2200)
    expect(view.playing.value).toBe(false)
  }
  view.seek(view.duration.value)
  expect(view.focus.canSwitch.value).toBe(false)
  view.nextPilot()
  expect(view.focus.number.value).toBe(1)
})

it('can watch the leader even within the top three while inspecting a frame', async () => {
  const { view, session } = await startRace()
  view.seek(2200)
  const { focus } = view
  expect(focus.canWatchLeader.value).toBe(true)
  session.setVisible(3)
  expect(focus.canWatchLeader.value).toBe(true)
  session.setVisible(4)
  view.watchLeader()
  expect(focus.number.value).toBe(16)
  expect(view.timeMs.value).toBe(2200)
  expect(view.playing.value).toBe(false)
  expect(focus.transition.value).toBeUndefined()
  session.setVisible(2)
  expect(focus.number.value).toBe(16)
  expect(focus.focused.value?.trackProgress?.[0]).toBe(session.sample!.trackProgress![3])
  expect(focus.focused.value?.trackHeadings?.[0]).toBe(session.sample!.trackHeadings![3])
  session.setVisible(1)
  expect(focus.number.value).toBeUndefined()
  expect(view.timeline.value?.track).toBe(session.sample!.tracks[0])
})

it.each(['pin', 'motion', 'checkpoint', 'no progress', 'seek', 'disabled'])('respects %s before an automatic switch', async reason => {
  const { view, tick, reduced, session, auto } = await startRace()
  if (reason === 'pin') view.focus.pinned.value = true
  if (reason === 'motion') {
    reduced.value = true
    view.toggle()
  }
  if (reason === 'checkpoint') session.sample!.leadEvents!.unshift({ t: 1050, kind: 'checkpoint' })
  if (reason === 'no progress') session.sample!.trackProgress!.forEach(values => values.fill(0))
  if (reason === 'seek') {
    view.seek(3000)
    await nextTick()
    expect(view.focus.number.value).toBe(1)
    expect(view.playing.value).toBe(false)
    view.toggle()
    await nextTick()
    tick(0)
    tick(500)
    expect(view.focus.number.value).toBe(1)
    return
  }
  if (reason === 'disabled') auto.value = false
  await nextTick()
  for (let ms = 0; ms <= 3000; ms += 500) tick(ms)
  expect(view.focus.number.value).toBe(1)
  expect(view.focus.highlight.value).toBeUndefined()
})

async function startCrash() {
  const playback = await startRace()
  const { view, session } = playback
  const current = race()
  current.tracks[0] = [[0, 0, 1, 0, 100], [1000, 7, 1, 0, 0]]
  session.sample = { ...current, leadEvents: [{ t: 1000, kind: 'impact', hp: 0 }, { t: 1000, kind: 'loss' }] }
  view.latest()
  await nextTick()
  return playback
}

it('lets the crash play out before following a survivor in the same generation', async () => {
  const { view, session, tick } = await startCrash()
  session.sample = group(4)
  for (const ms of [0, 500, 1000, 1250, 1500, 1750, 1819]) tick(ms)
  expect(view.focus.number.value).toBe(1)
  expect(view.timeMs.value).toBe(1000)
  expect(view.changingPilot.value).toBe(true)
  tick(1820)
  expect(view.changingPilot.value).toBe(false)
  await nextTick()
  expect(view.sample.value?.generation).toBe(3)
  expect(view.focus.number.value).toBe(16)
  expect(view.duration.value).toBe(10000)
  expect(view.timeMs.value).toBe(1000)
  expect(view.playing.value).toBe(true)
})

it('settles the camera before a short remaining flight ends, even at double speed', async () => {
  const { view, session, tick } = await startRace()
  const current = race()
  current.tracks[2] = current.tracks[2].slice(0, 35)
  session.sample = { ...current, otherEvents: [[], [{ t: 3400, kind: 'finish' }], []] }
  view.latest()
  await nextTick()
  for (let ms = 0; ms <= 3000; ms += 500) tick(ms)
  view.speed.value = 2
  tick(3080)
  expect(view.focus.transition.value?.fraction).toBeCloseTo(.5)
  tick(3160)
  expect(view.focus.transition.value).toBeUndefined()
  tick(3200)
  expect(view.timeMs.value).toBe(3400)
  expect(view.focus.switched.value).toBe(false)
  for (const ms of [3400, 3600, 3800]) tick(ms)
  expect(view.focus.number.value).toBe(11)
  expect(view.playing.value).toBe(false)
})

it.each(['playback', 'training', 'tab'])('resumes a crash handoff after interrupting %s', async reason => {
  const { view, session, screen, tick, queued } = await startCrash()
  session.sample = group(4)
  for (const ms of [0, 500, 1000, 1200]) tick(ms)
  if (reason === 'playback') view.toggle()
  if (reason === 'training') session.pause()
  if (reason === 'tab') screen.value = false
  await nextTick()
  expect(queued()).toBe(false)
  expect(view.changingPilot.value).toBe(true)
  expect(view.endingAge.value).toBe(200)
  if (reason === 'playback') {
    const html = await renderToString(h(ReplayTimeline, {
      time: 1000, duration: 1000, playing: false, changingPilot: true, speed: 1, frozen: false, lang: 'en', format: String,
    }))
    expect(html).toContain('aria-label="Play flight"')
    view.toggle()
  }
  if (reason === 'training') session.resume()
  if (reason === 'tab') screen.value = true
  await nextTick()
  for (const ms of [9000, 9250, 9500, 9619]) tick(ms)
  expect(view.focus.number.value).toBe(1)
  tick(9620)
  await nextTick()
  expect(view.sample.value?.generation).toBe(3)
  expect(view.timeMs.value).toBe(1000)
  expect(view.focus.number.value).toBe(16)
  expect(view.playing.value).toBe(true)
})

it('eases a manual switch after a pinned crash and settles immediately on pause', async () => {
  const { view, tick } = await startCrash()
  view.focus.pinned.value = true
  for (const ms of [0, 500, 1000]) tick(ms)
  expect(view.playing.value).toBe(false)
  view.watchLeader()
  expect(view.playing.value).toBe(true)
  tick(1300)
  expect(view.focus.transition.value?.fraction).toBe(.5)
  view.toggle()
  expect(view.focus.transition.value).toBeUndefined()
  expect(view.focus.number.value).toBe(16)
  view.toggle()
  expect(view.focus.transition.value).toBeUndefined()
})

it('switches again after a crash within the cooldown without replaying the new pilot’s earlier impact', async () => {
  const { view, tick, session, scope } = await startRace()
  const current = race()
  current.tracks[2] = current.tracks[2].slice(0, 36)
  current.tracks[2].at(-1)![4] = 0
  session.sample = { ...current, otherEvents: [[], [...current.otherEvents[1], { t: 3500, kind: 'loss' }], []] }
  view.latest()
  const sound = { flight: vi.fn(), stop: vi.fn(), play: vi.fn() }
  scope.run(() => watchFlightAudio(sound, () => ({
    track: view.timeline.value!.track, frame: view.timeline.value!.at(view.timeMs.value, true, view.endingAge.value),
    follow: false, speed: 1,
  })))
  await nextTick()
  for (let ms = 0; ms <= 3000; ms += 500) {
    tick(ms)
    await nextTick()
  }
  expect(view.focus.number.value).toBe(11)
  expect(sound.stop).toHaveBeenCalledOnce()
  expect(sound.play).not.toHaveBeenCalled()
  for (const ms of [3500, 3750, 4000, 4100]) tick(ms)
  expect(view.focus.number.value).toBe(16)
  expect(view.timeMs.value).toBe(3500)
})

it('keeps the spectator controls out of Compare', async () => {
  const { view, tick, send } = await startRace()
  send(4, pair(5000, 80))
  view.comparing.value = true
  await nextTick()
  for (let ms = 0; ms <= 3500; ms += 500) tick(ms)
  expect(view.focus.number.value).toBeUndefined()
  expect(view.focus.canWatchLeader.value).toBe(false)
  expect(view.focus.highlight.value).toBeUndefined()
  expect(view.changingPilot.value).toBe(false)
  expect(view.timeMs.value).toBe(3500)
})

it('numbers a group without slots and highlights the original lead after a manual switch', async () => {
  const { view, tick, session } = await startRace()
  const current = race()
  current.trackProgress[0] = current.trackProgress[0].map((_, i) => Math.max(0, i - 10) * 50)
  session.sample = { ...current, pilots: undefined }
  view.latest()
  await nextTick()
  for (const ms of [0, 500, 1000]) tick(ms)
  view.watchLeader()
  expect(view.focus.number.value).toBe(4)
  for (let ms = 1500; ms <= 5000; ms += 500) tick(ms)
  expect(view.focus.highlight.value).toBe(3)
  expect(view.focus.focused.value?.tracks[3]).toBe(session.sample.tracks[0])
})

it('keeps Watch leader available when pinning is hidden', async () => {
  for (const reduced of [true, false]) for (const autoSwitch of [true, false]) {
    const html = await renderToString(h(GroupControls, {
      pilot: 256, rank: 4, pinned: false, switched: false, canWatchLeader: true, canSwitch: true, reduced, autoSwitch, lang: 'fr',
    }))
    expect(html).toContain('Suivre la tête')
    expect(html).toContain('Suivre le pilote suivant')
    expect(html.includes('Épingler le pilote 256')).toBe(autoSwitch && !reduced)
  }
})
