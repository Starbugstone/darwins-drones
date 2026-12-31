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

it.each(rules)('counts again when buttons come after a moment without any, by %s rule', async (_, rule) => {
  // A tap on Train, then a slow storage that says whether the level may start, then Pause. Or Stop, the last save, and Resume
  // this level. Or Try again, which fails again and is back.
  for (const next of ['running', 'done']) for (const check of [100, 300, 420, 499, 800, 5000]) {
    const { settled, change } = buttons('done', rule), start = performance.now()
    await change('')
    clock.to(start + check)
    await change(next)
    for (const gap of [0, 100, settling - 1]) {
      clock.to(start + check + gap)
      expect(settled(), check + ' + ' + gap).toBe(false)
    }
    clock.to(start + check + settling)
    expect(settled(), String(check)).toBe(true)
    clock.pass(1000)
  }
})

it.each(rules)('counts from when the page has drawn the buttons, by %s rule', async (_, rule) => {
  const { settled, change } = buttons('done', rule)
  clock.drawing(false)
  await change('running')
  // The page has the buttons, and is still busy with the level that starts.
  clock.pass(450)
  expect(settled()).toBe(false)
  // This frame draws them. They're in sight once it's done.
  clock.frame()
  clock.pass(450)
  expect(settled()).toBe(false)
  clock.frame()
  clock.pass(settling - 1)
  expect(settled()).toBe(false)
  clock.pass(1)
  expect(settled()).toBe(true)
})

it.each(rules)('starts over when other buttons come before the page has drawn the last ones, by %s rule', async (_, rule) => {
  const { settled, change } = buttons('done', rule)
  clock.drawing(false)
  await change('running')
  clock.frame()
  clock.pass(1800)
  await change('paused')
  // This frame belongs to the new ones, and the wait for a page that draws nothing starts over too.
  clock.frame()
  clock.pass(700)
  expect(settled()).toBe(false)
  clock.frame()
  clock.pass(settling - 1)
  expect(settled()).toBe(false)
  clock.pass(1)
  expect(settled()).toBe(true)
})

it.each(rules)('takes a press in the background, where the page draws nothing, by %s rule', async (_, rule) => {
  const { settled, change } = buttons('running', rule)
  clock.drawing(false)
  await change('done')
  clock.pass(1999)
  expect(settled()).toBe(false)
  clock.pass(1 + settling)
  expect(settled()).toBe(true)
  // The frames that waited come when the player is back. They hold nothing up.
  clock.drawing(true)
  clock.pass(0)
  expect(settled()).toBe(true)
  // Back sooner, the player sees the buttons only then.
  clock.drawing(false)
  await change('next')
  clock.pass(200)
  clock.drawing(true)
  clock.pass(settling - 1)
  expect(settled()).toBe(false)
  clock.pass(1)
  expect(settled()).toBe(true)
})

it.each(rules)('leaves nothing behind when its page goes, by %s rule', async (_, rule) => {
  const { change } = buttons('done', rule), drop = vi.fn()
  await change('running')
  vi.stubGlobal('cancelAnimationFrame', drop)
  scope.stop()
  expect(vi.getTimerCount()).toBe(0)
  expect(drop).toHaveBeenCalled()
})

/** A page that freezes at these times, counted from the moment its buttons change. `to` lets it run until then. The timers
 * that a freeze has held up run as soon as it ends, before a press that waited for the same moment or after it. */
async function page(freezes: [start: number, length: number][], rule = useSurelySettled) {
  const timers = new Map<number, { at: number; run: () => void }>()
  let time = 0, count = 0
  const after = (run: () => void, ms: number) => timers.set(++count, { at: time + ms, run }) && count, drop = (id: number) => timers.delete(id)
  vi.stubGlobal('setTimeout', after)
  vi.stubGlobal('clearTimeout', drop)
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => after(run, 16))
  vi.stubGlobal('cancelAnimationFrame', drop)
  vi.spyOn(performance, 'now').mockImplementation(() => 1000 + time)
  const { settled, change } = buttons('compare,next', rule)
  await change('next')
  const awake = (at: number) => freezes.reduce((at, [start, length]) => at > start && at < start + length ? start + length : at, at)
  /** The one that is due first. */
  const next = () => [...timers].map(([id, { at, run }]) => ({ id, at: Math.max(time, awake(at)), run })).sort((a, b) => a.at - b.at)[0]
  return { settled, to(end: number, timersFirst = true) {
    for (let due = next(); due && (due.at < end || due.at === end && timersFirst); due = next()) {
      timers.delete(due.id)
      time = due.at
      due.run()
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
    // The next one is meant. If the freeze held the buttons up, they needed two frames after it.
    to(start + length + late + settling + 50)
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

/** The first moment from then on at which such a page can answer at all. */
const answers = (busy: number, free: number, at: number) => at % (busy + free) < busy ? at - at % (busy + free) + busy : at
/** When it has drawn the buttons, in two frames. */
const drawn = (busy: number, free: number) => answers(busy, free, answers(busy, free, 16) + 16)

// A slow page needs a while to draw the buttons, and then a tap can still be on its way.
it.each([
  [60, 5, 125, 650], [110, 5, 225, 1260], [140, 20, 156, 1260], [170, 5, 345, 1395], [200, 5, 405, 1635], [250, 5, 505, 1780],
  [300, 5, 605, 1825], [400, 5, 805, 2425], [600, 20, 616, 2460], [900, 5, 1805, 4520], [900, 50, 916, 2830],
])('takes a press soon on a slow page: %i ms busy, %i ms free, drawn after %i ms, taken after %i', async (busy, free, shown, taken) => {
  expect(drawn(busy, free)).toBe(shown)
  // Before or after the overdue timer makes no difference.
  for (const timersFirst of [true, false]) expect(await wait(busy, free, timersFirst)).toBeLessThanOrEqual(taken)
})

it('never holds a press back for longer than half a second once the buttons are drawn, by the plain rule', async () => {
  for (const [busy, free] of [[60, 5], [140, 20], [250, 5], [600, 20], [900, 50]] as const) for (const timersFirst of [true, false]) {
    expect(await wait(busy, free, timersFirst, useSettled)).toBe(answers(busy, free, drawn(busy, free) + settling))
  }
})

it('always takes a press in the end, with the slow timers of a hidden tab or after a night in a pocket', async () => {
  expect(await wait(995, 5)).toBeLessThanOrEqual(5000)
  expect(await wait(59_995, 5)).toBeLessThanOrEqual(240_000)
  const { settled, to } = await page([[30, 3e7]])
  to(30 + 3e7 + settling + 50)
  expect(settled()).toBe(true)
})

it('starts again when the page freezes before it can show the new buttons', async () => {
  const { settled, change } = buttons('pause,stop')
  await change('next')
  clock.freeze(2600)
  // The timer that comes next is 25 ms away.
  clock.next()
  for (const gap of [100, 200, settling - 326]) {
    clock.pass(gap)
    expect(settled()).toBe(false)
  }
  clock.pass(1)
  expect(settled()).toBe(true)
})
