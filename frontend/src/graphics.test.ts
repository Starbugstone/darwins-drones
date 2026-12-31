import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { createSSRApp, nextTick, ssrContextKey, type SetupContext } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { renderToString } from 'vue/server-renderer'
import App from './App.vue'
import DisplaySettings from './shell/DisplaySettings.vue'
import type { StageRenderer } from './stage/stage'
import { useBrowserTemplate } from './workshop/browserTemplate'
import { Item, renderer } from './workshop/testPage'

// Expose the settings slot in the server render without opening a browser portal.
vi.mock('reka-ui', async () => {
  const { defineComponent, h } = await import('vue')
  const slot = defineComponent((_, { slots }) => () => h('div', slots.default?.()))
  return { PopoverRoot: slot, PopoverTrigger: slot, PopoverPortal: slot, PopoverContent: slot, PopoverClose: slot }
})

vi.mock('./shell/ReleaseBot.vue', () => ({ default: { render: () => null } }))
useBrowserTemplate(App, new URL('./App.vue', import.meta.url))
useBrowserTemplate(DisplaySettings, new URL('./shell/DisplaySettings.vue', import.meta.url))

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['en', 'Use 2D graphics', 'Try this if playback stutters.', 'No active scene.', 'Show health bar'],
  ['fr', 'Utiliser le rendu 2D', 'À essayer si la lecture est saccadée.', 'Aucune scène active.', 'Afficher la barre de vie'],
].flatMap(words => [[...words, false], [...words, true]] as [string, string, string, string, string, boolean][]))(
  'offers 2D before training without turning it on for reduced motion in %s (small screen: %6$s)', async (language, label, hint, status, health, small) => {
  vi.stubGlobal('document', { documentElement: { toggleAttribute() {} } })
  vi.stubGlobal('navigator', { language })
  vi.stubGlobal('matchMedia', (query: string) => Object.assign(new EventTarget(), { matches: small || query.includes('reduced-motion') }))
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['training', 'bot', 'record', 'workshop', 'profile'].map(name => ({
      path: name === 'training' ? '/' : '/' + name, name, component: { render: () => null },
    })),
  })
  // A small screen has the same settings in its menu.
  await router.push(small ? '/workshop?panel=menu' : '/workshop')
  const html = await renderToString(createSSRApp(App).use(createPinia()).use(router))
  const control = html.match(/<label>\s*<input[^>]*data-testid="use-2d"[^>]*>[^<]*<\/label>/)?.[0]
  expect(control).toContain(label)
  expect(control).toContain('type="checkbox"')
  expect(control).not.toContain('checked')
  expect(control).toContain('aria-describedby="graphics-hint graphics-status"')
  expect(html).toContain(`id="graphics-hint">${hint}</p>`)
  const bar = html.match(/<label>\s*<input[^>]*data-testid="show-health"[^>]*>[^<]*<\/label>/)?.[0]
  expect(bar).toContain(health)
  expect(bar).toContain(' checked')
  expect(html).toContain(`role="status" data-testid="graphics-status" data-renderer="off">${status}</p>`)
})

it.each([
  ['en', 'WebGL 2 active.', '2D graphics active.', 'WebGL unavailable. Using 2D graphics.', 'No active scene.'],
  ['fr', 'WebGL 2 actif.', 'Rendu 2D actif.', 'WebGL indisponible. Rendu 2D actif.', 'Aucune scène active.'],
])('says what draws the page on screen, whatever another page reports, in %s', async (language, webgl, flat, fallback, off) => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('document', { documentElement: { toggleAttribute() {} } })
  vi.stubGlobal('navigator', { language })
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }))
  const report: Record<string, (mode?: StageRenderer | 'starting') => void> = {}
  const page = (name: string) => ({
    emits: ['renderer'],
    setup(_: unknown, { emit }: SetupContext<['renderer']>) {
      report[name] = mode => emit('renderer', mode)
      return () => null
    },
  })
  const hub = page('hub')
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [['training', '/', page('training')], ['bot', '/bot', hub], ['record', '/record', hub], ['workshop', '/workshop', hub], ['profile', '/profile', page('profile')]]
      .map(([name, path, component]) => ({ name, path, component }) as never),
  })
  await router.push('/')
  const root = new Item()
  const app = renderer.createApp(App).use(createPinia()).use(router)
  app.provide(ssrContextKey, {})
  app.mount(root)
  const by = (id: string) => root.find(item => item.props['data-testid'] === id)!
  const status = async () => {
    await nextTick()
    return [by('graphics-status').props['data-renderer'], by('graphics-status').content]
  }
  expect(await status()).toEqual(['off', off])
  report.training('webgl2')
  expect(await status()).toEqual(['webgl2', webgl])

  await router.push('/workshop')
  report.hub('starting')
  expect(await status()).toEqual(['starting', flat])
  report.hub('2d')
  expect(await status()).toEqual(['2d', fallback])
  report.hub('webgl2')
  // The cave closes after the page has changed.
  report.training(undefined)
  expect(await status()).toEqual(['webgl2', webgl])
  report.hub('2d')
  Object.assign(by('use-2d'), { checked: true }).dispatchEvent(new Event('change'))
  expect(await status()).toEqual(['2d', flat])

  await router.push('/profile')
  expect(await status()).toEqual(['off', off])
  await router.push('/')
  expect(await status()).toEqual(['off', off])
  app.unmount()
})
