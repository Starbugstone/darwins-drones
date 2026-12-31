import { createPinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createSSRApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { renderToString } from 'vue/server-renderer'
import App from './App.vue'
import { storage } from './bot-store/storage.fixture'
import { startTraining } from './runtime'
import { useSession } from './session'
import { defaultConfig, type Snapshot } from './types'

vi.mock('./runtime', () => ({ startTraining: vi.fn() }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(startTraining).mockReturnValue({ setVisible: vi.fn(), setPace: vi.fn(), pause: vi.fn(), resume: vi.fn(), stop: vi.fn() })
})
afterEach(() => vi.unstubAllGlobals())

/** Opens the app on one page, without visiting any other, and tries to close the tab from there. */
async function open(path: string, pinia = createPinia(), language = 'en', small = false) {
  const window = new EventTarget()
  vi.stubGlobal('window', window)
  vi.stubGlobal('document', { documentElement: { toggleAttribute() {} } })
  vi.stubGlobal('navigator', { language })
  vi.stubGlobal('matchMedia', (query: string) => Object.assign(new EventTarget(), { matches: small && !query.includes('reduced-motion') }))
  let warned: boolean | undefined
  const page = {
    render() {
      warned = !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
      return null
    },
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['training', 'bot', 'record', 'workshop', 'profile'].map(name => ({ path: '/' + name, name, component: page })),
  })
  await router.push(path)
  const html = await renderToString(createSSRApp(App).use(pinia).use(router))
  return { html, warned }
}

const step: Snapshot = {
  generation: 1, population: 16, evaluated: 16, done: false,
  summary: { best: 1, median: 0, completion: 0, progress: .5, meanHp: 1, terms: {} },
}

it.each(['/workshop', '/profile', '/bot', '/training'])('warns before closing %s only while a save is waiting or has failed', async path => {
  const { db, open: openStorage } = storage()
  const pinia = createPinia()
  const session = useSession(pinia)
  await session.chooseBot()
  expect((await open(path, pinia)).warned).toBe(false)
  // The app checks the empty place again when it opens.
  await vi.waitFor(() => expect(session.guestSlot?.status).toBe('empty'))

  async function train() {
    await session.start(defaultConfig())
    const [, , receive, , memory] = vi.mocked(startTraining).mock.calls.at(-1)!
    memory!.onCheckpoint(Uint8Array.of(1), step)
    receive(step)
    session.cancel()
  }
  await train()
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  expect((await open(path, pinia)).warned).toBe(false)

  db.error = new DOMException('Full', 'QuotaExceededError')
  session.renameBot('Nova')
  await vi.waitFor(() => expect(session.memory.issue).toBe('quota'))
  expect((await open(path, pinia)).warned).toBe(true)

  db.error = undefined
  await session.retrySave()
  expect(session.memory.status).toBe('saved')
  expect((await open(path, pinia)).warned).toBe(false)

  // A write that never answers.
  openStorage.mockImplementation(() => ({}) as never)
  session.renameBot('Vega')
  expect(session.memory.saving).toBe(true)
  expect((await open(path, pinia)).warned).toBe(true)
})

it.each([['en', 'Training'], ['fr', 'Entraînement']])('names the link behind the logo, whose words a phone hides, for a browser in %s', async (language, training) => {
  storage()
  for (const small of [false, true]) {
    const { html } = await open('/workshop', createPinia(), language, small)
    const brand = html.match(/<a\b[^>]*\bclass="[^"]*\bbrand\b[^"]*"[^>]*>/)?.[0]
    // A phone has no other link to Training, so this one says where it goes.
    expect(brand).toContain(`aria-label="Darwin’s Drones${small ? ' · ' + training : ''}"`)
    expect(brand).toContain('href="/training')
    // Pip's name leads to her Workshop on both.
    expect(html.match(/<a\b[^>]*\bbot-link\b[^>]*>/)?.[0]).toContain('href="/workshop"')
  }
})

it('keeps everything a phone moved into its menu one tap away', async () => {
  storage()
  const closed = (await open('/training', createPinia(), 'en', true)).html
  const button = closed.match(/<button\b[^>]*id="open-menu"[^>]*>/)?.[0]
  expect(button).toContain('aria-haspopup="dialog"')
  expect(closed.includes('role="dialog"')).toBe(false)
  // The sheet has an address of its own, so a reload keeps it open and Back closes it.
  const { html } = await open('/training?panel=menu', createPinia(), 'en', true)
  for (const part of ['role="dialog"', 'data-testid="menu-bot"', 'href="/profile"', 'Français', 'Larger text', 'data-testid="use-2d"', 'data-testid="show-health"', 'Credits']) {
    expect(html.includes(part), part).toBe(true)
  }
  expect(html.match(/type="range"/g)).toHaveLength(5)
  // A large screen shows the same things in its top bar instead.
  expect((await open('/training?panel=menu', createPinia(), 'en')).html.includes('role="dialog"')).toBe(false)
})
