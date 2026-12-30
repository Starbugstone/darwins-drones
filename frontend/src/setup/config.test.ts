import { describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import { defaultConfig } from '../types'
import { applyPreset, budgets, effect, isEdited, multiplier, presets, readNumber, terms, warnings } from './config'
import { parseBudget, useSetupDrafts } from './setupDrafts'

describe('training setup', () => {
  it('keeps new levels blocked until the typed seed is applied or reverted', async () => {
    const config = ref(defaultConfig())
    config.value.route!.seed = 28
    const editor = useSetupDrafts(config)
    expect(editor.seedText.value).toBe('28')
    for (const raw of ['0', '', '1.2', '1e3', '4294967296', '123']) {
      editor.seedText.value = raw
      expect(editor.pendingSetup.value).toBe('seed')
      expect(config.value.route!.seed).toBe(28)
    }
    editor.seedText.value = '28'
    expect(editor.pendingSetup.value).toBeUndefined()
    editor.seedText.value = '123'
    config.value.route!.seed = 123
    await nextTick()
    expect(editor.pendingSetup.value).toBeUndefined()
    config.value.route!.seed = 28
    await nextTick()
    expect(editor.seedText.value).toBe('28')
    expect(editor.pendingSetup.value).toBeUndefined()
  })

  it('commits only the final population before the visible count is clamped', () => {
    const config = ref(defaultConfig())
    const editor = useSetupDrafts(config)
    let visible = 64
    function type(raw: string, commit: boolean) {
      config.value = editor.editBudget('population', raw, commit)
      visible = Math.min(config.value.population, visible)
    }
    for (const raw of ['5', '51', '512']) {
      type(raw, false)
      expect(editor.pendingSetup.value).toBe('budget')
      expect(config.value.population).toBe(256)
      expect(visible).toBe(64)
    }
    type('512', true)
    expect(config.value.population).toBe(512)
    expect(visible).toBe(64)
    expect(editor.pendingSetup.value).toBeUndefined()
    type('32', true)
    expect(visible).toBe(32)
  })

  it('retains invalid budgets and clears both drafts on recovery even for an unchanged seed', () => {
    const config = ref(defaultConfig())
    const editor = useSetupDrafts(config)
    for (const key of ['population', 'generations'] as const) {
      const { min, max } = budgets[key]
      expect(parseBudget(key, String(min))).toBe(min)
      expect(parseBudget(key, String(max))).toBe(max)
      for (const raw of ['', ' ', '1e2', '2 5', '2,5', '2.5', '-27', String(min - 1), String(max + 1)]) {
        expect(editor.editBudget(key, raw, true)).toBe(config.value)
        expect(editor.budgetText.value[key]).toBe(raw)
        expect(editor.pendingSetup.value).toBe('budget')
      }
    }
    editor.seedText.value = 'invalid'
    expect(editor.pendingSetup.value).toBe('seed')
    editor.reset()
    expect(editor.seedText.value).toBe(String(config.value.route!.seed))
    expect(editor.budgetText.value).toEqual({})
    expect(editor.pendingSetup.value).toBeUndefined()
  })

  it('starts on the balanced baseline and leaves other choices intact when switching presets', () => {
    const initial = defaultConfig()
    expect(initial.population).toBe(256)
    expect(initial.generations).toBe(10)
    expect(initial.preset).toBe('balanced')
    expect(Object.values(initial.weights)).toEqual(Array(8).fill(1))

    const trial = { ...initial, style: 'gentle' as const, population: 32, generations: 3 }
    for (const preset of presets) {
      const result = applyPreset(trial, preset)
      expect(result).toEqual({ ...trial, preset, weights: result.weights })
      expect(warnings(result.weights)).toEqual([])
      expect(isEdited(result)).toBe(false)
      for (const key of terms) {
        const value = result.weights[key]
        expect(readNumber(value, multiplier, false)).toBe(value)
      }
    }
  })

  it('replaces edits only on preset selection or reset, without sharing weights', () => {
    const initial = defaultConfig()
    const speed = applyPreset(initial, 'speed')
    expect(speed.weights).toEqual({ ...initial.weights, progress: 1.5, time: 2 })
    speed.weights.finish = -1
    expect(isEdited(speed)).toBe(true)
    expect(applyPreset(speed, 'speed').weights.finish).toBe(1)
    expect(applyPreset(speed, 'safety').weights).toEqual({
      ...initial.weights, health: 2, damage: 2, loss: 1.5,
    })
    expect(applyPreset(speed, 'precision').weights).toEqual({
      ...initial.weights, checkpoint: 2,
    })
    expect(applyPreset(speed, 'balanced')).toEqual(initial)
    expect(speed.weights.finish).toBe(-1)
  })

  // Pip stopped turning with her four jets, so nothing can set this weight any more. Older plans still hold it.
  it('leaves the old rotation weight alone without a warning or an edited preset', () => {
    expect(terms).not.toContain('spin')
    const old = applyPreset(defaultConfig(), 'precision')
    old.weights.spin = 2
    expect(isEdited(old)).toBe(false)
    expect(warnings(old.weights)).toEqual([])
    expect(warnings({ finish: 0, progress: 0, checkpoint: 0, health: 0, time: 0, damage: 0, spin: 2, loss: 0 })).toEqual(['noScore'])
  })

  it('allows partial typing without publishing invalid values and corrects on blur', () => {
    for (const bounds of [budgets.population, budgets.generations, multiplier]) {
      const { min, max } = bounds
      expect(readNumber(min, bounds, false)).toBe(min)
      expect(readNumber(max, bounds, false)).toBe(max)
      expect(readNumber(min - 1, bounds, false)).toBeUndefined()
      expect(readNumber(max + 1, bounds, false)).toBeUndefined()
      expect(readNumber(min - 1, bounds, true)).toBe(min)
      expect(readNumber(max + 1, bounds, true)).toBe(max)
      expect(readNumber(NaN, bounds, true)).toBeUndefined()
      expect(readNumber(Infinity, bounds, false)).toBeUndefined()
    }
    expect(readNumber(17.5, budgets.population, false)).toBeUndefined()
    expect(readNumber(17.5, budgets.population, true)).toBe(18)
    expect(readNumber(-0, multiplier, false)).toBeUndefined()
    expect(readNumber(-0.5, multiplier, false)).toBe(-0.5)
    expect(readNumber(-0.52, multiplier, true)).toBe(-0.5)
  })

  it('describes the actual direction of signed rewards', () => {
    for (const key of terms) {
      const positive = ['finish', 'progress', 'checkpoint', 'health'].includes(key)
      expect(effect(key, 1)).toBe(positive ? 'reward' : 'penalty')
      expect(effect(key, -1)).toBe(positive ? 'penalty' : 'reward')
      expect(effect(key, 0)).toBe('off')
    }
  })

  it.each([
    ['finish', 'progress'],
    ['finish', 'checkpoint'],
    ['progress', 'checkpoint'],
  ] as const)('checks both signs for %s and %s with the third route term off', (first, second) => {
    const idle = { ...defaultConfig().weights, finish: 0, progress: 0, checkpoint: 0 }
    expect(warnings(idle)).toEqual([])
    for (const sign of [1, -1]) {
      expect(warnings({ ...idle, [first]: sign, [second]: -sign })).toEqual(['route'])
      expect(warnings({ ...idle, [first]: sign, [second]: sign })).toEqual([])
      expect(warnings({ ...idle, [first]: sign })).toEqual([])
      expect(warnings({ ...idle, [second]: sign })).toEqual([])
    }
  })

  it('flags conflicting incentives, waiting and a disabled score', () => {
    const { weights } = defaultConfig()
    expect(warnings({ ...weights, finish: -1, progress: -1, checkpoint: -1 })).toEqual([])
    expect(warnings({ ...weights, finish: 0, checkpoint: -1, loss: -1, time: -1 })).toEqual(['route', 'survival', 'delay'])
    expect(warnings({ ...weights, finish: -1, loss: -1, time: -1 })).toEqual(['route', 'survival', 'delay'])
    expect(warnings({ ...weights, damage: -1, health: 0 })).toEqual(['survival'])
    for (const key of terms) weights[key] = 0
    expect(warnings(weights)).toEqual(['noScore'])
  })
})
