import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { settling, useSettled, useSurelySettled } from './settled'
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
function buttons(first: string, rule = useSurelySettled) {
  const layout = ref(first), settled = scope.run(() => rule(() => layout.value))!
  const change = async (next: string) => {
    layout.value = next
    await nextTick()
  }
  return { settled, change }
}

const rules = [['the plain', useSettled], ['the strict', useSurelySettled]] as const
it.each(rules)('takes no press for a moment after other buttons have come, by %s rule', async (_, rule) => {
  const { settled, change } = buttons('compare,next', rule)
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

it.each(rules)('takes the first press on a page that has just opened, by %s rule', async (_, rule) => {
  const { settled, change } = buttons('', rule)
  // Nothing could be pressed until the saves were read.
  await change('resume,next')
  expect(settled()).toBe(true)
  // After a press the buttons can be off for a moment. That moment counts from the press.
  await change('')
  await change('pause')
  clock.to(1200)
  expect(settled()).toBe(false)
})

it.each(rules)('counts again when other buttons come after a moment without any, by %s rule', async (_, rule) => {
  // A tap on Train, then a slow storage that says whether the level may start, then Pause. Or Stop, the last save, and Resume this level.
  for (const check of [100, 300, 420, 499, 800, 5000]) {
    const { settled, change } = buttons('done', rule), start = performance.now()
    await change('')
    clock.to(start + check)
    await change('running')
    for (const gap of [0, 100, settling - 1]) {
      clock.to(start + check + gap)
      expect(settled(), check + ' + ' + gap).toBe(false)
    }
    clock.to(start + check + settling)
    expect(settled(), String(check)).toBe(true)
    clock.pass(1000)
  }
})

it.each(rules)('doesn’t count again when the same buttons come back, by %s rule', async (_, rule) => {
  const { settled, change } = buttons('next', rule)
  // A new name is being saved. That moment itself still counts from the press.
  await change('')
  clock.to(1300)
  await change('next')
  clock.to(1000 + settling - 1)
  expect(settled()).toBe(false)
  clock.to(1000 + settling)
  expect(settled()).toBe(true)
})

/** A page that freezes at these times, counted from the moment its buttons change. `to` lets it run until then. The timers
 * that a freeze has held up run as soon as it ends, before a press that waited for the same moment or after it. */
async function page(freezes: [start: number, length: number][], rule = useSurelySettled) {
  const timers = new Map<number, { at: number; run: () => void }>()
  let time = 0, count = 0
  vi.stubGlobal('setTimeout', (run: () => void, ms: number) => timers.set(++count, { at: time + ms, run }) && count)
  vi.stubGlobal('clearTimeout', (id: number) => timers.delete(id))
  vi.spyOn(performance, 'now').mockImplementation(() => 1000 + time)
  const { settled, change } = buttons('compare,next', rule)
  await change('next')
  const awake = (at: number) => freezes.reduce((at, [start, length]) => at > start && at < start + length ? start + length : at, at)
  return { settled, to(end: number, timersFirst = true) {
    for (const [id, { at, run }] of timers) {
      if (awake(at) > end || awake(at) === end && !timersFirst) continue
      timers.delete(id)
      time = Math.max(time, awake(at))
      run()
    }
    time = end
  } }
}
/** The browser hands over a press that waited up to 300 ms after the freeze. Of a mouse, the press can come at once and the
 * click later. */
const arrivals = [0, 1, 20, 50, 100, 150, 200, 250, 300].flatMap(late => [true, false].map(timersFirst => [late, timersFirst] as const))
const words = (late: number, timersFirst: boolean) => `${late} ms after the freeze, ${timersFirst ? 'after' : 'before'} the timer`

const starts = [...Array.from({ length: settling / 50 }, (_, i) => i * 50), settling - 1]
it.each(starts)('takes no tap made in the first half second that waited behind a freeze from %i ms on', async start => {
  for (const length of [110, 150, 250, 350, 700, 2600, 60_000]) for (const [late, timersFirst] of arrivals) {
    const { settled, to } = await page([[start, length]])
    to(start + length + late, timersFirst)
    expect(settled(), length + ' ms, ' + words(late, timersFirst)).toBe(false)
    // The next one is meant.
    to(start + length + late + settling)
    expect(settled(), length + ' ms').toBe(true)
  }
})

it.each([1, 40, 100, 170, 250, 290])('takes no such tap when the page freezes again %i ms later, before the tap has arrived', async run => {
  for (const start of [0, 200, 450, 499]) for (const length of [150, 700, 2600]) for (const second of [110, 400, 1500]) for (const timersFirst of [true, false]) {
    const again = start + length + run, { settled, to } = await page([[start, length], [again, second]])
    to(again + second, timersFirst)
    expect(settled(), [start, length, second, timersFirst].join()).toBe(false)
  }
})

it.each([250, 320, 345])('takes no tap from a second freeze, %i ms after the first one showed the new buttons', async run => {
  for (const length of [150, 700, 2000]) for (const [late, timersFirst] of arrivals) {
    const { settled, to } = await page([[0, 2600], [2600 + run, length]])
    to(2600 + run + length + late, timersFirst)
    expect(settled(), length + ' ms, ' + words(late, timersFirst)).toBe(false)
  }
})

/** How long after the change a press counts, on a page that is busy for `busy` ms and then free for `free` ms all the time. */
async function wait(busy: number, free: number, timersFirst = true, rule = useSurelySettled) {
  const { settled, to } = await page(Array.from({ length: 30 }, (_, i) => [i * (busy + free), busy]), rule)
  for (let time = 0; time < 30 * (busy + free); time += 5) {
    const into = time % (busy + free)
    // No press arrives during a freeze.
    if (into && into < busy) continue
    to(time, timersFirst)
    if (settled()) return time
  }
}

// The first rule counted at most 100 ms of each freeze. This one needs no longer once a picture takes a sixth of a second, and
// less from 0.3 s on. Below that, a tap can still be on its way when the first rule already took it.
it.each([
  [60, 5, 515, 520], [110, 5, 685, 1030], [140, 20, 785, 1100], [170, 5, 1045, 1045], [200, 5, 1225, 1225], [250, 5, 1525, 1525],
  [300, 5, 1825, 1520], [400, 5, 2425, 1615], [600, 20, 3085, 2460], [900, 5, 5425, 3615], [900, 50, 4705, 2830],
])('takes a press soon on a slow page: %i ms busy, %i ms free, once after %i ms, now after %i', async (busy, free, _before, now) => {
  // Before or after the overdue timer makes no difference.
  for (const timersFirst of [true, false]) expect(await wait(busy, free, timersFirst)).toBeLessThanOrEqual(now)
})

it('never holds a press back for longer than half a second by the plain rule', async () => {
  for (const [busy, free] of [[60, 5], [140, 20], [250, 5], [600, 20], [900, 50]] as const) for (const timersFirst of [true, false]) {
    // The first moment from then on at which the page can answer at all.
    const step = busy + free, end = settling % step <= busy ? settling - settling % step + busy : settling
    expect(await wait(busy, free, timersFirst, useSettled)).toBe(end)
  }
})

it('always takes a press in the end, with the slow timers of a hidden tab or after a night in a pocket', async () => {
  expect(await wait(995, 5)).toBeLessThanOrEqual(4000)
  expect(await wait(59_995, 5)).toBeLessThanOrEqual(240_000)
  const { settled, to } = await page([[30, 3e7]])
  to(30 + 3e7 + 400)
  expect(settled()).toBe(true)
})

it('starts again when the page freezes before it can show the new buttons', async () => {
  const { settled, change } = buttons('pause,stop')
  await change('next')
  clock.freeze(2600)
  clock.next()
  for (const gap of [100, 200, 49]) {
    clock.pass(gap)
    expect(settled()).toBe(false)
  }
  clock.pass(1)
  expect(settled()).toBe(true)
})
