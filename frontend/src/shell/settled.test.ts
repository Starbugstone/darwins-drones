import { expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { settling, useSettled } from './settled'

const at = (timeStamp: number) => ({ timeStamp }) as Event

it('takes no press for a moment after other buttons have come', async () => {
  const layout = ref('compare,next'), scope = effectScope()
  const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
  const settled = scope.run(() => useSettled(() => layout.value))!
  expect(settled(at(1000))).toBe(true)
  layout.value = 'next'
  await nextTick()
  // A double tap takes 150 to 300 ms. On a busy phone the second one can even have come before the page changed.
  for (const time of [990, 1150, 1300, 1000 + settling]) expect(settled(at(time)), String(time)).toBe(false)
  expect(settled(at(1001 + settling))).toBe(true)
  scope.stop()
  now.mockRestore()
})

it('takes the first press on a page that has just opened', async () => {
  const layout = ref(''), scope = effectScope()
  const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
  const settled = scope.run(() => useSettled(() => layout.value))!
  // Nothing could be pressed until the saves were read.
  layout.value = 'resume,next'
  await nextTick()
  expect(settled(at(1001))).toBe(true)
  // After a press the buttons can be off for a moment. That moment counts from the press.
  layout.value = ''
  await nextTick()
  layout.value = 'pause'
  await nextTick()
  expect(settled(at(1200))).toBe(false)
  scope.stop()
  now.mockRestore()
})
