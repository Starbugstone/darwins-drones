export const settingsKey = 'darwins-drones.workshop.v1'

export interface Settings {
  /** Sound is off in the whole game. The choice was the Workshop's first and
   * stays under its key, where older versions of the game read and keep it. */
  muted: boolean
  /** Pip stands still in the Workshop. */
  paused: boolean
}

/** What the saved text says. Nothing is off when it's missing or unreadable. */
export function parseSettings(raw: string | null): Settings {
  try {
    const data = JSON.parse(raw ?? '{}')
    return { muted: data?.muted === true, paused: data?.paused === true }
  } catch {
    return { muted: false, paused: false }
  }
}

/** Undefined when the browser blocks storage. */
function read(): Settings | undefined {
  try {
    return parseSettings(window.localStorage.getItem(settingsKey))
  } catch {
    return undefined
  }
}

export function readSettings(): Settings {
  return read() ?? parseSettings(null)
}

/** Only for a button the player pressed. The other choice stays as it was saved. */
export function saveSettings(change: Partial<Settings>) {
  const saved = read()
  if (!saved) return
  try {
    window.localStorage.setItem(settingsKey, JSON.stringify({ ...saved, ...change }))
  } catch {
    // Storage is optional. The buttons still work for this visit.
  }
}
