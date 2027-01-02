import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { effectScope, h, nextTick, ref, shallowRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import FlightPortrait from '../components/FlightPortrait.vue'
import { defaultConfig, type FlightEvent, type Frame, type Jets, type Run, type Sample } from '../types'
import { watchFlightAudio } from './flightAudio'
import { flightTimeline, gateClock } from './flightTimeline'
import { surpriseMs } from './reaction'

const weights = { finish: 1, progress: 1, checkpoint: 1, health: 1, time: 1, damage: 1, spin: 0, loss: 1 }
const cave = { length: 128, height: 44, gate: 64, finish: 123, roof: [], floor: [] }
const lead = [
  [0, 5, 0, 0, 100], [1000, 25, 0, 0, 100], [1200, 27, 0, 0, 74],
  [2000, 62, 0, 0, 74], [2200, 65, 0, 0, 74], [3600, 124, 0, 0, 74],
]
const events: FlightEvent[] = [
  { t: 320, kind: 'progress' }, { t: 520, kind: 'progress' },
  { t: 1175, kind: 'impact', hp: 91, pose: [25.2, 1.25, .6] },
  { t: 1183, kind: 'impact', hp: 74, pose: [25.5, 1.25, .9] },
  { t: 2108, kind: 'checkpoint' }, { t: 2133, kind: 'progress' },
  { t: 3600, kind: 'progress' }, { t: 3600, kind: 'finish' },
]
const group: Sample = { ...cave, generation: 1, tracks: [lead, [[0, 0, 0, 0, 100], [4200, 6, 0, 0, 0]]], leadEvents: events }

function comparison(): Run {
  const frames = lead.map(([t, x, y, a, hp]): Frame => ({ t, x, y, a, hp, memory: [], rays: [], choices: [.8, .4] }))
  return { finished: true, checkpoint: true, progress: 1, hp: 74, ms: 3600, tape: { ...cave, frames, leadEvents: events } }
}

it('reads the lead at engine times, including between sparse samples and on backward seeks', () => {
  const { at } = flightTimeline(group, undefined, weights)!
  const impact = at(1175, true)
  expect(impact).toMatchObject({ mood: 'surprised', ageMs: 0, event: { kind: 'impact', sign: -1 } })
  expect(at(1174, true).mood).toBe('focus')
  expect(at(1175 + surpriseMs, true)).toMatchObject({ mood: 'sad', ageMs: 0, hp: 74 })
  expect(at(320, true)).toMatchObject({ mood: 'happy', event: { kind: 'progress', sign: 1 } })
  expect(at(520, true).ageMs).toBe(200)
  expect(at(2200, true)).toMatchObject({ mood: 'happy', event: { kind: 'checkpoint', sign: 1 } })
  expect(at(3600, true)).toMatchObject({ mood: 'proud', ended: true, event: { kind: 'finish', sign: 1 } })
  expect(at(4200, true)).toEqual(at(3600, true))
  expect(at(1175, true)).toEqual(impact)
  expect(at(1175, false)).toMatchObject({ mood: 'surprised', animated: false })
  expect(at(2200, false).intensity).toBe(1)
})

it('updates HP on every hit even when two hits between poses share one reaction', () => {
  for (const { at } of [flightTimeline(group, undefined, weights)!, flightTimeline(undefined, comparison())!]) {
    const times = [1174, 1175, 1176, 1182, 1183, 1184, 1200, 1182, 1174]
    expect(times.map(ms => at(ms, true).hp)).toEqual([100, 91, 91, 91, 74, 74, 74, 91, 100])
    const first = [25.2, 1.25, .6], second = [25.5, 1.25, .9]
    expect(times.map(ms => at(ms, false).contact))
      .toEqual([undefined, first, first, first, second, second, undefined, first, undefined])
    expect(at(1183, false)).toMatchObject({ mood: 'surprised', ageMs: 8, hp: 74 })
  }
})

it('holds the previous sampled HP for older impacts without remaining health', () => {
  const recorded = { ...group, leadEvents: events.map(({ t, kind }) => ({ t, kind })) }
  const { at } = flightTimeline(recorded, undefined, weights)!
  expect(at(1175, true)).toMatchObject({ mood: 'surprised', hp: 100 })
  expect(at(1199, true).hp).toBe(100)
  expect(at(1200, true).hp).toBe(74)
})

it('binds each sign to the accepted training term and keeps disabled rewards neutral', () => {
  const inverted = { ...weights, progress: -1, checkpoint: -1, damage: -.5, finish: -1 }
  const { at } = flightTimeline(group, undefined, inverted)!
  for (const ms of [320, 2200, 3600]) expect(at(ms, true)).toMatchObject({ mood: 'sad', event: { sign: -1 } })
  expect(at(1175, true).mood).toBe('surprised')
  expect(at(1450, true)).toMatchObject({ mood: 'happy', event: { kind: 'impact', sign: 1 } })

  const off = flightTimeline(group, undefined, { ...weights, damage: 0, progress: 0, finish: 0, checkpoint: 0 })!
  expect(off.at(320, true).event).toBeUndefined()
  for (const ms of [1450, 2200]) expect(off.at(ms, true)).toMatchObject({ mood: 'focus', event: { sign: 0 } })
  expect(off.at(3600, true)).toMatchObject({ mood: 'proud', event: { sign: 0 } })
})

it('uses only recorded HP drops or known results on legacy tracks, never guesses gates from x', () => {
  const legacy = { ...group, leadEvents: undefined }
  const { at } = flightTimeline(legacy, undefined, weights)!
  expect(at(1175, true).event).toBeUndefined()
  expect(at(1199, true)).toMatchObject({ mood: 'focus', hp: 100 })
  expect(at(1200, true)).toMatchObject({ mood: 'surprised', hp: 74 })
  expect(at(1201, true).hp).toBe(74)
  expect(at(2340, true).event).toBeUndefined()
  expect(at(3600, true).event).toBeUndefined()
  const run = comparison()
  delete run.tape.leadEvents
  expect(flightTimeline(undefined, run)!.at(3600, true).event).toMatchObject({ kind: 'finish', sign: 0 })
  expect(flightTimeline()).toBeUndefined()
})

it.each([10000, 12000])('recovers the legacy timeout only for a complete %i ms comparison', async ms => {
  const first = comparison().tape.frames[0]!
  const frames = Array.from({ length: ms * 15 / 1000 + 1 }, (_, i) =>
    ({ ...first, t: Math.round(i * 1000 / 15), hp: i ? 74 : 100 }))
  const course = ms === 10000 ? { ...cave, length: 96, finish: 88 } : { ...cave, screenWidth: 64, timeLimitMs: ms }
  const run: Run = { finished: false, checkpoint: false, progress: .4, ms, hp: 74, tape: { ...course, frames } }
  for (const partial of [
    { ...run, tape: { ...course, frames: frames.slice(1) } },
    { ...run, tape: { ...course, frames: frames.slice(0, -1) } },
    { ...run, tape: { ...course, frames: frames.slice(0, -1) }, ms: frames.at(-2)!.t },
    { ...run, tape: { ...cave, frames } }, // Unknown deadline on a longer course.
    { ...run, hp: 73 }, { ...run, ms: ms - 1 }, { ...run, tape: { ...run.tape, leadEvents: [] } },
  ]) {
    const unknown = flightTimeline(undefined, partial)!
    expect(unknown.endingMs).toBe(0)
    expect(unknown.at(ms, true).mood).toBe('focus')
  }
  const { at } = flightTimeline(undefined, run)!
  expect(at(ms, true, 0)).toMatchObject({ mood: 'tired', endingBeat: true, event: { t: ms, kind: 'timeout', sign: 0 } })
  const scope = effectScope()
  const sound = { play: vi.fn(), stop: vi.fn(), flight: vi.fn() }
  const frame = shallowRef(at(ms - 1, true))
  scope.run(() => watchFlightAudio(sound, () => ({ track: run, frame: frame.value, follow: false, speed: 1, comparison: true })))
  frame.value = at(ms, true, 0)
  await nextTick()
  frame.value = at(ms, true, 30)
  await nextTick()
  scope.stop()
  expect(sound.play.mock.calls).toEqual([['timeout', 0, true]])
})

it('reacts to the pinned test champion without scoring a test flight', () => {
  const { at } = flightTimeline(undefined, comparison(), { ...weights, checkpoint: -1, damage: -1 })!
  expect(at(1450, true)).toMatchObject({ mood: 'sad', event: { sign: 0, kind: 'impact' } })
  expect(at(2300, true)).toMatchObject({ mood: 'happy', event: { sign: 0, kind: 'checkpoint' } })
  expect(at(2300, true).thrust).toBe(0)
  expect(at(3600, true)).toMatchObject({ mood: 'proud', thrust: 0, event: { sign: 0, kind: 'finish' } })
})

it.each(['en', 'fr'] as const)('describes the selected pilot, mood, signed event and HP in %s', async lang => {
  const fr = lang === 'fr'
  const look = { name: 'Nova', palette: 'mint', expression: 'wink', accessory: 'none' }
  const portrait = (comparing: boolean) => {
    const source = comparing ? flightTimeline(undefined, comparison()) : flightTimeline(group, undefined, weights)
    return renderToString(h(FlightPortrait, { lang, look, comparing, frame: source!.at(1450, false) }))
  }
  const training = await portrait(false)
  expect(training).toContain(fr ? 'Nova · Premier pilote · Tristesse · Choc · Pénalité · 74 PV'
    : 'Nova · First pilot · Sad · Impact · Penalty · 74 HP')
  expect(training).toContain('data-sign="-1"')
  const replay = await portrait(true)
  expect(replay).toContain(fr ? 'Hors score' : 'Unscored')
  expect(replay).toContain(fr ? 'Nova · Champion en trait plein' : 'Nova · Solid-line champion')
  expect(replay).toContain('data-sign="0"')
  expect(replay).not.toContain(fr ? 'Pénalité' : 'Penalty')
})

it.each([['en', 'HP', 'Out of HP'], ['fr', 'PV', 'Zéro PV']] as const)(
  'hides the heart, number and meter together but still names a crash in %s', async (lang, unit, lost) => {
    const look = { name: 'Nova', palette: 'mint', expression: 'wink', accessory: 'none' }
    const fatal: Sample = { ...group, tracks: [[...lead.slice(0, -1), [3600, 60, 2, 0, 0]]], leadEvents: [{ t: 3600, kind: 'loss' }] }
    const portrait = (comparing: boolean, health?: boolean) => {
      const source = comparing ? flightTimeline(undefined, comparison()) : flightTimeline(fatal, undefined, weights)
      return renderToString(h(FlightPortrait, { lang, look, comparing, health, frame: source!.at(comparing ? 1450 : 3600, false) }))
    }
    for (const comparing of [false, true]) {
      const shown = await portrait(comparing), hidden = await portrait(comparing, false)
      const health = [/<svg/, /class="hp"/, /class="meter"/, new RegExp(' · \\d+ ' + unit + '"')]
      for (const part of health) expect(shown).toMatch(part)
      for (const part of health) expect(hidden).not.toMatch(part)
      for (const part of [/<canvas/, /data-mood="[a-z]+"/, /data-event="[a-z]+"/, /data-sign="-?[01]"/]) {
        expect(hidden.match(part)?.[0]).toBe(shown.match(part)![0])
      }
    }
    const crash = await portrait(false, false)
    expect(crash).toContain('data-event="loss"')
    expect(crash).toContain(`>${lost}</span>`)
    expect(crash).toMatch(new RegExp('aria-label="Nova · [^"]*' + lost))
  },
)

it.each([[false, 4], [false, 96], [true, 4], [true, 96]])('shows HP by the length of the meter (comparing: %s, HP: %i)', async (comparing, hp) => {
  const look = { name: 'Nova', palette: 'mint', expression: 'wink', accessory: 'none' }
  const source = comparing ? flightTimeline(undefined, comparison()) : flightTimeline(group, undefined, weights)
  const html = await renderToString(h(FlightPortrait, { lang: 'en', look, comparing, frame: { ...source!.at(1450, false), hp } }))
  expect(html).toMatch(new RegExp(`class="meter"[^>]*><div[^>]*style="width:${hp}%`))
})

// The player journey checks the painted result. This only stops the rules from being dropped.
it('gives the meter an outline, a fill and a solid panel in forced colours', () => {
  const styles = readFileSync(new URL('../components/FlightPortrait.vue', import.meta.url), 'utf8')
  const forced = styles.split('@media (forced-colors: active) {')[1]!
  const rule = (selector: string) => forced.split('\n').find(line => line.startsWith(`  ${selector} {`))
  expect(rule('.meter')).toMatch(/border: 1px solid CanvasText;.* background: Canvas;/)
  expect(rule('.meter div')).toContain('background: CanvasText;')
  expect(rule('.lens, .readings')).toContain('background: Canvas;')
})

it('prioritises a terminal loss over the last impact, and never charges a timeout as a loss', () => {
  const fatal: Sample = { ...group, tracks: [[...lead.slice(0, -1), [3600, 60, 2, 0, 0]]],
    leadEvents: [{ t: 3600, kind: 'impact' }, { t: 3600, kind: 'loss' }] }
  expect(flightTimeline(fatal, undefined, defaultConfig().weights)!.at(3600, true))
    .toMatchObject({ mood: 'sad', event: { kind: 'loss', sign: 0, simultaneousImpact: true } })
  expect(flightTimeline(fatal, undefined, weights)!.at(3600, true))
    .toMatchObject({ mood: 'sad', event: { kind: 'loss', sign: -1, simultaneousImpact: true } })
  expect(flightTimeline(fatal, undefined, { ...weights, loss: -1 })!.at(3600, true))
    .toMatchObject({ mood: 'happy', event: { kind: 'loss', sign: 1, simultaneousImpact: true } })
  const timeout: Sample = { ...group, leadEvents: [{ t: 3600, kind: 'timeout' }] }
  expect(flightTimeline(timeout, undefined, weights)!.at(3600, true))
    .toMatchObject({ mood: 'tired', event: { kind: 'timeout', sign: 0 } })
})

it.each(['timeout', 'loss', 'finish'] as const)('plays the contact before a simultaneous %s without repeating either cue', async kind => {
  const hp = kind === 'loss' ? 0 : 1
  const tape: Sample = { ...group, tracks: [[[0, 0, 0, 0, 100], [36000, 127, 2, 0, hp]]],
    leadEvents: [{ t: 32500, kind: 'impact', hp: 90 }, { t: 33000, kind: 'impact', hp: 75 },
      { t: 36000, kind: 'impact', hp }, { t: 36000, kind: 'progress' }, { t: 36000, kind }] }
  const { at } = flightTimeline(tape, undefined, weights)!
  const scope = effectScope()
  const sound = { play: vi.fn(), stop: vi.fn(), flight: vi.fn() }
  const frame = shallowRef(at(35999, true))
  scope.run(() => watchFlightAudio(sound, () => ({ track: tape, frame: frame.value, follow: true, speed: 1 })))
  frame.value = at(36000, true, 0)
  await nextTick()
  expect(frame.value).toMatchObject({ hp, mood: 'surprised', ended: true, thrust: 0 })
  expect(sound.play.mock.calls).toEqual([['impact', -1, false]])
  frame.value = at(36000, true, surpriseMs - 1)
  await nextTick()
  expect(sound.play).toHaveBeenCalledOnce()
  frame.value = at(36000, true, surpriseMs)
  await nextTick()
  const mood = { loss: 'sad', timeout: 'tired', finish: 'proud' }[kind]
  const sign = { loss: -1, timeout: 0, finish: 1 }[kind]
  expect(frame.value).toMatchObject({ hp, mood, ageMs: 0, event: { kind, sign, simultaneousImpact: true } })
  frame.value = at(36000, true, surpriseMs + 50)
  await nextTick()
  frame.value = at(36000, true)
  await nextTick()
  expect(sound.play.mock.calls).toEqual([['impact', -1, false], [kind, sign, false]])
  expect(frame.value.endingBeat).toBe(false)
  expect(at(36000, false)).toMatchObject({ mood, animated: false })
  expect(at(35999, false).hp).toBe(75)
  expect(at(36000, false, 0)).toMatchObject({ hp, mood: 'surprised', animated: false })
  scope.stop()
})

it.each([0, 8])('preserves a hit %i ms before a checkpoint on the same paint, even after a rewind', async gap => {
  const sample: Sample = { ...group, leadEvents: [
    { t: 1175, kind: 'impact', hp: 91 }, { t: 1175 + gap, kind: 'checkpoint' },
    { t: 1192, kind: 'impact', hp: 74 }, { t: 1192, kind: 'progress' },
  ] }
  const { at } = flightTimeline(sample, undefined, { ...weights, checkpoint: -1 })!
  const scope = effectScope()
  const sound = { play: vi.fn(), stop: vi.fn(), flight: vi.fn() }
  const frame = shallowRef(at(1174, true))
  scope.run(() => watchFlightAudio(sound, () => ({ track: lead, frame: frame.value, follow: false, speed: 2 })))
  for (const ms of [1193, 1394, 1395, 1450, 1174, 1184, 1395]) {
    frame.value = at(ms, true)
    await nextTick()
  }
  const once = [['impact', -1, false], ['checkpoint', -1, false]]
  expect(sound.play.mock.calls).toEqual([...once, ...once])
  expect(at(1174, false)).toMatchObject({ hp: 100, mood: 'focus' })
  expect(at(1175, false)).toMatchObject({ hp: 91, mood: 'surprised' })
  expect(at(1394, false)).toMatchObject({ hp: 74, mood: 'surprised', event: { t: 1175 } })
  expect(at(1395, false)).toMatchObject({ mood: 'sad', ageMs: 0, event: { kind: 'checkpoint', t: 1175 + gap } })
  expect(!!frame.value.event?.simultaneousImpact).toBe(gap === 0)
  scope.stop()
})

it('keeps the original impact clock when the next tick finishes in the same paint', async () => {
  const run = comparison()
  run.tape.leadEvents = [{ t: 3592, kind: 'impact', hp: 74 }, { t: 3600, kind: 'finish' }]
  const { at } = flightTimeline(undefined, run)!
  const scope = effectScope()
  const sound = { play: vi.fn(), stop: vi.fn(), flight: vi.fn() }
  const frame = shallowRef(at(3580, true))
  scope.run(() => watchFlightAudio(sound, () => ({ track: run, frame: frame.value, follow: false, speed: 2, comparison: true })))
  frame.value = at(3600, true, 0)
  await nextTick()
  expect(frame.value).toMatchObject({ mood: 'surprised', ageMs: 8, event: { t: 3592, sign: 0 } })
  frame.value = at(3600, true, 212)
  await nextTick()
  expect(frame.value).toMatchObject({ mood: 'proud', ageMs: 0 })
  expect(frame.value.event?.simultaneousImpact).toBeUndefined()
  expect(sound.play.mock.calls).toEqual([['impact', 0, true], ['finish', 0, true]])
  scope.stop()
})

it('never treats signed commands or drifting speed as applied jet power', () => {
  const run = comparison()
  for (const frame of run.tape.frames) frame.choices = [-1, -1]
  expect(flightTimeline(undefined, run)!.at(2300, true).thrust).toBe(0)
  expect(flightTimeline(group)!.at(2300, true).thrust).toBe(0)
})

it('drives the engine sound with the power of all four jets, in groups and comparisons', () => {
  const powers = [[0, 0, 0, 0], [100, 0, 0, 0], [0, 0, 0, 100], [50, 0, 50, 0], [100, 0, 0, 100], [100, 0, 0, 100]]
  // A pilot who never moves, so travel speed can't be what is heard.
  const points = powers.map((jets, i) => [i * 100, 40, 9, 0, 100, ...jets])
  const run = comparison()
  run.tape.frames = powers.map((jets, i): Frame => ({ t: i * 100, x: 40, y: 9, a: 0, hp: 74, memory: [], rays: [],
    choices: [1, 1], jets: jets.map(n => n / 100) as Jets }))
  for (const { at } of [flightTimeline({ ...group, tracks: [points], leadEvents: [] })!, flightTimeline(undefined, run)!]) {
    const levels = [0, 100, 200, 300, 400].map(ms => at(ms, true).thrust)
    expect(levels[0]).toBe(0)
    expect(levels[1]).toBeCloseTo(Math.SQRT1_2)
    expect(levels[2]).toBe(levels[1])
    expect(levels[3]).toBeCloseTo(Math.SQRT1_2)
    expect(levels[4]).toBe(1)
    expect(at(50, true).thrust).toBeCloseTo(Math.sqrt(.25))
    expect(at(500, true).thrust).toBe(0)
  }
})

it('sounds one crossed event, never a seek, resume, speed edit, stale pilot or hidden frame', async () => {
  const scope = effectScope()
  const sound = { play: vi.fn(), stop: vi.fn(), flight: vi.fn() }
  const selected = shallowRef(flightTimeline(group, undefined, weights)!)
  const ms = ref(0), speed = ref(1), audible = ref(true), follow = ref(false)
  scope.run(() => watchFlightAudio(sound, () => audible.value ? {
    track: selected.value.track, frame: selected.value.at(ms.value, true),
    follow: follow.value, speed: speed.value, comparison: selected.value.track !== lead,
  } : undefined))
  expect(sound.flight).toHaveBeenLastCalledWith(true, 1, -1)
  ms.value = 650
  await nextTick()
  speed.value = .25
  follow.value = true
  ms.value = 1000
  await nextTick()
  expect(sound.flight).toHaveBeenLastCalledWith(true, .25, 0)
  expect(sound.play.mock.calls).toEqual([['progress', 1, false]])
  audible.value = false
  ms.value = 1200
  await nextTick()
  expect(sound.stop).toHaveBeenCalledOnce()
  ms.value = 1450
  await nextTick()
  audible.value = true
  await nextTick()
  selected.value = flightTimeline(undefined, comparison())!
  ms.value = 2200
  await nextTick()
  expect(sound.play).toHaveBeenCalledOnce()
  ms.value = 3550
  await nextTick()
  ms.value = 3600
  await nextTick()
  expect(sound.flight).toHaveBeenLastCalledWith(false, .25, 0)
  expect(sound.play.mock.calls.at(-1)).toEqual(['finish', 0, true])
  ms.value = 0
  await nextTick()
  ms.value = 1280
  await nextTick()
  expect(sound.play.mock.calls).toEqual([['progress', 1, false], ['finish', 0, true], ['impact', 0, true]])
  sound.stop.mockClear()
  scope.stop()
  expect(sound.stop).toHaveBeenCalledOnce()
})

it('shows only the followed pilot’s current allowance, including when seeking backwards', () => {
  const group: Sample = { ...cave, generation: 1, tracks: [], gateLimitsMs: [18000, 30000, 12000],
    leadEvents: [{ t: 7217, kind: 'checkpoint' }, { t: 35500, kind: 'checkpoint' }, { t: 47500, kind: 'timeout' }] }
  expect(gateClock(group, 0)).toEqual({ gate: 1, seconds: 18 })
  expect(gateClock(group, 7217)).toEqual({ gate: 2, seconds: 30 })
  expect(gateClock(group, 35500)).toEqual({ gate: null, seconds: 12 })
  expect(gateClock(group, 47499)).toEqual({ gate: null, seconds: 1 })
  expect(gateClock(group, 47500)).toEqual({ gate: null, seconds: 0 })
  expect(gateClock(group, 7216)).toEqual({ gate: 1, seconds: 11 })
  expect(gateClock({ ...group, leadEvents: [{ t: 5000, kind: 'loss' }] }, 7217)).toBeUndefined()
  expect(gateClock({ ...group, leadEvents: undefined }, 7217)).toBeUndefined()
})
