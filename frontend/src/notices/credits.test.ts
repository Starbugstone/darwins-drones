import { createPinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { nextTick, ssrContextKey } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import App from '../App.vue'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import Notices from './Notices.vue'

// Keep the settings on the page without opening a browser portal.
vi.mock('reka-ui', async () => {
  const { defineComponent, h } = await import('vue')
  const slot = defineComponent((_, { slots }) => () => h('div', slots.default?.()))
  return { PopoverRoot: slot, PopoverTrigger: slot, PopoverPortal: slot, PopoverContent: slot, PopoverClose: slot }
})
vi.mock('../shell/ReleaseBot.vue', () => ({ default: { render: () => null } }))
useBrowserTemplate(App, new URL('../App.vue', import.meta.url))
useBrowserTemplate(Notices, new URL('./Notices.vue', import.meta.url))

let unmount: (() => void) | undefined
beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('document', { documentElement: { toggleAttribute() {} } })
  vi.stubGlobal('navigator', { language: 'en' })
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }))
})
afterEach(() => {
  unmount?.()
  vi.unstubAllGlobals()
})

async function open(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['training', 'bot', 'record', 'workshop', 'profile'].map(name => ({ path: '/' + name, name, component: { render: () => null } })),
  })
  const root = new Item()
  const app = renderer.createApp(App).use(createPinia()).use(router)
  app.provide(ssrContextKey, {})
  void router.push(path)
  app.mount(root)
  unmount = () => app.unmount()
  const settle = async () => {
    await router.isReady()
    // The page changes, the footer appears, then the credits open.
    for (let i = 0; i < 5; i++) await nextTick()
  }
  await settle()
  const footer = () => root.find(item => item.props['data-testid'] === 'notices')
  return {
    router, footer, main: root.querySelector('main')!,
    credits: () => footer()!.querySelector('details') as Item & { open?: boolean },
    title: () => footer()!.querySelector('summary')!,
    async press() {
      root.find(item => item.props.href === '/profile#credits')!.props.onClick({})
      await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/profile#credits'))
      await settle()
    },
    async go(to: string) {
      await router.push(to)
      await settle()
    },
  }
}

it('takes the player from Display settings to the open credits, every time', async () => {
  const { footer, credits, title, main, press, router } = await open('/training')
  expect(footer()).toBeUndefined()
  await press()
  expect(credits().open).toBe(true)
  expect(title().focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true })
  expect(footer()!.scrollIntoView).toHaveBeenCalledOnce()
  // The new page normally takes the focus, which would leave a keyboard player above the credits.
  expect(main.focus).not.toHaveBeenCalled()

  credits().open = false
  await press()
  expect(credits().open).toBe(true)
  expect(title().focus).toHaveBeenCalledTimes(2)
  expect(router.currentRoute.value.name).toBe('profile')
})

it('leaves the credits closed when a page is opened any other way', async () => {
  const { credits, main, go } = await open('/training')
  await go('/profile')
  expect(credits().open).toBeUndefined()
  expect(main.focus).toHaveBeenCalledOnce()
  await go('/bot')
  expect(credits().open).toBeUndefined()
})

it('opens the credits after a reload on their address', async () => {
  const { credits } = await open('/profile#credits')
  expect(credits().open).toBe(true)
})
