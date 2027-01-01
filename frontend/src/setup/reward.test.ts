import { applyPreset } from './config'
import { expect, it, vi } from 'vitest'
import { plainConfig } from '../bot-ui/memory'
import { startTraining } from '../runtime'
import { deal, ownRewards } from '../cards/plan'
import { defaultConfig, type Config } from '../types'
import { displayMultiplier, effect, readMultiplier, stepMultiplier, toggleSign, valueOf, warnings, type Reward } from './config'
import { normalizePlan } from './course'
import { useRewardDrafts } from './rewardDrafts'

const send = vi.fn()
vi.mock('../training.worker.ts?worker&inline', () => ({
  default: class {
    postMessage = send
    terminate() {}
  },
}))

/** One keystroke or a whole paste in the field, as the full plan handles it. */
function type(config: Config, key: Reward, raw: string, commit: boolean) {
  const editor = useRewardDrafts(), next = editor.change(config, key, raw, commit), draft = editor.drafts.value[key]
  return { config: next, text: draft?.text ?? displayMultiplier(valueOf(next, key), 'en'), valid: draft?.valid ?? true }
}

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
  const initial = legacyPlan()
  let config = initial
  for (const raw of inputs) {
    const draft = type(config, 'time', raw, false)
    expect(draft.text).toBe(raw)
    if (!draft.valid) expect(draft.config).toBe(config)
    config = draft.config
  }
  expect(config.weights.time).toBe(expected)
  expect(effect('time', config.weights.time)).toBe(expected < 0 ? 'reward' : 'penalty')
  expect(warnings(config).includes('delay')).toBe(expected < 0)
  const committed = type(config, 'time', inputs.at(-1)!, true)
  expect(committed.valid).toBe(true)
  expect(committed.text).toBe(String(expected))
  expect(committed.config).toBe(config)
  const plan = normalizePlan(plainConfig(committed.config), 2)
  const wanted = { ...initial, weights: { ...initial.weights, time: expected }, cards: [] }
  expect(plan).toEqual(wanted)
  send.mockClear()
  const run = startTraining(plan, 7, vi.fn(), vi.fn())
  // The engine doesn't know the cards, only what they make of the rewards.
  const { cards: _, ...engine } = wanted
  expect(send).toHaveBeenCalledExactlyOnceWith({ configJson: JSON.stringify(engine), seed: 7 })
  run.stop()
})

it.each([
  '', ' ', '-', '-0e', '-0.', '-0,', '-.', '0,,5', '0..5', '-0,5.5', '-0.5,', '1e0', '--1',
  '0x1', '1 2', 'NaN', 'Infinity', '-05', '10.1', '-3,1', '-0.76', '-9', '0.50000000000000001',
])('keeps invalid text %j visible on input and commit without changing the last valid plan', raw => {
  const prior = type(legacyPlan(), 'time', '-0.7', false).config
  for (const commit of [false, true]) {
    const result = type(prior, 'time', raw, commit)
    expect(result).toEqual({ config: prior, text: raw, valid: false })
    expect(result.config).toBe(prior)
  }
})

it('resolves negative zero only on commit', () => {
  const prior = type(legacyPlan(), 'time', '-0.7', false).config
  const partial = type(prior, 'time', '-0', false)
  expect(partial).toEqual({ config: prior, text: '-0', valid: false })
  const zero = type(partial.config, 'time', partial.text, true)
  expect(zero.valid).toBe(true)
  expect(zero.text).toBe('0')
  expect(zero.config.weights.time).toBe(0)
  expect(effect('time', zero.config.weights.time)).toBe('off')
})

it('toggles the sign without a minus key, including fractions entered after zero', () => {
  const config = legacyPlan()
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
  for (const [key, top] of [['health', 30], ['time', 100], ['jumpy', 30]] as const) {
    for (let tick = -30; tick <= top; tick++) {
      expect(stepMultiplier(key, tick / 10, 1)).toBe(Math.min(top, tick + 1) / 10)
      expect(stepMultiplier(key, tick / 10, -1)).toBe(Math.max(-30, tick - 1) / 10)
    }
    expect([readMultiplier(key, String(top / 10), true), readMultiplier(key, String(top / 10 + .1), true)]).toEqual([top / 10, undefined])
  }
})

it('retains each error across edits and isolates newly mounted bot editors', () => {
  const editor = useRewardDrafts()
  const initial = legacyPlan()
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

it('replaces a negative draft with a new value or a slider change, and clears it for cards', () => {
  const initial = legacyPlan()
  const typed = type(initial, 'time', '-0.5', false).config
  const partial = type(typed, 'time', '-0', false)
  const replacement = type(partial.config, 'time', '0.4', false)
  expect(replacement.config.weights.time).toBe(0.4)
  const slider = type(partial.config, 'time', '-0.4', true)
  expect(slider.text).toBe('-0.4')
  expect(slider.config.weights.time).toBe(-0.4)
  expect(ownRewards(slider.config)).toEqual(['time'])
  expect(Object.values(deal(slider.config, ['calm']).weights)).toEqual(Array(8).fill(0))
})

function legacyPlan(): ReturnType<typeof defaultConfig> {
  return { ...applyPreset(defaultConfig(), 'balanced'), cards: [] as (string | null)[] }
}
