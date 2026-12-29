import { expect, it, vi } from 'vitest'
import { plainConfig } from '../bot-ui/memory'
import { startTraining } from '../runtime'
import { defaultConfig } from '../types'
import { applyPreset, editMultiplier, effect, isEdited, warnings } from './config'
import { normalizePlan } from './course'

const send = vi.fn()
vi.mock('../training.worker.ts?worker&inline', () => ({
  default: class {
    postMessage = send
    terminate() {}
  },
}))

// Chromium exposes an empty value for a lone minus and can omit the trailing
// decimal point from input.value. Its valueAsNumber also loses the sign of -0.
it.each([
  { inputs: ['', '-0', '-0', '-0.5'], expected: -0.5 },
  { inputs: ['', '-0', '-0.', '-0.7'], expected: -0.7 },
  { inputs: ['', '-1', '-1', '-1.5'], expected: -1.5 },
  { inputs: ['', '', '-.5'], expected: -0.5 },
  { inputs: ['-2.9'], expected: -2.9 },
  { inputs: ['0', '0.', '0.5'], expected: 0.5 },
  { inputs: ['2', '2.', '2.7'], expected: 2.7 },
])('keeps the typed text until commit and submits $expected for elapsed time', ({ inputs, expected }) => {
  const initial = defaultConfig()
  let config = initial
  for (const raw of inputs) {
    const draft = editMultiplier(config, 'time', raw, false)
    expect(draft.text).toBe(raw)
    if (raw === '' || raw === '-0' || raw === '-0.') expect(draft.config).toBe(config)
    config = draft.config
  }
  expect(config.weights.time).toBe(expected)
  expect(effect('time', config.weights.time)).toBe(expected < 0 ? 'reward' : 'penalty')
  expect(warnings(config.weights).includes('delay')).toBe(expected < 0)
  const committed = editMultiplier(config, 'time', inputs.at(-1)!, true)
  expect(committed.text).toBe(String(expected))
  expect(committed.config).toBe(config)
  const plan = normalizePlan(plainConfig(committed.config), 2)
  const wanted = { ...initial, weights: { ...initial.weights, time: expected } }
  expect(plan).toEqual(wanted)
  send.mockClear()
  const run = startTraining(plan, 7, vi.fn(), vi.fn())
  expect(send).toHaveBeenCalledExactlyOnceWith({ configJson: JSON.stringify(wanted), seed: 7 })
  run.stop()
})

it('restores the latest valid multiplier on an empty or invalid commit and resolves negative zero', () => {
  const prior = editMultiplier(defaultConfig(), 'time', '-0.7', false).config
  const partial = editMultiplier(prior, 'time', '-0', false)
  expect(partial.text).toBe('-0')
  for (const raw of ['', '-', '-0e']) {
    const cleared = editMultiplier(partial.config, 'time', raw, false)
    expect(cleared.config).toBe(prior)
    expect(editMultiplier(cleared.config, 'time', raw, true)).toEqual({ config: prior, text: '-0.7' })
  }
  const zero = editMultiplier(partial.config, 'time', partial.text, true)
  expect(zero.text).toBe('0')
  expect(zero.config.weights.time).toBe(0)
  expect(effect('time', zero.config.weights.time)).toBe('off')
  expect(editMultiplier(prior, 'time', '-0.76', true).config.weights.time).toBe(-0.8)
  expect(editMultiplier(prior, 'time', '-9', true).config.weights.time).toBe(-3)
})

it('replaces a negative draft with a new value, slider change, preset or reset', () => {
  const initial = defaultConfig()
  const typed = editMultiplier(initial, 'time', '-0.5', false).config
  const partial = editMultiplier(typed, 'time', '-0', false)
  const replacement = editMultiplier(partial.config, 'time', '0.4', false)
  expect(replacement.config.weights.time).toBe(0.4)
  const slider = editMultiplier(partial.config, 'time', '-0.4', true)
  expect(slider.text).toBe('-0.4')
  expect(slider.config.weights.time).toBe(-0.4)
  expect(isEdited(slider.config)).toBe(true)
  expect(applyPreset(slider.config, 'balanced')).toEqual(initial)
  const speed = applyPreset(partial.config, 'speed')
  expect(speed.weights.time).toBe(2)
  expect(isEdited(speed)).toBe(false)
})
