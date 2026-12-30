import { afterEach, expect, it, vi } from 'vitest'
import { h, nextTick, reactive, ssrContextKey } from 'vue'
import Editor from './Editor.vue'
import type { Look } from './guest'
import { useBrowserTemplate } from './workshop/browserTemplate'
import { Item, renderer } from './workshop/testPage'

const { profile } = vi.hoisted(() => ({ profile: { read: () => ({ look: null, alias: '', persistent: false }), saveLook: () => {} } }))
vi.mock('./guest', () => ({ profile }))
useBrowserTemplate(Editor, new URL('./Editor.vue', import.meta.url))

afterEach(() => vi.unstubAllGlobals())

it('shows the profile editor with the shared store, whatever page it is on, and follows the settings', async () => {
  const mounted = { refresh: vi.fn(), destroy: vi.fn() }
  const mount = vi.fn((_root: unknown, _context: { lang: string; store: unknown; shownLook(look: Look): Look }) => mounted)
  // There is no Workshop editor and no router here. The page needs neither.
  vi.stubGlobal('DDProfile', { KEY: 'profile', mount })
  const page = new EventTarget()
  vi.stubGlobal('window', page)
  const props = reactive({ lang: 'en' as 'en' | 'fr', large: false, reduced: false })
  const app = renderer.createApp({ render: () => h(Editor, props) })
  app.provide(ssrContextKey, {})
  app.mount(new Item())
  const [[, context]] = mount.mock.calls
  expect(context).toMatchObject({ lang: 'en', large: false, reduced: false })
  expect(context.store).toBe(profile)
  // A guest sees a locked reward taken off, not worn.
  expect(context.shownLook({ name: 'Nova', palette: 'mint', expression: 'smile', accessory: 'scarf' }).accessory).toBe('none')
  props.lang = 'fr'
  await nextTick()
  await nextTick()
  expect(context.lang).toBe('fr')
  expect(mounted.refresh).toHaveBeenCalled()
  // Another tab wrote to the browser's storage.
  mounted.refresh.mockClear()
  const wrote = (key: string | null) => page.dispatchEvent(Object.assign(new Event('storage'), { key }))
  wrote('sound')
  expect(mounted.refresh).not.toHaveBeenCalled()
  wrote('profile')
  expect(mounted.refresh).toHaveBeenCalledOnce()
  // Clearing the storage names no key.
  wrote(null)
  expect(mounted.refresh).toHaveBeenCalledTimes(2)
  app.unmount()
  expect(mounted.destroy).toHaveBeenCalledOnce()
  wrote('profile')
  expect(mounted.refresh).toHaveBeenCalledTimes(2)
})
