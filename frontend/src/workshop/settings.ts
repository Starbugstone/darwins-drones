const storageKey = 'darwins-drones.workshop.v1'
const soundKey = 'darwins-drones.sound.v1'
export interface Settings { muted: boolean; paused: boolean }

function read(key: string): Record<string, unknown> | undefined {
  try {
    const data: unknown = JSON.parse(window.localStorage.getItem(key) ?? '{}')
    return data && typeof data === 'object' ? data as Record<string, unknown> : {}
  } catch {
    return undefined
  }
}

export function readSettings(): Settings {
  const saved = read(storageKey)
  return { muted: saved?.muted === true, paused: saved?.paused === true }
}

export function saveSettings(settings: Settings) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(settings))
  } catch {
    // Storage is optional. The buttons still work for this visit.
  }
}

/** "Pip's voice" from the flight's sound settings, from 0 to 1. */
export function voiceLevel() {
  const level = read(soundKey)?.voice
  return typeof level === 'number' && level >= 0 && level <= 100 ? level / 100 : .75
}
