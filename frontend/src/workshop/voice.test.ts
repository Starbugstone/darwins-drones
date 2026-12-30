import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { lineMs, lines, type Line } from './lines'
import { readSettings, saveSettings, voiceLevel } from './settings'
import { createVoice, speak } from './voice'

const parameter = () => ({ value: 1, setTargetAtTime: vi.fn() })
function audio() {
  const sources: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; volume: { value: number } }[] = []
  return {
    sources, currentTime: 0, outputLatency: .04, state: 'suspended', onstatechange: null as (() => void) | null, destination: {},
    resume: vi.fn(async function (this: { state: string }) { this.state = 'running' }),
    suspend: vi.fn(async function (this: { state: string }) { this.state = 'suspended' }),
    close: vi.fn().mockResolvedValue(undefined),
    createGain: () => ({ gain: parameter(), connect() {}, disconnect() {} }),
    createBuffer: (_channels: number, length: number, rate: number) => {
      const samples = new Float32Array(length)
      return { duration: length / rate, getChannelData: () => samples }
    },
    createBufferSource() {
      const source = {
        buffer: null, start: vi.fn(), stop: vi.fn(), disconnect() {}, volume: { value: 0 },
        connect(node: { gain: { value: number } }) { source.volume = node.gain; return node },
      }
      sources.push(source)
      return source
    },
  }
}

let device: ReturnType<typeof audio>, page: { hidden: boolean }, store: Map<string, string>
const create = vi.fn(function () { return device })
beforeEach(() => {
  device = audio()
  create.mockClear()
  page = { hidden: false }
  store = new Map()
  vi.stubGlobal('AudioContext', create)
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: store.set.bind(store) } })
})
afterEach(() => vi.unstubAllGlobals())
const flush = () => new Promise(done => setTimeout(done))
async function opened(options = {}) {
  const voice = createVoice({ level: () => 1, silent: () => false, ...options })
  voice.unlock()
  await flush()
  return voice
}

it.each(Object.keys(lines) as Line[])('says %s without a click, a gap at the start or clipping', line => {
  for (const variation of [0, 1, 2]) {
    const samples = speak(line, variation)
    expect(samples.every(sample => Math.abs(sample) < .95)).toBe(true)
    expect(Math.abs(samples[0])).toBeLessThan(.001)
    expect(Math.abs(samples[samples.length - 1])).toBeLessThan(.001)
    expect(samples.slice(0, 480).some(sample => Math.abs(sample) > .004)).toBe(true)
    expect(samples.length / 24).toBeCloseTo(lineMs(line) + 20, -1)
  }
})

it('stays closed until a gesture, then reports how late the speaker is', async () => {
  const voice = createVoice({ level: () => 1, silent: () => false })
  expect(voice.say('happy', 0, false)).toBe(0)
  voice.chime(170)
  expect(create).not.toHaveBeenCalled()
  voice.unlock()
  await flush()
  expect(voice.say('happy', 90, false)).toBe(40)
  expect(device.sources[0].start).toHaveBeenCalledWith(.09, 0)
  // The ring is started early, so that it is heard as the hat lands.
  voice.chime(170)
  expect(device.sources[1].start.mock.calls[0][0]).toBeCloseTo(.13)
})

it('is heard on the very change whose click opens the speaker', async () => {
  const voice = createVoice({ level: () => 1, silent: () => false })
  voice.unlock()
  device.state = 'suspended'
  voice.say('wow', 70, false)
  await flush()
  expect(device.sources).toHaveLength(1)
})

it('leaves one line playing when several were asked for while the speaker opened', async () => {
  device.resume.mockImplementation(async () => {
    await flush()
    device.state = 'running'
  })
  const voice = createVoice({ level: () => 1, silent: () => false })
  voice.unlock()
  for (let press = 0; press < 3; press++) voice.say('boop', 0, false)
  expect(device.sources).toHaveLength(0)
  await flush()
  expect(device.sources.map(({ stop }) => stop.mock.calls.length)).toEqual([1, 1, 0])
})

it('is silent when muted, turned down, hidden or closed', async () => {
  let muted = true, level = 1
  const voice = createVoice({ level: () => level, silent: () => muted })
  voice.unlock()
  expect(create).not.toHaveBeenCalled()
  muted = false
  voice.unlock()
  await flush()
  for (const [stop, start] of [
    [() => { muted = true }, () => { muted = false }],
    [() => { level = 0 }, () => { level = 1 }],
    [() => { page.hidden = true }, () => { page.hidden = false }],
  ]) {
    stop()
    voice.say('happy', 0, false)
    voice.chime(0)
    expect(device.sources).toHaveLength(0)
    start()
  }
  voice.say('happy', 0, false)
  expect(device.sources).toHaveLength(1)
  voice.dispose()
  voice.say('happy', 0, false)
  expect(device.sources).toHaveLength(1)
  expect(device.close).toHaveBeenCalled()
})

it('drops one line for the next, and drops everything when the page is left', async () => {
  const voice = await opened()
  voice.say('happy', 0, false)
  voice.say('giggle', 0, false)
  expect(device.sources[0].stop).toHaveBeenCalled()
  voice.sleep()
  expect(device.sources[1].stop).toHaveBeenCalled()
  expect(device.suspend).toHaveBeenCalled()
  // Idle chatter waits for the player to come back and touch something.
  await flush()
  voice.say('content', 0, true)
  await flush()
  expect(device.sources).toHaveLength(2)
})

it('speaks more softly on its own than in answer to the player', async () => {
  const voice = await opened()
  voice.say('happy', 0, false)
  voice.say('happy', 0, true)
  expect(device.sources[1].volume.value).toBeLessThan(device.sources[0].volume.value)
})

it('works without a speaker', () => {
  vi.stubGlobal('AudioContext', class { constructor() { throw new Error('no device') } })
  const voice = createVoice({ level: () => 1, silent: () => false })
  voice.unlock()
  expect(voice.say('happy', 0, false)).toBe(0)
  voice.hush()
  voice.dispose()
})

it('remembers its own mute and pause, and follows the voice level of the flight', () => {
  expect(readSettings()).toEqual({ muted: false, paused: false })
  expect(voiceLevel()).toBe(.75)
  saveSettings({ muted: true, paused: false })
  expect(readSettings()).toEqual({ muted: true, paused: false })
  store.set('darwins-drones.sound.v1', '{"voice":20}')
  expect(voiceLevel()).toBe(.2)
  // The flight's own settings are only read.
  expect(store.get('darwins-drones.sound.v1')).toBe('{"voice":20}')
  for (const broken of ['{', 'null', '7', '{"voice":"loud","muted":"yes"}']) {
    store.set('darwins-drones.sound.v1', broken)
    store.set('darwins-drones.workshop.v1', broken)
    expect(voiceLevel()).toBe(.75)
    expect(readSettings()).toEqual({ muted: false, paused: false })
  }
  vi.stubGlobal('window', { get localStorage() { throw new Error('blocked') } })
  expect(readSettings()).toEqual({ muted: false, paused: false })
  saveSettings({ muted: true, paused: true })
})
