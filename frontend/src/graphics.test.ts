import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { createSSRApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { renderToString } from 'vue/server-renderer'
import App from './App.vue'

// Expose the settings slot in the server render without opening a browser portal.
vi.mock('reka-ui', async () => {
  const { defineComponent, h } = await import('vue')
  const slot = defineComponent((_, { slots }) => () => h('div', slots.default?.()))
  return { PopoverRoot: slot, PopoverTrigger: slot, PopoverPortal: slot, PopoverContent: slot, PopoverClose: slot }
})

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['en', 'Use 2D graphics', 'Try this if playback stutters.', 'No active scene.', 'Show health bar'],
  ['fr', 'Utiliser le rendu 2D', 'À essayer si la lecture est saccadée.', 'Aucune scène active.', 'Afficher la barre de vie'],
])('offers 2D before training without turning it on for reduced motion in %s', async (language, label, hint, status, health) => {
  vi.stubGlobal('document', { documentElement: { toggleAttribute() {} } })
  vi.stubGlobal('navigator', { language })
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: true }))
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['training', 'bot', 'record', 'workshop', 'profile'].map(name => ({
      path: name === 'training' ? '/' : '/' + name, name, component: { render: () => null },
    })),
  })
  await router.push('/workshop')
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
