import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, shallowRef } from 'vue'
import { useSheet } from './sheet'

/** Just enough of an element for the focus. A hidden one doesn't take it, as in a browser. */
class Part {
  isConnected = true
  hidden = false
  constructor(readonly name: string, readonly inSheet = false) {}
  closest() { return this.inSheet ? this : null }
  focus() { if (!this.hidden && this.isConnected) page.activeElement = this }
}
const body = new Part('body')
const page = {
  body, activeElement: body as Part, buttons: {} as Record<string, Part>, main: undefined as Part | undefined,
  getElementById: (id: string) => page.buttons[id] ?? null,
  querySelector: (selector: string) => selector.startsWith('.dock .actions') ? page.main ?? null : null,
}
beforeEach(() => {
  Object.assign(page, { activeElement: body, buttons: { 'open-plan': new Part('Plan'), 'open-menu': new Part('Menu') }, main: new Part('Start training') })
  vi.stubGlobal('document', page)
})
afterEach(() => vi.unstubAllGlobals())

function sheet(id: string, opened = false) {
  const open = ref(opened), title = new Part('title of ' + id, true), scope = effectScope()
  scope.run(() => useSheet(() => open.value, shallowRef(title as never), () => id))
  const set = async (value: boolean) => {
    open.value = value
    await nextTick()
    await nextTick()
  }
  return { set, title, scope }
}

it('moves the focus into the sheet and back to its button', async () => {
  const plan = sheet('open-plan')
  page.buttons['open-plan'].focus()
  await plan.set(true)
  expect(page.activeElement).toBe(plan.title)
  await plan.set(false)
  expect(page.activeElement).toBe(page.buttons['open-plan'])
  plan.scope.stop()
})

it('still gives the focus back after a tablet was turned with a sheet open', async () => {
  const lost = sheet('open-menu')
  await lost.set(true)
  // The other layout has no such sheet. Nobody closed this one.
  lost.scope.stop()
  page.activeElement = body
  const plan = sheet('open-plan')
  page.buttons['open-plan'].focus()
  await plan.set(true)
  await plan.set(false)
  expect(page.activeElement).toBe(page.buttons['open-plan'])
  plan.scope.stop()
})

it.each([
  ['a field that is out of sight now', () => Object.assign(new Part('Generations'), { hidden: true }), 'Plan'],
  ['a field that is gone', () => Object.assign(new Part('Generations'), { isConnected: false }), 'Plan'],
])('finds the button when %s had the focus', async (_, field, expected) => {
  const plan = sheet('open-plan'), before = field()
  page.activeElement = before
  await plan.set(true)
  await plan.set(false)
  expect(page.activeElement.name).toBe(expected)
  plan.scope.stop()
})

it('goes to the main button when the sheet has no button of its own yet', async () => {
  // A first visit to ?panel=results. The button for it comes with the first flight.
  delete page.buttons['open-results']
  const results = sheet('open-results', true)
  await nextTick()
  expect(page.activeElement).toBe(results.title)
  await results.set(false)
  expect(page.activeElement.name).toBe('Start training')
  results.scope.stop()
})

it('leaves the focus with whatever the player pressed to close the sheet', async () => {
  const plan = sheet('open-plan')
  page.buttons['open-plan'].focus()
  await plan.set(true)
  page.buttons['open-menu'].focus()
  await plan.set(false)
  expect(page.activeElement).toBe(page.buttons['open-menu'])
  plan.scope.stop()
})
