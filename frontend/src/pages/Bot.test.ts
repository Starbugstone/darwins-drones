import { readFileSync } from 'node:fs'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { createSSRApp, h, shallowRef, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import type { Look } from '../guest'
import { useSession } from '../session'
import { defaultConfig } from '../types'
import { provideAccess, type Access } from '../workshop/entitlements'
import { grants, useTestGrants } from '../workshop/testGrants'
import Bot from './Bot.vue'

const profile = vi.hoisted(() => ({ look: null as Look | null }))
const route = vi.hoisted(() => ({ name: 'workshop', query: {} }))
vi.mock('../runtime', () => ({ startTraining: vi.fn() }))
vi.mock('../bot-store', () => ({ listBots: vi.fn(), loadBot: vi.fn(), saveBot: vi.fn() }))
vi.mock('vue-router', async original => ({ ...await original<typeof import('vue-router')>(), useRoute: () => route }))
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
  route.name = 'workshop'
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

const RouterLink = { props: ['to'], render() { return h('a', this.$slots.default?.()) } } as Component
type Slot = NonNullable<ReturnType<typeof useSession>['guestSlot']>['status']
async function page(saved: Look, bot: Look, access?: Access, guest?: Slot) {
  // Stores don't follow changes during a server render, so each one starts afresh.
  setActivePinia(createPinia())
  profile.look = saved
  const selected = { id: 'a1b2c3d4', name: 'Pip', seed: 8, total: 14, revision: 5, updated: 500, done: true,
    config: defaultConfig(), generation: 10, history: [], size: 1, look: bot }
  const slot = guest && { status: guest, choices: [], archived: 0, memoryOnly: false }
  useSession().memory = !guest || guest === 'occupied'
    ? { guest: slot, selected, id: selected.id, bots: [selected], status: 'saved', unsaved: [] }
    : { guest: slot, id: '', bots: [], status: 'local', unsaved: [] }
  return renderToString(createSSRApp({
    setup() {
      if (access) provideAccess(shallowRef(access))
      return () => h(Bot, { lang: 'en', large: false, reduced: false })
    },
  }).component('RouterLink', RouterLink))
}
async function button(...look: Parameters<typeof page>) {
  return (await page(...look)).match(/<button[^>]*data-testid="hub-look"[^>]*>/)?.[0]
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

it('keeps the way back to training in a corner only beside the editor’s own buttons', async () => {
  for (const name of ['bot', 'record', 'workshop']) {
    route.name = name
    const bar = (await page(plain, plain)).match(/class="([^"]*\btraining-bar\b[^"]*)"/)![1]!
    expect(bar.split(' ').includes('corner'), name).toBe(name === 'workshop')
  }
  // Only that class may make it narrower than the page.
  const styles = readFileSync(new URL('../shell/TrainingBar.vue', import.meta.url), 'utf8')
  expect(styles.match(/[^\s{}]+(?= \{(?:[^{}]*;)?\s*width:)/g)).toEqual(['.corner'])
})

it('shows the whole generation on a small phone, and leaves room for the bar below the keyboard focus', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
  const bar = read('../shell/TrainingBar.vue'), page = read('../style.css')
  const rem = (css: string, rule: RegExp) => Number(css.match(rule)![1])
  const phone = bar.split('@media (max-width: 30rem) {')[1]?.split('\n}')[0]
  expect(phone).toMatch(/\.training-bar \{ display: grid;/)
  expect(phone).toMatch(/span \{ grid-column: 1 \/ -1; \}/)
  // At its tallest, French in larger text at 320 px, the name takes two lines and the generation one. A focus ring adds 6 px.
  const tallest = 2 * 1.2 * rem(bar, /\nb \{ font: italic 900 ([\d.]+)rem\/1\.2 /) + 1.5 * rem(bar, /\nspan \{[^}]*font-size: ([\d.]+)rem/)
    + rem(bar, /padding: ([\d.]+)rem 1\.1rem env/)
  expect(rem(page, /where\(\.hub\)[^{]*\{ scroll-margin-bottom: ([\d.]+)rem/)).toBeGreaterThan(tallest + 7 / 16)
})
