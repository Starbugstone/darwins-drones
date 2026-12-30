import { onScopeDispose, reactive, ref } from 'vue'
import { channels, createMixer, type Channel, type Cue, type Levels, type Sign } from './mixer'

const storageKey = 'darwins-drones.sound.v1'
function readLevels(): Partial<Levels> | undefined {
  let raw
  try {
    raw = window.localStorage.getItem(storageKey)
  } catch {
    return undefined
  }
  const values: Partial<Levels> = {}
  if (!raw) return values
  try {
    const data = JSON.parse(raw)
    for (const key of channels) {
      const value = data?.[key]
      if (Number.isInteger(value) && value >= 0 && value <= 100) values[key] = value
    }
  } catch {
    // Replace corrupt settings only after an explicit edit.
  }
  return values
}

export function useFlightSound() {
  const levels = reactive<Levels>({ voice: 75, impacts: 65, gates: 60, engine: 50, cave: 55, ...readLevels() })
  const enabled = ref(false)
  const unavailable = ref(false)
  let context: AudioContext | undefined
  let mixer: ReturnType<typeof createMixer> | undefined
  let pending: ReturnType<typeof setTimeout> | undefined

  function setLevel(channel: Channel, value: number) {
    if (!Number.isInteger(value) || value < 0 || value > 100) return
    levels[channel] = value
    mixer?.adjust(channel)
    const saved = readLevels()
    if (!saved) return
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ ...saved, [channel]: value }))
    } catch {
      // Storage is optional. The sliders still work for this visit.
    }
  }

  // A suspended context cannot run a fade. Discard its sources before resume.
  function stop() { mixer?.stop(context?.state !== 'running') }
  function visibility() { if (document.hidden) stop() }

  function mute() {
    enabled.value = false
    clearTimeout(pending)
    if (!context) return
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('pagehide', stop)
    stop()
    const old = context
    old.onstatechange = null
    context = undefined
    mixer = undefined
    // Allow the short release ramps to finish without touching a later unlock.
    const close = () => { void old.close().catch(() => {}) }
    if (old.state === 'running') setTimeout(close, 24)
    else close()
  }
  onScopeDispose(mute)

  function failed() {
    mute()
    unavailable.value = true
  }

  // Invoked only by the speaker button. Remember levels, never autoplay.
  async function toggle() {
    if (enabled.value) return mute()
    unavailable.value = false
    let opening: AudioContext | undefined
    try {
      opening = new AudioContext()
      context = opening
      enabled.value = true
      pending = setTimeout(failed, 2500)
      await opening.resume()
      if (opening !== context) return
      clearTimeout(pending)
      if (opening.state !== 'running') return failed()
      mixer = createMixer(opening, levels)
      opening.onstatechange = () => {
        if (context?.state !== 'running') stop()
      }
      document.addEventListener('visibilitychange', visibility)
      window.addEventListener('pagehide', stop)
    } catch {
      if (opening === context) failed()
    }
  }

  function play(cue: Cue, sign: Sign) {
    if (mixer && context?.state === 'running' && !document.hidden) mixer.play(cue, sign)
  }

  function flight(active: boolean, speed: number, thrust: number) {
    if (mixer && context?.state === 'running' && !document.hidden) mixer.flight(active, speed, thrust)
  }

  return { enabled, unavailable, levels, setLevel, toggle, play, flight, stop }
}

export type FlightSound = ReturnType<typeof useFlightSound>
