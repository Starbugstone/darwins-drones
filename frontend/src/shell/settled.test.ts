import { expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { settling, useSettled } from './settled'

/** A tap that the page gets at once, or `late`. */
function at(timeStamp: number, late = 0) {
  vi.mocked(performance.now).mockReturnValue(timeStamp + late)
  return { timeStamp } as Event
}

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

it('goes by the time of the tap when a busy phone hands it over late', async () => {
  const layout = ref('compare,next'), scope = effectScope(), now = vi.spyOn(performance, 'now').mockReturnValue(1000)
  const settled = scope.run(() => useSettled(() => layout.value))!
  layout.value = 'next'
  await nextTick()
  expect(settled(at(1150, 700))).toBe(false)
  expect(settled(at(1150, 1900))).toBe(false)
  expect(settled(at(1600, 700))).toBe(true)
  scope.stop()
  now.mockRestore()
})

it.each([['behind', -90_000], ['ahead', 90_000]])('still takes a press when the clock of the taps has drifted far %s', async (_, drift) => {
  // Safari on a page that stayed open. Pause must not stop working there, nor a double tap start to count.
  const layout = ref('pause'), scope = effectScope(), now = vi.spyOn(performance, 'now').mockReturnValue(100_000)
  const settled = scope.run(() => useSettled(() => layout.value))!
  layout.value = 'resume,stop'
  await nextTick()
  const tap = (time: number) => {
    now.mockReturnValue(time)
    return settled({ timeStamp: time + drift } as Event)
  }
  expect([100_150, 100_300, 100_501].map(tap)).toEqual([false, false, true])
  scope.stop()
  now.mockRestore()
})

it('waits a moment longer at most when the two clocks differ a little', async () => {
  const layout = ref('pause'), scope = effectScope(), now = vi.spyOn(performance, 'now').mockReturnValue(100_000)
  const settled = scope.run(() => useSettled(() => layout.value))!
  layout.value = 'resume,stop'
  await nextTick()
  for (const drift of [-1900, 1900]) {
    now.mockReturnValue(100_150)
    expect(settled({ timeStamp: 100_150 + drift } as Event)).toBe(false)
    now.mockReturnValue(100_000 + settling + 1901)
    expect(settled({ timeStamp: 100_000 + settling + 1901 + drift } as Event)).toBe(true)
  }
  scope.stop()
  now.mockRestore()
})
