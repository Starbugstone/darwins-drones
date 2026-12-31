import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createSSRApp, h, nextTick, ref, ssrContextKey, type Component, type SetupContext } from 'vue'
import { renderToString } from 'vue/server-renderer'
import type { BotMeta } from '../bot-store'
import BotMemory from '../components/BotMemory.vue'
import RunControls from '../components/RunControls.vue'
import Bot from '../pages/Bot.vue'
import { useSession } from '../session'
import { defaultConfig, type Lang } from '../types'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import { asking } from './freshStart'
import ReleaseBot from './ReleaseBot.vue'
import StartOver from './StartOver.vue'

vi.mock('../runtime', () => ({ startTraining: vi.fn() }))
vi.mock('../bot-store', () => ({ listBots: vi.fn(), loadBot: vi.fn(), saveBot: vi.fn() }))
vi.mock('vue-router', async original => ({ ...await original<typeof import('vue-router')>(), useRoute: () => ({ name: 'bot', query: {} }) }))
// The dialog's words and buttons, without a browser portal. It says when it closes, as the real one does.
vi.mock('reka-ui', async () => {
  const { h, inject, onBeforeUnmount, provide } = await import('vue')
  const plain = { setup: (_: unknown, { slots }: SetupContext) => () => h('div', slots.default?.()) }
  return {
    AlertDialogPortal: plain, AlertDialogTitle: plain, AlertDialogDescription: plain, AlertDialogOverlay: plain,
    AlertDialogRoot: { props: { open: Boolean }, emits: ['update:open'], setup(props: { open: boolean }, { emit, slots }: SetupContext<['update:open']>) {
      provide('close', () => emit('update:open', false))
      return () => props.open ? slots.default?.() : null
    } },
    AlertDialogContent: { emits: ['closeAutoFocus'], setup(_: unknown, { emit, slots }: SetupContext<['closeAutoFocus']>) {
      onBeforeUnmount(() => emit('closeAutoFocus', new Event('close', { cancelable: true })))
      return () => h('div', slots.default?.())
    } },
    AlertDialogCancel: { setup(_: unknown, { slots }: SetupContext) {
      const close = inject<() => void>('close')!
      return () => h('button', { onClick: close }, slots.default?.())
    } },
  }
})
useBrowserTemplate(BotMemory, new URL('../components/BotMemory.vue', import.meta.url))
useBrowserTemplate(ReleaseBot, new URL('./ReleaseBot.vue', import.meta.url))
useBrowserTemplate(StartOver, new URL('./StartOver.vue', import.meta.url))

// Only what the dialog asks of the page: where the focus is, and its main part.
const main = new Item('main'), page = { activeElement: undefined as Item | undefined, getElementById: (_: string): Item | undefined => main }

beforeEach(() => {
  setActivePinia(createPinia())
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  asking.value = undefined
})
afterEach(() => vi.unstubAllGlobals())

const nova: BotMeta = {
  id: 'a1b2c3d4', name: 'Nova', seed: 8, total: 14, revision: 5, updated: 500, done: true,
  config: defaultConfig(), generation: 10, history: [], size: 1,
}
const guest = { status: 'occupied', choices: [], archived: 0, memoryOnly: false } as const
function occupy(change: Partial<ReturnType<typeof useSession>['memory']> = {}) {
  const session = useSession()
  session.memory = { guest: { ...guest, choices: [] }, selected: nova, id: nova.id, bots: [nova], status: 'saved', unsaved: [], ...change }
  return session
}
const RouterLink = { render: () => null }
const languages = ['en', 'fr'] as const

it.each(languages)('offers a blank brain on the Brain page, in the Bot panel and beside Next level in %s', async lang => {
  const render = (page: Component, props = {}) => renderToString(createSSRApp(page, { lang, ...props }).component('RouterLink', RouterLink))
  const places = async () => ({
    brain: await render(Bot), panel: await render(BotMemory), dock: await render(RunControls, { config: defaultConfig(), comparing: false }),
  })
  const words = lang === 'fr' ? 'Repartir avec un cerveau vierge…' : 'Start with a blank brain…'
  const button = (html: string, place: string) => html.match(new RegExp(`<button[^>]*data-testid="start-over-${place}"[^>]*>[^<]*`))?.[0]
  const session = occupy()
  for (const [place, html] of Object.entries(await places())) {
    expect(button(html, place), place).toContain(words)
    expect(button(html, place), place).not.toMatch(/\sdisabled/)
    // No player has to open something first to find it.
    const before = html.slice(0, html.indexOf(`start-over-${place}`))
    expect(before.split('<details').length, place).toBe(before.split('</details>').length)
  }
  // It stays out of the row of buttons that start a flight.
  const { dock } = await places()
  expect(dock.indexOf('start-over-dock')).toBeLessThan(dock.indexOf('data-testid="dock"'))

  session.phase = 'running'
  const running = await places()
  expect(running.dock).not.toContain('start-over')
  for (const place of ['brain', 'panel'] as const) {
    expect(button(running[place], place), place).toMatch(/\sdisabled/)
    expect(running[place], place).toContain(lang === 'fr' ? 'Arrêtez l’entraînement' : 'Stop training')
  }
  // A generation that was never kept is lost once training stops. Nothing is left to wait for.
  session.phase = 'cancelled'
  session.checkpointMissed = true
  for (const [place, html] of Object.entries(await places())) {
    expect(button(html, place), place).toContain(words)
    expect(button(html, place), place).not.toMatch(/\sdisabled/)
    expect(html, place).not.toContain(lang === 'fr' ? 'Arrêtez l’entraînement' : 'Stop training')
  }
  session.checkpointMissed = false
  session.phase = 'ready'
  occupy({ guest: { ...guest, status: 'empty', choices: [] }, selected: undefined, id: '', bots: [], status: 'local' })
  for (const [place, html] of Object.entries(await places())) expect(html, place).not.toContain('start-over')
})

function open(lang: Lang = 'en') {
  main.focus.mockClear()
  page.activeElement = undefined
  vi.stubGlobal('document', page)
  const root = new Item(), released = vi.fn(), layout = ref(0)
  page.getElementById = id => id === 'content' ? main : root.find(item => item.props.id === id)
  const app = renderer.createApp({ render: () => [h(StartOver, { key: layout.value, place: 'dock', lang }), h(ReleaseBot, { lang, onReleased: released })] })
  app.provide(ssrContextKey, {})
  app.mount(root)
  const by = (id: string) => root.find(item => item.props['data-testid'] === id)
  // As in a browser: a button that is off, or no longer on the page, can't take the focus.
  const focusable = (item: Item) => {
    item.focus.mockImplementation(() => { if (root.find(other => other === item) && !item.props.disabled) page.activeElement = item })
    return item
  }
  return {
    root, released, by, focusable, unmount: () => app.unmount(),
    /** Another layout builds the buttons again, for example when a tablet is turned. */
    async turn() { layout.value++; await nextTick() },
    async press(id: string) {
      const button = focusable(by(id)!)
      button.props.onClick({ currentTarget: button })
      // The answer from the store, then the page, then the focus.
      for (let i = 0; i < 6; i++) await nextTick()
      return button
    },
  }
}

it.each(languages)('names the bot, what goes and what stays before a brain is erased in %s', async lang => {
  const fr = lang === 'fr'
  const session = occupy()
  const erase = session.resetGuestBot = vi.fn(async () => true)
  const { root, released, by, press, unmount } = open(lang)
  expect(by('release-confirm')).toBeUndefined()
  const opener = await press('start-over-dock')
  const text = root.content.replace(/\s+/g, ' ')
  for (const part of fr ? [
    'Repartir de zéro avec un cerveau vierge ?', 'Nova #b2c3d4 (14 générations au total)',
    'Vous perdez définitivement tous les pilotes entraînés, les résultats de tous les niveaux et les écrans débloqués',
    'Vous gardez votre profil, le style enregistré dans l’atelier, vos réglages d’affichage et les anciens bots', 'cerveaux aléatoires',
  ] : [
    'Start fresh with a blank brain?', 'Nova #b2c3d4 (14 lifetime generations)',
    'You lose every trained pilot, the results of all levels and the unlocked screens, for good',
    'You keep your profile, the look saved in the Workshop, your display settings and any older bots', 'random brains',
  ]) expect(text).toContain(part)
  expect(erase).not.toHaveBeenCalled()

  await press('release-cancel')
  expect(by('release-confirm')).toBeUndefined()
  expect(opener.focus).toHaveBeenCalledOnce()
  expect(main.focus).not.toHaveBeenCalled()
  expect(erase).not.toHaveBeenCalled()
  expect(released).not.toHaveBeenCalled()

  await press('start-over-dock')
  await press('release-confirm')
  expect(erase).toHaveBeenCalledExactlyOnceWith(nova.id, nova.revision)
  expect(by('release-confirm')).toBeUndefined()
  expect(released).toHaveBeenCalledOnce()
  // The name field takes the focus, not the button that has just gone.
  expect(opener.focus).toHaveBeenCalledOnce()
  unmount()
})

it('returns to the button that asked, also after the page has built it again', async () => {
  occupy()
  const { by, press, turn, focusable, unmount } = open()
  const opener = await press('start-over-dock')
  await turn()
  const again = focusable(by('start-over-dock')!)
  expect(again).not.toBe(opener)
  await press('release-cancel')
  expect(page.activeElement).toBe(again)
  expect(main.focus).not.toHaveBeenCalled()
  unmount()
})

it('erases nothing after the bot changed or while its progress is unsaved, and says so', async () => {
  const session = occupy()
  const erase = session.resetGuestBot = vi.fn(async () => true)
  const { root, by, press, unmount } = open()
  await press('start-over-dock')
  session.memory = { ...session.memory, selected: { ...nova, revision: 6 } }
  await nextTick()
  expect(root.content).toContain('Nothing was erased')
  // The buttons stay on screen while the text scrolls, so the reason has to come into view by itself.
  expect(root.find(item => item.props.class === 'problem')!.scrollIntoView).toHaveBeenCalledOnce()
  expect(by('release-confirm')!.props.disabled).toBe(true)
  await press('release-confirm')
  await press('release-cancel')

  occupy({ status: 'tab', issue: 'quota', unsaved: [nova.id] })
  await nextTick()
  await press('start-over-dock')
  expect(root.content).toContain('choose Retry save')
  await press('release-confirm')
  expect(erase).not.toHaveBeenCalled()
  unmount()
})

it.each(['off', 'gone'] as const)('keeps the focus in the page when an erase is refused and the button that asked is %s', async state => {
  const session = occupy()
  session.resetGuestBot = vi.fn(async () => false)
  const { by, press, released, unmount } = open()
  const opener = await press('start-over-dock')
  await press('release-confirm')
  expect(by('release-confirm')!.props.disabled).toBe(true)
  expect(by('release-cancel')!.focus).toHaveBeenCalledOnce()
  if (state === 'off') occupy({ saving: true })
  else occupy({ guest: { ...guest, status: 'empty', choices: [] }, selected: undefined, id: '', bots: [], status: 'local' })
  await nextTick()
  await press('release-cancel')
  expect(page.activeElement).not.toBe(opener)
  expect(main.focus).toHaveBeenCalledOnce()
  expect(released).not.toHaveBeenCalled()
  unmount()
})

it('offers the erased bot’s name for the new one and puts the player on it', async () => {
  const session = occupy({ guest: { ...guest, status: 'empty', choices: [] }, selected: undefined, id: '', bots: [], status: 'local' })
  // A text field asks which page it's on before it takes a new value.
  for (const name of ['Document', 'ShadowRoot']) vi.stubGlobal(name, class {})
  const root = new Item()
  const app = renderer.createApp({ render: () => h(BotMemory, { lang: 'en' }) })
  app.component('RouterLink', RouterLink)
  app.provide(ssrContextKey, {})
  app.mount(root)
  const by = (id: string) => root.find(item => item.props['data-testid'] === id)
  expect(by('bot-reuse-name')).toBeUndefined()
  session.formerName = 'Nova'
  await nextTick()
  const field = Object.assign(by('bot-name')!, { select: vi.fn() })
  expect(by('bot-reuse-name')!.content).toBe('Reuse the name Nova')
  // The first save would bring back the name the level started with.
  for (const phase of ['running', 'paused'] as const) {
    session.phase = phase
    await nextTick()
    expect(by('bot-reuse-name'), phase).toBeUndefined()
  }
  session.phase = 'cancelled'
  await nextTick()
  by('bot-reuse-name')!.props.onClick()
  for (let i = 0; i < 3; i++) await nextTick()
  expect(session.name).toBe('Nova')
  expect(by('bot-reuse-name')).toBeUndefined()
  expect(field.focus).toHaveBeenCalledOnce()
  expect(field.select).toHaveBeenCalledOnce()
  app.unmount()
})
