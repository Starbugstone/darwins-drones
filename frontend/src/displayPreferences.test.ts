import { afterEach, expect, it, vi } from 'vitest'
import { useDisplayPreferences } from './displayPreferences'

const key = 'darwins-drones.display.v1'

function storage(initial?: string) {
  const entries = new Map([['darwins-drones.profile.v1', 'profile'], ['darwins-drones.arcade.settings', 'demo']])
  if (initial !== undefined) entries.set(key, initial)
  const getItem = vi.fn((name: string) => entries.get(name) ?? null)
  const setItem = vi.fn((name: string, value: string) => { entries.set(name, value) })
  vi.stubGlobal('window', { localStorage: { getItem, setItem } })
  return { entries, getItem, setItem, saved: () => JSON.parse(entries.get(key)!) }
}

afterEach(() => vi.unstubAllGlobals())

it('keeps defaults out of storage and only writes the current player’s explicit choices', () => {
  const { entries, getItem, setItem, saved } = storage()
  const view = useDisplayPreferences('fr', true)
  expect([view.lang.value, view.large.value, view.use2d.value, view.reduced.value]).toEqual(['fr', false, false, true])
  expect(getItem).toHaveBeenCalledExactlyOnceWith(key)
  expect(setItem).not.toHaveBeenCalled()

  view.large.value = true
  expect(saved()).toEqual({ large: true })
  const reopened = useDisplayPreferences('en', false)
  expect([reopened.lang.value, reopened.reduced.value, reopened.large.value]).toEqual(['en', false, true])
  expect(setItem).toHaveBeenCalledTimes(1)
  reopened.lang.value = 'fr'
  reopened.use2d.value = true
  reopened.reduced.value = true
  expect(saved()).toEqual({ lang: 'fr', large: true, use2d: true, reduced: true })
  const restored = useDisplayPreferences('en', false)
  expect([restored.lang.value, restored.large.value, restored.use2d.value, restored.reduced.value])
    .toEqual(['fr', true, true, true])
  expect(entries.get('darwins-drones.profile.v1')).toBe('profile')
  expect(entries.get('darwins-drones.arcade.settings')).toBe('demo')
  expect(entries.size).toBe(3)
})

it('respects new system requests, the current manual toggle and an explicit preference for less motion', () => {
  const { setItem, saved } = storage('{"reduced":false}')
  const view = useDisplayPreferences('en', true)
  expect(view.reduced.value).toBe(true)
  view.syncMotion(false)
  expect(view.reduced.value).toBe(false)
  view.syncMotion(true)
  expect(view.reduced.value).toBe(true)
  expect(setItem).not.toHaveBeenCalled()
  view.lang.value = 'fr'
  expect(saved()).toEqual({ reduced: false, lang: 'fr' })
  view.reduced.value = false
  expect(view.reduced.value).toBe(false)
  expect(useDisplayPreferences('en', true).reduced.value).toBe(true)
  view.syncMotion(false)
  view.reduced.value = true
  view.syncMotion(true)
  view.syncMotion(false)
  expect(view.reduced.value).toBe(true)
  expect(saved()).toEqual({ reduced: true, lang: 'fr' })
})

it('keeps independent edits from other tabs and drops unrecognised fields on an explicit change', () => {
  const { saved } = storage('{"lang":"fr","use2d":true,"large":"false","reduced":1,"alias":"unused"}')
  const first = useDisplayPreferences('en', false)
  const second = useDisplayPreferences('en', false)
  expect([first.lang.value, first.use2d.value, first.large.value, first.reduced.value]).toEqual(['fr', true, false, false])
  first.lang.value = 'en'
  second.use2d.value = false
  expect(saved()).toEqual({ lang: 'en', use2d: false })
})

it('shows the health bar until the player hides it, and remembers that choice alone', () => {
  const { setItem, saved } = storage('{"lang":"fr","health":"false"}')
  const view = useDisplayPreferences('en', false)
  expect(view.health.value).toBe(true)
  expect(setItem).not.toHaveBeenCalled()
  view.health.value = false
  expect(saved()).toEqual({ lang: 'fr', health: false })
  const reopened = useDisplayPreferences('en', false)
  expect(reopened.health.value).toBe(false)
  reopened.health.value = true
  expect(saved()).toEqual({ lang: 'fr', health: true })
})

it.each(['{', 'null', '[]', '"fr"', '{"lang":"fr-CA","use2d":"true","large":1,"reduced":"false"}'])(
  'ignores invalid stored settings without writing on load (%s)', raw => {
    const { setItem } = storage(raw)
    const view = useDisplayPreferences('en', false)
    expect([view.lang.value, view.large.value, view.use2d.value, view.reduced.value]).toEqual(['en', false, false, false])
    expect(setItem).not.toHaveBeenCalled()
  },
)

it('keeps settings usable when the browser denies access to local storage itself', () => {
  vi.stubGlobal('window', { get localStorage() { throw new DOMException('Denied', 'SecurityError') } })
  const view = useDisplayPreferences('fr', false)
  view.lang.value = 'en'
  view.large.value = true
  view.health.value = false
  expect([view.lang.value, view.large.value, view.health.value]).toEqual(['en', true, false])
})

it('keeps failed edits in memory and leaves the last durable settings intact', () => {
  const { getItem, setItem, saved } = storage('{"lang":"fr"}')
  const view = useDisplayPreferences('en', false)
  getItem.mockImplementationOnce(() => { throw new DOMException('Denied', 'SecurityError') })
  view.use2d.value = true
  expect(setItem).not.toHaveBeenCalled()
  setItem.mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
  view.reduced.value = true
  view.syncMotion(true)
  view.syncMotion(false)
  expect([view.lang.value, view.use2d.value, view.reduced.value]).toEqual(['fr', true, true])
  expect(saved()).toEqual({ lang: 'fr' })
})

it('stays with one pilot by default and remembers opting in across visits', () => {
  const { saved } = storage()
  const view = useDisplayPreferences('en', false)
  expect(view.autoSwitch.value).toBe(false)
  view.autoSwitch.value = true
  expect(saved()).toEqual({ autoSwitch: true })
  expect(useDisplayPreferences('fr', false).autoSwitch.value).toBe(true)
  view.autoSwitch.value = false
  expect(saved()).toEqual({ autoSwitch: false })
  expect(useDisplayPreferences('fr', false).autoSwitch.value).toBe(false)
})
