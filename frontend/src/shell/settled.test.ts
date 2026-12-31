import { afterEach, beforeEach, expect, it, vi } from 'vitest'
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
  vi.unstubAllGlobals()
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
  for (const gap of [0, 150, 300, settling - 1]) {
    clock.to(1000 + gap)
    expect(settled(), String(gap)).toBe(false)
  }
  clock.to(1000 + settling)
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

// The first tap changes the buttons and the page freezes some time later. The second tap comes when it can answer again,
// before its overdue timer or after it.
const starts = [...Array.from({ length: settling / 50 }, (_, i) => i * 50), settling - 1]
it.each(starts)('takes no tap that waited behind a freeze, %i ms after other buttons have come', async at => {
  for (const freeze of [150, 350, 700, 2600, 60_000]) for (const timerFirst of [false, true]) {
    // A short freeze makes a tap too early by 100 ms at most.
    if (freeze === 150 && at >= settling - 100) continue
    const { settled, change } = buttons('compare,next')
    await change('next')
    clock.pass(at)
    clock.freeze(freeze)
    if (timerFirst) clock.next()
    const order = freeze + ' ms, ' + (timerFirst ? 'after' : 'before') + ' the timer'
    // The browser hands the press over first and the click a moment later.
    expect(settled(), 'press, ' + order).toBe(false)
    clock.pass(20)
    expect(settled(), 'click, ' + order).toBe(false)
    // The next one is meant.
    clock.pass(settling)
    expect(settled(), order).toBe(true)
  }
})

it.each([0, 50, 100, 200, 300, 350, 399])('takes no tap that waited behind any of several short freezes in a row, from %i ms on', async at => {
  for (const freeze of [110, 150, 250]) for (const timerFirst of [false, true]) {
    const { settled, change } = buttons('compare,next')
    await change('next')
    const changed = performance.now()
    clock.pass(at)
    // A tap that waits behind a freeze was made after it began. Later than this it was meant for the new button.
    for (let i = 1; performance.now() - changed < settling - 100; i++) {
      clock.freeze(freeze)
      if (timerFirst) clock.next()
      expect(settled(), `freeze ${i} of ${freeze} ms, ${timerFirst ? 'after' : 'before'} the timer`).toBe(false)
      if (!timerFirst) clock.next()
    }
    clock.pass(settling)
    expect(settled()).toBe(true)
  }
})

/** A page that can do nothing for `busy` ms, then runs for `free` ms, again and again. Someone presses all the time.
 * Returns how long after the change a press counts. */
async function wait(busy: number, free: number) {
  const timers = new Map<number, { at: number; run: () => void }>()
  let time = 1000, count = 0
  vi.stubGlobal('setTimeout', (run: () => void, ms: number) => {
    timers.set(++count, { at: time + ms, run })
    return count
  })
  vi.stubGlobal('clearTimeout', (id: number) => timers.delete(id))
  vi.spyOn(performance, 'now').mockImplementation(() => time)
  const { settled, change } = buttons('pause')
  await change('resume,stop')
  while (time < 6000) {
    time += busy
    // The press that waited goes first, then the timers that are overdue.
    for (let i = 0; i <= free; i += 5) {
      if (settled()) return time - 1000
      for (const [id, { at, run }] of timers) if (at <= time && timers.delete(id)) run()
      if (settled()) return time - 1000
      if (i < free) time += 5
    }
  }
}

// Each limit is what the first rule needed, which counted at most 100 ms of every freeze. A phone that is slow all the time must not
// keep its player waiting for longer.
it.each([
  [60, 5, 515], [90, 20, 545], [100, 5, 525], [100, 30, 625], [110, 5, 575], [120, 10, 645], [120, 30, 725], [120, 50, 630], [140, 30, 825],
  [150, 20, 835], [170, 5, 875], [200, 10, 1045], [250, 30, 1375], [300, 5, 1525], [400, 20, 2085],
])('takes a press on a page that is busy for %i ms and free for %i, after %i ms at most', async (busy, free, most) => {
  expect(await wait(busy, free)).toBeLessThanOrEqual(most)
})

it('takes no tap from a second freeze that began soon after the first one had ended', async () => {
  for (const freeze of [150, 700]) {
    const { settled, change } = buttons('pause,stop')
    await change('next')
    clock.freeze(2600)
    clock.next()
    // The new button has been in sight for only a quarter of a second.
    clock.pass(250)
    clock.freeze(freeze)
    expect(settled(), String(freeze)).toBe(false)
    clock.next()
    clock.pass(settling)
    expect(settled(), String(freeze)).toBe(true)
  }
})

it('starts again when the page freezes before it can show the new buttons', async () => {
  const { settled, change } = buttons('pause,stop')
  await change('next')
  clock.freeze(2600)
  clock.next()
  for (const gap of [100, 200, 99]) {
    clock.pass(gap)
    expect(settled()).toBe(false)
  }
  clock.pass(1)
  expect(settled()).toBe(true)
})
