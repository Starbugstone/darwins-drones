import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope, nextTick, shallowRef } from 'vue'
import { useBottomBar } from './bottomBar'

// A phone 568 px high. The page scrolls behind a bar at its lower edge.
const setProperty = vi.fn(), scrollIntoView = vi.fn()
let bar: { offsetHeight: number }, place: number, scroll: number, margin: string, visible: boolean
let page: EventTarget & { activeElement: object }, root: { style: object; clientHeight: number }, sizes: (() => void) | undefined, scope: ReturnType<typeof effectScope>

function scrollTo(y: number) {
  scroll = y
  vi.stubGlobal('scrollY', y)
  dispatchEvent(new Event('scroll'))
}

beforeEach(async () => {
  bar = { offsetHeight: 249 }
  place = 413; scroll = 0; margin = '257px'; visible = true
  const screen = new EventTarget()
  root = { style: { setProperty }, clientHeight: 568 }
  const control = {
    matches: (selector: string) => selector === ':focus-visible' && visible,
    getBoundingClientRect: () => ({ top: place - scroll - 53, bottom: place - scroll }),
    scrollIntoView: scrollIntoView.mockImplementation(() => scrollTo(place + parseFloat(margin) - root.clientHeight)),
  }
  page = Object.assign(new EventTarget(), { documentElement: root, body: {}, activeElement: control })
  for (const name of ['addEventListener', 'removeEventListener', 'dispatchEvent'] as const) vi.stubGlobal(name, screen[name].bind(screen))
  vi.stubGlobal('document', page)
  vi.stubGlobal('scrollY', 0)
  vi.stubGlobal('getComputedStyle', () => ({ scrollMarginBottom: margin }))
  vi.stubGlobal('ResizeObserver', class {
    constructor(call: () => void) { sizes = call }
    observe() { sizes!() }
    disconnect() { sizes = undefined }
  })
  scope = effectScope()
  const found = shallowRef<HTMLElement>()
  scope.run(() => useBottomBar(found))
  found.value = Object.assign(bar, { getBoundingClientRect: () => ({ top: root.clientHeight - bar.offsetHeight }) }) as unknown as HTMLElement
  await nextTick()
  // Tab reaches the control, and the browser brings it just above the bar.
  page.dispatchEvent(new Event('focusin'))
  scrollTo(place + 257 - 568)
  scrollIntoView.mockClear()
})
afterEach(() => {
  scope.stop()
  vi.unstubAllGlobals()
})

/** Leaves the control and reaches another one, or the same one again. */
function tab(to = page.activeElement) {
  page.activeElement = page
  page.dispatchEvent(new Event('focusout'))
  page.activeElement = to
  page.dispatchEvent(new Event('focusin'))
}

function grow(by: number) {
  bar.offsetHeight += by
  margin = parseFloat(margin) + by + 'px'
  sizes!()
}

it('tells the styles the real height of the bar, however tall larger text makes it', () => {
  expect(setProperty.mock.lastCall).toEqual(['--bar', '249px'])
  grow(101)
  expect(setProperty.mock.lastCall).toEqual(['--bar', '350px'])
  scope.stop()
  expect(sizes).toBeUndefined()
})

it.each([
  ['the bar grows', () => grow(40)],
  ['a line appears above it', () => { place += 30; sizes!() }],
  ['the window gets shorter', () => { root.clientHeight -= 60; dispatchEvent(new Event('resize')) }],
  // The browser scrolls when the focus arrives and reports it later. The page can change in between.
  ['the page changes before the browser reports its own scroll', () => { tab(); place += 30; scrollTo(scroll + 1) }],
  ['the bar has grown just before the focus arrives', () => { bar.offsetHeight += 40; tab(); scrollTo(scroll + 1) }],
])('brings the focused control back above the bar when %s', (_, change) => {
  change()
  expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' })
})

it('leaves a control where the player scrolled it, until it is back in view', () => {
  scrollTo(40)
  grow(40)
  expect(scrollIntoView).not.toHaveBeenCalled()
  scrollTo(200)
  place += 90
  sizes!()
  expect(scrollIntoView).toHaveBeenCalledOnce()
})

it('keeps the next control in view after the player had scrolled the last one away', () => {
  scrollTo(40)
  // Tab goes on to a control further down.
  place += 60
  tab({ ...page.activeElement })
  scrollTo(place + 257 - 568)
  grow(40)
  expect(scrollIntoView).toHaveBeenCalledOnce()
})

it('never moves the page against the wheel or a finger, or while it rolls on', () => {
  const now = vi.spyOn(performance, 'now').mockReturnValue(1000), touch = (type: string, touches: unknown[]) => dispatchEvent(Object.assign(new Event(type), { touches }))
  const change = (at: number) => {
    now.mockReturnValue(at)
    grow(40)
    expect(scrollIntoView).not.toHaveBeenCalled()
    // Back in view for the next one.
    scrollTo(scroll + 40)
  }
  dispatchEvent(new Event('wheel'))
  change(1100)
  touch('touchstart', [{}])
  change(5000)
  touch('touchend', [])
  for (const at of [5150, 5300, 5450]) change(at)
  // The page has come to rest.
  now.mockReturnValue(5700)
  grow(40)
  expect(scrollIntoView).toHaveBeenCalledOnce()
  now.mockRestore()
})

it('stays still for a tap, which shows no focus, and where no bar covers the page', () => {
  visible = false
  grow(40)
  visible = true
  margin = '0px'
  bar.offsetHeight += 40
  sizes!()
  expect(scrollIntoView).not.toHaveBeenCalled()
})

it('stays where the player scrolled when they come back from another tab or window', () => {
  scrollTo(40)
  // The control stays the active one all the time.
  page.dispatchEvent(new Event('focusout'))
  page.dispatchEvent(new Event('focusin'))
  grow(40)
  expect(scrollIntoView).not.toHaveBeenCalled()
  // Really left and reached again, it counts as a new one.
  tab()
  grow(40)
  expect(scrollIntoView).toHaveBeenCalledOnce()
})

it('knows a control that it reaches again after the browser took the focus without a word', () => {
  const control = page.activeElement
  scrollTo(40)
  // Turned off while it has the focus, it loses it. Some browsers don't report that.
  page.activeElement = { matches: () => false }
  sizes!()
  page.activeElement = control
  page.dispatchEvent(new Event('focusin'))
  // The browser brings it into view, and the page changes before it says so.
  scroll = place + 257 - 568
  place += 30
  scrollTo(scroll + 1)
  expect(scrollIntoView).toHaveBeenCalledOnce()
})

it('never moves another page, where Training goes on without its bar', () => {
  setProperty.mockClear()
  // Taken out of the document, it has no size and stands nowhere.
  Object.assign(bar, { offsetHeight: 0, getBoundingClientRect: () => ({ top: 0 }) })
  tab()
  place += 300
  sizes!()
  scrollTo(scroll + 1)
  expect(scrollIntoView).not.toHaveBeenCalled()
  expect(setProperty).not.toHaveBeenCalled()
})
