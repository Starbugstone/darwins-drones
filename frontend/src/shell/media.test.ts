import { afterEach, expect, it, vi } from 'vitest'
import { effectScope, nextTick, shallowRef } from 'vue'
import { useCramped, useMoreInside } from './media'

afterEach(() => vi.unstubAllGlobals())

/** A browser that says when something has another size. */
function watchSizes() {
  const seen = new Map<() => void, Set<unknown>>()
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly call: () => void) { seen.set(call, new Set()) }
    observe(part: unknown) { seen.get(this.call)!.add(part); this.call() }
    disconnect() { seen.delete(this.call) }
  })
  return { change: (part: unknown) => { for (const [call, parts] of seen) if (parts.has(part)) call() }, watched: () => seen.size }
}

it('knows when a box has more below than it shows', async () => {
  const sizes = watchSizes(), scope = effectScope(), part = {}, box = shallowRef<HTMLElement>()
  const element = Object.assign(new EventTarget(), { children: [part], scrollHeight: 300, clientHeight: 300, scrollTop: 0 })
  const more = scope.run(() => useMoreInside(box))!
  expect(more.value).toBe(false)
  box.value = element as unknown as HTMLElement
  await nextTick()
  expect(more.value).toBe(false)
  // A warning arrives, or the text gets larger.
  element.scrollHeight = 332
  sizes.change(part)
  expect(more.value).toBe(true)
  element.scrollTop = 32
  element.dispatchEvent(new Event('scroll'))
  expect(more.value).toBe(false)
  scope.stop()
  expect(sizes.watched()).toBe(0)
})

it.each([
  // The tallest that a sheet may be, or the height that a screen held sideways gives it. What stands above and below. Then the choices.
  ['a phone', '620px', 0, 50 + 164, 434, false],
  ['a phone held sideways', 'none', 264, 40 + 80, 420, false],
  ['a tiny phone with large text and a failed save', '490px', 0, 50 + 377, 716, true],
  ['the same phone held sideways', 'none', 264, 50 + 219, 472, true],
  ['choices that fit in the little room there is', '490px', 0, 50 + 377, 60, false],
] as const)('lets a sheet scroll as a whole only when its choices get no room: %s', async (_, maxHeight, clientHeight, others, choices, whole) => {
  const sizes = watchSizes(), scope = effectScope(), box = shallowRef<HTMLElement>(), foot = { offsetHeight: others }, page = new EventTarget()
  vi.stubGlobal('document', { documentElement: 'page' })
  vi.stubGlobal('getComputedStyle', (part: unknown) => part === 'page' ? { fontSize: '16px' } : { maxHeight })
  for (const name of ['addEventListener', 'removeEventListener'] as const) vi.stubGlobal(name, page[name].bind(page))
  const sheet = { clientHeight, children: [foot] as unknown[] }, element = { children: [], scrollHeight: choices, offsetHeight: 1, parentElement: sheet }
  sheet.children.push(element)
  const cramped = scope.run(() => useCramped(box))!
  box.value = element as unknown as HTMLElement
  await nextTick()
  expect(cramped.value).toBe(whole)
  // The warnings go away, or the phone is turned.
  foot.offsetHeight = 0
  sizes.change(foot)
  expect(cramped.value).toBe(false)
  foot.offsetHeight = others
  page.dispatchEvent(new Event('resize'))
  expect(cramped.value).toBe(whole)
  scope.stop()
  expect(sizes.watched()).toBe(0)
})
