import { expect, it } from 'vitest'
import { h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import '../guest'
import { noAccounts, type Access, type Grant } from './entitlements'
import RewardShelf from './RewardShelf.vue'
import { grants, useTestGrants } from './testGrants'

const useRealRules = useTestGrants()
const [scarf] = grants
const retired: Grant = { ...scarf, reason: 'backup-restored' }
const ready = (grants: Grant[], account = 'a'): Access => ({ account, entitlements: { status: 'ready', account: 'a', grants } })
const visitor: Access = { entitlements: { status: 'guest' } }
async function shelf(access: Access, lang: 'en' | 'fr' = 'en', props = {}) {
  const html = await renderToString(h(RewardShelf, { access, lang, live: true, ...props }))
  const cards = Object.fromEntries([...html.matchAll(/<li data-testid="reward-(\w+)" data-state="(\w+)">(.*?)<\/li>/gs)]
    .map(([, value, state, body]) => [value, { state, text: body.replace(/<[^>]*>/g, ''), body }]))
  return { html, cards }
}

it.each<[string, Access, string, string]>([
  ['accounts are closed', noAccounts, 'Nobody can earn these yet. They will need a free account. Accounts aren’t open yet', 'Personne ne peut encore les obtenir. Elles demanderont un compte gratuit. Les comptes ne sont pas encore ouverts'],
  ['a guest looks', visitor, 'Nobody can earn these yet', 'Personne ne peut encore les obtenir'],
  ['a player owns nothing', ready([]), '', ''],
  ['the server still lists an old scarf', ready([retired]), '', ''],
])('locks every reward and promises nothing while %s', async (_, access, note, noteFr) => {
  useRealRules()
  const en = await shelf(access), fr = await shelf(access, 'fr')
  expect(Object.keys(en.cards)).toEqual(['scarf', 'goggles', 'laurel'])
  for (const card of [...Object.values(en.cards), ...Object.values(fr.cards)]) expect(card.state).toBe('locked')
  expect(en.cards.scarf.text).toContain('Locked. Not available yet')
  expect(fr.cards.scarf.text).toContain('Verrouillée. Pas encore disponible')
  expect(en.cards.goggles.text).toContain('Championship finish. Not available yet')
  expect(fr.cards.goggles.text).toContain('Arrivée franchie en championnat. Pas encore disponible')
  expect(en.cards.laurel.text).toContain('High championship placing. Not available yet')
  expect(fr.cards.laurel.text).toContain('Haut du classement en championnat. Pas encore disponible')
  expect(en.html).toContain(note)
  expect(fr.html).toContain(noteFr)
  // No way to earn one has been decided, so the shelf must not suggest any.
  expect(en.html).not.toMatch(/backup|restore|import|private save|sign-in/i)
  expect(fr.html).not.toMatch(/sauvegarde|restaur|import|connexion/i)
})

it('tells guests that their play does not count', async () => {
  for (const access of [noAccounts, visitor]) {
    expect((await shelf(access)).html).toContain('guest play doesn’t count')
    expect((await shelf(access, 'fr')).html).toContain('jouer en invité ne compte pas')
  }
})

it('marks only the granted reward as owned', async () => {
  const en = await shelf(ready([scarf])), fr = await shelf(ready([scarf]), 'fr')
  expect(en.cards.scarf).toMatchObject({ state: 'owned', text: expect.stringMatching(/Yours$/) })
  expect(fr.cards.scarf.text).toMatch(/À vous$/)
  expect(en.cards.scarf.body).not.toContain('<button')
  expect(en.cards.goggles.state).toBe('locked')
  // Any other reason unlocks nothing, even from the right source.
  for (const reason of [retired.reason, 'thank-you']) {
    expect((await shelf(ready([{ ...scarf, reason }]))).cards.scarf.state).toBe('locked')
  }
})

it.each<[string, Access, string]>([
  ['the check is running', { account: 'a', entitlements: { status: 'checking', account: 'a' } }, 'checking'],
  ['the server is out of reach', { account: 'a', entitlements: { status: 'unavailable', account: 'a' } }, 'unavailable'],
  ['the answer belongs to someone else', ready([scarf], 'b'), 'checking'],
])('owns nothing while %s', async (_, access, state) => {
  const { cards } = await shelf(access)
  expect(Object.values(cards).map(card => card.state)).toEqual([state, state, state])
})

it('tells a signed-in player with a guest bot open that rewards are for private ones, instead of checking forever', async () => {
  const access: Access = { account: 'a', entitlements: { status: 'guest' } }
  const en = await shelf(access), fr = await shelf(access, 'fr')
  expect(Object.values(en.cards).map(card => card.state)).toEqual(['locked', 'locked', 'locked'])
  expect(en.html).toContain('Rewards are for private bots.')
  expect(fr.html).toContain('Les récompenses sont réservées aux bots privés.')
  expect(en.html).not.toMatch(/Checking|Nobody can|Accounts aren’t open/)
})

it('offers a preview with no way to equip or save it', async () => {
  const { html, cards } = await shelf(noAccounts, 'en', { trying: 'scarf' })
  expect(cards.scarf.text).toContain('Take off Blue striped scarf')
  expect(cards.laurel.text).toContain('Try on Laurel wreath')
  expect(html).toContain('Preview only, your look hasn’t changed.')
  expect(html).toContain('It can’t be saved or worn in flight.')
  expect(html).not.toMatch(/<input|type="submit"/)
  expect(html.replace(/<[^>]*>/g, '')).toContain('doesn’t count towards them. Trying one on is only a preview.')
  // Without the turntable there is nowhere to try things on.
  const flat = await shelf(noAccounts, 'en', { live: false })
  expect(flat.html).not.toMatch(/<button|Trying one on/)
})
