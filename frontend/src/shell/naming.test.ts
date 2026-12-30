import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick, ssrContextKey, type SetupContext } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import App from '../App.vue'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import { naming } from './freshStart'

const dialog = vi.hoisted(() => ({ erased: () => {} }))
vi.mock('./ReleaseBot.vue', () => ({ default: {
  emits: ['released'],
  setup(_: unknown, { emit }: SetupContext<['released']>) {
    dialog.erased = () => emit('released')
    return () => null
  },
} }))
vi.mock('reka-ui', async () => {
  const { defineComponent, h } = await import('vue')
  const slot = defineComponent((_, { slots }) => () => h('div', slots.default?.()))
  return { PopoverRoot: slot, PopoverTrigger: slot, PopoverPortal: slot, PopoverContent: slot, PopoverClose: slot }
})
useBrowserTemplate(App, new URL('../App.vue', import.meta.url))
afterEach(() => vi.unstubAllGlobals())

it('goes from an erased bot on its Brain page to Training’s Bot panel, which takes the focus', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('document', { documentElement: { toggleAttribute() {} } })
  vi.stubGlobal('navigator', { language: 'en' })
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }))
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['training', 'bot', 'record', 'workshop', 'profile'].map(name => ({ path: '/' + name, name, component: { render: () => null } })),
  })
  await router.push('/bot')
  const root = new Item()
  const app = renderer.createApp(App).use(createPinia()).use(router)
  app.provide(ssrContextKey, {})
  app.mount(root)
  dialog.erased()
  await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/training?panel=bot'))
  for (let i = 0; i < 5; i++) await nextTick()
  // Training clears this once the player is on the name. Until then the page itself leaves the focus alone.
  expect(naming.value).toBe(true)
  expect(root.querySelector('main')!.focus).not.toHaveBeenCalled()
  naming.value = false
  await router.push('/bot')
  for (let i = 0; i < 5; i++) await nextTick()
  expect(root.querySelector('main')!.focus).toHaveBeenCalledOnce()
  app.unmount()
})
