import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { h, nextTick, ref, ssrContextKey } from 'vue'
import { useSession } from '../session'
import { defaultConfig } from '../types'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import FirstTraining from './FirstTraining.vue'

useBrowserTemplate(FirstTraining, new URL('./FirstTraining.vue', import.meta.url))

beforeEach(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
  vi.stubGlobal('window', { localStorage: { getItem: vi.fn(), setItem: vi.fn() } })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

function mountGuide() {
  const session = useSession(), visible = ref(true), root = new Item()
  session.memory = { status: 'local', id: '', bots: [],
    guest: { status: 'empty', choices: [], archived: 0, memoryOnly: false } }
  const app = renderer.createApp({ render: () => h(FirstTraining, {
    lang: 'en', visible: visible.value, compared: false, generation: 0, changed: false,
  }) })
  app.provide(ssrContextKey, {})
  app.mount(root)
  const step = () => root.querySelector('.first-training')?.props['data-step']
  return { session, root, visible, step, close: () => app.unmount() }
}

it('keeps the first hints readable through admission, a pause and a fast finish', async () => {
  const { session, visible, step, close } = mountGuide()
  expect(step()).toBe(1)
  const empty = session.memory
  session.memory = { ...empty, guest: { ...empty.guest!, status: 'checking' } }
  await nextTick()
  session.memory = empty
  session.seed = 123
  session.plan = { ...defaultConfig(), generations: 3 }
  session.phase = 'running'
  await nextTick()
  expect(step()).toBe(2)
  session.snapshot = { generation: 1, evaluated: 16, population: 16, done: false }
  session.phase = 'paused'
  await nextTick()
  await vi.advanceTimersByTimeAsync(10000)
  expect(step()).toBe(2)
  visible.value = false
  session.phase = 'done'
  await nextTick()
  await vi.advanceTimersByTimeAsync(10000)
  expect(step()).toBe(2)
  visible.value = true
  await nextTick()
  for (const n of [3, 4, 5]) {
    await vi.advanceTimersByTimeAsync(3200)
    expect(step()).toBe(n)
  }
  session.seed = 124
  await nextTick()
  expect(step()).toBeUndefined()
  close()
})

it('skips without stopping training, even when storage is denied', async () => {
  const { session, root, step, close } = mountGuide()
  session.seed = 123
  session.phase = 'running'
  await nextTick()
  vi.mocked(window.localStorage.setItem).mockImplementation(() => { throw Error('denied') })
  root.querySelector('.skip-guide')!.props.onClick()
  await nextTick()
  expect(step()).toBeUndefined()
  expect(session.phase).toBe('running')
  close()
})

it('does not offer a first run for an archived bot or an unresolved save', async () => {
  const { session, step, close } = mountGuide()
  const empty = session.memory
  for (const guard of [{ archived: 1 }, { unverified: true }, { tabOnly: 'chosen' as const }]) {
    session.memory = { ...empty, guest: { ...empty.guest!, ...guard } }
    await nextTick()
    expect(step()).toBeUndefined()
  }
  close()
})

it('asks for another generation when there is only one champion', async () => {
  const { session, root, step, close } = mountGuide()
  session.seed = 123
  session.plan = { ...defaultConfig(), generations: 1 }
  session.phase = 'running'
  await nextTick()
  session.phase = 'done'
  const bot = { id: 'a', name: 'Pip', seed: 123, total: 1, revision: 1, updated: 500, done: true, config: session.plan, generation: 1, history: [], size: 1 }
  session.memory = { ...session.memory, id: bot.id, selected: bot, bots: [bot], guest: { ...session.memory.guest!, status: 'occupied' } }
  await nextTick()
  await vi.advanceTimersByTimeAsync(3200)
  expect(step()).toBe(5)
  expect(root.querySelector('p')?.content).toContain('Train another generation')
  expect(root.querySelector('.test')?.querySelector('button')).toBeUndefined()
  close()
})
