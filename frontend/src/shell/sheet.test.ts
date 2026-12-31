import { globSync, readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, shallowRef } from 'vue'
import { settling } from './settled'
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

it('takes no press for a moment after it opens, or after another panel takes its place', async () => {
  // On a computer the panel beside the cave uses the same helper and is never a sheet.
  const open = ref(false), panel = ref('open-plan'), scope = effectScope(), now = vi.spyOn(performance, 'now').mockReturnValue(1000)
  const { guard, settled } = scope.run(() => useSheet(() => open.value, shallowRef(), () => panel.value))!
  const press = (timeStamp: number) => {
    const event = { timeStamp, preventDefault: vi.fn(), stopPropagation: vi.fn() }
    now.mockReturnValue(timeStamp)
    guard.onClickCapture(event as never)
    return event.preventDefault.mock.calls.length + event.stopPropagation.mock.calls.length ? 'stopped' : 'taken'
  }
  panel.value = 'open-results'
  await nextTick()
  expect(press(1100)).toBe('taken')
  const held = { key: 'Enter', repeat: true, timeStamp: 1100, preventDefault: vi.fn(), stopPropagation: vi.fn() }
  guard.onKeydownCapture(held as never)
  expect(held.preventDefault).not.toHaveBeenCalled()
  now.mockReturnValue(1000)
  open.value = true
  await nextTick()
  expect([press(1100), press(1000 + settling), press(1001 + settling)]).toEqual(['stopped', 'stopped', 'taken'])
  expect(settled({ timeStamp: 1100 } as Event)).toBe(false)
  now.mockReturnValue(3000)
  panel.value = 'open-menu'
  await nextTick()
  expect([press(3100), press(3001 + settling)]).toEqual(['stopped', 'taken'])
  scope.stop()
  now.mockRestore()
})

// Plan, Results and Bot have a sheet of their own beside the shared one, and a new one could forget this.
it('guards every sheet in the game, and the shade around it', () => {
  const files = globSync('src/**/*.vue').map(file => ({ file, text: readFileSync(file, 'utf8') })).filter(({ text }) => text.includes('class="sheet-shade"'))
  expect(files.map(({ file }) => file).sort()).toEqual(['src/Training.vue', 'src/components/Sheet.vue'])
  for (const { file, text } of files) {
    expect(text.match(/<div[^>]*class="sheet-shade"[^>]*>/g), file).toEqual([expect.stringContaining('@click="settled($event) && ')])
    expect(text.match(/<(?:aside|section)[^>]*'?\bsheet\b[^>]*v-bind="guard"/g), file).toHaveLength(1)
  }
})
