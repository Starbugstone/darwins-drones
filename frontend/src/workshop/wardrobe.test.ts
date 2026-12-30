import { createRequire } from 'node:module'
import { afterEach, expect, it } from 'vitest'
import { effectScope, shallowRef, type EffectScope } from 'vue'
import type { Look } from '../guest'
import { noAccounts, type Access } from './entitlements'
import { grants, useTestGrants } from './testGrants'
import { useWardrobe } from './wardrobe'

interface Model {
  draft: Look
  state(lang: 'en' | 'fr'): { visible: Look; dirty: boolean; canSave: boolean }
  edit(key: keyof Look, value: string): void
  save(): boolean
  undo(): void
  refreshEarned(): void
}
interface Hooks { earned: () => readonly string[]; shownLook: (look: Look) => Look }
// The editor that the game mounts, without its page.
const { editor } = createRequire(import.meta.url)('../../../workshop-preview/workshop.js') as {
  editor(store: object, hooks: Hooks): Model
}

useTestGrants()
const [scarf] = grants
const owner: Access = { account: 'a', entitlements: { status: 'ready', account: 'a', grants: [scarf] } }
const nova: Look = { name: 'Nova', palette: 'mint', expression: 'smile', accessory: 'beret' }

let scope: EffectScope
afterEach(() => scope.stop())
/** The Workshop as Workshop.vue wires it. The page calls `paint` after each action. */
function open(start: Access, saved = nova) {
  scope = effectScope()
  const access = shallowRef(start), writes: Look[] = []
  const store = {
    read: () => ({ alias: '', look: writes[writes.length - 1] ?? saved, persistent: true }),
    saveLook(look: Look) { writes.push(look); return { ok: true, persistent: true } },
  }
  const { outfit, trying, tryOn, celebrate, hooks } = scope.run(() => useWardrobe(access))!
  const load = () => editor(store, { earned: () => hooks.earned, shownLook: hooks.shownLook })
  let model = load()
  const paint = (change: 'open' | 'edit' | 'undo' | 'save') => hooks.onLook(model.state('en').visible, change)
  paint('open')
  return {
    access, writes, outfit, trying, tryOn, celebrate,
    get model() { return model },
    edit(key: keyof Look, value: string) { model.edit(key, value); paint('edit') },
    // Enter in the name field and the save button both submit the form.
    submit() { if (model.state('en').canSave && model.save()) paint('save') },
    undo() { model.undo(); paint('undo') },
    reload() { model = load(); paint('open') },
  }
}

it.each<[string, Access]>([
  ['a guest', noAccounts],
  ['another user', { ...owner, account: 'b' }],
  ['a user whose grants are loading', { account: 'a', entitlements: { status: 'checking', account: 'a' } }],
  ['a user who is offline', { account: 'a', entitlements: { status: 'unavailable', account: 'a' } }],
  ['a user with a retired grant', { account: 'a', entitlements: { status: 'ready', account: 'a', grants: [{ ...scarf, reason: 'backup-restored' }] } }],
])('previews a locked reward for %s and never saves it', (_, access) => {
  const page = open(access)
  page.tryOn('scarf')
  expect(page.outfit.value).toMatchObject({ accessory: 'scarf', palette: 'mint', reaction: 'wish' })
  // The form still holds the real look, so there is nothing to save.
  expect(page.model.state('en')).toMatchObject({ dirty: false, canSave: false, visible: nova })
  page.submit()
  expect(page.writes).toEqual([])

  page.model.edit('accessory', 'scarf')
  expect(page.model.draft.accessory).toBe('beret')
  page.model.edit('name', 'Vega')
  expect(page.trying.value).toBe('scarf')
  page.submit()
  expect(page.writes).toEqual([{ ...nova, name: 'Vega' }])
  expect(page.trying.value).toBeUndefined()
  expect(page.outfit.value).toMatchObject({ accessory: 'beret', reaction: 'twirl' })
  page.reload()
  expect(page.outfit.value).toMatchObject({ accessory: 'beret', reaction: undefined })
})

it('takes the preview off for any choice, an undo or a change of account', () => {
  const page = open(noAccounts)
  page.tryOn('laurel')
  page.edit('palette', 'orchid')
  expect(page.outfit.value).toMatchObject({ accessory: 'beret', palette: 'orchid', reaction: 'admire' })
  page.tryOn('laurel')
  page.undo()
  expect(page.outfit.value).toMatchObject({ accessory: 'beret', palette: 'mint' })
  page.tryOn('laurel')
  page.access.value = owner
  expect(page.trying.value).toBeUndefined()
  expect(page.outfit.value).toMatchObject({ accessory: 'beret', reaction: undefined })
  page.tryOn('laurel')
  page.tryOn()
  expect(page.outfit.value).toMatchObject({ accessory: 'beret' })
  page.tryOn('laurel')
  page.celebrate()
  expect(page.trying.value).toBeUndefined()
  expect(page.outfit.value).toMatchObject({ accessory: 'beret', reaction: 'cheer' })
  expect(page.writes).toEqual([])
})

it('lets the owner choose and save the scarf, then hides it on sign-out without losing it', () => {
  const page = open(owner)
  page.edit('accessory', 'scarf')
  expect(page.outfit.value).toMatchObject({ accessory: 'scarf', reaction: 'wow' })
  page.submit()
  expect(page.writes).toEqual([{ ...nova, accessory: 'scarf' }])

  for (const access of [noAccounts, { ...owner, account: 'b' }]) {
    page.access.value = access
    page.model.refreshEarned()
    page.reload()
    expect(page.outfit.value?.accessory).toBe('none')
    expect(page.model.state('en').dirty).toBe(false)
  }
  // Someone else may change the colours. The stored accessory stays.
  page.edit('palette', 'orchid')
  page.submit()
  expect(page.writes[1]).toEqual({ ...nova, palette: 'orchid', accessory: 'scarf' })
  page.access.value = owner
  page.reload()
  expect(page.outfit.value).toMatchObject({ accessory: 'scarf', palette: 'orchid', reaction: undefined })
})

it('says nothing when the page opens or only its language changes', () => {
  const page = open(owner)
  expect(page.outfit.value?.reaction).toBeUndefined()
  page.edit('accessory', 'crown')
  page.reload()
  expect(page.outfit.value?.reaction).toBeUndefined()
})
