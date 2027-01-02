import { computed, reactive } from 'vue'
import type { Lang, Preferences } from './guest'

type Display = Preferences & { use2d: boolean; health: boolean; autoSwitch: boolean }
const storageKey = 'darwins-drones.display.v1'

// An inaccessible key must not be overwritten. Invalid values can be
// replaced the next time the player explicitly chooses a setting.
function readChoices(): Partial<Display> | undefined {
  let raw: string | null
  try {
    raw = window.localStorage.getItem(storageKey)
  } catch {
    return undefined
  }
  const choices: Partial<Display> = {}
  if (!raw) return choices
  try {
    const data: Record<string, unknown> = JSON.parse(raw)
    if (!data || typeof data !== 'object' || Array.isArray(data)) return choices
    if (data.lang === 'en' || data.lang === 'fr') choices.lang = data.lang
    for (const key of ['large', 'reduced', 'use2d', 'health', 'autoSwitch'] as const) {
      const value = data[key]
      if (typeof value === 'boolean') choices[key] = value
    }
  } catch {
    // Keep browser defaults for unreadable JSON.
  }
  return choices
}

export function useDisplayPreferences(browserLang: Lang, systemReduced: boolean) {
  const chosen: Partial<Display> = readChoices() ?? {}
  const display: Display = reactive({
    lang: chosen.lang ?? browserLang,
    large: chosen.large ?? false,
    use2d: chosen.use2d ?? false,
    health: chosen.health ?? true,
    autoSwitch: chosen.autoSwitch ?? false,
    reduced: systemReduced || chosen.reduced === true,
  })

  // Only the controls invoke these setters. Neither initial defaults nor
  // changes from the system or the automatic renderer are user choices.
  function setting<K extends keyof Display>(key: K) {
    return computed({
      get: () => display[key],
      set(value: Display[K]) {
        display[key] = value
        chosen[key] = value
        // Preserve other choices made in another tab since this page opened.
        const current = readChoices()
        if (!current) return
        try {
          window.localStorage.setItem(storageKey, JSON.stringify({ ...current, [key]: value }))
        } catch {
          // A full or restricted store leaves the choice active in this tab.
        }
      },
    })
  }

  function syncMotion(matches: boolean) {
    display.reduced = matches || chosen.reduced === true
  }

  return {
    lang: setting('lang'), large: setting('large'), reduced: setting('reduced'), use2d: setting('use2d'), health: setting('health'),
    autoSwitch: setting('autoSwitch'), syncMotion,
  }
}
