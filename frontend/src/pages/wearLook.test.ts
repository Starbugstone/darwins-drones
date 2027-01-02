import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { h, nextTick, reactive, ssrContextKey, type SetupContext } from 'vue'
import type { Lang, Look } from '../guest'
import { naming } from '../shell/freshStart'
import { useSession } from '../session'
import { defaultConfig } from '../types'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import ChassisPicker from '../workshop/ChassisPicker.vue'
import Bot from './Bot.vue'

// The player saves a look at the end of the editor, far below the page's own
// button. These tests press the one that the page puts there.
const profile = vi.hoisted(() => ({ look: null as Look | null }))
const editor = vi.hoisted(() => ({ celebrate: vi.fn(), saved: () => {} }))
const push = vi.hoisted(() => vi.fn())
vi.mock('../runtime', () => ({ startTraining: vi.fn() }))
vi.mock('../bot-store', () => ({ listBots: vi.fn(), loadBot: vi.fn(), saveBot: vi.fn() }))
vi.mock('vue-router', async original => ({ ...await original<typeof import('vue-router')>(), useRoute: () => ({ name: 'workshop', query: {} }), useRouter: () => ({ push }) }))
vi.mock('../guest', async original => ({
  ...await original<typeof import('../guest')>(), profile: { read: () => ({ look: profile.look, alias: '', persistent: false }) },
}))
vi.mock('../workshop/Workshop.vue', () => ({ default: {
  emits: ['saved'],
  setup(_: unknown, { emit, expose, slots }: SetupContext<['saved']>) {
    editor.saved = () => emit('saved')
    expose({ celebrate: editor.celebrate })
    return () => ['roster', 'wearing', 'wear'].map(name => h('section', { 'data-testid': name }, slots[name]?.()))
  },
} }))
const { nothing } = vi.hoisted(() => ({ nothing: () => ({ default: { render: () => null } }) }))
vi.mock('../inspector/NetworkInspector.vue', nothing)
vi.mock('../shell/Portrait.vue', nothing)
vi.mock('../shell/TrainingBar.vue', nothing)
vi.mock('../shell/StartOver.vue', nothing)
vi.mock('../components/Icon.vue', nothing)
useBrowserTemplate(Bot, new URL('./Bot.vue', import.meta.url))
useBrowserTemplate(ChassisPicker, new URL('../workshop/ChassisPicker.vue', import.meta.url))

const plain: Look = { name: 'Pip', palette: 'sunrise', expression: 'smile', accessory: 'none' }
const beret: Look = { ...plain, name: 'Étoile', accessory: 'beret' }

let unmount: (() => void) | undefined
beforeEach(() => {
  profile.look = null
  editor.celebrate.mockClear()
  push.mockClear()
  naming.value = false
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
  ['en', 'check your save', 'before training', 'valid name', 'Start with a blank brain'],
  ['fr', 'vérifier votre sauvegarde', 'avant l’entraînement', 'nom valide', 'Repartir avec un cerveau vierge'],
] as const)('explains why the body picker is unavailable without offering an impossible reset (%s)', async (lang, blocked, choose, name, erase) => {
  const { session, by } = await open({ ...free, guest: { ...free.guest, status: 'blocked' }, status: 'failed' }, lang)
  const hint = () => by('body-hint')!.content
  expect(hint()).toContain(blocked)
  expect(by('body-picker')!.props.disabled).toBe(true)
  session.memory = free
  await nextTick()
  expect(hint()).toContain(choose)
  session.draftName = ''
  await nextTick()
  expect(hint()).toContain(name)
  session.memory = owning(plain)
  await nextTick()
  expect(hint()).toContain(erase)
  session.error = 'incompatible Pip checkpoint rules'
  await nextTick()
  expect(hint()).toContain(blocked)
  expect(hint()).not.toContain(erase)
})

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

it.each([
  ['en', 'Your bot needs a valid name first.', 'Fix the bot’s name', 'Put this look on Nova', 'Look worn by your bot'],
  ['fr', 'Votre bot doit d’abord avoir un nom valide.', 'Corriger le nom du bot', 'Mettre ce style sur Nova', 'Style porté par votre bot'],
] as const)('says that a new bot needs a name before it can take a look, and leads to the field (%s)', async (lang, reason, fix, wear, worn) => {
  const { session, line, button, by, save } = await open(free, lang)
  session.draftName = ' '
  await save(beret)
  expect(line()).toBe(reason)
  expect(by('hub-look')).toBeUndefined()
  expect(button()).toBeUndefined()
  for (const id of ['hub-name', 'wear-name']) {
    naming.value = false
    expect(by(id)!.content, id).toBe(fix)
    by(id)!.props.onClick({})
    // Training puts the player on the name while this is set.
    expect(naming.value, id).toBe(true)
    expect(push, id).toHaveBeenLastCalledWith({ name: 'training', query: { panel: 'bot' } })
  }
  expect(push).toHaveBeenCalledTimes(2)

  session.draftName = 'Nova'
  await nextTick()
  expect(by('hub-name')).toBeUndefined()
  expect(by('wear-name')).toBeUndefined()
  expect(button()!.content).toBe(wear)
  button()!.props.onClick({})
  await nextTick()
  // There is nothing left to do here, so the name can wait.
  session.draftName = ''
  await nextTick()
  expect(line()).toBe('')
  expect(by('hub-look')!.content).toBe(worn)
  expect(by('hub-name')).toBeUndefined()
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
  expect(loading.by('hub-look')!.props.disabled).toBe(true)
  expect(loading.button()).toBeUndefined()
})

it('waits for the save before it offers the look under the editor', async () => {
  profile.look = beret
  // After a reload on this page, the free place wears the plain look until the saves have been read.
  const checking = { ...free, guest: { ...free.guest, status: 'checking' } } satisfies Session['memory']
  const dressed = await open(checking)
  expect(dressed.button()).toBeUndefined()
  dressed.session.memory = owning(beret)
  await nextTick()
  expect(dressed.line()).toBe('Nova is wearing it.')
  expect(dressed.button()).toBeUndefined()
  unmount!()

  const plainly = await open(checking)
  plainly.session.memory = owning(plain)
  await nextTick()
  expect(plainly.button()!.content).toBe('Put this look on Nova')
})

it('starts over with another bot, and not when a new bot is first saved', async () => {
  profile.look = beret
  const { session, button } = await open(free)
  button()!.props.onClick({})
  await nextTick()
  const pressed = button()!
  expect(pressed.content).toBe('Look worn by Pip')
  // The first generation of a level saves the bot and gives it an ID.
  session.phase = 'running'
  session.memory = owning(beret)
  await nextTick()
  expect(button()).toBe(pressed)
  session.phase = 'done'
  await nextTick()
  expect(button()).toBe(pressed)

  const { selected } = owning(beret)
  session.memory = owning(beret, { selected: { ...selected!, id: 'e5f6a7b8' }, id: 'e5f6a7b8' })
  await nextTick()
  expect(button()).toBeUndefined()
})
