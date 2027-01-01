import { expect, it, vi } from 'vitest'
import { createSSRApp, h, shallowRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import '../bot-ui/colours'
import '../../../workshop-preview/portrait.js'
import { guestLook, portraitLabel } from '../bot-ui/look'
import { provideAccess, type Access } from '../workshop/entitlements'
import { grants, useTestGrants } from '../workshop/testGrants'
import type { Look } from '../guest'
import Portrait from './Portrait.vue'
import BotChooser from './BotChooser.vue'

const archivedBot = {
  id: 'guest-000001', name: 'Older', total: 2,
  look: { name: 'Older', palette: 'aurora-2', expression: 'smile', accessory: 'scarf' },
}
vi.mock('../session', () => ({
  useSession: () => ({ guestSlot: { status: 'empty', choices: [archivedBot] } }),
}))

const guest: Access = { entitlements: { status: 'guest' } }
useTestGrants()
const owner: Access = { account: 'a', entitlements: { status: 'ready', account: 'a', grants } }
const retired = grants.map(grant => ({ ...grant, reason: 'backup-restored' }))

async function portrait(look: Look, access: Access) {
  const app = createSSRApp({
    setup() {
      provideAccess(shallowRef(access))
      return () => h(Portrait, { look })
    },
  })
  // Each SVG uses unique paint IDs so multiple portraits can share a page.
  return (await renderToString(app)).replaceAll(/dd-pip-\d+-/g, 'pip-')
}

it.each([
  ['scarf', 'blue striped scarf', 'écharpe bleue rayée'],
  ['goggles', 'flight goggles', 'lunettes de vol'],
  ['laurel', 'laurel wreath', 'couronne de laurier'],
])('shows %s only on a matching private portrait, never in the guest archive', async (accessory, en, fr) => {
  const saved = Object.freeze({ name: '<Nova>', palette: 'mint', expression: 'wink', accessory })
  const starter = await portrait({ ...saved, accessory: 'none' }, guest)
  const granted = await portrait(saved, owner)
  expect(granted).toContain('<svg')
  expect(granted).not.toContain(saved.name)
  expect(granted).not.toEqual(starter)
  expect(portraitLabel(saved, 'en')).toBe('<Nova>, Mint, wink, ' + en)
  expect(portraitLabel(saved, 'fr')).toBe('<Nova>, Menthe, clin d’œil, ' + fr)
  expect(await portrait(saved, guest)).toBe(starter)
  expect(await portrait(saved, { ...owner, account: 'b' })).toBe(starter)
  expect(await portrait(saved, { account: 'a', entitlements: { status: 'checking', account: 'a' } })).toBe(starter)
  expect(await portrait(saved, { account: 'a', entitlements: { status: 'unavailable', account: 'a' } })).toBe(starter)
  expect(await portrait(saved, { account: 'a', entitlements: { status: 'ready', account: 'a', grants: retired } })).toBe(starter)
  const archived = guestLook('Older', saved)
  expect(portraitLabel(archived, 'en')).toBe('Older, Mint, wink, no accessory')
  expect(await portrait(archived, owner)).toBe(starter)
  expect(await portrait(saved, owner)).toBe(granted)
})

it('keeps an inactive guest bot on its starter portrait even under a signed-in provider', async () => {
  const app = createSSRApp({
    setup() {
      provideAccess(shallowRef(owner))
      return () => h(BotChooser, { lang: 'en', optional: true })
    },
  })
  expect(await portrait(archivedBot.look, owner)).toContain('<svg')
  const html = await renderToString(app)
  expect(html).toContain('Older')
  expect(html).toContain('<img')
  expect(html).not.toContain('<svg')
  expect(archivedBot.look).toMatchObject({ accessory: 'scarf', palette: 'aurora-2' })
})
