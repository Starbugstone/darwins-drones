import { describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import { ownRewards } from '../cards/plan'
import { defaultConfig, type Weights } from '../types'
import { applyPreset, budgets, effect, extras, multiplier, presets, readNumber, rewards, stepMultiplier, terms, usual, valueOf, warnings as check, withValues } from './config'
import { parseBudget, useSetupDrafts } from './setupDrafts'

const warnings = (weights: Weights) => check({ weights })

describe('training setup', () => {
  it('keeps new levels blocked until the typed seed is applied or reverted', async () => {
    const config = ref(legacyPlan())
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
    const config = ref(legacyPlan())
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
    const config = ref(legacyPlan())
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

  it('starts on the usual rewards and leaves other choices intact with each goal of earlier games', () => {
    const initial = legacyPlan()
    expect(initial.population).toBe(256)
    expect(initial.generations).toBe(10)
    expect(initial.preset).toBe('balanced')
    expect(Object.values(initial.weights)).toEqual(Array(8).fill(1))

    const trial = { ...initial, style: 'gentle' as const, population: 32, generations: 3 }
    for (const preset of presets) {
      const result = applyPreset(trial, preset)
      expect(result).toEqual({ ...trial, preset, weights: result.weights })
      expect(warnings(result.weights)).toEqual([])
      for (const key of terms) {
        const value = result.weights[key]
        expect(readNumber(value, multiplier(key), false)).toBe(value)
      }
    }
  })

  // The cards took their place. A saved plan can still hold them, and they name the closest one for a game without cards.
  it('keeps the values that the goals of earlier games had', () => {
    const { weights } = legacyPlan()
    expect(presets.map(preset => applyPreset(legacyPlan(), preset).weights)).toEqual([
      weights, { ...weights, progress: 1.5, time: 2 }, { ...weights, health: 2, damage: 2, loss: 1.5 }, { ...weights, checkpoint: 2 },
    ])
  })

  it('leaves no trace of a reward for how she flies while it is off', () => {
    const config = legacyPlan()
    expect(config).not.toHaveProperty('extras')
    for (const key of extras) {
      expect([usual(key), valueOf(config, key)]).toEqual([0, 0])
      const on = withValues(config, { [key]: -1.5, finish: 2 })
      expect(on).toEqual({ ...config, weights: { ...config.weights, finish: 2 }, extras: { [key]: -1.5 } })
      expect(valueOf(on, key)).toBe(-1.5)
      expect(withValues(on, { [key]: 0, finish: 1 })).toEqual(config)
      expect(withValues(on, { [key]: 0, finish: 1 })).not.toHaveProperty('extras')
    }
    expect(rewards).toEqual([...terms, ...extras])
    // No card or slider offers it: bots haven't learned to turn back to a missed gate yet.
    expect(rewards).not.toContain('miss')
  })

  it('lets only time go up to ten', () => {
    for (const key of rewards) {
      expect(multiplier(key)).toEqual({ min: -3, max: key === 'time' ? 10 : 3, step: .1 })
      expect(stepMultiplier(key, 3, 1)).toBe(key === 'time' ? 3.1 : 3)
    }
  })

  // Pip stopped turning with her four jets, so nothing can set this weight any more. Older plans still hold it.
  it('leaves the old rotation weight alone without a warning or a change by the player', () => {
    expect(terms).not.toContain('spin')
    const old = legacyPlan()
    old.weights.spin = 2
    expect(ownRewards(old)).toEqual([])
    expect(warnings(old.weights)).toEqual([])
    expect(warnings({ finish: 0, progress: 0, checkpoint: 0, health: 0, time: 0, damage: 0, spin: 2, loss: 0 })).toEqual(['noScore'])
  })

  it('allows partial typing without publishing invalid values and corrects on blur', () => {
    for (const bounds of [budgets.population, budgets.generations, multiplier('finish'), multiplier('time')]) {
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
    expect(readNumber(-0, multiplier('time'), false)).toBeUndefined()
    expect(readNumber(-0.5, multiplier('time'), false)).toBe(-0.5)
    expect(readNumber(-0.52, multiplier('time'), true)).toBe(-0.5)
  })

  it('describes the actual direction of signed rewards', () => {
    for (const key of rewards) {
      const positive = ['finish', 'progress', 'checkpoint', 'health', 'centre', 'up', 'down', 'left', 'right', 'height', 'dance', 'speed', 'launch', 'glide', 'clean', 'fast'].includes(key)
      expect(effect(key, 1)).toBe(positive ? 'reward' : 'penalty')
      // The lower half pays too.
      expect(effect(key, -1)).toBe(positive && key !== 'height' ? 'penalty' : 'reward')
      expect(effect(key, 0)).toBe('off')
    }
  })

  it.each([
    ['finish', 'progress'],
    ['finish', 'checkpoint'],
    ['progress', 'checkpoint'],
  ] as const)('checks both signs for %s and %s with the third route term off', (first, second) => {
    const idle = { ...legacyPlan().weights, finish: 0, progress: 0, checkpoint: 0 }
    expect(warnings(idle)).toEqual([])
    for (const sign of [1, -1]) {
      expect(warnings({ ...idle, [first]: sign, [second]: -sign })).toEqual(['route'])
      expect(warnings({ ...idle, [first]: sign, [second]: sign })).toEqual([])
      expect(warnings({ ...idle, [first]: sign })).toEqual([])
      expect(warnings({ ...idle, [second]: sign })).toEqual([])
    }
  })

  it('flags conflicting incentives, waiting and a disabled score', () => {
    const { weights } = legacyPlan()
    expect(warnings({ ...weights, finish: -1, progress: -1, checkpoint: -1 })).toEqual([])
    expect(warnings({ ...weights, finish: 0, checkpoint: -1, loss: -1, time: -1 })).toEqual(['route', 'survival', 'delay'])
    expect(warnings({ ...weights, finish: -1, loss: -1, time: -1 })).toEqual(['route', 'survival', 'delay'])
    expect(warnings({ ...weights, damage: -1, health: 0 })).toEqual(['survival'])
    for (const key of terms) weights[key] = 0
    expect(warnings(weights)).toEqual(['noScore'])
    // Any reward makes a score.
    expect(check({ weights, extras: { dance: 1 } })).toEqual([])
  })
})

function legacyPlan(): ReturnType<typeof defaultConfig> {
  return { ...applyPreset(defaultConfig(), 'balanced'), cards: [] as (string | null)[] }
}
