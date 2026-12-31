import { afterEach, beforeEach, expect, it } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { settling, useSettled } from './settled'
import { useClock } from './testClock'

let clock: ReturnType<typeof useClock>, scope: ReturnType<typeof effectScope>
beforeEach(() => {
  clock = useClock()
  scope = effectScope()
})
afterEach(() => {
  scope.stop()
  clock.restore()
})

/** Buttons that can change places, and whether a press would count now. */
function buttons(first: string) {
  const layout = ref(first), settled = scope.run(() => useSettled(() => layout.value))!
  const change = async (next: string) => {
    layout.value = next
    await nextTick()
  }
  return { settled, change }
}

it('takes no press for a moment after other buttons have come', async () => {
  const { settled, change } = buttons('compare,next')
  expect(settled()).toBe(true)
  await change('next')
  // A double tap takes 150 to 300 ms. On a busy phone the second one can even have come before the page changed.
  for (const gap of [0, 150, 300, settling]) {
    clock.to(1000 + gap)
    expect(settled(), String(gap)).toBe(false)
  }
  clock.to(1001 + settling)
  expect(settled()).toBe(true)
})

it('takes the first press on a page that has just opened', async () => {
  const { settled, change } = buttons('')
  // Nothing could be pressed until the saves were read.
  await change('resume,next')
  expect(settled()).toBe(true)
  // After a press the buttons can be off for a moment. That moment counts from the press.
  await change('')
  await change('pause')
  clock.to(1200)
  expect(settled()).toBe(false)
})

it.each([700, 1400, 2600, 60_000])('takes no tap that waited behind a freeze of %i ms', async freeze => {
  // The first tap changes the buttons, the page freezes, and the second tap comes when it can answer again.
  for (const [at, timerFirst] of [[0, false], [0, true], [300, false], [300, true]] as const) {
    const { settled, change } = buttons('compare,next')
    await change('next')
    clock.pass(at)
    clock.freeze(freeze)
    if (timerFirst) clock.pass(50)
    expect(settled(), at + ' ms after the change').toBe(false)
    // The next one is meant.
    clock.pass(settling)
    expect(settled()).toBe(true)
  }
})

it('takes no tap that waited behind three freezes in a row', async () => {
  const { settled, change } = buttons('compare,next')
  await change('next')
  clock.pass(150)
  for (let i = 0; i < 3; i++) {
    clock.freeze(2000)
    expect(settled()).toBe(false)
  }
})

it('still takes a press on a page that never runs smoothly', async () => {
  const { settled, change } = buttons('pause')
  await change('resume,stop')
  for (let i = 0; i < 6; i++) {
    clock.freeze(400)
    clock.pass(50)
  }
  expect(settled()).toBe(true)
})
