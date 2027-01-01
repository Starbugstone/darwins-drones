import { readFileSync } from 'node:fs'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import { createSSRApp, h, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { useSession } from '../session'
import Bot from './Bot.vue'

const route = vi.hoisted(() => ({ name: 'workshop', query: {} }))
vi.mock('../runtime', () => ({ startTraining: vi.fn() }))
vi.mock('../bot-store', () => ({ listBots: vi.fn(), loadBot: vi.fn(), saveBot: vi.fn() }))
vi.mock('vue-router', async original => ({ ...await original<typeof import('vue-router')>(), useRoute: () => route }))
vi.mock('../guest', async original => ({
  ...await original<typeof import('../guest')>(), profile: { read: () => ({ look: null, alias: '', persistent: true }) },
}))

const RouterLink = { props: ['to'], render() { return h('a', this.$slots.default?.()) } } as Component
async function page(name: string) {
  route.name = name
  setActivePinia(createPinia())
  useSession().memory = { id: '', bots: [], status: 'local', unsaved: [],
    guest: { status: 'empty', choices: [], archived: 0, memoryOnly: false } }
  const app = createSSRApp({ render: () => h(Bot, { lang: 'en', large: false, reduced: false }) })
  return renderToString(app.component('RouterLink', RouterLink))
}
const bars = (html: string) => html.match(/<a[^>]*data-testid="back-to-training"[^>]*>/g)

it('gives each page one way back to training, and lets only the Workshop place it', async () => {
  for (const name of ['bot', 'record']) {
    const html = await page(name)
    expect(bars(html), name).toHaveLength(1)
    expect(bars(html)![0], name).not.toContain('corner')
    expect(html, name).not.toContain('dw-studio')
  }
  const html = await page('workshop')
  expect(bars(html)).toHaveLength(1)
  expect(bars(html)![0]).toMatch(/class="[^"]*\bcorner\b/)
  // The keyboard reaches it before the editor, as the eye does.
  expect(html.split('class="dw-studio"')[1]).toMatch(/^[^>]*>(<!--.*?-->)*<a[^>]*data-testid="back-to-training"/s)
})

it('moves the bar exactly when the editor puts its form beside Pip and holds her on screen', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
  const editor = read('../../../workshop-preview/workshop.css'), host = read('../workshop/workshop.css')
  const found = (css: string, rule: RegExp) => [...new Set([...css.matchAll(rule)].map(match => match[1]))]

  const beside = found(editor, /@container dw-view \(width < ([\d.]+em)\) \{\s*& \.dw-board \{/g)
  expect(beside).toHaveLength(1)
  expect(found(host, /@container dw-studio \(width >= ([\d.]+em)\)/g)).toEqual(beside)

  // Both scroll away in a short window. The caption still anchors the button that restores the big picture.
  const held = found(editor, /@media \(height < ([\d.]+em)\) \{\s*& \.dw-plate \{ position: relative; \}\s*& \.dw-display \{ position: static; \}/g)
  expect(held).toHaveLength(1)
  expect(found(host, /@media \(height >= ([\d.]+em)\)/g)).toEqual(held)

  // The bar takes no room of its own above the editor, and the display starts below it.
  const tall = found(read('../shell/TrainingBar.vue'), /min-height: ([\d.]+)rem/g)
  expect(found(host, /margin: 0 0 -([\d.]+)rem/g)).toEqual(tall)
  expect(Number(found(host, /--dd-workshop-top: ([\d.]+)rem/g)[0])).toBeGreaterThan(Number(tall[0]))

  // At the end of the page the display may use only room that is empty there.
  expect(found(host, /; margin-bottom: -([\d.]+rem)/g)).toEqual(found(read('../style.css'), /#content\.shell \{ padding-block: [\d.]+rem ([\d.]+rem)/g))
  const [used] = found(host, /\.dw-display \{ margin-bottom: -([\d.]+)em/g), [empty] = found(host, /\.dw-board \{ padding-bottom: ([\d.]+)em/g)
  expect(Number(used)).toBeLessThan(Number(empty))
  // The flat picture gets the same room as the turntable, or its title would go behind the bar.
  expect(host.match(/& \.dd-workshop \.dw-scene \{\s*width: /g)).toHaveLength(1)
  expect(host).not.toMatch(/&\.dw-live \.dw-scene \{\s*width: min\(100%/)
})
