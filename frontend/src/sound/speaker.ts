import { computed, onScopeDispose, reactive, ref } from 'vue'
import { defineStore } from 'pinia'
import { parseSettings, readSettings, saveSettings, settingsKey } from '../workshop/settings'
import { channels, type Channel, type Levels } from './mixer'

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

/** The game's one speaker. Flights and the Workshop share its switch, its
 * volumes and its audio context. */
export const useSpeaker = defineStore('speaker', () => {
  const levels = reactive<Levels>({ voice: 75, impacts: 65, gates: 60, engine: 50, cave: 55, ...readLevels() })
  // The player's own choice. A browser that stays silent never changes it.
  const on = ref(!readSettings().muted)
  const running = ref(false)
  const trouble = ref<'unavailable' | 'interrupted'>()
  const status = computed(() => !on.value ? 'off' : running.value ? 'on' : trouble.value ?? 'waiting')
  /** How the sound buttons look. Sound that waits for a first click is on. */
  const lit = computed(() => status.value === 'on' || status.value === 'waiting')

  let context: AudioContext | undefined
  let opening: Promise<AudioContext | undefined> = Promise.resolve(undefined)
  let rest: ReturnType<typeof setTimeout> | undefined
  // Runs while a press on a sound button waits for the device.
  let patience: ReturnType<typeof setTimeout> | undefined
  const players = new Set<(immediate: boolean) => void>()

  function setLevel(channel: Channel, value: number) {
    if (!Number.isInteger(value) || value < 0 || value > 100) return
    levels[channel] = value
    const saved = readLevels()
    if (!saved) return
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ ...saved, [channel]: value }))
    } catch {
      // Storage is optional. The sliders still work for this visit.
    }
  }

  /** The press has its sound, or the wait is over for another reason. */
  function settle() {
    clearTimeout(patience)
    patience = undefined
  }

  // A stopped context can't run a fade. Its sources end at once.
  function silence() {
    for (const stop of players) stop(context?.state !== 'running')
    running.value = false
    settle()
  }

  /** Lets the last fades end before the device stops. Nothing is left to play when it wakes. */
  function sleep() {
    silence()
    clearTimeout(rest)
    rest = setTimeout(() => void context?.suspend().catch(() => {}), 40)
  }

  // A context that the browser stopped can start again by itself, with the
  // sounds it was playing. Leave it, and open a new one at the next gesture.
  function drop() {
    const old = context
    silence()
    clearTimeout(rest)
    context = undefined
    if (!old) return
    old.onstatechange = null
    if (old.state !== 'closed') void old.close().catch(() => {})
  }

  function create() {
    const made = new AudioContext()
    made.onstatechange = () => {
      if (made !== context || made.state === 'running' || !running.value) return
      drop()
      trouble.value = 'interrupted'
    }
    return made
  }

  /** The browser may refuse until a click or a key press. Asking again is safe. */
  function open() {
    if (!on.value || running.value || document.hidden) return
    clearTimeout(rest)
    // The browser may have closed it while the sound was off. That is final.
    if (context?.state === 'closed') context = undefined
    try {
      context ??= create()
    } catch {
      opening = Promise.resolve(undefined)
      return
    }
    const asked = context
    opening = asked.resume().then(() => {
      if (asked !== context || asked.state !== 'running' || !on.value || document.hidden) return undefined
      running.value = true
      trouble.value = undefined
      settle()
      return asked
    }, () => undefined)
  }

  /** For a sound button. Pressed while the sound is stuck, it tries again. */
  function toggle() {
    if (lit.value) {
      on.value = false
      sleep()
      saveSettings({ muted: true })
      return
    }
    if (!on.value) trouble.value = undefined
    on.value = true
    saveSettings({ muted: false })
    open()
    // The player asked for sound here, so say when it doesn't come. A device
    // that is only waking up after a visit to another tab gets all its time.
    const giveUp = () => {
      if (patience !== wait) return
      drop()
      trouble.value = 'unavailable'
    }
    const wait = patience = setTimeout(giveUp, 2500)
    // A click elsewhere may have asked again since. That attempt gets its time too.
    const attempt = opening
    void attempt.then(ready => { if (!ready && attempt === opening) giveUp() })
  }

  /** Call once, when the game starts. Browsers hold sound back until the first
   * click or key press. Any of them will do, on any page. */
  function listen() {
    const gesture = ({ target }: Event) => {
      // A sound button acts on its own press, which may turn the sound off.
      if (running.value || (target as Element | null)?.closest?.('[data-speaker]')) return
      // A touch that may still become a scroll doesn't count yet.
      if (navigator.userActivation?.isActive !== false) open()
    }
    for (const type of ['pointerdown', 'pointerup', 'keydown', 'click']) {
      window.addEventListener(type, gesture, { capture: true, passive: true })
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) sleep()
      // Once a gesture has opened it, it may start again without another.
      else if (context) open()
    })
    window.addEventListener('pagehide', sleep)
    // The browser tells each tab what the others saved.
    window.addEventListener('storage', ({ key, oldValue, newValue }) => {
      if (key === storageKey) Object.assign(levels, readLevels())
      if (key !== settingsKey) return
      // Pip's Pause is saved in the same entry. It must not undo a choice made here that couldn't be saved.
      const { muted } = parseSettings(newValue)
      if (muted === parseSettings(oldValue).muted || muted !== on.value) return
      on.value = !muted
      if (muted) return sleep()
      // Only a gesture in this tab starts it here. Coming back to the tab doesn't.
      drop()
      trouble.value = undefined
    })
  }

  /** The open speaker. Undefined while the game must be silent. */
  function output() {
    return running.value && context?.state === 'running' ? context : undefined
  }

  /** Settles once the latest gesture has opened the speaker, or has failed to. */
  function opened() { return opening }

  /** Every player says how it falls silent, for the switch and for a page that goes away. */
  function join(stop: (immediate: boolean) => void) {
    players.add(stop)
    onScopeDispose(() => {
      stop(false)
      players.delete(stop)
    })
  }

  return { levels, on, status, lit, setLevel, toggle, listen, output, opened, join }
})

export type SpeakerStatus = ReturnType<typeof useSpeaker>['status']
