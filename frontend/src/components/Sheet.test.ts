import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { h, nextTick, ref, ssrContextKey } from 'vue'
import { settling } from '../shell/settled'
import { useClock } from '../shell/testClock'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import Icon from './Icon.vue'
import Sheet from './Sheet.vue'

useBrowserTemplate(Icon, new URL('./Icon.vue', import.meta.url))
useBrowserTemplate(Sheet, new URL('./Sheet.vue', import.meta.url))
let clock: ReturnType<typeof useClock>
beforeEach(() => {
  vi.stubGlobal('document', { body: {}, activeElement: null, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] })
  clock = useClock()
})
afterEach(() => {
  vi.unstubAllGlobals()
  clock.restore()
})

/** Taps on Plan. The sheet opens at 1000 ms. */
async function openPlan() {
  const open = ref(false), pressed = vi.fn(), closed = vi.fn(() => { open.value = false }), root = new Item()
  const goal = () => h('button', { class: 'goal', onClick: pressed, onMousedown: pressed, onKeydown: pressed })
  const app = renderer.createApp({ render: () => h(Sheet, { open: open.value, title: 'Plan', lang: 'en', opener: 'open-plan', onClose: closed }, { default: goal }) })
  app.provide(ssrContextKey, {})
  app.mount(root)
  open.value = true
  await nextTick()
  const part = (name: string) => root.find(item => item.props.class === name)!
  /** Like a browser: down through the sheet first, then the part itself, then up again. */
  function press(name: string, type: string, at: number, key: Partial<KeyboardEvent> = {}) {
    const event = Object.assign(new Event(type, { cancelable: true }), { key: '', isComposing: false, ...key })
    clock.to(at)
    const stop = vi.spyOn(event, 'stopPropagation'), on = 'on' + type[0]!.toUpperCase() + type.slice(1), target = part(name)
    const sheet = name === 'sheet-shade' ? undefined : root.find(item => item.props.role === 'dialog')
    for (const act of [sheet?.props[on + 'Capture'], target.props[on], sheet?.props[on]]) if (!stop.mock.calls.length) act?.(event)
    return event
  }
  return { press, pressed, closed, part }
}

it.each([120, 200, 220, 300, settling - 1])('gives nothing in a sheet the second tap on its button, %i ms later', async gap => {
  const { press, pressed, closed } = await openPlan()
  for (const name of ['goal', 'sheet-close']) for (const type of ['mousedown', 'click']) expect(press(name, type, 1000 + gap).defaultPrevented).toBe(true)
  press('sheet-shade', 'click', 1000 + gap)
  for (const key of ['Enter', ' ']) press('goal', 'keydown', 1000 + gap, { key })
  expect(pressed).not.toHaveBeenCalled()
  expect(closed).not.toHaveBeenCalled()
})

it('takes every press after that moment, but no key that is held down', async () => {
  const { press, pressed, closed } = await openPlan(), later = 1000 + settling
  for (const type of ['mousedown', 'click']) expect(press('goal', type, later).defaultPrevented).toBe(false)
  expect(pressed).toHaveBeenCalledTimes(2)
  expect(press('goal', 'keydown', later, { key: 'Enter' }).defaultPrevented).toBe(false)
  expect(press('goal', 'keydown', later, { key: 'Enter', repeat: true }).defaultPrevented).toBe(true)
  // A slider goes on while its key is held.
  expect(press('goal', 'keydown', later, { key: 'ArrowRight', repeat: true }).defaultPrevented).toBe(false)
  press('sheet-close', 'click', later)
  expect(closed).toHaveBeenCalledOnce()
})

it('closes with Escape at once, and never looks or says that it is off', async () => {
  const { press, closed, part } = await openPlan()
  // The button for a wrong reward opens Plan with the cursor in that field.
  for (const key of ['Tab', '7', 'Backspace']) expect(press('goal', 'keydown', 1010, { key }).defaultPrevented).toBe(false)
  for (const name of ['sheet', 'sheet-close', 'goal']) {
    const { props } = name === 'sheet' ? part('sheet-body').parent! : part(name)
    for (const word of ['disabled', 'aria-disabled', 'inert', 'aria-busy']) expect(props[word]).toBeUndefined()
  }
  press('goal', 'keydown', 1010, { key: 'Escape' })
  expect(closed).toHaveBeenCalledOnce()
})
