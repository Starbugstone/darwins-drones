import { expect, it, vi } from 'vitest'
import { shallowRef } from 'vue'
import { useSetupDrafts } from '../setup/setupDrafts'
import { defaultConfig } from '../types'
import { idleEscape, undoOnEscape } from './escape'

const press = (isComposing = false) => {
  const event = { isComposing, defaultPrevented: false, preventDefault() { event.defaultPrevented = true } }
  return event
}

it('takes back a typed seed and budget first, then lets the next Escape close the panel', () => {
  const course = shallowRef(defaultConfig())
  const { seedText, budgetText, editBudget } = useSetupDrafts(course)
  const applied = seedText.value
  const seedEscape = (event = press()) => {
    undoOnEscape(event, seedText.value !== applied, () => { seedText.value = applied })
    return idleEscape(event)
  }
  const budgetEscape = (event = press()) => {
    undoOnEscape(event, budgetText.value.population !== undefined, () => { delete budgetText.value.population })
    return idleEscape(event)
  }
  seedText.value = '12 34'
  editBudget('population', '7x', false)
  expect(seedEscape()).toBe(false)
  expect(seedText.value).toBe(applied)
  // Each field takes back its own draft.
  expect(budgetText.value.population).toBe('7x')
  expect(budgetEscape()).toBe(false)
  expect(budgetText.value).toEqual({})
  expect(seedEscape()).toBe(true)
  expect(budgetEscape()).toBe(true)
})

it('leaves Escape to a text composition without undoing or closing anything', () => {
  const undo = vi.fn()
  const event = press(true)
  undoOnEscape(event, true, undo)
  expect(undo).not.toHaveBeenCalled()
  expect(event.defaultPrevented).toBe(false)
  expect(idleEscape(event)).toBe(false)
})
