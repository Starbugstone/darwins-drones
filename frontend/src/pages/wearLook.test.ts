import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { h, nextTick, reactive, ssrContextKey, type SetupContext } from 'vue'
import type { Lang, Look } from '../guest'
import { useSession } from '../session'
import { defaultConfig } from '../types'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import Bot from './Bot.vue'

// The player saves a look at the end of the editor, far below the page's own
// button. These tests press the one that the page puts there.
const profile = vi.hoisted(() => ({ look: null as Look | null }))
const editor = vi.hoisted(() => ({ celebrate: vi.fn(), saved: () => {} }))
vi.mock('../runtime', () => ({ startTraining: vi.fn() }))
vi.mock('../bot-store', () => ({ listBots: vi.fn(), loadBot: vi.fn(), saveBot: vi.fn() }))
vi.mock('vue-router', async original => ({ ...await original<typeof import('vue-router')>(), useRoute: () => ({ name: 'workshop', query: {} }) }))
vi.mock('../guest', async original => ({
  ...await original<typeof import('../guest')>(), profile: { read: () => ({ look: profile.look, alias: '', persistent: false }) },
}))
vi.mock('../workshop/Workshop.vue', () => ({ default: {
  emits: ['saved'],
  setup(_: unknown, { emit, expose, slots }: SetupContext<['saved']>) {
    editor.saved = () => emit('saved')
    expose({ celebrate: editor.celebrate })
    return () => ['wearing', 'wear'].map(name => h('section', { 'data-testid': name }, slots[name]?.()))
  },
} }))
const { nothing } = vi.hoisted(() => ({ nothing: () => ({ default: { render: () => null } }) }))
vi.mock('../inspector/NetworkInspector.vue', nothing)
vi.mock('../shell/Portrait.vue', nothing)
vi.mock('../shell/TrainingBar.vue', nothing)
vi.mock('../components/Icon.vue', nothing)
useBrowserTemplate(Bot, new URL('./Bot.vue', import.meta.url))

const plain: Look = { name: 'Pip', palette: 'sunrise', expression: 'smile', accessory: 'none' }
const beret: Look = { ...plain, name: 'Étoile', accessory: 'beret' }

let unmount: (() => void) | undefined
beforeEach(() => {
  profile.look = null
  editor.celebrate.mockClear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  unmount?.()
  unmount = undefined
})

type Session = ReturnType<typeof useSession>
const free = { guest: { status: 'empty', choices: [], archived: 0, memoryOnly: false }, id: '', bots: [], status: 'local', unsaved: [] } satisfies Session['memory']
function owning(look: Look, change: Partial<Session['memory']> = {}): Session['memory'] {
  const selected = { id: 'a1b2c3d4', name: 'Nova', seed: 8, total: 14, revision: 5, updated: 500, done: true,
    config: defaultConfig(), generation: 10, history: [], size: 1, look }
  return { guest: { ...free.guest, status: 'occupied' }, selected, id: selected.id, bots: [selected], status: 'saved', unsaved: [], ...change }
}

async function open(memory: Session['memory'], lang: Lang = 'en') {
  setActivePinia(createPinia())
  const session = useSession()
  session.memory = memory
  const root = new Item(), props = reactive({ lang, large: false, reduced: false })
  const app = renderer.createApp({ render: () => h(Bot, props) })
  app.component('RouterLink', { render: () => null })
  app.provide(ssrContextKey, {})
  app.mount(root)
  unmount = () => app.unmount()
  await nextTick()
  const by = (id: string) => root.find(item => item.props['data-testid'] === id)
  return {
    session, by,
    line: () => by('wearing')!.content,
    button: () => by('wear-look'),
    async save(look: Look) {
      profile.look = look
      editor.saved()
      await nextTick()
    },
  }
}

it.each([
  ['en', 'Pip isn’t wearing it yet.', 'Put this look on Pip', 'Pip is wearing it.', 'Look worn by Pip'],
  ['fr', 'Pip ne le porte pas encore.', 'Mettre ce style sur Pip', 'Pip le porte.', 'Style porté par Pip'],
] as const)('tells a new player that Pip isn’t wearing the saved look, and dresses her on the spot (%s)', async (lang, waiting, wear, wearing, worn) => {
  const { session, line, button, by, save } = await open(free, lang)
  expect(line()).toBe('')
  expect(button()).toBeUndefined()

  await save(beret)
  expect(line()).toBe(waiting)
  const pressed = button()!
  expect(pressed.content).toBe(wear)
  expect(by('hub-look')!.content).toBe(wear)
  expect(session.look.accessory).toBe('none')

  pressed.props.onClick({})
  await nextTick()
  // The name typed in the Workshop stays with the profile.
  expect(session.look).toEqual({ ...beret, name: 'Pip' })
  expect(editor.celebrate).toHaveBeenCalledTimes(1)
  expect(line()).toBe(wearing)
  // The same element stays, so the keyboard keeps its place.
  expect(button()).toBe(pressed)
  expect(pressed.content).toBe(worn)
  expect(pressed.props['aria-disabled']).toBe(true)
  pressed.props.onClick({})
  expect(editor.celebrate).toHaveBeenCalledTimes(1)

  await save({ ...beret, palette: 'mint' })
  expect(line()).toBe(waiting)
  expect(pressed.props['aria-disabled']).toBe(false)
})

it('offers nothing more when the bot already wears the look', async () => {
  profile.look = beret
  const { line, button, save } = await open(owning(beret))
  expect(line()).toBe('Nova is wearing it.')
  expect(button()).toBeUndefined()
  await save({ ...beret, name: 'Vega' })
  expect(button()).toBeUndefined()
  await save({ ...beret, accessory: 'crown' })
  expect(line()).toBe('Nova isn’t wearing it yet.')
  expect(button()!.content).toBe('Put this look on Nova')
})

it('follows the page’s own button when the bot can’t change its look', async () => {
  profile.look = beret
  const blocked = await open(owning(plain, { guest: { ...free.guest, status: 'blocked' }, status: 'failed' }))
  expect(blocked.line()).toBe('')
  expect(blocked.button()).toBeUndefined()
  expect(blocked.by('hub-look')).toBeUndefined()
  unmount!()

  const loading = await open(owning(plain, { status: 'loading' }))
  expect(loading.line()).toBe('')
  for (const id of ['wear-look', 'hub-look']) expect(loading.by(id)!.props.disabled, id).toBe(true)
})
