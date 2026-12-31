import { afterEach, expect, it, vi } from 'vitest'
import { effectScope, nextTick, shallowRef } from 'vue'
import { useBarHeight, useMoreInside } from './media'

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

it('tells the styles the real height of the bar, however tall larger text makes it', async () => {
  const sizes = watchSizes(), setProperty = vi.fn(), scope = effectScope(), bar = { offsetHeight: 213 }
  vi.stubGlobal('document', { documentElement: { style: { setProperty } } })
  const found = shallowRef<HTMLElement>()
  scope.run(() => useBarHeight(found))
  found.value = bar as HTMLElement
  await nextTick()
  expect(setProperty.mock.lastCall).toEqual(['--bar', '213px'])
  bar.offsetHeight = 350
  sizes.change(bar)
  expect(setProperty.mock.lastCall).toEqual(['--bar', '350px'])
  scope.stop()
  expect(sizes.watched()).toBe(0)
})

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
