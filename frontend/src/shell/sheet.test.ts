import { globSync, readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, shallowRef } from 'vue'
import { settling } from './settled'
import { useSheet } from './sheet'
import { goingBack } from './panel'
import { useClock } from './testClock'

vi.mock('./panel', () => ({ goingBack: vi.fn(() => false) }))

// The sheets listen to the page from the moment they are loaded.
const browser = vi.hoisted(() => {
  const target = new EventTarget()
  vi.stubGlobal('window', target)
  return target
})

/** Just enough of an element for the focus. A hidden one doesn't take it, as in a browser. */
class Part {
  isConnected = true
  hidden = false
  inert = false
  constructor(readonly name: string, readonly inSheet = false) {}
  closest(selector: string) { return (selector === '[inert]' ? this.inert : this.inSheet) ? this : null }
  focus() { if (!this.hidden && this.isConnected) page.activeElement = this }
}
const body = new Part('body')
const page = {
  body, activeElement: body as Part, buttons: {} as Record<string, Part>, main: undefined as Part | undefined,
  getElementById: (id: string) => page.buttons[id] ?? null,
  querySelector: (selector: string) => selector.startsWith('.dock .actions') ? page.main ?? null : null,
  /** The buttons of the calm screen and under the simple choice, as [left, top, right, bottom]. */
  covered: [] as number[][],
  querySelectorAll: (selector: string) => {
    expect(selector).toBe(':is(.dock, .sheet-foot, .page-foot) :is(a, button), #open-flight')
    return page.covered.map(([left, top, right, bottom]) => ({ getBoundingClientRect: () => ({ left, top, right, bottom }) }))
  },
}
beforeEach(() => {
  Object.assign(page, { covered: [], activeElement: body, buttons: { 'open-plan': new Part('Plan'), 'open-menu': new Part('Menu') }, main: new Part('Start training') })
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

it('takes the focus from a page that it covers, and gives it back to the button that opened the page', async () => {
  const cards = sheet('open-plan'), about = sheet('title of open-plan'), ask = new Part('?', true)
  page.buttons['open-plan'].focus()
  await cards.set(true)
  ask.focus()
  // The page under the explanation is out of reach now. Its button can still have the focus for a moment.
  ask.inert = true
  await about.set(true)
  expect(page.activeElement).toBe(about.title)
  ask.inert = false
  await about.set(false)
  ask.focus()
  await cards.set(false)
  expect(page.activeElement).toBe(page.buttons['open-plan'])
  for (const { scope } of [cards, about]) scope.stop()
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

/** A sheet that opens at 1000 ms, and what it does with a press. */
function guarded(mounted = false) {
  const open = ref(mounted), panel = ref('open-plan'), scope = effectScope(), clock = useClock()
  const { guard, settled } = scope.run(() => useSheet(() => open.value, shallowRef(), () => panel.value))!
  type Place = [x: number, y: number]
  const event = (place?: Place) => ({ detail: place ? 1 : 0, clientX: place?.[0] ?? 0, clientY: place?.[1] ?? 0, preventDefault: vi.fn(), stopPropagation: vi.fn() })
  return {
    open, panel, clock, settled, guard, event,
    /** What opens the sheet. A key or a link has no place. */
    async opens(place?: Place, way = 'click') {
      browser.dispatchEvent(Object.assign(new Event(way), way === 'click' ? { detail: place ? 1 : 0, clientX: place?.[0] ?? 0, clientY: place?.[1] ?? 0 } : {}))
      open.value = true
      await nextTick()
    },
    press(place?: Place) {
      const press = event(place)
      if (place) browser.dispatchEvent(Object.assign(new Event('click'), { detail: 1, clientX: place[0], clientY: place[1] }))
      guard.onClickCapture(press as never)
      return press.preventDefault.mock.calls.length && press.stopPropagation.mock.calls.length ? 'stopped' : 'taken'
    },
    close() { scope.stop(); clock.restore() },
  }
}

it('takes no press for a moment after it opens, or after another panel takes its place', async () => {
  const { open, panel, clock, settled, guard, event, press, close } = guarded()
  // On a computer the panel beside the cave uses the same helper and is never a sheet.
  panel.value = 'open-results'
  await nextTick()
  clock.to(1100)
  expect(press()).toBe('taken')
  const held = Object.assign(event(), { key: 'Enter', repeat: true })
  guard.onKeydownCapture(held as never)
  expect(held.preventDefault).not.toHaveBeenCalled()
  open.value = true
  await nextTick()
  const after = [100, settling - 1, settling].map(gap => {
    clock.to(1100 + gap)
    return [press(), settled(event() as never)]
  })
  expect(after).toEqual([['stopped', false], ['stopped', false], ['taken', true]])
  panel.value = 'open-menu'
  await nextTick()
  clock.pass(100)
  expect(press()).toBe('stopped')
  clock.pass(settling)
  expect(press()).toBe('taken')
  close()
})

it('takes a press at once when a larger window puts the panel beside the cave', async () => {
  const { open, clock, settled, guard, event, opens, press, close } = guarded()
  await opens()
  clock.pass(2000)
  // It's no sheet any more, so nothing has come under the finger.
  open.value = false
  await nextTick()
  clock.pass(100)
  expect(press()).toBe('taken')
  expect(settled(event() as never)).toBe(true)
  const held = Object.assign(event(), { key: 'Enter', repeat: true })
  guard.onKeydownCapture(held as never)
  expect(held.preventDefault).not.toHaveBeenCalled()
  close()
})

it('knows the second tap of a double tap by its place, and takes one that was meant', async () => {
  const { panel, clock, opens, press, close } = guarded()
  await opens([326, 28])
  clock.pass(120)
  // A finger moves a little between two taps, and the browser can shift a tap onto the closest button.
  for (const place of [[326, 28], [326, 75], [290, 60], [326, 91]] as const) expect(press([...place]), String(place)).toBe('stopped')
  // The closest thing that players meant to press was 72 px away.
  expect(press([326, 100])).toBe('taken')
  // Menu, then Your bot. The sheet that it opens goes by the place of that tap.
  expect(press([180, 140])).toBe('taken')
  panel.value = 'open-bot'
  await nextTick()
  clock.pass(120)
  expect(press([180, 140])).toBe('stopped')
  expect(press([326, 100])).toBe('taken')
  // A key, or a screen reader, presses without a place.
  expect(press()).toBe('stopped')
  close()
})

it.each([['a screen reader', 'click'], ['a key', 'keydown'], ['Back or Forward', 'popstate']])('takes no tap at all for a moment when %s opened it', async (_, way) => {
  const { clock, opens, press, close } = guarded()
  // The last tap before it had nothing to do with the sheet.
  browser.dispatchEvent(Object.assign(new Event('click'), { detail: 1, clientX: 20, clientY: 20 }))
  await opens(undefined, way)
  clock.pass(120)
  expect(press([300, 600])).toBe('stopped')
  close()
})

it('takes no tap that waited behind a freeze after Back or Forward opened it', async () => {
  const { clock, opens, press, close } = guarded()
  await opens(undefined, 'popstate')
  // Nobody knows where the finger was, so any tap could be a quick one that lands on a goal of the plan.
  clock.freeze(900)
  clock.next()
  expect(press([300, 600])).toBe('stopped')
  clock.pass(500)
  expect(press([300, 600])).toBe('taken')
  close()
})

it.each([150, 250, 400])('takes no tap that was meant for a button under the sheet, %i ms after it opened', async gap => {
  const { clock, opens, press, close } = guarded()
  // Plan, and then Brain two doors further. A goal of the plan lies there now.
  page.covered = [[12, 680, 117, 724], [243, 680, 348, 724], [0, 0, 0, 0]]
  await opens([64, 702])
  // The simple choice is gone while the full plan lies over it, and its buttons with it.
  page.covered = []
  clock.pass(gap)
  expect(press([295, 702])).toBe('stopped')
  expect(press([244, 681])).toBe('stopped')
  // Between those buttons, a goal is all that anyone can mean.
  expect(press([180, 702])).toBe('taken')
  expect(press([295, 300])).toBe('taken')
  clock.pass(settling - gap)
  expect(press([295, 702])).toBe('taken')
  close()
})

it('keeps a goal safe from a tap that waited behind a freeze, and holds no key back for longer than half a second once it’s drawn', async () => {
  const { clock, opens, press, close } = guarded()
  page.covered = [[243, 680, 348, 724]]
  await opens([64, 702])
  clock.freeze(900)
  clock.next()
  expect(press([64, 702])).toBe('stopped')
  expect(press([295, 702])).toBe('stopped')
  expect(press()).toBe('stopped')
  expect(press([180, 400])).toBe('taken')
  clock.pass(settling - 75)
  // Another freeze can hold a tap up again, but no key.
  clock.freeze(150)
  expect(press([64, 702])).toBe('stopped')
  expect(press()).toBe('taken')
  clock.next()
  clock.pass(350)
  expect(press([64, 702])).toBe('taken')
  close()
})

it('blinks when Train is pressed too early, and nothing else does', async () => {
  const { clock, opens, guard, event, close } = guarded(), blinks = vi.fn()
  await opens([180, 700])
  const press = (type: string, name: string) => guard.onClickCapture(Object.assign(event([180, 700]), {
    type, target: { closest: (selector: string) => selector === '.' + name ? { animate: () => blinks(name) } : null },
  }) as never)
  clock.pass(120)
  for (const [type, name] of [['mousedown', 'train'], ['click', 'goal'], ['click', 'train']] as const) press(type, name)
  expect(blinks.mock.calls).toEqual([['train']])
  clock.pass(settling)
  press('click', 'train')
  expect(blinks).toHaveBeenCalledOnce()
  expect(readFileSync('src/components/StartLevel.vue', 'utf8')).toContain('class="train"')
  close()
})

it('measures the way between two taps on the glass, also on a page that is zoomed in', async () => {
  const { clock, opens, press, close } = guarded()
  const view = (scale: number, offsetLeft = 0, offsetTop = 0) => vi.stubGlobal('visualViewport', { scale, offsetLeft, offsetTop })
  view(3, 100, 200)
  page.covered = [[200, 300, 240, 320]]
  await opens([130, 230])
  clock.pass(120)
  // 40 px of the page are 120 px for the finger. 20 px are 60.
  expect(press([170, 230])).toBe('taken')
  expect(press([150, 230])).toBe('stopped')
  // The place of a covered button is one on the page. On the glass, these numbers belong to another spot.
  expect(press([220, 310])).toBe('stopped')
  expect(press([175, 303])).toBe('taken')
  // The player moved the zoomed page. The same place on the glass is another one on the page.
  view(3, 180, 200)
  expect(press([210, 230])).toBe('stopped')
  close()
})

it('counts the half second for a sheet that is open as soon as its page appears', async () => {
  // Your bot in the menu of another page. Training opens for the first time, with the sheet under the finger.
  browser.dispatchEvent(Object.assign(new Event('click'), { detail: 1, clientX: 180, clientY: 140 }))
  const { clock, press, close } = guarded(true)
  await nextTick()
  clock.pass(120)
  expect(press([180, 140])).toBe('stopped')
  expect(press([180, 400])).toBe('taken')
  expect(press()).toBe('stopped')
  clock.pass(settling)
  expect(press([180, 140])).toBe('taken')
  close()
})

it('keeps the place of the tap that closed the sheet above it', async () => {
  const { panel, clock, opens, press, close } = guarded()
  await opens([180, 700])
  clock.pass(2000)
  // The back arrow of the full plan. The game takes the step back, and the choice comes into view.
  expect(press([30, 60])).toBe('taken')
  vi.mocked(goingBack).mockReturnValueOnce(true)
  browser.dispatchEvent(new Event('popstate'))
  panel.value = 'open-menu'
  await nextTick()
  clock.pass(120)
  expect(press([30, 60])).toBe('stopped')
  expect(press([90, 200])).toBe('taken')
  close()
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
