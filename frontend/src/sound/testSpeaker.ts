import { createPinia, setActivePinia } from 'pinia'
import { vi } from 'vitest'
import { useSpeaker } from './speaker'

const parameter = () => ({ value: 1, setTargetAtTime: vi.fn() })
function source() {
  const node = {
    start: vi.fn(), stop: vi.fn(), disconnect() {}, loop: false, playbackRate: parameter(), volume: parameter(),
    buffer: null as AudioBuffer | null,
    connect(next: { gain: ReturnType<typeof parameter> }) { node.volume = next.gain; return next },
  }
  return node
}

/** Stands in for an AudioContext, which starts suspended. */
export function fakeDevice() {
  const sources: ReturnType<typeof source>[] = []
  const device = {
    sources, currentTime: 0, outputLatency: .04, state: 'suspended', onstatechange: null as (() => void) | null, destination: {},
    resume: vi.fn(async () => { device.state = 'running' }),
    suspend: vi.fn(async () => { device.state = 'suspended' }),
    close: vi.fn(async () => { device.state = 'closed' }),
    createGain: () => ({ gain: parameter(), connect() {}, disconnect() {} }),
    createBuffer: vi.fn((_channels: number, length: number, rate: number) => {
      const samples = new Float32Array(length)
      return { duration: length / rate, getChannelData: () => samples }
    }),
    createBufferSource() {
      const node = source()
      sources.push(node)
      return node
    },
  }
  return device
}

/** Lets promises settle, also while the timers are fake. */
export async function settle() { for (let i = 0; i < 12; i++) await Promise.resolve() }

/** What a sound button looks like to the listener for gestures. */
export const soundButton = { closest: (selector: string) => selector === '[data-speaker]' ? {} : null }

/** A browser that gives the page an audio device only during a gesture. */
export function fakeBrowser() {
  const devices: ReturnType<typeof fakeDevice>[] = []
  const create = vi.fn(function () {
    const made = fakeDevice()
    devices.push(made)
    return made
  })
  const store = new Map<string, string>()
  const activation = { isActive: false }
  const browser = {
    devices, create, store, activation, blocked: false,
    page: Object.assign(new EventTarget(), { hidden: false }),

    /** Opens the game, or reloads it. Only what the browser saved comes along. */
    visit() {
      browser.page = Object.assign(new EventTarget(), { hidden: false })
      vi.stubGlobal('document', browser.page)
      vi.stubGlobal('window', Object.defineProperty(new EventTarget(), 'localStorage', {
        get() {
          if (browser.blocked) throw new Error('denied')
          return { getItem: (key: string) => store.get(key) ?? null, setItem: store.set.bind(store) }
        },
      }))
      setActivePinia(createPinia())
      const speaker = useSpeaker()
      speaker.listen()
      return speaker
    },

    /** One event of a click, a tap or a key press. */
    press(type = 'click', target?: object) {
      const event = new Event(type)
      if (target) Object.defineProperty(event, 'target', { value: target })
      activation.isActive = true
      window.dispatchEvent(event)
      activation.isActive = false
    },
    async gesture(type?: string, target?: object) {
      browser.press(type, target)
      await settle()
    },

    /** Another tab saves something, and the browser tells this one. */
    async elsewhere(key: string, value: object) {
      const oldValue = store.get(key) ?? null, newValue = JSON.stringify(value)
      store.set(key, newValue)
      window.dispatchEvent(Object.assign(new Event('storage'), { key, oldValue, newValue }))
      await settle()
    },

    async hide(hidden: boolean) {
      browser.page.hidden = hidden
      browser.page.dispatchEvent(new Event('visibilitychange'))
      await settle()
    },
  }
  vi.stubGlobal('AudioContext', create)
  vi.stubGlobal('navigator', { userActivation: activation })
  return browser
}
