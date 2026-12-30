import { createPinia, setActivePinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import { h, nextTick, ref, ssrContextKey, type SetupContext } from 'vue'
import { useSession } from '../session'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import Bot from './Bot.vue'

// Display settings asks each page what draws it. Of the three bot pages, only Workshop has a scene.
const stage = vi.hoisted(() => ({ show: (_on?: boolean) => {}, route: { name: 'bot', query: {} } }))
const { nothing } = vi.hoisted(() => ({ nothing: () => ({ default: { render: () => null } }) }))
vi.mock('../runtime', () => ({ startTraining: vi.fn() }))
vi.mock('../bot-store', () => ({ listBots: vi.fn(), loadBot: vi.fn(), saveBot: vi.fn() }))
vi.mock('vue-router', async original => {
  const { reactive } = await import('vue')
  stage.route = reactive(stage.route)
  return { ...await original<typeof import('vue-router')>(), useRoute: () => stage.route }
})
vi.mock('../workshop/Workshop.vue', () => ({ default: {
  emits: ['live'],
  setup(_: unknown, { emit }: SetupContext<['live']>) {
    stage.show = on => emit('live', on)
    return () => null
  },
} }))
vi.mock('../inspector/NetworkInspector.vue', nothing)
vi.mock('../components/Activity.vue', nothing)
vi.mock('../shell/Portrait.vue', nothing)
vi.mock('../shell/TrainingBar.vue', nothing)
vi.mock('../shell/JumpBar.vue', nothing)
vi.mock('../shell/AccountInvite.vue', nothing)
vi.mock('../shell/BotChooser.vue', nothing)
useBrowserTemplate(Bot, new URL('./Bot.vue', import.meta.url))

it('reports 3D Pip on the Workshop page alone, and her flat portrait when 3D is not on show', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  setActivePinia(createPinia())
  const session = useSession()
  const guest = { status: 'empty', choices: [], archived: 0, memoryOnly: false } as const
  session.memory = { ...session.memory, guest: { ...guest, choices: [] } }
  const heard = vi.fn(), use2d = ref(true)
  const app = renderer.createApp({ render: () => h(Bot, { lang: 'en', large: false, reduced: false, use2d: use2d.value, onRenderer: heard }) })
  app.component('RouterLink', { render: () => null })
  app.provide(ssrContextKey, {})
  app.mount(new Item())
  const last = async () => {
    await nextTick()
    await nextTick()
    return heard.mock.lastCall
  }
  expect(await last()).toEqual([undefined])
  stage.route.name = 'workshop'
  expect(await last()).toEqual(['2d'])
  // Asked for 3D, the Workshop hasn't said yet whether it works.
  use2d.value = false
  expect(await last()).toEqual(['starting'])
  stage.show(true)
  expect(await last()).toEqual(['webgl2'])
  stage.route.name = 'record'
  expect(await last()).toEqual([undefined])
  // The Workshop keeps its scene while another bot page is open.
  stage.route.name = 'workshop'
  expect(await last()).toEqual(['webgl2'])
  // Built again, so nobody knows yet. That must not read as a failure.
  stage.show(undefined)
  expect(await last()).toEqual(['starting'])
  stage.show(false)
  expect(await last()).toEqual(['2d'])
  stage.show(undefined)
  expect(await last()).toEqual(['starting'])
  use2d.value = true
  expect(await last()).toEqual(['2d'])
  use2d.value = false
  stage.show(false)
  expect(await last()).toEqual(['2d'])
  // Choosing between several bots replaces the page.
  session.memory = { ...session.memory, guest: { ...guest, status: 'choose', choices: [] } }
  expect(await last()).toEqual([undefined])
  app.unmount()
})
