import { afterEach, expect, it, vi } from 'vitest'
import { effectScope, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import SoundControls from '../components/SoundControls.vue'
import SoundNote from '../components/SoundNote.vue'
import { makeClip, type Clip } from './clips'
import { useFlightSound } from './index'
import { createMixer, type Levels } from './mixer'
import { fakeBrowser, fakeDevice, settle, soundButton } from './testSpeaker'
import { chassis } from '../bot-ui/chassis'
import { takes } from './timbre'

const levels: Levels = { voice: 100, impacts: 100, gates: 100, engine: 100, cave: 100 }
const choice = 'darwins-drones.workshop.v1', volumes = 'darwins-drones.sound.v1'

function setup() {
  const browser = fakeBrowser()
  const scope = effectScope()
  /** Opens or reloads the game on the flight page. */
  const open = () => {
    const speaker = browser.visit()
    return { speaker, sound: scope.run(useFlightSound)! }
  }
  const button = (lang: 'en' | 'fr' = 'en') => renderToString(h('div', [h(SoundControls, { lang }), h(SoundNote, { lang })]))
  return { ...browser, browser, scope, open, button }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('has prompt, finite, distinct attacks and gives all channels headroom together', () => {
  const context = fakeDevice() as unknown as BaseAudioContext
  const voices: Clip[] = ['happy', 'surprised', 'proud', 'sad', 'tired']
  function peak(clip: Clip) {
    const data = makeClip(context, clip).getChannelData(0)
    expect(data[0]).toBe(0)
    expect(data.slice(0, 480).some(sample => Math.abs(sample) > .005)).toBe(true)
    if (voices.includes(clip)) expect(data.at(-1)).toBe(0)
    return data.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
  }
  const attacks = voices.map(clip => makeClip(context, clip).getChannelData(0)[250])
  expect(new Set(attacks).size).toBe(voices.length)
  expect(Math.max(...voices.map(peak)) + peak('bonk') + peak('gate') + peak('motor') + peak('air')).toBeLessThan(.65)
})

it('uses signed progress, independent gate and impact cues, and a single prioritised voice', () => {
  const context = fakeDevice()
  const mixer = createMixer(context as unknown as BaseAudioContext, levels)
  mixer.play('progress', 0)
  expect(context.sources).toHaveLength(0)
  mixer.play('progress', -1)
  mixer.play('checkpoint', 1)
  for (let i = 0; i < 50; i++) mixer.play('impact', -1)
  mixer.play('loss', -1)
  mixer.play('progress', 1)
  expect(context.sources).toHaveLength(6)
  expect(context.sources.map(s => s.stop.mock.calls.length)).toEqual([1, 0, 1, 0, 1, 0])
  context.currentTime = 1
  mixer.play('checkpoint', 0)
  expect(context.sources).toHaveLength(7)
  expect(context.sources[6].buffer).not.toBe(context.sources[1].buffer) // gate
  expect(context.sources[5].buffer).not.toBe(context.sources[0].buffer) // loss and negative progress
  mixer.stop()
  expect(context.sources.every(s => s.stop.mock.calls.length === 1)).toBe(true)
})

it('matches inverted rewards and neutral replay events, with varied gasps for repeated hits', () => {
  const context = fakeDevice()
  const output = context as unknown as BaseAudioContext
  const mixer = createMixer(output, { ...levels, impacts: 0, gates: 0 })
  mixer.play('finish', -1)
  mixer.stop()
  mixer.play('loss', 1)
  mixer.stop()
  mixer.play('timeout', 0)
  mixer.stop()
  mixer.play('impact', 0)
  context.currentTime = .5
  mixer.play('impact', -1)
  const expected: Clip[] = ['sad', 'happy', 'tired', 'surprised', 'surprised']
  expect(context.sources).toHaveLength(expected.length)
  for (const [i, clip] of expected.entries()) {
    const data = context.sources[i].buffer!.getChannelData(0)
    const variants = i === 4 ? [1, 2, 3] : [0]
    expect(variants.map(v => makeClip(output, clip, v).getChannelData(0).slice(0, 250))).toContainEqual(data.slice(0, 250))
  }
})

it('lets a checkpoint chirp follow a gasp while retaining the two physical sounds', () => {
  const context = fakeDevice()
  const output = context as unknown as BaseAudioContext
  const mixer = createMixer(output, levels)
  mixer.play('impact', -1)
  context.currentTime = .22
  mixer.play('checkpoint', 1)
  const expected: Clip[] = ['bonk', 'surprised', 'gate', 'happy']
  expect(context.sources).toHaveLength(expected.length)
  for (const [i, clip] of expected.entries()) {
    const data = context.sources[i].buffer!.getChannelData(0)
    expect(data.slice(0, 256)).toEqual(makeClip(output, clip).getChannelData(0).slice(0, 256))
  }
})

it.each(['progress', 'checkpoint'] as const)('chirps for unscored Compare %s but respects zero-weight Group events', async cue => {
  const { open, gesture, devices, scope } = setup()
  const { sound } = open()
  await gesture()
  const [device] = devices
  sound.play(cue, 0)
  const physical = cue === 'checkpoint' ? 1 : 0
  expect(device.sources).toHaveLength(physical)
  sound.stop()
  sound.play(cue, 0, true)
  expect(device.sources).toHaveLength(2 * physical + 1)
  const happy = makeClip(device as unknown as BaseAudioContext, 'happy')
  expect(device.sources.at(-1)!.buffer!.getChannelData(0).slice(0, 250)).toEqual(happy.getChannelData(0).slice(0, 250))
  scope.stop()
})

it.each([
  ['en', 'Sound is on. It starts when you click, tap or press a key.', 'Mute sound'],
  ['fr', 'Le son est activé. Il démarre dès que vous cliquez, touchez l’écran ou appuyez sur une touche.', 'Couper le son'],
] as const)('is on for a new player, and starts with the first gesture anywhere in %s', async (lang, waiting, mute) => {
  const { open, press, gesture, activation, create, devices, store, button, scope } = setup()
  const { speaker, sound } = open()
  sound.flight(true, 1, 1)
  sound.play('impact', -1)
  let html = await button(lang)
  expect(html).toContain('aria-pressed="true"')
  expect(html).toContain('data-speaker="waiting"')
  expect(html).toContain(`title="${waiting}"`)
  expect(html).toMatch(/role="status"[^>]*><\/p>/)
  // A touch only counts once it can no longer become a scroll.
  window.dispatchEvent(new Event('pointerdown'))
  expect(activation.isActive).toBe(false)
  expect(create).not.toHaveBeenCalled()

  press('pointerup')
  await gesture('click')
  expect(create).toHaveBeenCalledOnce()
  expect(speaker.status).toBe('on')
  expect(sound.enabled.value).toBe(true)
  // What happened before stays unheard.
  expect(devices[0].sources).toHaveLength(0)
  html = await button(lang)
  expect(html).toContain('aria-pressed="true"')
  expect(html).toContain(`title="${mute}"`)
  expect(store.size).toBe(0)
  scope.stop()
})

it('leaves a first press on a sound button to that button', async () => {
  const { open, gesture, create, scope } = setup()
  const { speaker } = open()
  for (const type of ['pointerdown', 'pointerup', 'click', 'keydown']) await gesture(type, soundButton)
  expect(create).not.toHaveBeenCalled()
  speaker.toggle()
  await settle()
  expect(speaker.status).toBe('off')
  await gesture()
  expect(create).not.toHaveBeenCalled()
  scope.stop()
})

it('remembers the player’s choice, off and on again, for the whole game', async () => {
  const { open, gesture, create, store, button, scope } = setup()
  // Saved by the Workshop when it had its own sound button.
  store.set(choice, '{"muted":true,"paused":true}')
  let { speaker } = open()
  expect(await button()).toContain('aria-pressed="false"')
  expect(await button()).toContain('title="Enable sound"')
  await gesture()
  expect(create).not.toHaveBeenCalled()

  speaker.toggle()
  await settle()
  expect(speaker.status).toBe('on')
  expect(JSON.parse(store.get(choice)!)).toEqual({ muted: false, paused: true })
  speaker = open().speaker
  expect(speaker.status).toBe('waiting')
  await gesture()
  expect(speaker.status).toBe('on')

  speaker.toggle()
  expect(JSON.parse(store.get(choice)!)).toEqual({ muted: true, paused: true })
  expect(open().speaker.status).toBe('off')
  scope.stop()
})

it('is on for this visit when the browser blocks or garbles what it saved', async () => {
  const { browser, open, gesture, store, scope } = setup()
  for (const broken of ['{', 'null', '7', '{"muted":"yes"}']) {
    store.set(choice, broken)
    expect(open().speaker.on).toBe(true)
    expect(store.get(choice)).toBe(broken)
  }
  browser.blocked = true
  const { speaker } = open()
  await gesture()
  expect(speaker.status).toBe('on')
  speaker.toggle()
  expect(speaker.status).toBe('off')
  scope.stop()
})

it('follows only one pilot, releasing loops before the finish tail', async () => {
  const { open, gesture, devices, scope } = setup()
  const { sound } = open()
  await gesture()
  const [device] = devices
  sound.flight(true, 1, -1)
  expect(device.sources).toHaveLength(1)
  for (let i = 0; i < 10; i++) sound.flight(true, 2, i / 10)
  expect(device.sources).toHaveLength(2)
  expect(device.sources[1].playbackRate.setTargetAtTime).toHaveBeenCalled()
  sound.play('finish', 1)
  sound.flight(false, 1, -1)
  expect(device.sources.map(s => s.stop.mock.calls.length)).toEqual([1, 1, 0, 0])
  scope.stop()
  expect(device.sources.every(s => s.stop.mock.calls.length === 1)).toBe(true)
})

it('lets the cave and the engine swell up, and gives the physical cues their attack', async () => {
  const { open, gesture, devices, scope } = setup()
  const { speaker, sound } = open()
  await gesture()
  const [device] = devices
  sound.flight(true, 1, .5)
  sound.play('impact', 0)
  const [cave, engine, bonk] = device.sources.map(({ volume }) => volume)
  // The loops start from silence, and the first frame's throttle doesn't rush them.
  expect([cave.value, engine.value, bonk.value]).toEqual([0, 0, .65])
  for (const loop of [cave, engine]) expect(loop.setTargetAtTime.mock.calls.every(([, , slow]) => slow === .12)).toBe(true)
  expect(cave.setTargetAtTime).toHaveBeenLastCalledWith(.55, 0, .12)
  device.currentTime = 1
  speaker.setLevel('cave', 30)
  sound.flight(true, 1, 1)
  expect(cave.setTargetAtTime).toHaveBeenLastCalledWith(.3, 1, .008)
  expect(engine.setTargetAtTime).toHaveBeenLastCalledWith(.5, 1, .008)
  scope.stop()
})

it('hums with the jets, whispers for a weak push and is silent while they all rest', async () => {
  const { open, gesture, devices, scope } = setup()
  const { sound } = open()
  await gesture()
  const [device] = devices
  sound.flight(true, 1, .5)
  device.currentTime = 1
  const engine = device.sources[1].volume.setTargetAtTime
  const level = (thrust: number) => {
    sound.flight(true, 1, thrust)
    return engine.mock.lastCall![0] / .5
  }
  // One jet at 5%, at a quarter and at full power. The hum follows the square root of the mean.
  const [weak, quarter, full] = [.05, .25, 1].map(power => level(Math.sqrt(power / 4)))
  expect(weak).toBeCloseTo(.23, 2)
  expect(quarter).toBeCloseTo(.5875)
  expect(full).toBeCloseTo(.725)
  expect(level(0)).toBe(0)
  expect(device.sources).toHaveLength(2)
  scope.stop()
})

it('falls silent when muted, hidden or left, and comes back without a gesture when the tab does', async () => {
  vi.useFakeTimers()
  const { open, gesture, hide, devices, create, store, scope } = setup()
  const { speaker, sound } = open()
  await gesture()
  const [device] = devices
  const allStopped = () => device.sources.every(s => s.stop.mock.calls.length === 1)
  sound.play('timeout', 0)
  await hide(true)
  expect(allStopped()).toBe(true)
  sound.play('finish', 1)
  sound.flight(true, 1, .2)
  expect(device.sources).toHaveLength(1)
  // The fade ends first.
  expect(device.suspend).not.toHaveBeenCalled()
  vi.advanceTimersByTime(40)
  expect(device.suspend).toHaveBeenCalledOnce()
  await hide(false)
  expect(speaker.status).toBe('on')
  sound.flight(true, 1, .2)
  expect(device.sources).toHaveLength(3)
  window.dispatchEvent(new Event('pagehide'))
  expect(allStopped()).toBe(true)
  await gesture()
  sound.play('checkpoint', 1)
  expect(device.sources).toHaveLength(5)
  expect(store.size).toBe(0)
  speaker.toggle()
  expect(allStopped()).toBe(true)
  await hide(true)
  await hide(false)
  sound.play('checkpoint', 1)
  expect(speaker.status).toBe('off')
  expect(device.sources).toHaveLength(5)
  expect(create).toHaveBeenCalledOnce()
  scope.stop()
})

it.each([
  ['en', 'suspended', 'Sound interrupted. It comes back when you click, tap or press a key.', 'Enable sound'],
  ['fr', 'interrupted', 'Son interrompu. Il revient dès que vous cliquez, touchez l’écran ou appuyez sur une touche.', 'Activer le son'],
] as const)('says that the browser interrupted it, and recovers with the next gesture in %s', async (lang, state, hint, title) => {
  const { open, gesture, devices, store, button, scope } = setup()
  const { speaker, sound } = open()
  await gesture()
  const [device] = devices
  sound.flight(true, 1, .5)
  sound.play('progress', 1)
  const stale = device.onstatechange!
  device.state = state
  stale()
  expect(sound.enabled.value).toBe(false)
  expect(device.close).toHaveBeenCalledOnce()
  for (const source of device.sources) expect(source.stop).toHaveBeenCalledWith(0)
  const html = await button(lang)
  expect(html).toContain(hint)
  expect(html).toContain(`title="${title}"`)
  expect(html).toContain('aria-pressed="false"')
  sound.play('finish', 1)
  expect(device.sources).toHaveLength(3)
  // It was the browser's doing, so it isn't kept as the player's choice.
  expect(speaker.on).toBe(true)
  expect(store.size).toBe(0)

  await gesture('keydown')
  stale()
  expect(speaker.status).toBe('on')
  expect(await button(lang)).not.toContain(hint)
  expect(devices).toHaveLength(2)
  expect(devices[1].sources).toHaveLength(0)
  sound.play('progress', 1)
  expect(devices[1].sources).toHaveLength(1)
  scope.stop()
})

it('persists validated independent levels and tolerates blocked storage', async () => {
  const { browser, open, gesture, devices, store, scope } = setup()
  store.set(volumes, '{"engine":0,"voice":105,"impacts":"0","cave":12}')
  const { speaker, sound } = open()
  expect(speaker.levels).toMatchObject({ engine: 0, voice: 75, impacts: 65, cave: 12 })
  await gesture()
  sound.flight(true, 1, 1)
  speaker.setLevel('cave', 0)
  expect(devices[0].sources[0].stop).toHaveBeenCalledOnce()
  speaker.setLevel('voice', 0)
  sound.play('impact', -1)
  expect(devices[0].sources).toHaveLength(2)
  expect(open().speaker.levels).toMatchObject({ engine: 0, voice: 0, cave: 0 })
  browser.blocked = true
  const fallback = open().speaker
  fallback.setLevel('voice', 89)
  expect(fallback.levels.voice).toBe(89)
  scope.stop()
})

it('says that sound is unavailable only to a player who pressed the button, and still saves it as on', async () => {
  vi.useFakeTimers()
  const { open, gesture, create, store, button, scope } = setup()
  const { speaker, sound } = open()
  const fail = () => create.mockImplementationOnce(function () { throw new Error('no device') })
  fail()
  await gesture()
  expect(speaker.status).toBe('waiting')
  expect(await button()).not.toContain('unavailable')

  speaker.toggle()
  fail()
  speaker.toggle()
  await settle()
  expect(speaker.status).toBe('unavailable')
  expect(await button()).toContain('Sound unavailable. Select Sound to try again.')
  expect(await button('fr')).toContain('Son indisponible. Sélectionnez Son pour réessayer.')
  expect(await button()).toContain('aria-pressed="false"')
  expect(JSON.parse(store.get(choice)!)).toEqual({ muted: false, paused: false })

  // A device that never answers is given up, and can't start late.
  const stuck = fakeDevice()
  let release!: () => void
  stuck.resume.mockReturnValueOnce(new Promise<void>(resolve => { release = resolve }))
  create.mockImplementationOnce(function () { return stuck })
  speaker.toggle()
  await vi.advanceTimersByTimeAsync(2500)
  expect(stuck.close).toHaveBeenCalledOnce()
  stuck.state = 'running'
  release()
  await settle()
  expect(speaker.status).toBe('unavailable')
  sound.play('progress', 1)
  expect(stuck.sources).toHaveLength(0)

  await gesture()
  expect(speaker.status).toBe('on')
  expect(await button()).not.toContain('unavailable')
  scope.stop()
})

it('gives a healthy device its time after a press, when the player looks at another tab or it is interrupted', async () => {
  vi.useFakeTimers()
  const { open, hide, devices, create, scope } = setup()
  const { speaker } = open()
  const pressTwice = async () => {
    speaker.toggle()
    speaker.toggle()
    await settle()
  }
  await pressTwice()
  expect(speaker.status).toBe('on')
  const [device] = devices
  const slowly = () => {
    let wake!: () => void
    device.resume.mockReturnValueOnce(new Promise<void>(resolve => {
      wake = () => {
        device.state = 'running'
        resolve()
      }
    }))
    return async () => {
      wake()
      await settle()
    }
  }

  // It had started, and takes a while to wake after the visit.
  await hide(true)
  vi.advanceTimersByTime(40)
  let wake = slowly()
  await hide(false)
  await vi.advanceTimersByTimeAsync(5000)
  expect(speaker.status).toBe('waiting')
  await wake()
  expect(speaker.status).toBe('on')

  // The player leaves before it has started.
  speaker.toggle()
  vi.advanceTimersByTime(40)
  const first = slowly()
  speaker.toggle()
  await hide(true)
  vi.advanceTimersByTime(40)
  await first()
  device.state = 'suspended'
  wake = slowly()
  await hide(false)
  await vi.advanceTimersByTimeAsync(5000)
  expect(speaker.status).toBe('waiting')
  await wake()
  expect(speaker.status).toBe('on')
  expect(device.close).not.toHaveBeenCalled()
  expect(create).toHaveBeenCalledOnce()

  // An interruption soon after the press keeps its own message.
  await pressTwice()
  device.state = 'suspended'
  device.onstatechange!()
  await vi.advanceTimersByTimeAsync(5000)
  expect(speaker.status).toBe('interrupted')
  scope.stop()
})

it.each(['hidden', 'off'] as const)('opens a new device when the browser closed the old one while the sound was %s', async away => {
  vi.useFakeTimers()
  const { open, gesture, hide, devices, create, scope } = setup()
  const { speaker, sound } = open()
  await gesture()
  const [device] = devices
  if (away === 'hidden') await hide(true)
  else speaker.toggle()
  vi.advanceTimersByTime(40)
  device.state = 'closed'
  device.resume.mockRejectedValue(new Error('closed'))
  device.onstatechange!()
  if (away === 'hidden') await hide(false)
  else speaker.toggle()
  await settle()
  expect(speaker.status).toBe('on')
  expect(create).toHaveBeenCalledTimes(2)
  // The wait after the press is over too.
  await vi.advanceTimersByTimeAsync(5000)
  expect(speaker.status).toBe('on')
  sound.play('progress', 1)
  expect(devices.map(({ sources }) => sources.length)).toEqual([0, 1])
  scope.stop()
})

it('never gives up a newer attempt because an older one failed late', async () => {
  vi.useFakeTimers()
  const { open, gesture, create, scope } = setup()
  /** A device whose attempts end only when the test says so. */
  const slow = () => {
    const device = fakeDevice(), attempts: { start(): void; fail(): void }[] = []
    device.resume.mockImplementation(() => new Promise<void>((resolve, reject) => {
      attempts.push({
        start() {
          device.state = 'running'
          resolve()
        },
        fail() { reject(new Error('refused')) },
      })
    }))
    create.mockImplementationOnce(function () { return device })
    return { device, attempts }
  }
  /** Turns the sound off and on, then clicks elsewhere before it has started. */
  const press = async (between = () => {}) => {
    const { speaker } = open()
    speaker.toggle()
    speaker.toggle()
    between()
    await gesture()
    return speaker
  }

  const { device, attempts } = slow()
  let speaker = await press()
  attempts[0].fail()
  await settle()
  expect(speaker.status).toBe('waiting')
  expect(device.close).not.toHaveBeenCalled()
  attempts[1].start()
  await settle()
  expect(speaker.status).toBe('on')

  // The same, but the browser closes the device in between.
  const old = slow(), next = slow()
  speaker = await press(() => { old.device.state = 'closed' })
  old.attempts[0].fail()
  await settle()
  expect(speaker.status).toBe('waiting')
  next.attempts[0].start()
  await settle()
  expect(speaker.status).toBe('on')
  expect(next.device.close).not.toHaveBeenCalled()

  // The newer one never answers. The player still hears about it in time.
  const stuck = slow()
  speaker = await press()
  stuck.attempts[0].fail()
  await vi.advanceTimersByTimeAsync(2499)
  expect(speaker.status).toBe('waiting')
  await vi.advanceTimersByTimeAsync(1)
  expect(speaker.status).toBe('unavailable')
  expect(stuck.device.close).toHaveBeenCalledOnce()
  scope.stop()
})

it('asks again after the browser refuses to start the device, and tells only a player who pressed the button', async () => {
  vi.useFakeTimers()
  const { open, gesture, create, devices, scope } = setup()
  const { speaker, sound } = open()
  const refusing = fakeDevice()
  refusing.resume.mockRejectedValueOnce(new Error('refused'))
  create.mockImplementationOnce(function () { return refusing })
  await gesture()
  expect(refusing.resume).toHaveBeenCalledOnce()
  expect(speaker.status).toBe('waiting')
  sound.play('progress', 1)
  expect(refusing.sources).toHaveLength(0)
  await gesture()
  expect(speaker.status).toBe('on')
  expect(create).toHaveBeenCalledOnce()

  speaker.toggle()
  refusing.resume.mockRejectedValueOnce(new Error('refused'))
  speaker.toggle()
  await settle()
  expect(speaker.status).toBe('unavailable')
  expect(refusing.close).toHaveBeenCalledOnce()
  await gesture()
  expect(speaker.status).toBe('on')
  expect(devices).toHaveLength(1)
  scope.stop()
})

it('follows the choice and the volumes of another tab, and starts only with a gesture in this one', async () => {
  vi.useFakeTimers()
  const { open, gesture, hide, elsewhere, create, devices, scope } = setup()
  const { speaker, sound } = open()
  await gesture()
  sound.flight(true, 1, .5)
  const [device] = devices, [cave, engine] = device.sources
  await elsewhere(volumes, { cave: 0, voice: 20 })
  expect(speaker.levels).toMatchObject({ cave: 0, voice: 20, engine: 50 })
  expect(cave.stop).toHaveBeenCalledOnce()
  // Pause in the Workshop is saved beside the choice. It says nothing about sound.
  await elsewhere(choice, { muted: false, paused: true })
  expect(speaker.status).toBe('on')
  expect(engine.stop).not.toHaveBeenCalled()

  await elsewhere(choice, { muted: true, paused: true })
  expect(speaker.status).toBe('off')
  expect(engine.stop).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(40)
  expect(device.suspend).toHaveBeenCalledOnce()
  await gesture()
  expect(speaker.status).toBe('off')

  await hide(true)
  await elsewhere(choice, { muted: false, paused: true })
  await hide(false)
  sound.play('progress', 1)
  expect(speaker.status).toBe('waiting')
  expect(device.resume).toHaveBeenCalledOnce()
  expect(create).toHaveBeenCalledOnce()
  expect(device.sources).toHaveLength(2)
  await gesture()
  expect(speaker.status).toBe('on')
  expect(create).toHaveBeenCalledTimes(2)
  scope.stop()
})

it('keeps a choice that the browser could not save when another tab only pauses Pip', async () => {
  const browser = fakeBrowser(), { store, gesture, elsewhere } = browser
  const unsaved = (speaker: ReturnType<typeof browser.visit>) => {
    browser.blocked = true
    speaker.toggle()
    browser.blocked = false
  }
  let speaker = browser.visit()
  await gesture()
  unsaved(speaker)
  await elsewhere(choice, { muted: false, paused: true })
  expect(speaker.status).toBe('off')

  store.set(choice, JSON.stringify({ muted: true }))
  speaker = browser.visit()
  unsaved(speaker)
  await settle()
  await elsewhere(choice, { muted: true, paused: true })
  expect(speaker.status).toBe('on')
  // A real change still counts, and so does a first one.
  await elsewhere(choice, { muted: false, paused: true })
  await elsewhere(choice, { muted: true, paused: true })
  expect(speaker.status).toBe('off')
  store.clear()
  speaker = browser.visit()
  await gesture()
  await elsewhere(choice, { muted: true, paused: false })
  expect(speaker.status).toBe('off')
})

it('shuffles every take without repeating at a refill', () => {
  for (const random of [() => 0, () => .42, () => .999]) {
    const next = takes(4, random)
    const draws = Array.from({ length: 40 }, next)
    for (let i = 0; i < draws.length; i += 4) {
      expect([...draws.slice(i, i + 4)].sort()).toEqual([0, 1, 2, 3])
      expect(draws[i]).not.toBe(draws[i - 1])
    }
  }
})

it('has four different calls per emotion and body, with room in the mix for a simultaneous hit and gate', () => {
  const output = fakeDevice() as unknown as BaseAudioContext
  const samples = new Set<string>()
  for (const body of chassis) {
    const peak = (clip: Clip) => Math.max(...[0, 1, 2, 3].map(variation => {
      const data = makeClip(output, clip, variation, body).getChannelData(0)
      expect(data.every(Number.isFinite)).toBe(true)
      if (clip !== 'motor' && clip !== 'air') {
        expect(data[0]).toBe(0)
        expect(Math.abs(data.at(-1)!)).toBeLessThan(.001)
        if (clip === 'surprised') expect(data.slice(180 * 24).every(v => v === 0)).toBe(true)
        if (clip !== 'gate') samples.add(data.filter((_, i) => i % 53 === 1).join(','))
      }
      return data.reduce((peak, v) => Math.max(peak, Math.abs(v)), 0)
    }))
    const loudest = Math.max(peak('happy'), peak('surprised'), peak('proud'), peak('tired'), peak('sad'))
    expect(loudest + peak('bonk') + peak('gate') + peak('motor') + peak('air')).toBeLessThan(.65)
  }
  expect(samples.size).toBe(chassis.length * 6 * 4)
})

it('varies physical effects and calls across replay boundaries while reusing a bounded set of buffers', () => {
  const context = fakeDevice()
  const mixer = createMixer(context as unknown as BaseAudioContext, levels, 'racer')
  for (let i = 0; i < 12; i++) {
    mixer.play('impact', -1)
    mixer.stop()
    mixer.play('checkpoint', 0)
    mixer.stop()
  }
  for (let i = 0; i < 3; i++) {
    const buffers = context.sources.filter((_, n) => n % 3 === i).map(s => s.buffer)
    expect(buffers).toHaveLength(12)
    expect(new Set(buffers).size).toBe(4)
    for (let j = 1; j < buffers.length; j++) expect(buffers[j]).not.toBe(buffers[j - 1])
  }
})
