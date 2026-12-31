import { readFileSync } from 'node:fs'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { createSSRApp, h, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import type { BotMeta } from '../bot-store'
import BotMemory from '../components/BotMemory.vue'
import RunControls from '../components/RunControls.vue'
import Bot from '../pages/Bot.vue'
import { startTraining } from '../runtime'
import { useSession } from '../session'
import { defaultConfig } from '../types'
import AccountBenefits from './AccountBenefits.vue'
import AccountInvite from './AccountInvite.vue'
import { useGuestView } from './guestView'
import { lifetimeWords } from './lifetime'
import { saveLabel } from './saveLabel'

vi.mock('../runtime', () => ({ startTraining: vi.fn() }))
vi.mock('../bot-store', () => ({ listBots: vi.fn(), loadBot: vi.fn(), saveBot: vi.fn() }))
vi.mock('vue-router', async original => ({ ...await original<typeof import('vue-router')>(), useRoute: () => ({ name: 'bot', query: {} }) }))

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

const bot = (id: string, name = 'Pip', done = true): BotMeta => ({
  id: id.padStart(8, '0'), name, seed: 8, total: 14, revision: 5, updated: 500, done,
  config: defaultConfig(), generation: 10, history: [], size: 1,
})
type Guest = NonNullable<ReturnType<typeof useSession>['memory']['guest']>
function slot(status: Guest['status'], options: Partial<Guest> & { selected?: BotMeta, saving?: 'saved' | 'tab' | 'failed' | 'local', issue?: 'conflict' | 'quota' } = {}) {
  const { selected, saving = selected ? 'saved' : 'local', issue, ...guest } = options
  const session = useSession()
  session.memory = {
    guest: { status, choices: [], archived: 0, memoryOnly: false, ...guest },
    selected, id: selected?.id ?? '', bots: selected ? [selected] : [], status: saving, issue,
    unsaved: saving === 'tab' && selected ? [selected.id] : [],
  }
  return session
}
// Links keep their words and page name, without a router.
const RouterLink = { props: ['to'], render() { return h('a', { href: '#' + this.to?.name }, this.$slots.default?.()) } } as Component
const render = (page: Component, lang: string, props = {}) =>
  renderToString(createSSRApp(page, { lang, ...props }).component('RouterLink', RouterLink))
// The entry to start over: its button, then the reason when it is off.
const startOver = (html: string) => html.match(/<span[^>]*data-testid="start-over".*?<\/button>(?:<span[^>]*>[^<]*<\/span>)?/s)![0]
const dock = (lang: string) => render(RunControls, lang, { config: defaultConfig(), comparing: false })
const languages = ['en', 'fr'] as const

it.each(languages)('offers a guest one bot and describes free accounts without promising a transfer or rewards in %s', async lang => {
  const fr = lang === 'fr'
  slot('occupied', { selected: bot('a1b2c3d4', 'Nova'), archived: 2 })
  const panel = await render(BotMemory, lang)
  expect(panel).toContain('data-testid="bot-current" data-id="a1b2c3d4"')
  expect(panel).toContain('Nova')
  expect(panel).toMatch(lang === 'fr' ? /(?:alt|aria-label)="Nova, [^"]*, sans accessoire"/ : /(?:alt|aria-label)="Nova, [^"]*, no accessory"/)
  expect(panel).not.toMatch(/bot-new|bot-list|bot-option|bot-choose/)
  expect(panel).not.toMatch(/cosmetic|cosmétique/i)
  expect(panel).toContain(lang === 'fr' ? '2 anciens bots restent sur cet appareil, inchangés' : '2 older bots stay on this device, unchanged')
  const invite = panel.match(/data-testid="account-invite".*?<\/section>/s)![0]
  expect(invite).toContain('data-place="bots"')
  expect(invite).toContain(fr ? 'vous gardez un seul bot et profitez de tout l’entraînement' : 'one bot, all training options and every starter look')
  const results = await render(AccountInvite, lang, { place: 'results' })
  expect(results).toContain(fr ? 'Enregistré dans ce navigateur uniquement' : 'Saved in this browser only')
  const line = await render(AccountInvite, lang, { place: 'dock' })
  const offer = await render(AccountBenefits, lang)
  for (const card of [invite, results]) {
    const text = card.replace(/<[^>]*>/g, '')
    expect(text).toContain(fr ? 'À venir · Sauvegardes privées sur plusieurs appareils' : 'Planned · Private saves across devices')
    expect(text).toContain(fr ? 'À venir · Défis mensuels avec une adresse e-mail vérifiée' : 'Planned · Monthly challenges with a verified email')
  }
  expect(offer.match(fr ? /Prévu/g : /Planned/g)).toHaveLength(2)
  const benefits = offer.match(/<article.*?<\/article>/gs)!
  expect(benefits).toHaveLength(2)
  for (const benefit of benefits) expect(benefit).toMatch(fr ? /<em[^>]*>Prévu</ : /<em[^>]*>Planned</)
  expect(benefits[0]).toContain(fr ? 'Sauvegardes privées sur plusieurs appareils' : 'Private saves across devices')
  expect(benefits[1]).toContain(fr ? 'Adresse e-mail à vérifier' : 'Needs a verified email')
  for (const html of [invite, results, line, offer]) {
    expect(html).toContain(fr ? 'Les comptes ne sont pas encore ouverts' : 'Accounts aren’t open yet')
    expect(html).toMatch(fr ? /compte gratuit/i : /free account/i)
    expect(html).not.toMatch(/<(?:form|input|button)/)
    expect(html).not.toMatch(/cosmetic|cosmétique|reward|récompense|(?:five|cinq|5|several|plusieurs|more) bots/i)
    expect(html).not.toMatch(/open it on|le retrouver sur|transfer|transférer|import/i)
  }
})

it.each(languages)('invites a guest only between levels, after a save, in %s', async lang => {
  const invite = () => render(AccountInvite, lang, { place: 'results' })
  slot('occupied', { selected: { ...bot('a', 'Nova', false), total: 0, generation: 0 } })
  expect(await invite()).not.toContain('account-invite')
  const session = slot('occupied', { selected: bot('a', 'Nova') })
  session.memory.status = 'saving'
  for (const place of ['bots', 'dock', 'results']) {
    expect(await render(AccountInvite, lang, { place })).not.toMatch(/account-invite|account-line/)
  }
  session.memory.status = 'saved'
  expect(await invite()).toContain('Nova')
  session.phase = 'running'
  expect(await invite()).not.toContain('account-invite')
  expect(await render(AccountInvite, lang, { place: 'bots' })).toContain('account-invite')
  session.phase = 'done'
  slot('occupied', { selected: bot('a', 'Nova'), saving: 'tab', issue: 'quota' })
  expect(await invite()).not.toContain('account-invite')
  slot('empty')
  expect(await invite()).not.toContain('account-invite')
  slot('blocked', { selected: bot('a', 'Nova') })
  expect(await invite()).not.toContain('account-invite')
  slot('occupied', { selected: bot('a', 'Nova') }).checkpointMissed = true
  expect(await invite()).not.toContain('account-invite')
  expect(await render(AccountInvite, lang, { place: 'dock' })).not.toContain('account-line')
})

it.each(languages)('never says progress is kept when only this tab has it in %s', async lang => {
  const fr = lang === 'fr'
  const kept = fr ? /sauvegardes restent dans ce navigateur|vous gardez/ : /[Ss]aves stay in this browser|you keep/
  const wear = fr ? 'Copier le style de l’atelier' : 'Copying a workshop look'
  const lost = fr ? 'Si vous fermez ou actualisez cet onglet, vous le' : 'If you close or reload this tab, you’ll lose it'
  slot('occupied', { selected: bot('a', 'Nova') })
  const safe = await render(AccountBenefits, lang)
  expect(safe).toMatch(kept)
  expect(safe).not.toContain('profile-unsaved')
  expect(await render(BotMemory, lang)).toContain((fr ? 'Les sauvegardes restent dans ce navigateur. ' : 'Saves stay in this browser. ') + wear)
  const cases = [
    ['memoryOnly', () => slot('occupied', { selected: bot('a', 'Nova'), memoryOnly: true, saving: 'tab' })],
    ['unverified', () => slot('occupied', { selected: bot('a', 'Nova'), memoryOnly: true, unverified: true, saving: 'tab' })],
    ['tabOnly', () => slot('occupied', { selected: bot('a', 'Nova'), memoryOnly: true, tabOnly: 'chosen', saving: 'tab' })],
    ['quota', () => slot('occupied', { selected: bot('a', 'Nova'), saving: 'tab', issue: 'quota' })],
    ['conflict', () => slot('blocked', { selected: bot('a', 'Nova'), saving: 'tab', issue: 'conflict' })],
    ['tab', () => slot('occupied', { selected: bot('a', 'Nova'), saving: 'tab' })],
    ['missed', () => {
      const session = slot('occupied', { selected: bot('a', 'Nova') })
      session.checkpointMissed = true
      session.phase = 'paused'
    }],
  ] as const
  for (const [reason, arrange] of cases) {
    // Rendering on the server stops the guest view's watcher, so each case needs a new store.
    setActivePinia(createPinia())
    arrange()
    const offer = await render(AccountBenefits, lang)
    expect(offer).toContain(`data-testid="profile-unsaved" data-reason="${reason}"`)
    expect(offer).toContain(lost)
    expect(offer).toContain(fr ? 'Les comptes ne sont pas encore ouverts' : 'Accounts aren’t open yet')
    const panel = await render(BotMemory, lang)
    expect(offer + panel).not.toMatch(kept)
    expect(panel).not.toContain('account-invite')
    expect(panel).toContain(wear)
  }
  // Once training stops, a missed generation is already gone. Closing the tab can't lose it.
  useSession().phase = 'ready'
  const gone = await render(AccountBenefits, lang)
  expect(gone).toContain('data-reason="missed"')
  expect(gone).toContain(fr ? 'La dernière championne n’est pas sauvegardée.' : 'The latest champion isn’t saved.')
  expect(gone).not.toContain(lost)
  expect(gone).not.toMatch(kept)
})

it.each(languages)('sends a guest to the Bot panel instead of promising a save it could not open or check in %s', async lang => {
  const fr = lang === 'fr'
  const kept = fr ? /sauvegardes restent dans ce navigateur|vous gardez/ : /[Ss]aves stay in this browser|you keep/
  const check = fr ? 'Vérifiez votre sauvegarde dans le panneau Bot' : 'Check your save in the Bot panel'
  const cases = [
    ['unreadable', () => slot('blocked', { saving: 'failed' })],
    ['damaged', () => slot('blocked', { saving: 'failed', incompatible: bot('dead', 'Comet') })],
    ['refused', () => slot('blocked', { selected: bot('a', 'Nova') })],
    // The page keeps its last answer while the slot is read again.
    ['retrying', () => { useGuestView(); slot('blocked', { saving: 'failed' }); slot('checking') }],
  ] as const
  for (const [name, arrange] of cases) {
    setActivePinia(createPinia())
    arrange()
    const offer = await render(AccountBenefits, lang)
    expect(offer, name).toContain(check)
    expect(offer, name).toContain(fr ? 'Ouvrir Bot' : 'Open Bot')
    expect(offer, name).not.toContain('profile-unsaved')
    expect(offer + await render(BotMemory, lang), name).not.toMatch(kept)
  }
  // Nothing is known before the first read, so nothing is promised or wrong yet.
  setActivePinia(createPinia())
  slot('checking')
  const first = await render(AccountBenefits, lang)
  expect(first).not.toMatch(kept)
  expect(first).not.toContain(check)
})

it.each(languages)('asks which of several older bots to train, without picking one, in %s', async lang => {
  slot('choose', { choices: [bot('a', 'Nova'), bot('b', 'Biscuit')], archived: 2 })
  const panel = await render(BotMemory, lang)
  expect(panel).toContain('Nova')
  expect(panel).toContain('Biscuit')
  expect(panel.match(/type="radio"/g)).toHaveLength(2)
  expect(panel).not.toContain('checked')
  expect(panel.match(/<button[^>]*data-testid="bot-choose"[^>]*>/)![0]).toContain('disabled')
  expect(panel).toContain(lang === 'fr' ? 'Les autres restent enregistrés sur cet appareil, inchangés' : 'The others stay saved on this device, unchanged')
  expect(panel).not.toMatch(/bot-name|start-over/)
  // The price of changing later comes before the first bot in the list.
  const cost = panel.indexOf(lang === 'fr' ? 'il faudra effacer le bot choisi et perdre sa progression' : 'you’d have to erase the bot you chose and lose its progress')
  expect(cost).toBeGreaterThan(0)
  expect(cost).toBeLessThan(panel.indexOf('type="radio"'))
  const report = await dock(lang)
  expect(report).toContain(lang === 'fr' ? 'Choisissez votre bot' : 'Choose your bot')
  expect(report).not.toContain('training-action')
  expect(await render(Bot, lang)).toContain('data-testid="bot-chooser"')
  expect(startTraining).not.toHaveBeenCalled()
})

it.each(languages)('offers older bots beside a new one once the place is free in %s', async lang => {
  slot('empty', { choices: [bot('b', 'Biscuit')], archived: 1 })
  const panel = await render(BotMemory, lang)
  expect(panel).toContain('data-testid="bot-name"')
  expect(panel).toContain('Biscuit')
  expect(panel).toContain(lang === 'fr' ? 'Ou reprenez un ancien bot' : 'Or bring back an older bot')
  expect(await dock(lang)).toContain('training-action')
})

it.each(languages)('explains in a few friendly words why a bot that learned with gravity starts again in %s', async lang => {
  const words = lang === 'fr'
    ? 'Nova</bdi> vole maintenant sans gravité et craint davantage les chocs, donc son entraînement repart de zéro. Son nom et son look ne changent pas. L’ancien bot reste sur cet appareil, inchangé.'
    : 'Nova</bdi> flies without gravity now and is more fragile, so her training starts from zero. Her name and look are the same. The old bot stays on this device, unchanged.'
  const session = slot('empty', { before: bot('a', 'Nova'), archived: 1, retired: 1 })
  const page = await dock(lang)
  expect(page.match(/<p[^>]*data-testid="bot-reset".*?<\/p>/s)![0]).toContain(words)
  expect(page).toContain('training-action')
  const panel = await render(BotMemory, lang)
  expect(panel).toContain(lang === 'fr' ? 'Un ancien bot reste sur cet appareil, inchangé. Les bots qui ont appris à voler avec la gravité ne peuvent plus voler.'
    : 'One older bot stays on this device, unchanged. Bots that learned to fly with gravity can’t fly any more.')
  // It is another way to fly, not a promise.
  expect(page + panel).not.toMatch(/smarter|better|intelligent|meilleur|mieux/i)
  // Nothing went wrong, and there is nothing to choose.
  for (const html of [page, panel]) expect(html).not.toMatch(/role="alert"|data-tone="alert"|bot-chooser|incompatib|endommag|damaged/)

  session.phase = 'running'
  expect(await dock(lang)).not.toContain('bot-reset')
  // Stopped before the first save, it's still the only note. A failure comes first.
  const notes = (html: string) => html.match(/class="notice"/g)
  session.phase = 'cancelled'
  expect(notes(await dock(lang))).toHaveLength(1)
  expect(await dock(lang)).toContain('bot-reset')
  session.phase = 'failed'
  expect(notes(await dock(lang))).toHaveLength(1)
  expect(await dock(lang)).not.toContain('bot-reset')
  session.phase = 'ready'
  slot('empty')
  expect(await dock(lang)).not.toContain('bot-reset')
  expect(await render(BotMemory, lang)).not.toContain('bots-archived')
})

it.each(languages)('blocks play on unreadable saves and offers another read, never a new bot, in %s', async lang => {
  slot('blocked', { saving: 'failed' })
  const panel = await render(BotMemory, lang)
  expect(panel).toContain('data-testid="guest-retry"')
  expect(panel).toMatch(/role="alert"[^>]*>\s*(?:Couldn’t read the bots|Impossible de lire les bots)/)
  expect(panel).not.toMatch(/bot-name|start-over|bot-total|bot-retry-list/)
  const report = await dock(lang)
  expect(report).toContain('data-testid="dock-retry"')
  expect(report).not.toContain('training-action')
})

it.each(languages)('admits another tab may have saved when a bot that was open is refused in %s', async lang => {
  slot('blocked', { selected: bot('a', 'Nova') })
  const panel = await render(BotMemory, lang)
  expect(panel).toContain('data-testid="guest-retry"')
  expect(panel).toContain(lang === 'fr' ? 'voir ce qui est enregistré maintenant' : 'see what’s saved now')
  expect(panel).not.toMatch(/Nothing was changed|Rien n’a été modifié/)
  slot('blocked', { selected: bot('a', 'Nova'), saving: 'tab', issue: 'quota' })
  expect(await render(BotMemory, lang)).toContain(lang === 'fr' ? 'garde la progression non enregistrée' : 'keeps its unsaved progress')
})

it.each(languages)('sets a save this version can’t read aside without erasing it in %s', async lang => {
  const broken = bot('dead', 'Comet')
  const session = slot('blocked', { saving: 'failed', incompatible: broken })
  expect(session.guestSlot?.canReset).toBe(true)
  const panel = await render(BotMemory, lang)
  const keep = startOver(panel)
  expect(keep).toContain('data-kind="keep"')
  expect(keep).toContain('Comet')
  expect(keep).toContain('#00dead')
  expect(keep).toContain(lang === 'fr' ? 'Garder inactive et recommencer' : 'Keep inactive and start over')
  expect(panel).not.toMatch(/Erase|Effacer|guest-retry|bot-name/)
  const report = await dock(lang)
  expect(report).not.toMatch(/training-action|dock-retry/)
  expect(report).toContain(lang === 'fr' ? 'endommagée ou provient d’une version incompatible' : 'damaged or comes from an incompatible version')
})

it.each(languages)('sets a save the engine rejects aside from the same place in %s', async lang => {
  const session = slot('occupied', { selected: bot('beef', 'Nova') })
  session.phase = 'failed'
  session.error = 'incompatible Pip checkpoint rules, input order or pilot layout'
  expect(session.guestSlot).toMatchObject({ status: 'occupied', canReset: true, incompatible: { name: 'Nova' } })
  const panel = await render(BotMemory, lang)
  expect(panel).toContain('data-kind="keep"')
  expect(panel).not.toMatch(/Erase|Effacer|bot-resume/)
  expect(await dock(lang)).toContain(lang === 'fr' ? 'Ouvrez « Bot » pour la garder et créer un nouveau bot' : 'Open Bot to keep it and start a new one')
})

it.each(languages)('asks for a reload when another tab took over the bot in %s', async lang => {
  slot('blocked', { selected: bot('a', 'Nova'), saving: 'tab', issue: 'conflict' })
  const panel = await render(BotMemory, lang)
  expect(panel).toContain('data-testid="guest-reload"')
  // The other tab may have erased the bot, so nothing promises a saved version.
  expect(panel).toContain(lang === 'fr' ? 'a modifié ou effacé ce bot. Rechargez la page pour voir ce qui est enregistré maintenant' : 'changed or erased this bot. Reload the page to see what’s saved now')
  expect(panel).toContain(lang === 'fr' ? 'progression non enregistrée de cet onglet sera perdue' : 'unsaved progress will be lost')
  expect(panel).not.toMatch(/guest-retry|bot-retry-save/)
  const report = await dock(lang)
  expect(report).toContain(lang === 'fr' ? 'Recharger' : 'Reload')
  expect(report).not.toContain('training-action')
})

it.each(languages)('offers play without saving only beside Retry, with its price, in %s', async lang => {
  const fr = lang === 'fr'
  const play = fr ? 'Jouer sans sauvegarder' : 'Play without saving'
  const price = fr ? 'perdrez ce bot si vous fermez ou actualisez cet onglet' : 'lose that bot if you close or reload this tab'
  const unchanged = fr ? /Aucune sauvegarde n’a changé|Rien n’a été modifié/ : /No save was changed|Nothing was changed/
  slot('blocked', { saving: 'failed', tabOnly: 'offered' })
  for (const [html, retry, choose] of [
    [await dock(lang), 'dock-retry', 'dock-tab-only'], [await render(BotMemory, lang), 'guest-retry', 'guest-tab-only'],
  ] as const) {
    // The dock and the panel give the same action the same name.
    expect(html).toMatch(new RegExp(`data-testid="${retry}"[^>]*>(?:<svg.*?</svg>)?\\s*${fr ? 'Réessayer' : 'Try again'}\\s*<`, 's'))
    expect(html).toMatch(new RegExp(`data-testid="${choose}"[^>]*>${play}<`))
    expect(html).toContain(price)
    expect(html).toMatch(unchanged)
    // Nothing proves that this browser never saves, or that no save exists.
    expect(html).not.toContain(fr ? 'ne permet pas la sauvegarde' : 'doesn’t allow saves')
    expect(html).not.toMatch(/training-action|bot-name|start-over/)
  }
  // Either cause can stop the first read, and the player isn’t told which.
  expect(await render(BotMemory, lang)).toContain(fr ? 'est peut-être bloqué ou saturé' : 'may be blocked or full')
  // Any other failure, and a bot that was already open, keep Retry alone.
  for (const arrange of [() => slot('blocked', { saving: 'failed' }), () => slot('blocked', { selected: bot('a', 'Nova') })]) {
    setActivePinia(createPinia())
    arrange()
    const html = await dock(lang) + await render(BotMemory, lang)
    expect(html).toContain('dock-retry')
    expect(html).not.toMatch(/tab-only/)
    expect(html).not.toContain(play)
  }

  setActivePinia(createPinia())
  slot('empty', { memoryOnly: true, tabOnly: 'chosen', saving: 'tab' })
  const panel = await render(BotMemory, lang)
  expect(panel).toContain('data-testid="bot-name"')
  expect(panel).toContain(fr ? 'vos sauvegardes n’ont pas pu être ouvertes. Elles n’ont pas changé' : 'your saves couldn’t be opened. They haven’t changed')
  expect(panel).toContain(fr ? 'mais ce bot sera perdu' : 'but you’ll lose this bot')
  expect(panel).not.toMatch(/guest-retry|tab-only|bot-retry-save|role="alert"/)
  const report = await dock(lang)
  expect(report).toContain('data-reason="tabOnly"')
  expect(report).toContain(fr ? 'Si vous fermez ou actualisez cet onglet, vous le perdrez' : 'If you close or reload this tab, you’ll lose it')
  expect(report).toContain('training-action')
})

it.each(languages)('says that storage is full before a new bot can start, and what the player can do, in %s', async lang => {
  const fr = lang === 'fr'
  slot('blocked', { saving: 'tab', tabOnly: 'offered', full: true })
  const report = await dock(lang), panel = await render(BotMemory, lang)
  expect(report).toMatch(fr ? /<h1[^>]*>Stockage saturé<\/h1>/ : /<h1[^>]*>Storage full<\/h1>/)
  expect(panel).toContain(fr ? 'Stockage saturé. Il n’y a plus de place' : 'Storage full. There’s no room left')
  for (const html of [report, panel]) {
    expect(html).toContain(fr ? 'Libérez de l’espace' : 'Free some space')
    expect(html).toContain(fr ? 'Aucune sauvegarde n’a changé' : 'No save was changed')
    expect(html).toContain(fr ? 'perdrez ce bot si vous fermez ou actualisez cet onglet' : 'lose that bot if you close or reload this tab')
    expect(html).toMatch(/dock-tab-only|guest-tab-only/)
    expect(html).toMatch(/dock-retry|guest-retry/)
    // The saves could be read. Saying anything else sends the player after the wrong problem.
    expect(html).not.toMatch(fr ? /illisibles|Impossible d/ : /Couldn’t (read|open)/)
  }

  setActivePinia(createPinia())
  slot('empty', { memoryOnly: true, tabOnly: 'chosen', full: true, saving: 'tab' })
  const playing = await render(BotMemory, lang)
  expect(playing).toContain(fr ? 'car le stockage est saturé. Les bots déjà enregistrés n’ont pas changé' : 'because storage is full. Bots already saved haven’t changed')
  expect(playing).not.toContain(fr ? 'n’ont pas pu être ouvertes' : 'couldn’t be opened')
})

it.each(languages)('gives erase advice that works after a failed save in %s', async lang => {
  const fr = lang === 'fr'
  const retry = fr ? 'Réessayer la sauvegarde' : 'Retry save'
  const wait = fr ? 'attendez la fin de la sauvegarde' : 'wait for the save to finish'
  const space = fr ? 'Libérez de l’espace' : 'Free some space'
  const advice = async () => {
    const panel = await render(BotMemory, lang)
    const erase = startOver(panel)
    expect(erase).toMatch(/<button[^>]*data-testid="start-over-panel"[^>]*>/)
    return { button: panel.includes('data-testid="bot-retry-save"'), erase }
  }
  for (const issue of ['quota', undefined] as const) {
    slot('occupied', { selected: bot('a', 'Nova'), saving: 'tab', issue })
    const { button, erase } = await advice()
    expect(button).toBe(true)
    expect(erase).toContain(retry)
    expect(erase).not.toContain(wait)
    expect(erase.includes(space)).toBe(issue === 'quota')
    // A reload loses what Retry can still save. Only a full disk makes it worth offering, with its price.
    if (issue === 'quota') {
      expect(erase.indexOf(fr ? 'recharger la page' : 'reload the page')).toBeGreaterThan(erase.indexOf(retry))
      expect(erase).toContain(fr ? 'vous perdrez la progression non enregistrée de cet onglet' : 'you’ll lose this tab’s unsaved progress')
      expect(erase).toContain(fr ? 'effacer la dernière sauvegarde de ce bot, s’il en a une' : 'erase this bot’s last save, if it has one')
    } else expect(erase).not.toMatch(/reload|refresh|recharg|actualis/i)
  }
  slot('occupied', { selected: bot('a', 'Nova') }).phase = 'running'
  const { button, erase } = await advice()
  expect(button).toBe(false)
  expect(erase).toContain(wait)
  expect(erase).not.toContain(retry)
})

it.each(languages)('never tells a player to wait before erasing when a check failed or another tab took the bot in %s', async lang => {
  const fr = lang === 'fr'
  const wait = fr ? 'attendez la fin de la sauvegarde' : 'wait for the save to finish'
  const again = fr ? 'Choisissez d’abord « Réessayer »' : 'Choose Try again first'
  const erase = async () => {
    const panel = await render(BotMemory, lang)
    const advice = startOver(panel)
    expect(advice.match(/<button[^>]*data-testid="start-over-panel"[^>]*>/)?.[0]).toMatch(/\sdisabled/)
    expect(advice).not.toContain(wait)
    return { panel, advice }
  }
  // Even with progress that only this tab holds, the check comes before the save.
  for (const options of [{}, { saving: 'tab', issue: 'quota' }] as const) {
    slot('blocked', { selected: bot('a', 'Nova'), ...options })
    const { panel, advice } = await erase()
    expect(panel).toContain('data-testid="guest-retry"')
    expect(advice).toContain(again)
    expect(advice).not.toMatch(/reload|recharg/i)
  }
  slot('blocked', { selected: bot('a', 'Nova'), saving: 'tab', issue: 'conflict' })
  const { panel, advice } = await erase()
  expect(panel).toContain('data-testid="guest-reload"')
  expect(advice).toContain(fr ? 'Un autre onglet a modifié ou effacé ce bot' : 'Another tab changed or erased this bot')
  expect(advice).toContain(fr ? 'Rechargez d’abord la page. La progression non enregistrée de cet onglet sera perdue' : 'Reload the page first. This tab’s unsaved progress will be lost')
  expect(advice).not.toContain(again)
})

it.each(languages)('says when the browser keeps nothing in %s', async lang => {
  slot('empty', { memoryOnly: true, saving: 'tab' })
  const panel = await render(BotMemory, lang)
  expect(panel).toContain(lang === 'fr' ? 'dans cet onglet uniquement' : 'in this tab only')
  expect(panel).toContain('data-testid="bot-name"')
  expect(panel).not.toMatch(/bot-retry-save|role="alert"/)
})

it.each(languages)('says why nothing can be saved from a page that isn’t secure, and what to do, in %s', async lang => {
  const fr = lang === 'fr'
  slot('empty', { memoryOnly: true, unverified: true, saving: 'tab' })
  const panel = await render(BotMemory, lang)
  expect(panel).toContain(fr ? 'ce navigateur ne peut pas vérifier les sauvegardes' : 'This browser can’t check saves on this page')
  expect(panel).toContain(fr ? 'Les bots déjà enregistrés dans ce navigateur n’ont pas changé' : 'Bots already saved in this browser haven’t changed')
  expect(panel).toContain(fr ? 'dans cet onglet uniquement' : 'in this tab only')
  expect(panel).toContain('https://')
  expect(panel).toContain('data-testid="bot-name"')
  expect(panel).not.toMatch(/bot-retry-save|guest-retry|guest-tab-only|role="alert"/)
  const report = await dock(lang)
  expect(report).toContain('data-reason="unverified"')
  expect(report).toContain(fr ? 'Ce navigateur ne peut pas sauvegarder de bots depuis cette page' : 'This browser can’t save bots from this page')
  expect(report).toContain(fr ? 'vous le perdrez' : 'you’ll lose it')
  expect(report).not.toMatch(/data-testid="training-action"[^>]* disabled/)
})

it.each(languages)('keeps a failed save in the header of the bot pages on a phone in %s', async lang => {
  slot('occupied', { selected: bot('a', 'Nova') })
  expect(await render(Bot, lang)).not.toContain('class="alarm"')
  slot('occupied', { selected: bot('a', 'Nova'), saving: 'tab', issue: 'quota' })
  expect(await render(Bot, lang)).toMatch(lang === 'fr' ? /<p class="alarm".*Cet onglet uniquement<\/p>/ : /<p class="alarm".*This tab only<\/p>/)
  // The narrow layout hides the usual figures, never this line.
  expect(readFileSync(new URL('../pages/Bot.vue', import.meta.url), 'utf8')).toContain('header p:not(.alarm) { display: none; }')
})

it.each(languages)('says saved beside the bot only while the last check stands in %s', async lang => {
  const fr = lang === 'fr'
  const stored = fr ? 'Enregistré ici' : 'Saved here'
  const check = fr ? 'Sauvegarde à vérifier' : 'Check save'
  const label = () => saveLabel(useSession(), useGuestView().status, lang)
  const nova = { selected: bot('a', 'Nova') }
  slot('occupied', nova)
  expect(label()).toEqual({ text: stored, alert: false })
  expect(await render(Bot, lang)).toContain(stored)
  const cases = [
    ['refused', () => slot('blocked', nova)],
    ['retrying', () => { useGuestView(); slot('blocked', nova); slot('checking', nova) }],
    ['missed', () => { slot('occupied', nova).checkpointMissed = true }],
  ] as const
  for (const [name, arrange] of cases) {
    setActivePinia(createPinia())
    arrange()
    expect(label(), name).toEqual({ text: check, alert: true })
    const page = await render(Bot, lang)
    expect(page, name).toMatch(new RegExp(`<p class="alarm".*${check}</p>`))
    expect(page, name).not.toContain(stored)
    expect(await render(BotMemory, lang), name).not.toContain(stored)
  }
  // The panel explains a missed generation right below its status.
  const panel = await render(BotMemory, lang)
  expect(panel).toMatch(new RegExp(`data-testid="bot-status"[^>]*>\\s*${check}`))
  expect(panel).toContain(fr ? 'La dernière championne n’a pas été sauvegardée' : 'The latest champion wasn’t saved')
  // A start rechecks the slot for a moment. A save that was verified stays confirmed.
  setActivePinia(createPinia())
  slot('occupied', nova)
  useGuestView()
  slot('checking', nova)
  expect(label()).toEqual({ text: stored, alert: false })
  // The dock still explains the problem and offers the same action.
  setActivePinia(createPinia())
  slot('blocked', nova)
  const report = await dock(lang)
  expect(report).toContain(fr ? 'Sauvegarde à vérifier' : 'Couldn’t check this save')
  expect(report).toContain('data-testid="dock-retry"')
})

it('takes the words for a saved bot from one place', () => {
  for (const page of ['../Training.vue', '../pages/Bot.vue', '../components/BotMemory.vue']) {
    const source = readFileSync(new URL(page, import.meta.url), 'utf8')
    expect(source).toContain('saveLabel(session, guest.status, props.lang)')
    expect(source).not.toMatch(/Saved here|Enregistré ici/)
  }
})

it.each([
  ['en', 'lifetime generation', 'lifetime generations', 'lifetime gen', 'lifetime gens'],
  ['fr', 'génération au total', 'générations au total', 'gén. au total', 'gén. au total'],
] as const)('counts one lifetime generation in the singular in %s', async (lang, one, many, short, shorts) => {
  slot('occupied', { selected: { ...bot('a', 'Nova'), total: 1 } })
  expect(await render(Bot, lang)).toMatch(new RegExp(`<b[^>]*>1</b> ${one} <`))
  slot('occupied', { selected: { ...bot('a', 'Nova'), total: 14 } })
  expect(await render(Bot, lang)).toMatch(new RegExp(`<b[^>]*>14</b> ${many} <`))
  // Rendering on the server stops the guest view's watcher, so start again with a new store.
  setActivePinia(createPinia())
  slot('choose', { choices: [{ ...bot('a', 'Nova'), total: 1 }, bot('b', 'Biscuit')], archived: 2 })
  const chooser = await render(BotMemory, lang)
  expect(chooser).toContain(`1 ${short} ·`)
  expect(chooser).toContain(`14 ${shorts} ·`)
  expect(lifetimeWords(0, lang)).toBe(lang === 'fr' ? one : many)
})

it.each(languages)('never offers another bot where a guest’s place is taken in %s', async lang => {
  const another = lang === 'fr' ? /chois\S+ un autre bot|quel bot|l’un de vos bots/i : /choose another bot|which bot|one of your saved bots/i
  const cases = [
    ['occupied', () => slot('occupied', { selected: bot('a', 'Nova'), archived: 2 })],
    ['unreadable', () => slot('blocked', { saving: 'failed', archived: 2 })],
    ['damaged', () => slot('blocked', { saving: 'failed', incompatible: bot('dead', 'Comet'), archived: 2 })],
    ['refused', () => slot('blocked', { selected: bot('a', 'Nova'), archived: 2 })],
    ['rejected', () => {
      const session = slot('occupied', { selected: bot('a', 'Nova'), archived: 2 })
      session.phase = 'failed'
      session.error = 'incompatible Pip checkpoint rules, input order or pilot layout'
    }],
  ] as const
  for (const [name, arrange] of cases) {
    setActivePinia(createPinia())
    arrange()
    for (const page of [Bot, BotMemory]) expect(await render(page, lang), name).not.toMatch(another)
    expect(await dock(lang), name).not.toMatch(another)
  }
  expect(readFileSync(new URL('../pages/Bot.vue', import.meta.url), 'utf8')).not.toMatch(another)
})

it.each(languages)('keeps the full list for a library without a guest limit in %s', async lang => {
  const session = useSession()
  session.memory = { selected: bot('a', 'Nova'), id: bot('a').id, bots: [bot('a', 'Nova'), bot('b', 'Biscuit')], status: 'saved' }
  expect(session.guestSlot).toBeUndefined()
  const panel = await render(BotMemory, lang)
  expect(panel.match(/data-testid="bot-option"/g)).toHaveLength(2)
  expect(panel).toContain('data-testid="bot-new"')
  expect(panel).not.toMatch(/account-invite|start-over|bots-archived/)
})
