import { describe, expect, it } from 'vitest'
import { defaultConfig } from '../types'
import { applyPreset, budgets, effect, isEdited, multiplier, presets, readNumber, terms, warnings } from './config'

describe('training setup', () => {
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
      ...initial.weights, checkpoint: 2, spin: 2,
    })
    expect(applyPreset(speed, 'balanced')).toEqual(initial)
    expect(speed.weights.finish).toBe(-1)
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

  it('flags conflicting incentives, waiting and a disabled score', () => {
    const { weights } = defaultConfig()
    expect(warnings({ ...weights, finish: -1, loss: -1, time: -1 })).toEqual(['route', 'survival', 'delay'])
    expect(warnings({ ...weights, damage: -1, health: 0 })).toEqual(['survival'])
    for (const key of terms) weights[key] = 0
    expect(warnings(weights)).toEqual(['noScore'])
  })
})
