import { afterEach, expect, it, vi } from 'vitest'
import { effectScope, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import SoundControls from '../components/SoundControls.vue'
import { makeClip, type Clip } from './clips'
import { useFlightSound } from './index'
import { createMixer, type Levels } from './mixer'

const levels: Levels = { voice: 100, impacts: 100, gates: 100, engine: 100, cave: 100 }
const parameter = () => ({ value: 1, setTargetAtTime: vi.fn() })
function audio() {
  const sources: ReturnType<typeof source>[] = []
  function source() {
    return { start: vi.fn(), stop: vi.fn(), playbackRate: parameter(), connect: (node: GainNode) => node, loop: false,
      buffer: null as AudioBuffer | null }
  }
  return {
    sources, currentTime: 0, state: 'running', onstatechange: null as (() => void) | null,
    resume: vi.fn().mockResolvedValue(undefined), close: vi.fn().mockResolvedValue(undefined),
    createGain: () => ({ gain: parameter(), connect() {} }),
    createBuffer: vi.fn((_channels: number, length: number) => {
      const samples = new Float32Array(length)
      return { getChannelData: () => samples }
    }),
    createBufferSource() {
      const node = source()
      sources.push(node)
      return node
    },
  }
}

function setup() {
  const device = audio()
  const create = vi.fn(function () { return device })
  const store = new Map<string, string>()
  vi.stubGlobal('AudioContext', create)
  vi.stubGlobal('window', Object.assign(new EventTarget(), {
    localStorage: { getItem: store.get.bind(store), setItem: store.set.bind(store) },
  }))
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
  const scope = effectScope()
  const open = () => scope.run(useFlightSound)!
  return { device, create, store, scope, open }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('has prompt, finite, distinct attacks and gives all channels headroom together', () => {
  const context = audio() as unknown as BaseAudioContext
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
  const context = audio()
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
  expect(context.sources[6].buffer).toBe(context.sources[1].buffer) // gate
  expect(context.sources[5].buffer).toBe(context.sources[0].buffer) // loss and negative progress
  mixer.stop()
  expect(context.sources.every(s => s.stop.mock.calls.length === 1)).toBe(true)
})

it('matches inverted rewards and neutral replay events, with varied gasps for repeated hits', () => {
  const context = audio()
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
    expect(data.slice(0, 250)).toEqual(makeClip(output, clip, i === 4 ? 1 : 0).getChannelData(0).slice(0, 250))
  }
})

it('lets a checkpoint chirp follow a gasp while retaining the two physical sounds', () => {
  const context = audio()
  const output = context as unknown as BaseAudioContext
  const mixer = createMixer(output, levels)
  mixer.play('impact', -1)
  context.currentTime = .22
  mixer.play('checkpoint', 1)
  const expected: Clip[] = ['bonk', 'surprised', 'gate', 'happy']
  expect(context.sources).toHaveLength(expected.length)
  for (const [i, clip] of expected.entries()) {
    const data = context.sources[i].buffer!.getChannelData(0)
    expect(data.slice(0, 256)).toEqual(makeClip(output, clip, i === 3 ? 1 : 0).getChannelData(0).slice(0, 256))
  }
})

it.each(['progress', 'checkpoint'] as const)('chirps for unscored Compare %s but respects zero-weight Group events', async cue => {
  const { open, device, scope } = setup()
  const sound = open()
  await sound.toggle()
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

it('never allocates audio before a gesture and follows only one pilot, releasing loops before the finish tail', async () => {
  vi.useFakeTimers()
  const { open, create, device, scope } = setup()
  const sound = open()
  sound.flight(true, 1, 1)
  sound.play('impact', -1)
  expect(create).not.toHaveBeenCalled()
  await sound.toggle()
  expect(device.sources).toHaveLength(0)
  sound.flight(true, 1, -1)
  expect(device.sources).toHaveLength(1)
  for (let i = 0; i < 10; i++) sound.flight(true, 2, i / 10)
  expect(device.sources).toHaveLength(2)
  expect(device.sources[1].playbackRate.setTargetAtTime).toHaveBeenCalled()
  sound.play('finish', 1)
  sound.flight(false, 1, -1)
  expect(device.sources.map(s => s.stop.mock.calls.length)).toEqual([1, 1, 0, 0])
  sound.stop()
  sound.stop()
  expect(device.sources.every(s => s.stop.mock.calls.length === 1)).toBe(true)
  scope.stop()
  vi.advanceTimersByTime(30)
  expect(device.close).toHaveBeenCalledOnce()
})

it('silences running and incoming cues on hide, page exit and explicit mute', async () => {
  const { open, device, scope } = setup()
  const sound = open()
  await sound.toggle()
  sound.play('timeout', 0)
  Object.assign(document, { hidden: true })
  document.dispatchEvent(new Event('visibilitychange'))
  expect(device.sources[0].stop).toHaveBeenCalledOnce()
  sound.play('finish', 1)
  sound.flight(true, 1, .2)
  expect(device.sources).toHaveLength(1)
  Object.assign(document, { hidden: false })
  sound.flight(true, 1, .2)
  window.dispatchEvent(new Event('pagehide'))
  expect(device.sources.every(s => s.stop.mock.calls.length === 1)).toBe(true)
  await sound.toggle()
  sound.play('checkpoint', 1)
  expect(device.sources).toHaveLength(3)
  scope.stop()
})

it.each([
  ['en', 'suspended', 'Sound interrupted', 'Enable sound'],
  ['fr', 'interrupted', 'Son interrompu', 'Activer le son'],
] as const)('requires a new gesture after an interruption in %s', async (lang, state, hint, title) => {
  const { open, device, create, scope } = setup()
  const sound = open()
  await sound.toggle()
  sound.flight(true, 1, .5)
  sound.play('progress', 1)
  expect(await renderToString(h(SoundControls, { lang, sound }))).toContain('role="status"')
  const stale = device.onstatechange!
  device.state = state
  stale()
  expect(sound.enabled.value).toBe(false)
  expect(device.close).toHaveBeenCalledOnce()
  for (const source of device.sources) expect(source.stop).toHaveBeenCalledWith(0)
  const html = await renderToString(h(SoundControls, { lang, sound }))
  expect(html).toContain(hint)
  expect(html).toContain(`title="${title}"`)
  expect(html).toContain('aria-pressed="false"')
  device.state = 'running'
  sound.play('finish', 1)
  expect(device.sources).toHaveLength(3)
  const fresh = audio()
  create.mockImplementationOnce(function () { return fresh })
  await sound.toggle()
  device.state = 'closed'
  stale()
  expect(sound.enabled.value).toBe(true)
  expect(fresh.sources).toHaveLength(0)
  sound.play('progress', 1)
  expect(fresh.sources).toHaveLength(1)
  scope.stop()
})

it('persists validated independent levels without restoring autoplay and tolerates blocked storage', async () => {
  const { open, device, store, scope } = setup()
  const key = 'darwins-drones.sound.v1'
  store.set(key, '{"engine":0,"voice":105,"impacts":"0","cave":12}')
  const sound = open()
  expect(sound.levels).toMatchObject({ engine: 0, voice: 75, impacts: 65, cave: 12 })
  await sound.toggle()
  sound.flight(true, 1, 1)
  sound.setLevel('cave', 0)
  expect(device.sources[0].stop).toHaveBeenCalledOnce()
  sound.setLevel('voice', 0)
  sound.play('impact', -1)
  expect(device.sources).toHaveLength(2)
  const restored = open()
  expect(restored.enabled.value).toBe(false)
  expect(restored.levels).toMatchObject({ engine: 0, voice: 0, cave: 0 })
  Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied') } })
  const fallback = open()
  fallback.setLevel('voice', 89)
  expect(fallback.levels.voice).toBe(89)
  scope.stop()
})

it('survives denied, missing, and stalled unlocks without replaying missed events', async () => {
  vi.useFakeTimers()
  const { open, device, scope } = setup()
  const sound = open()
  device.resume.mockRejectedValueOnce(new Error('blocked'))
  await sound.toggle()
  expect(sound.status.value).toBe('unavailable')
  let release!: () => void
  device.resume.mockReturnValueOnce(new Promise<void>(resolve => { release = resolve }))
  const toggle = sound.toggle()
  expect(sound.enabled.value).toBe(false)
  expect(sound.status.value).toBe('starting')
  vi.advanceTimersByTime(3000)
  release()
  await toggle
  expect(sound.enabled.value).toBe(false)
  sound.play('progress', 1)
  expect(device.sources).toHaveLength(0)
  vi.stubGlobal('AudioContext', undefined)
  await sound.toggle()
  expect(sound.status.value).toBe('unavailable')
  scope.stop()
})
