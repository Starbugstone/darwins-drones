import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { createSSRApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { renderToString } from 'vue/server-renderer'
import App from '../../src/App.vue'
import { read, sources } from './sources.mjs'

afterEach(() => vi.unstubAllGlobals())

async function open(language) {
  const document = { documentElement: { toggleAttribute() {} } }
  vi.stubGlobal('document', document)
  vi.stubGlobal('navigator', { language })
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }))
  const page = { render: () => null }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['training', 'bot', 'record', 'workshop', 'profile'].map(name => ({ path: '/' + name, name, component: page })),
  })
  await router.push('/training')
  const html = await renderToString(createSSRApp(App).use(createPinia()).use(router))
  return {
    page: document.documentElement.lang,
    // Phones get the same choice in the settings popover, which a server render leaves out.
    chosen: [...html.matchAll(/<button\b[^>]*>/g)].map(([tag]) => tag)
      .filter(tag => tag.includes(' lang=') && tag.includes('aria-pressed="true"')).map(tag => tag.match(/ lang="(\w+)"/)?.[1]),
    navigation: html.match(/<nav\b[^>]*aria-label="([^"]+)"/)?.[1],
  }
}

it.each([
  ['fr', 'fr'], ['fr-FR', 'fr'], ['fr-CA', 'fr'], ['FR', 'fr'],
  ['en', 'en'], ['en-GB', 'en'], ['de', 'en'], ['frr', 'en'], ['frr-DE', 'en'], ['frp', 'en'],
])('opens the game for a browser set to %s in %s', async (tag, language) => {
  expect(await open(tag)).toEqual({
    page: language, chosen: [language], navigation: language === 'fr' ? 'Navigation principale' : 'Main navigation',
  })
})

// These standalone pages load no modules. Their own suites run each script with the same kinds of tag.
const standalone = [
  'presentation-preview/shell.js', 'profile-preview/index.html', 'replay-preview/index.html', 'workshop-preview/index.html',
]

it('leaves the browser language to App.vue', () => {
  const readers = sources.filter(path => /\.(?:html|js|ts|vue)$/.test(path) && !/\.test\./.test(path) &&
    /\bnavigator\??\.languages?\b/.test(read(path)))
  expect(readers).toContain('frontend/src/App.vue')
  expect(readers.filter(path => path !== 'frontend/src/App.vue' && !standalone.includes(path)),
    'Take the lang prop from App.vue. A page outside the app needs its own test with fr-CA and frr before it joins this list.').toEqual([])
})
