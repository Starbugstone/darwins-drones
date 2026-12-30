import { expect, it } from 'vitest'
import { createSSRApp, h, shallowRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import {
  allowed, grantFor, noAccounts, provideAccess, putOn, rewards, shownLook, starters, useAccess, wellFormed,
  type Access, type Entitlements, type Grant,
} from './entitlements'
import { grants, useTestGrants } from './testGrants'

const useRealRules = useTestGrants()
const [scarf] = grants
const look = { name: 'Nova', palette: 'mint', expression: 'wink', accessory: 'scarf' }
const signedIn = (grants: Grant[], account = 'a'): Access => ({ account, entitlements: { status: 'ready', account, grants } })

it('gives every starter to everyone and nothing else to a guest', () => {
  const guest: Access = { entitlements: { status: 'guest' } }
  for (const [slot, values] of Object.entries(starters)) {
    for (const value of values) expect(allowed(guest, slot as keyof typeof starters, value)).toBe(true)
  }
  for (const reward of rewards) expect(allowed(guest, reward.slot, reward.value)).toBe(false)
})

it.each(['backup-restored', 'test-only', 'verified-flight', '', undefined])('unlocks nothing today for a grant with the reason %s', reason => {
  useRealRules()
  expect(rewards.map(reward => reward.source)).toEqual([undefined, 'championship', 'championship'])
  const beret = { ...look, accessory: 'beret' }
  for (const reward of rewards) {
    for (const source of ['milestone', 'championship', undefined]) {
      const access = signedIn([{ ...scarf, item: reward.item, source, reason } as Grant])
      const saved = { ...look, accessory: reward.value }
      expect(grantFor(access, reward)).toBeUndefined()
      expect(allowed(access, reward.slot, reward.value)).toBe(false)
      expect(shownLook(saved, access)).toEqual({ ...saved, accessory: 'none' })
      expect(putOn(saved, beret, access)).toEqual(beret)
      // The save keeps the value, so a later decision can still show it.
      expect(putOn(saved, saved, access)).toEqual(saved)
      expect(saved.accessory).toBe(reward.value)
    }
  }
})

it.each<[string, Access]>([
  ['the check is running', { account: 'a', entitlements: { status: 'checking', account: 'a' } }],
  ['the server is unreachable', { account: 'a', entitlements: { status: 'unavailable', account: 'a' } }],
  ['the answer belongs to the previous user', { account: 'b', entitlements: { status: 'ready', account: 'a', grants: [scarf] } }],
  ['the user has signed out', { entitlements: { status: 'ready', account: 'a', grants: [scarf] } }],
  ['the grant names another source', signedIn([{ ...scarf, source: 'championship' }])],
  ['the grant gives a retired reason', signedIn([{ ...scarf, reason: 'backup-restored' }])],
  ['the reward is known but nothing was granted', signedIn([])],
  ['the grant is for another item', signedIn([{ ...scarf, item: 'accessory:laurel' }])],
])('keeps the scarf locked while %s, and leaves the save alone', (_, access) => {
  const saved = { ...look }
  expect(shownLook(saved, access)).toEqual({ ...look, accessory: 'none' })
  expect(saved).toEqual(look)
})

it('shows a granted item, and shows it again when the same user comes back', () => {
  const access = signedIn([scarf])
  expect(grantFor(access, rewards[0])).toBe(scarf)
  expect(shownLook(look, access)).toBe(look)
  expect(shownLook(look, { account: 'a', entitlements: { status: 'checking', account: 'a' } }).accessory).toBe('none')
  expect(shownLook(look, access)).toBe(look)
})

it('replaces only the slot it does not know', () => {
  expect(shownLook({ ...look, palette: 'aurora-2' }, signedIn([scarf]))).toEqual({ ...look, palette: 'sunrise' })
  expect(shownLook({ ...look, accessory: '__proto__' }, signedIn([])).accessory).toBe('none')
})

it.each<[string, Access]>([
  ['a guest', noAccounts],
  ['another user', { account: 'b', entitlements: { status: 'ready', account: 'a', grants: [scarf] } }],
  ['a user whose grants are loading', { account: 'a', entitlements: { status: 'checking', account: 'a' } }],
  ['a user who is offline', { account: 'a', entitlements: { status: 'unavailable', account: 'a' } }],
  ['a user without the reward', signedIn([])],
])('puts no new reward, and no stand-in for one, on a bot for %s', (_, access) => {
  const beret = { name: 'Pip', palette: 'sunrise', expression: 'smile', accessory: 'beret' }
  // The colours and expression go on. The accessory stays as the bot had it.
  expect(putOn(look, beret, access)).toEqual({ ...look, accessory: 'beret' })
  expect(putOn(look, { ...beret, accessory: 'scarf' }, access)).toEqual(look)
  // Choosing no accessory is a choice, not a stand-in.
  expect(putOn({ ...look, accessory: 'none' }, beret, access).accessory).toBe('none')
})

it('stores an owned reward as chosen', () => {
  expect(putOn(look, { ...look, accessory: 'beret' }, signedIn([scarf]))).toEqual(look)
})

it('keeps only plain slugs as opaque saved values', () => {
  for (const value of ['scarf', 'a', 'moon-2', 'a'.repeat(40)]) expect(wellFormed(value)).toBe(true)
  for (const value of ['', 'Scarf', '2moon', '-a', 'a b', 'accessory:scarf', 'é', 'a'.repeat(41), 'a\n', null, 4]) {
    expect(wellFormed(value)).toBe(false)
  }
})

it('treats a page without account code as a guest', async () => {
  const seen: Entitlements[] = []
  const Child = { setup() { seen.push(useAccess().value.entitlements); return () => null } }
  await renderToString(createSSRApp(Child))
  await renderToString(createSSRApp({ setup() { provideAccess(shallowRef(signedIn([scarf]))); return () => h(Child) } }))
  expect(seen.map(entry => entry.status)).toEqual(['guest', 'ready'])
})
