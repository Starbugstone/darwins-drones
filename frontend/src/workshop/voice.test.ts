import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope, type EffectScope } from 'vue'
import { fakeBrowser, settle } from '../sound/testSpeaker'
import { lineMs, lines, mouthAt, type Line } from './lines'
import { readSettings, saveSettings } from './settings'
import { createVoice, speak } from './voice'

let browser: ReturnType<typeof fakeBrowser>, speaker: ReturnType<typeof browser.visit>, scope: EffectScope
beforeEach(() => {
  browser = fakeBrowser()
  speaker = browser.visit()
  scope = effectScope()
})
afterEach(() => {
  scope.stop()
  vi.unstubAllGlobals()
})
const createdVoice = () => scope.run(createVoice)!
async function opened() {
  const voice = createdVoice()
  await browser.gesture()
  return { voice, device: browser.devices[0] }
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
  const voice = createdVoice()
  expect(voice.say('happy', 0, false)).toBe(0)
  voice.chime(170)
  expect(browser.create).not.toHaveBeenCalled()
  await browser.gesture()
  const [device] = browser.devices
  expect(device.sources).toHaveLength(0)
  expect(voice.say('happy', 90, false)).toBe(40)
  expect(device.sources[0].start).toHaveBeenCalledWith(.09, 0)
  // The ring is started early, so that it is heard as the hat lands.
  voice.chime(170)
  expect(device.sources[1].start.mock.calls[0][0]).toBeCloseTo(.13)
})

it('is heard on the very change whose click opens the speaker', async () => {
  const voice = createdVoice()
  browser.press()
  voice.say('wow', 70, false)
  await settle()
  expect(browser.devices[0].sources).toHaveLength(1)
})

it('plays only the last line when several were asked for while the speaker opened', async () => {
  const voice = createdVoice()
  browser.press()
  for (let press = 0; press < 3; press++) voice.say('boop', 0, false)
  await settle()
  expect(browser.devices[0].sources.map(({ stop }) => stop.mock.calls.length)).toEqual([0])
  browser.visit()
  const left = createdVoice()
  browser.press()
  left.say('boop', 0, false)
  left.hush()
  await settle()
  expect(browser.devices[1].sources).toHaveLength(0)
})

it.each([
  ['wow', 'joins her line in progress', 150, [[0, .15]]],
  ['wow', 'says all of it on a slow speaker', 400, [[0, 0]]],
  ['wow', 'still does after a second', 1100, [[0, 0]]],
  ['wow', 'stays quiet once it is too late', 1300, []],
  ['boop', 'joins a short one early on', 40, [[0, .04]]],
  ['boop', 'says all of a short one that is half over', 60, [[0, 0]]],
  ['boop', 'never loses a short one that is just over', 150, [[0, 0]]],
] as const)('%s: %s when the speaker opens %s ms after her line began', async (line, _, late, starts) => {
  const voice = createdVoice(), clock = vi.spyOn(performance, 'now').mockReturnValue(1000)
  browser.press()
  voice.say(line, 0, false)
  clock.mockReturnValue(1000 + late)
  await settle()
  clock.mockRestore()
  expect(browser.devices[0].sources.map(({ start }) => start.mock.calls[0])).toEqual(starts)
})

it('is silent when muted, turned down, hidden or closed', async () => {
  const { voice, device } = await opened()
  for (const [stop, start] of [
    [() => speaker.toggle(), () => speaker.toggle()],
    [() => speaker.setLevel('voice', 0), () => speaker.setLevel('voice', 80)],
    [() => browser.hide(true), () => browser.hide(false)],
  ]) {
    await stop()
    voice.say('happy', 0, false)
    voice.chime(0)
    await settle()
    expect(device.sources).toHaveLength(0)
    await start()
    await settle()
  }
  voice.say('happy', 0, false)
  expect(device.sources[0].volume.value).toBeCloseTo(.95 * .8)
  scope.stop()
  expect(device.sources[0].stop).toHaveBeenCalledOnce()
})

it('drops one line for the next, and the line in progress when sound goes off', async () => {
  const { voice, device } = await opened()
  voice.say('happy', 0, false)
  voice.say('giggle', 0, false)
  expect(device.sources[0].stop).toHaveBeenCalledOnce()
  speaker.toggle()
  expect(device.sources[1].stop).toHaveBeenCalledOnce()
})

it('never lets idle chatter wait for the speaker', async () => {
  const voice = createdVoice()
  browser.press()
  voice.say('content', 0, true)
  await settle()
  expect(browser.devices[0].sources).toHaveLength(0)
})

it('speaks more softly on its own than in answer to the player', async () => {
  const { voice, device } = await opened()
  voice.say('happy', 0, false)
  voice.say('happy', 0, true)
  expect(device.sources[1].volume.value).toBeLessThan(device.sources[0].volume.value)
})

it('works without a speaker', async () => {
  vi.stubGlobal('AudioContext', class { constructor() { throw new Error('no device') } })
  const { voice } = await opened()
  expect(voice.say('happy', 0, false)).toBe(0)
  await settle()
  voice.hush()
})

it('saves sound and pause without touching the other one', () => {
  const key = 'darwins-drones.workshop.v1'
  expect(readSettings()).toEqual({ muted: false, paused: false })
  saveSettings({ muted: true })
  saveSettings({ paused: true })
  // Older versions of the game read both from here.
  expect(JSON.parse(browser.store.get(key)!)).toEqual({ muted: true, paused: true })
  saveSettings({ muted: false })
  expect(readSettings()).toEqual({ muted: false, paused: true })
  for (const broken of ['{', 'null', '7', '{"muted":"yes"}']) {
    browser.store.set(key, broken)
    expect(readSettings()).toEqual({ muted: false, paused: false })
  }
  saveSettings({ paused: true })
  expect(JSON.parse(browser.store.get(key)!)).toEqual({ muted: false, paused: true })
  browser.blocked = true
  expect(readSettings()).toEqual({ muted: false, paused: false })
  saveSettings({ muted: true, paused: true })
})

it.each(Object.keys(lines) as Line[])('gives each body its own %s with matching mouth timing', line => {
  const heard = new Set<string>()
  for (const body of ['pip', 'scout', 'racer', 'acrobat'] as const) {
    for (const variation of [0, 1, 2]) {
      const audio = speak(line, variation, body)
      expect(audio.every(sample => Math.abs(sample) < .6)).toBe(true)
      expect(audio.length).toBe((lineMs(line, body) + 20) * 24)
      expect(audio[0]).toBe(0)
      expect(audio.at(-1)).toBe(0)
      expect(audio.slice(0, 480).some(sample => Math.abs(sample) > .005)).toBe(true)
      heard.add(audio.filter((_, i) => i % 169 === 1).join(','))
    }
    expect(mouthAt(line, lineMs(line, body), body)).toBe(0)
    expect(mouthAt(line, 30, body)).toBeGreaterThan(0)
  }
  expect(heard.size).toBe(12)
})

it('remembers the takes each body has used when the player switches between them', async () => {
  let body: 'racer' | 'scout' = 'racer'
  const voice = scope.run(() => createVoice(() => body))!
  await browser.gesture()
  const heard = { racer: [] as number[], scout: [] as number[] }
  for (let i = 0; i < 12; i++) {
    body = body === 'racer' ? 'scout' : 'racer'
    voice.say('giggle', 0, false)
    expect(voice.take).not.toBe(heard[body].at(-1))
    heard[body].push(voice.take)
  }
  for (const choices of Object.values(heard)) {
    expect(new Set(choices.slice(0, 3)).size).toBe(3)
    expect(new Set(choices.slice(3)).size).toBe(3)
  }
})
