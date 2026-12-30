import { expect, it, vi } from 'vitest'
import { plainConfig } from '../bot-ui/memory'
import { startTraining } from '../runtime'
import { defaultConfig } from '../types'
import { applyPreset, displayMultiplier, editMultiplier, effect, isEdited, stepMultiplier, toggleSign, warnings } from './config'
import { normalizePlan } from './course'
import { useRewardDrafts } from './rewardDrafts'

const send = vi.fn()
vi.mock('../training.worker.ts?worker&inline', () => ({
  default: class {
    postMessage = send
    terminate() {}
  },
}))

// The text editor receives each keystroke or an entire paste, including commas.
it.each([
  { inputs: ['-', '-0', '-0,', '-0,5'], expected: -0.5 },
  { inputs: ['-', '-0', '-0.', '-0.5'], expected: -0.5 },
  { inputs: ['-0,5'], expected: -0.5 },
  { inputs: ['-0.5'], expected: -0.5 },
  { inputs: ['−0,50'], expected: -0.5 },
  { inputs: ['-,5'], expected: -0.5 },
  { inputs: ['+2,7'], expected: 2.7 },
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
    if (!draft.valid) expect(draft.config).toBe(config)
    config = draft.config
  }
  expect(config.weights.time).toBe(expected)
  expect(effect('time', config.weights.time)).toBe(expected < 0 ? 'reward' : 'penalty')
  expect(warnings(config.weights).includes('delay')).toBe(expected < 0)
  const committed = editMultiplier(config, 'time', inputs.at(-1)!, true)
  expect(committed.valid).toBe(true)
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

it.each([
  '', ' ', '-', '-0e', '-0.', '-0,', '-.', '0,,5', '0..5', '-0,5.5', '-0.5,', '1e0', '--1',
  '0x1', '1 2', 'NaN', 'Infinity', '-05', '3.1', '-3,1', '-0.76', '-9', '0.50000000000000001',
])('keeps invalid text %j visible on input and commit without changing the last valid plan', raw => {
  const prior = editMultiplier(defaultConfig(), 'time', '-0.7', false).config
  for (const commit of [false, true]) {
    const result = editMultiplier(prior, 'time', raw, commit)
    expect(result).toEqual({ config: prior, text: raw, valid: false })
    expect(result.config).toBe(prior)
  }
})

it('resolves negative zero only on commit', () => {
  const prior = editMultiplier(defaultConfig(), 'time', '-0.7', false).config
  const partial = editMultiplier(prior, 'time', '-0', false)
  expect(partial).toEqual({ config: prior, text: '-0', valid: false })
  const zero = editMultiplier(partial.config, 'time', partial.text, true)
  expect(zero.valid).toBe(true)
  expect(zero.text).toBe('0')
  expect(zero.config.weights.time).toBe(0)
  expect(effect('time', zero.config.weights.time)).toBe('off')
})

it('toggles the sign without a minus key, including fractions entered after zero', () => {
  const config = defaultConfig()
  for (const lang of ['en', 'fr'] as const) {
    const fraction = lang === 'fr' ? '0,5' : '0.5'
    expect(displayMultiplier(-0.5, lang)).toBe('-' + fraction)
    expect(toggleSign(fraction)).toBe('-' + fraction)
    expect(toggleSign('-' + fraction)).toBe(fraction)
    expect(toggleSign('')).toBe('-')
    const editor = useRewardDrafts()
    const zero = editor.change(config, 'time', '0', true)
    editor.change(zero, 'time', toggleSign('0'), false)
    expect(editor.drafts.value.time?.text).toBe('-0')
    const typed = editor.drafts.value.time!.text + fraction.slice(1)
    expect(editor.change(zero, 'time', typed, true).weights.time).toBe(-0.5)
    expect(editor.invalidRewards.value).toBe(false)
  }
})

it('steps both ways in exact tenths without leaving the slider range', () => {
  for (let tick = -30; tick <= 30; tick++) {
    expect(stepMultiplier(tick / 10, 1)).toBe(Math.min(30, tick + 1) / 10)
    expect(stepMultiplier(tick / 10, -1)).toBe(Math.max(-30, tick - 1) / 10)
  }
})

it('retains each error across edits and isolates newly mounted bot editors', () => {
  const editor = useRewardDrafts()
  const initial = defaultConfig()
  editor.change(initial, 'time', '0,,5', true)
  editor.change(initial, 'health', '9', true)
  const changed = editor.change(initial, 'time', '-0,5', false)
  expect(changed.weights.time).toBe(-0.5)
  expect(editor.drafts.value.time?.text).toBe('-0,5')
  expect(editor.drafts.value.health?.text).toBe('9')
  expect(editor.invalidRewards.value).toBe(true)
  const nextBot = useRewardDrafts()
  expect(nextBot.drafts.value).toEqual({})
  expect(nextBot.invalidRewards.value).toBe(false)
  editor.change(changed, 'time', '-0,5', true)
  expect(editor.drafts.value.time).toBeUndefined()
  expect(editor.invalidRewards.value).toBe(true)
  editor.change(changed, 'health', '0.5', true)
  expect(editor.invalidRewards.value).toBe(false)
  editor.change(changed, 'damage', '-', false)
  editor.clearRewardDrafts()
  expect(editor.drafts.value).toEqual({})
  expect(editor.invalidRewards.value).toBe(false)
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
