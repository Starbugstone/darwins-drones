import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { h, shallowRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import type { Look } from '../guest'
import { useSession } from '../session'
import { defaultConfig } from '../types'
import { provideAccess, type Access } from '../workshop/entitlements'
import { grants, useTestGrants } from '../workshop/testGrants'
import Bot from './Bot.vue'

const profile = vi.hoisted(() => ({ look: null as Look | null }))
vi.mock('../runtime', () => ({ startTraining: vi.fn() }))
vi.mock('../bot-store', () => ({ listBots: vi.fn(), loadBot: vi.fn(), saveBot: vi.fn() }))
vi.mock('vue-router', async original => ({ ...await original<typeof import('vue-router')>(), useRoute: () => ({ name: 'workshop', query: {} }) }))
vi.mock('../guest', async original => ({
  ...await original<typeof import('../guest')>(), profile: { read: () => ({ look: profile.look, alias: '', persistent: true }) },
}))

const plain: Look = { name: 'Nova', palette: 'mint', expression: 'smile', accessory: 'none' }
const scarf: Look = { ...plain, accessory: 'scarf' }
useTestGrants()
const holding = (reason = grants[0].reason): Access =>
  ({ account: 'a', entitlements: { status: 'ready', account: 'a', grants: [{ ...grants[0], reason }] } })
const owner = holding()

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

type Slot = NonNullable<ReturnType<typeof useSession>['guestSlot']>['status']
async function button(saved: Look, bot: Look, access?: Access, guest?: Slot) {
  // Stores don't follow changes during a server render, so each one starts afresh.
  setActivePinia(createPinia())
  profile.look = saved
  const selected = { id: 'a1b2c3d4', name: 'Pip', seed: 8, total: 14, revision: 5, updated: 500, done: true,
    config: defaultConfig(), generation: 10, history: [], size: 1, look: bot }
  const slot = guest && { status: guest, choices: [], archived: 0, memoryOnly: false }
  useSession().memory = !guest || guest === 'occupied'
    ? { guest: slot, selected, id: selected.id, bots: [selected], status: 'saved', unsaved: [] }
    : { guest: slot, id: '', bots: [], status: 'local', unsaved: [] }
  const html = await renderToString(h({
    setup() {
      if (access) provideAccess(shallowRef(access))
      return () => h(Bot, { lang: 'en', large: false, reduced: false })
    },
  }))
  return html.match(/<button[^>]*data-testid="hub-look"[^>]*>/)?.[0]
}
/** True when the bot already wears the saved look, so the button does nothing. */
async function worn(...look: Parameters<typeof button>) {
  return (await button(...look))!.includes('aria-disabled="true"')
}

it.each<[string, Access | undefined]>([
  ['no account code', undefined],
  ['another user', { ...owner, account: 'b' }],
  ['grants still loading', { account: 'a', entitlements: { status: 'checking', account: 'a' } }],
  ['the server out of reach', { account: 'a', entitlements: { status: 'unavailable', account: 'a' } }],
  ['a retired grant', holding('backup-restored')],
])('offers nothing that would touch a hidden reward with %s', async (_, access) => {
  expect(await worn(scarf, scarf, access)).toBe(true)
  expect(await worn(plain, scarf, access)).toBe(true)
  expect(await worn(scarf, plain, access)).toBe(true)
  expect(await worn(scarf, { ...plain, accessory: 'beret' }, access)).toBe(true)
  // What the player can wear is still on offer.
  expect(await worn({ ...scarf, palette: 'orchid' }, scarf, access)).toBe(false)
  expect(await worn(plain, { ...plain, accessory: 'beret' }, access)).toBe(false)
})

it('puts an owned reward on the account’s own bot, and never on the guest’s', async () => {
  expect(await worn(scarf, plain, owner)).toBe(false)
  expect(await worn(scarf, scarf, owner)).toBe(true)
  expect(await worn(plain, scarf, owner)).toBe(false)
  expect(await worn(scarf, plain, owner, 'occupied')).toBe(true)
})

it('offers a look for the guest’s free place, but not when their bot couldn’t open', async () => {
  const free = await button(plain, plain, undefined, 'empty')
  expect(free).toBeDefined()
  expect(free).not.toMatch(/ disabled/)
  expect(await button(plain, plain, undefined, 'blocked')).toBeUndefined()
})
