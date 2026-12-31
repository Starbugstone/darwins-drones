import { readFileSync } from 'node:fs'
import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { h, nextTick, ref, ssrContextKey } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { startTraining } from '../runtime'
import { useSession } from '../session'
import { useClock } from '../shell/testClock'
import { defaultConfig, type Lang } from '../types'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import BotMemory from './BotMemory.vue'
import ChoiceSheet from './ChoiceSheet.vue'
import RunControls from './RunControls.vue'
import StartFix from './StartFix.vue'

vi.mock('../runtime', () => ({ startTraining: vi.fn() }))
useBrowserTemplate(RunControls, new URL('./RunControls.vue', import.meta.url))
useBrowserTemplate(BotMemory, new URL('./BotMemory.vue', import.meta.url))
useBrowserTemplate(StartFix, new URL('./StartFix.vue', import.meta.url))

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

function selectBot(done: boolean) {
  const session = useSession()
  const selected = {
    id: 'a', name: 'Pip', seed: 8, total: 14, revision: 5, updated: 500, done,
    config: defaultConfig(), generation: done ? 10 : 2, history: [], size: 1,
  }
  session.memory = { selected, id: selected.id, bots: [selected], status: 'saved' }
  session.config.population = 16
  session.config.weights.time = -.5
  return session
}

function render(lang: Lang, pendingSetup?: 'seed' | 'budget', invalidRewards = false) {
  return renderToString(h(RunControls, { lang, config: useSession().config, comparing: false, pendingSetup, invalidRewards }))
}

/** The same component as a small screen shows it. */
function small(lang: Lang) {
  return renderToString(h(RunControls, { lang, config: useSession().config, comparing: false, compact: true },
    { default: () => 'openers', plan: () => 'the plan', doors: () => 'the doors' }))
}

/** What Next level opens there: the choice, with the button that starts the level. */
async function choice(lang: Lang) {
  // A sheet looks for the focus as soon as it opens.
  vi.stubGlobal('document', { activeElement: undefined, body: undefined })
  const html = await renderToString(h(ChoiceSheet, { open: true, lang, config: useSession().config, disabled: false }))
  await nextTick()
  vi.unstubAllGlobals()
  return html
}

function nextLevelNotice(html: string, state = 'saved') {
  const notice = html.match(/<span[^>]*data-testid="next-level-notice".*?<\/p>/s)?.[0]
  const id = notice?.match(/ id="([^"]+)"/)?.[1]
  expect(id).toBeTruthy()
  const action = html.match(/<button[^>]*data-testid="training-action"[^>]*>/)?.[0]
  expect(action).toContain(`aria-describedby="${id}"`)
  expect(action).toContain(`data-state="${state}"`)
  return notice
}

it.each([
  ['en', 'Pip starts fresh, with random brains. Pilots aim for each glowing checkpoint'],
  ['fr', 'Pip part de zéro, avec des cerveaux aléatoires. Les pilotes visent chaque point de contrôle'],
] as const)('separates the two sentences a new player reads first in %s', async (lang, words) => {
  expect((await render(lang)).replace(/<[^>]*>/g, '')).toContain(words)
})

it.each([
  ['en', 'Final exam: her 16 best pilots fly 16 new caves', 'Final exam · 16 pilots', 'Paused · Final exam', 'Final exam: 13 of 16 caves finished'],
  ['fr', 'Examen final\u00a0: ses 16 meilleurs pilotes volent dans 16 nouvelles grottes', 'Examen final · 16 pilotes', 'En pause · Examen final', 'Examen final\u00a0: 13 grottes réussies sur 16'],
] as const)('says in one line that the final exam runs and how it went in %s', async (lang, running, brief, halted, result) => {
  const session = selectBot(true)
  const text = (html: string, id: string, tag = 'p') => html.match(new RegExp(`<${tag}[^>]*data-testid="${id}".*?</${tag}>`, 's'))?.[0].replace(/<!--.*?-->|<[^>]*>/gs, '')
  // A screen reader hears the start and the result, at both sizes.
  const said = (html: string) => {
    expect(html).toMatch(/<span[^>]*role="status"[^>]*data-testid="exam-said"/)
    return text(html, 'exam-said', 'span')
  }
  session.phase = 'running'
  session.snapshot = { generation: 9, evaluated: 8, population: 16, done: false }
  expect(said(await render(lang))).toBe('')
  const exam = { pilots: 16, caves: 16, flown: 4 }
  session.phase = 'running'
  session.snapshot = { generation: 10, evaluated: 0, population: 16, done: true, exam }
  const wide = await render(lang), narrow = await small(lang)
  expect(text(wide, 'exam')).toBe(running)
  expect(text(narrow, 'exam')).toBe(brief)
  expect([said(wide), said(narrow)]).toEqual([running, running])
  for (const html of [wide, narrow]) {
    expect(html).toMatch(/<progress[^>]*value="4"[^>]*max="16"/)
    expect(html).not.toContain('data-testid="dock-generation"')
    expect(html).not.toContain('data-testid="exam-result"')
  }
  session.phase = 'paused'
  expect(text(await small(lang), 'exam')).toBe(halted)

  // Stopped early, it has no result.
  session.phase = 'done'
  const stopped = await render(lang)
  expect(said(stopped)).toBe('')
  for (const id of ['exam', 'exam-result']) expect(stopped).not.toContain(`data-testid="${id}"`)
  session.snapshot = { ...session.snapshot, exam: { ...exam, flown: 16, finishes: 13 } }
  expect(text(await render(lang), 'exam-result')).toBe(result)
  expect(await render(lang)).not.toContain('data-testid="exam"')
  // A phone has the result under Results, so the dock keeps its height when training ends.
  const phone = await small(lang)
  for (const id of ['exam', 'exam-result']) expect(phone).not.toContain(`data-testid="${id}"`)
  expect([said(await render(lang)), said(phone)]).toEqual([result, result])

  // After a reload nothing has just ended.
  session.phase = 'ready'
  expect(said(await render(lang))).toBe('')
})

it.each([
  ['en', 'Next level', 'pilots keep what they’ve learned', 'Next level continues from them with your current settings', 'first saved generation replaces the current pilots for good',
    'Resuming continues this level from the last complete generation', 'you can’t get the current pilots back', 'Resume this level', 'in this tab only'],
  ['fr', 'Niveau suivant', 'garde ses acquis', 'le niveau suivant part de ses pilotes entraînés, avec vos réglages actuels', 'première génération sauvegardée remplace définitivement les pilotes actuels',
    'La reprise continue ce niveau après la dernière génération terminée', 'les pilotes actuels seront perdus', 'Reprendre ce niveau', 'dans cet onglet uniquement'],
] as const)('explains what Next level builds on and replaces after completion, reload or failure in %s',
  async (lang, next, learned, onward, overwrite, resuming, lost, resume, tab) => {
    const session = selectBot(true)
    for (const phase of ['done', 'ready', 'failed'] as const) {
      session.phase = phase
      const html = await render(lang)
      expect(html).toContain(next)
      const notice = nextLevelNotice(html)
      for (const part of [learned, onward, overwrite]) expect(notice).toContain(part)
      // Said once, beside the warning. The dock doesn't repeat it.
      expect(html.split(learned)).toHaveLength(2)
      for (const part of [resume, resuming]) expect(notice).not.toContain(part)
    }

    selectBot(false)
    session.error = 'Worker unavailable'
    const failed = await render(lang)
    expect(failed).toContain('role="alert"')
    expect(failed).toContain(session.error)
    const notice = nextLevelNotice(failed)
    for (const part of [learned, resuming, overwrite, resume]) expect(notice).toContain(part)
    session.phase = 'cancelled'
    const stopped = nextLevelNotice(await render(lang))
    for (const part of [learned, resuming, lost, lang === 'en' ? 'also resume this level' : 'aussi reprendre ce niveau']) {
      expect(stopped).toContain(part)
    }
    for (const issue of ['conflict', 'incompatible'] as const) {
      session.memory = { ...session.memory, status: 'tab', issue, unsaved: ['a'] }
      const local = nextLevelNotice(await render(lang), 'tab')
      expect(local).toContain(tab)
      expect(local).toContain(lang === 'en' ? 'History can’t restore unsaved progress' : 'progression non enregistrée')
      expect(local).not.toContain(overwrite)
      expect(local).not.toContain(lang === 'en' ? 'automatically' : 'automatiquement')
    }
    expect(session.config).toMatchObject({ population: 16, weights: { time: -.5 } })
    expect(startTraining).not.toHaveBeenCalled()
  })

it.each([
  ['en', 'Nova’s pilots keep what they’ve learned.', 'Kite starts fresh, with random brains.', 'Your bot starts fresh', /better|improve|smarter/i],
  ['fr', 'Nova garde ses acquis', 'Kite part de zéro, avec des cerveaux aléatoires.', 'Votre bot part de zéro', /meilleur|progress|amélior/i],
] as const)('says by name whether training starts from learned pilots or random brains, without promising more, in %s',
  async (lang, learned, fresh, unnamed, promise) => {
    const words = async () => (await render(lang)).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ')
    const session = useSession()
    session.draftName = 'Kite'
    expect(await words()).toContain(fresh)
    session.draftName = ''
    expect(await words()).toContain(unnamed)
    // Until the saves are read, this could still be a trained bot.
    session.memory = { ...session.memory, status: 'loading' }
    expect(await words()).not.toContain(unnamed)
    selectBot(true)
    session.memory = { ...session.memory, selected: { ...session.memory.selected!, name: 'Nova' } }
    for (const done of [true, false]) {
      session.memory = { ...session.memory, selected: { ...session.memory.selected!, done } }
      expect(await words()).toContain(learned)
      expect(await words()).not.toMatch(promise)
    }
  })

it.each([
  ['en', 'latest generation is lost. Resuming continues this level from the last one that was kept', 'latest generation is lost. Next level continues from the last one that was kept',
    'keep what they’ve learned', 'last complete generation', 'The latest generation isn’t saved', 'you’ll lose it'],
  ['fr', 'a perdu sa dernière génération. La reprise continue ce niveau après la dernière qui a été gardée', 'a perdu sa dernière génération. Le niveau suivant part de la dernière qui a été gardée',
    'garde ses acquis', 'dernière génération terminée', 'La dernière génération n’est pas sauvegardée', 'vous la perdrez'],
] as const)('says that the latest generation is lost when training stops before the game could keep it in %s',
  async (lang, resuming, onward, learned, complete, unsaved, risk) => {
    for (const [done, words] of [[false, resuming], [true, onward]] as const) {
      const session = selectBot(done)
      session.phase = 'cancelled'
      session.checkpointMissed = true
      const html = await render(lang)
      const notice = nextLevelNotice(html)
      expect(notice).toContain(words)
      for (const part of [learned, complete]) expect(notice).not.toContain(part)
      expect(html).toContain(unsaved)
      expect(html).not.toContain(risk)
    }
    // While training runs, a later generation can still save it.
    useSession().phase = 'running'
    expect(await render(lang)).toContain(risk)
  })

it.each([
  ['en', 'A new run starts fresh, with random brains, and replaces these results.'],
  ['fr', 'Un nouvel essai part de zéro, avec des cerveaux aléatoires, et remplace ces résultats.'],
] as const)('tells a bot stopped before its first save that it starts over with random brains in %s', async (lang, words) => {
  const session = useSession()
  session.phase = 'cancelled'
  for (const missed of [false, true]) {
    session.checkpointMissed = missed
    const html = await render(lang)
    expect(html).toContain(words)
    expect(html).not.toContain('next-level-notice')
  }
  selectBot(false)
  expect(await render(lang)).not.toContain(words)
})

it.each([
  ['en', 'retry saving automatically', 'replaces this bot’s stored population', 'History keeps saved results only', 'in this tab only'],
  ['fr', 'réessayer la sauvegarde automatiquement', 'remplace la population enregistrée de ce bot', 'les résultats enregistrés', 'dans cet onglet uniquement'],
] as const)('warns about automatic retries until the selected bot’s save commits in %s',
  async (lang, automatic, replace, history, tab) => {
    const session = selectBot(true)
    for (const phase of ['done', 'failed'] as const) {
      session.phase = phase
      for (const issue of ['quota', undefined] as const) {
        session.memory = { ...session.memory, status: 'tab', issue, unsaved: ['a'] }
        const notice = nextLevelNotice(await render(lang), 'tab')
        for (const part of [automatic, replace, history]) expect(notice).toContain(part)
        expect(notice).not.toContain(tab)
      }
    }
    session.memory = { ...session.memory, status: 'saving', pending: true }
    const pending = await render(lang)
    expect(nextLevelNotice(pending, 'saving')).toContain(automatic)
    expect(pending).toMatch(/<button[^>]*data-testid="training-action"[^>]* disabled/)
    session.memory = { ...session.memory, status: 'saved', pending: false, unsaved: ['other'] }
    expect(nextLevelNotice(await render(lang))).not.toContain(automatic)
  })

it('omits the replacement notice on a fresh retry, during training and for incompatible saves', async () => {
  const session = useSession()
  session.phase = 'failed'
  const retry = await render('en')
  expect(retry).toContain('Try again')
  expect(retry).not.toContain('next-level-notice')
  selectBot(false)
  session.error = 'incompatible Pip checkpoint rules'
  expect(await render('en')).not.toContain('next-level-notice')
  session.error = ''
  for (const phase of ['running', 'paused'] as const) {
    session.phase = phase
    expect(await render('en')).not.toContain('next-level-notice')
  }
})

it.each([
  ['en', 'Review plan seed', 'Review training budget', 'Fix reward values before starting'],
  ['fr', 'Vérifier la graine du plan', 'Vérifier le budget d’entraînement', 'Corriger les récompenses avant de démarrer'],
] as const)('directs the player to the pending setup before rewards in %s', async (lang, seed, budget, rewards) => {
  const session = useSession()
  const disabled = /<button[^>]*data-testid="training-action"[^>]* disabled/
  for (const [pending, label] of [['seed', seed], ['budget', budget]] as const) {
    const fresh = await render(lang, pending)
    expect(fresh).toMatch(disabled)
    expect(fresh).toContain(`data-pending="${pending}"`)
    expect(fresh).toContain(label)
  }
  selectBot(false)
  const both = await render(lang, 'seed', true)
  expect(both).toMatch(disabled)
  expect(both).toContain('data-testid="fix-setup"')
  expect(both).not.toContain(rewards)
  expect(await render(lang, undefined, true)).toContain(rewards)
  expect(await render(lang)).not.toMatch(disabled)
  for (const phase of ['running', 'paused'] as const) {
    session.phase = phase
    const active = await render(lang, 'budget', true)
    expect(active).not.toMatch(disabled)
    expect(active).not.toContain('fix-setup')
    expect(active).not.toContain(rewards)
  }
})

const languages = ['en', 'fr'] as const
it.each(languages)('says when only the name keeps a new bot from training in %s', async lang => {
  const session = useSession()
  const disabled = /<button[^>]*data-testid="training-action"[^>]* disabled/
  const label = lang === 'en' ? 'Fix the bot’s name' : 'Corriger le nom du bot'
  const title = (html: string) => html.match(/<h1.*?<\/h1>/s)![0].replace(/<[^>]*>/g, '').trim().replace(/\s+/g, ' ')
  expect(title(await render(lang))).toBe(lang === 'en' ? 'Teach Pip to fly' : 'Entraînez Pip')
  for (const name of ['', '   ', 'x'.repeat(25), 'Nova\u200b']) {
    session.draftName = name
    const html = await render(lang, 'seed', true)
    expect(html).toMatch(disabled)
    expect(html).toContain(label)
    expect(title(html)).toBe(lang === 'en' ? 'Teach your bot to fly' : 'Entraînez votre bot')
    // One thing to fix at a time, and the name comes first.
    expect(html).not.toContain('fix-setup')
  }
  // A first run that ended before its first save leaves the name to edit.
  session.phase = 'cancelled'
  expect(await render(lang)).toContain(label)
  session.phase = 'ready'
  session.draftName = 'Nova'
  const named = await render(lang)
  expect(named).not.toMatch(disabled)
  expect(named).not.toContain(label)
  // A saved bot has a name of its own, whatever the empty field held.
  session.draftName = ''
  selectBot(true)
  expect(await render(lang)).not.toContain(label)
})

it('leads from the dock to the name field and says what a name needs', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const session = useSession()
  session.memory = { ...session.memory, guest: { status: 'empty', choices: [], archived: 0, memoryOnly: false } }
  session.draftName = ''
  const root = new Item(), panel = ref<InstanceType<typeof BotMemory>>()
  const app = renderer.createApp({ render: () => [
    h(BotMemory, { ref: panel, lang: 'en' }),
    h(RunControls, { lang: 'en', config: session.config, comparing: false, onFixName: () => panel.value!.nameBot() }),
  ] })
  app.component('RouterLink', { render: () => null })
  app.provide(ssrContextKey, {})
  app.mount(root)
  await nextTick()
  const by = (id: string) => root.find(item => item.props['data-testid'] === id)!
  const field = Object.assign(by('bot-name'), { select: vi.fn() })
  by('fix-name').props.onClick()
  // Selecting the text alone doesn't focus the field in every browser.
  expect(field.focus).toHaveBeenCalledOnce()
  expect(field.select).toHaveBeenCalledOnce()
  expect(field.props['aria-invalid']).toBe(true)
  expect(root.find(item => item.props.id === field.props['aria-describedby'])!.content).toContain('1–24 characters')
  app.unmount()
})

/** The words left on a phone. Drops each element with a class that the component's styles hide, whatever the condition. */
function onPhone(html: string) {
  const styles = readFileSync(new URL('RunControls.vue', import.meta.url), 'utf8').split('<style scoped>')[1]!
  const hidden = [...styles.matchAll(/\.([\w-]+)\s*\{[^}]*display:\s*none/g)].map(match => match[1]!)
  expect(hidden).toContain('hint')
  const open: boolean[] = []
  let text = ''
  for (const [, close, tag, attributes, words] of html.replace(/<!--.*?-->/gs, '').matchAll(/<(\/?)([\w-]+)([^>]*)>|([^<]+)/g)) {
    if (words) text += open.includes(true) ? '' : words
    else if (close) open.pop()
    else if (!['path', 'input', 'br'].includes(tag!) && !attributes!.endsWith('/')) {
      const classes = attributes!.match(/ class="([^"]*)"/)?.[1]!.split(' ') ?? []
      open.push(classes.some(name => hidden.includes(name)))
    }
  }
  expect(open).toEqual([])
  return text.replace(/\s+/g, ' ')
}

it.each([
  ['en', 'A new level replaces this save after one generation. You can also resume this level.', 'first saved generation replaces the current pilots for good',
    'To continue this level, choose Resume this level.', 'first successful save of the new level replaces', 'Any existing save stays unchanged'],
  ['fr', 'Un nouveau niveau remplacera la sauvegarde après une génération. Vous pouvez aussi reprendre ce niveau.', 'première génération sauvegardée remplace définitivement les pilotes actuels',
    'Pour continuer ce niveau, choisissez « Reprendre ce niveau ».', 'première sauvegarde du nouveau niveau remplace', 'La sauvegarde reste intacte'],
] as const)('keeps every replacement warning on a phone in %s', async (lang, interrupted, overwrite, recover, retry, tab) => {
  const phone = async () => onPhone(await small(lang))
  const session = selectBot(false)
  for (const phase of ['ready', 'cancelled'] as const) {
    session.phase = phase
    expect(await phone()).toContain(interrupted)
  }
  session.phase = 'failed'
  expect(await phone()).toContain(overwrite)
  expect(await phone()).toContain(recover)
  selectBot(true)
  for (const phase of ['ready', 'done'] as const) {
    session.phase = phase
    // With nothing at stake, the warning stands above the button that starts the level. Next level only leads there.
    expect(await small(lang)).toMatch(/<button[^>]*data-testid="training-action"[^>]* aria-haspopup="dialog"/)
    expect((await choice(lang)).split('data-testid="choice-train"')[0]).toContain(overwrite)
  }
  session.memory = { ...session.memory, status: 'tab', issue: 'quota', unsaved: ['a'] }
  expect(await phone()).toContain(retry)
  session.memory = { ...session.memory, issue: 'conflict' }
  expect(await phone()).toContain(tab)
})

it.each([
  ['en', 'Saving failed', 'Storage full', 'Another tab changed this bot', 'The latest generation isn’t saved', 'This browser doesn’t allow saves', 'If you close or reload this tab, you’ll lose it'],
  ['fr', 'La sauvegarde a échoué', 'Stockage saturé', 'Un autre onglet a modifié ce bot', 'La dernière génération n’est pas sauvegardée', 'Ce navigateur ne permet pas la sauvegarde', 'Si vous fermez ou actualisez cet onglet, vous l'],
] as const)('warns about unsaved progress during a run, while the bot panel is out of sight, in %s', async (lang, tab, quota, conflict, missed, memoryOnly, risk) => {
  const session = selectBot(false)
  const saved = session.memory
  const phone = async () => onPhone(await small(lang))
  for (const phase of ['running', 'paused', 'done'] as const) {
    session.phase = phase
    session.memory = saved
    session.checkpointMissed = false
    expect(await phone()).not.toContain(risk)
    for (const [issue, words] of [[undefined, tab], ['quota', quota], ['conflict', conflict]] as const) {
      session.memory = { ...saved, status: 'tab', issue, unsaved: ['a'] }
      expect(await phone()).toContain(words)
      expect(await phone()).toContain(risk)
    }
    // A retry keeps the warning until the browser has the save.
    session.memory = { ...saved, status: 'saving', unsaved: ['a'] }
    expect(await phone()).toContain(risk)
    session.memory = saved
    session.checkpointMissed = true
    expect(await phone()).toContain(missed)
    session.memory = { ...saved, status: 'tab', unsaved: ['a'], guest: { status: 'occupied', choices: [], archived: 0, memoryOnly: true } }
    expect(await phone()).toContain(memoryOnly)
  }
  // The open panel gives the same alert, with the retry button.
  const beside = await renderToString(h(RunControls, { lang, config: session.config, comparing: false, botOpen: true }))
  expect(beside).not.toContain('save-notice')
})

it.each([
  ['en', 'Couldn’t check this save', 'Another tab may have changed this bot', 'see what’s saved now', 'This tab keeps its unsaved progress', 'you’ll lose it', /No save was changed|Couldn’t read your saves/],
  ['fr', 'Sauvegarde à vérifier', 'peut-être changé dans un autre onglet', 'voir ce qui est enregistré maintenant', 'Cet onglet garde la progression non enregistrée', 'vous la perdrez', /Aucune sauvegarde n’a changé|Sauvegardes illisibles/],
] as const)('never claims the save is unchanged when a start is refused in %s', async (lang, title, why, latest, kept, risk, unchanged) => {
  const session = selectBot(false)
  const guest = { status: 'blocked' as const, choices: [], archived: 0, memoryOnly: false }
  session.memory = { ...session.memory, list: 'failed', guest }
  const html = await render(lang)
  expect(html).toContain('data-testid="dock-retry"')
  expect(html).not.toContain('save-notice')
  const refused = onPhone(await small(lang))
  for (const words of [title, why, latest]) expect(refused).toContain(words)
  expect(refused).not.toMatch(unchanged)
  for (const issue of [undefined, 'quota'] as const) {
    session.memory = { ...session.memory, status: 'tab', issue, unsaved: ['a'], guest }
    const unsaved = onPhone(await small(lang))
    for (const words of [title, why, kept, risk]) expect(unsaved).toContain(words)
    expect(unsaved).not.toContain(latest)
  }
})

it.each(['en', 'fr'] as const)('says what a reload loses after another tab changed the bot in %s', async lang => {
  const session = selectBot(false)
  session.memory = { ...session.memory, status: 'tab', issue: 'conflict', unsaved: ['a'], guest: { status: 'blocked', choices: [], archived: 0, memoryOnly: false } }
  const html = onPhone(await small(lang))
  // The other tab may have erased the bot, so nothing promises a saved version.
  expect(html).toContain(lang === 'fr' ? 'a modifié ou effacé ce bot. Rechargez la page pour voir ce qui est enregistré maintenant' : 'changed or erased this bot. Reload the page to see what’s saved now')
  expect(html).toContain(lang === 'fr' ? 'progression non enregistrée de cet onglet sera perdue' : 'unsaved progress will be lost')
})

it.each(['en', 'fr'] as const)('asks where to go next on a phone before it replaces pilots, and warns out loud as soon as something is at stake, in %s', async lang => {
  const session = selectBot(true)
  const saved = session.memory
  const parts = async () => {
    const html = await small(lang), dock = html.indexOf('data-testid="dock"')
    const action = html.match(/<button[^>]*data-testid="training-action"[^>]*>/)![0]
    // Every state asks, so no single tap on this screen replaces a brain.
    expect(action).toContain('aria-haspopup="dialog"')
    return { above: html.slice(0, dock), dock: html.slice(dock), described: action.match(/aria-describedby="([^"]+)"/)?.[1] }
  }
  for (const phase of ['ready', 'done', 'cancelled'] as const) {
    session.phase = phase
    const { above, dock, described } = await parts()
    expect(above).not.toMatch(/next-level-notice|<strong|data-tone/)
    expect(dock).not.toContain('next-level-notice')
    // The button describes itself with words that are really there.
    expect(described).toBeUndefined()
  }
  const loud: [string, () => void][] = [
    ['an unfinished level', () => { selectBot(false) }],
    ['a failed run', () => { session.phase = 'failed' }],
    ['a lost generation', () => { session.checkpointMissed = true }],
    ['a full disk', () => { session.memory = { ...saved, status: 'tab', issue: 'quota', unsaved: ['a'] } }],
    ['another tab', () => { session.memory = { ...saved, status: 'tab', issue: 'conflict', unsaved: ['a'] } }],
    ['a save on its way', () => { session.memory = { ...saved, status: 'saving', unsaved: ['a'] } }],
  ]
  for (const [name, arrange] of loud) {
    session.memory = saved
    session.phase = 'done'
    session.checkpointMissed = false
    arrange()
    const { above, dock, described } = await parts()
    expect(above, name).toMatch(/next-level-notice.*<strong/s)
    expect(above, name).toContain(` id="${described}"`)
    expect(dock, name).not.toContain('next-level-notice')
  }
})

it.each([['en', 'Teach Pip to fly'], ['fr', 'Entraînez Pip']] as const)('gives a phone one thing to do at a time in %s', async (lang, teach) => {
  const session = useSession()
  session.memory = { ...session.memory, status: 'local', guest: { status: 'empty', choices: [], archived: 0, memoryOnly: false } }
  const buttons = (html: string) => [...html.matchAll(/<button.*?<\/button>/gs)].map(([button]) => button.replace(/<[^>]*>/g, '').trim().replace(/\s+/g, ' '))
  const first = await small(lang)
  expect(buttons(first)).toEqual([teach])
  expect(first).toContain('the plan')
  expect(first).not.toMatch(/openers|the doors/)
  session.phase = 'running'
  const running = await small(lang)
  expect(running).toContain('the doors')
  expect(running).not.toContain('the plan')
  // A thumb beside Pause can't end the training.
  expect(running).not.toContain('data-testid="training-stop"')
  expect(buttons(running)).toHaveLength(1)
  session.phase = 'paused'
  expect(await small(lang)).toContain('data-testid="training-stop"')
  // A large screen shows both all the time.
  session.phase = 'running'
  expect(await render(lang)).toContain('data-testid="training-stop"')
})

/** The buttons on a page, pressed by a finger that keeps its own time. */
async function pressable(compact: boolean) {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('document', { activeElement: undefined, body: undefined })
  const clock = useClock(), comparing = ref(false), recover = vi.fn(), choose = vi.fn(), blinks = vi.fn(), root = new Item()
  const app = renderer.createApp({ render: () => h(RunControls, {
    lang: 'en', config: defaultConfig(), comparing: comparing.value, compact, onCompare: () => { comparing.value = true }, onRecover: recover, onChoose: choose,
  }) })
  app.provide(ssrContextKey, {})
  app.mount(root)
  await nextTick()
  const button = (name: string) => root.find(item => item.tag === 'button' && item.content.trim() === name)
  return {
    root, recover, choose, button, clock, blinks,
    async press(name: string, time: number) {
      clock.to(time)
      const target = button(name)
      expect(target, name).toBeTruthy()
      expect(target!.props.disabled, name + ' looks off').toBeFalsy()
      target!.props.onClick({ currentTarget: { animate: () => blinks(name) } })
      await nextTick()
      await nextTick()
    },
    close() { app.unmount(); clock.restore(); vi.unstubAllGlobals() },
  }
}

it.each([['a phone', true], ['a computer', false]] as const)('never starts Next level with the second tap on Compare flights on %s', async (_, compact) => {
  const session = selectBot(true), start = session.start = vi.fn()
  session.phase = 'done'
  session.snapshot = { generation: 10, comparison: {} } as never
  const page = await pressable(compact)
  // A phone asks where to first. A computer has the plan beside the button.
  const [next, other] = compact ? [page.choose, start] : [start, page.choose]
  await page.press('Compare flights', 2000)
  expect(page.button('Compare flights')).toBeUndefined()
  // A slow phone can freeze right then, and hand over the second tap long after it was made.
  page.clock.freeze(2600)
  await page.press('Next level', performance.now())
  expect(next).not.toHaveBeenCalled()
  // An ignored press doesn't move the focus to Next level either.
  const focuses = () => {
    const press = { preventDefault: vi.fn() }
    page.root.find(item => item.props.class === 'actions')!.props.onMousedown(press)
    return !press.preventDefault.mock.calls.length
  }
  // Next level now stands where the finger is, and has only just come into sight.
  for (const time of [4700, 4850, 5050]) await page.press('Next level', time)
  expect(focuses()).toBe(false)
  expect(next).not.toHaveBeenCalled()
  // It says so each time.
  expect(page.blinks.mock.calls).toEqual(Array(4).fill(['Next level']))
  await page.press('Next level', 5150)
  expect(focuses()).toBe(true)
  expect(next).toHaveBeenCalledTimes(1)
  expect(other).not.toHaveBeenCalled()
  expect(page.blinks).toHaveBeenCalledTimes(4)
  page.close()
})

it.each([['a phone', true], ['a computer', false]] as const)('neither stops nor resumes with the second tap on Pause on %s', async (_, compact) => {
  const session = selectBot(false), cancel = session.cancel = vi.fn(), resume = session.resume = vi.fn()
  session.pause = vi.fn(() => { session.phase = 'paused' })
  session.phase = 'running'
  const page = await pressable(compact)
  await page.press('Pause training', 2000)
  expect(session.phase).toBe('paused')
  await page.press('Stop', 2200)
  await page.press('Resume', 2300)
  expect(cancel).not.toHaveBeenCalled()
  expect(resume).not.toHaveBeenCalled()
  await page.press('Stop', 2600)
  expect(cancel).toHaveBeenCalledTimes(1)
  expect(page.blinks).not.toHaveBeenCalled()
  page.close()
})

it.each([['a phone', true], ['a computer', false]] as const)('never resumes a level with the second tap on Compare flights on %s', async (_, compact) => {
  // The level that was stopped would bring back its own rewards, in place of those set for the next one.
  const session = selectBot(false)
  session.phase = 'cancelled'
  session.snapshot = { generation: 4, comparison: {} } as never
  const page = await pressable(compact)
  await page.press('Compare flights', 2000)
  expect(page.button('Compare flights')).toBeUndefined()
  page.clock.freeze(600)
  await page.press('Resume this level', performance.now())
  await page.press('Resume this level', performance.now() + 150)
  expect(page.recover).not.toHaveBeenCalled()
  expect(page.blinks.mock.calls).toEqual(Array(2).fill(['Resume this level']))
  await page.press('Resume this level', performance.now() + 500)
  expect(page.recover).toHaveBeenCalledTimes(1)
  page.close()
})

it.each([
  ['a phone', true, false], ['a phone', true, true], ['a computer', false, false], ['a computer', false, true],
] as const)('opens no comparison with the second tap on Train when the level is over that fast on %s (compact: %s, still saving: %s)', async (_, compact, saving) => {
  const session = selectBot(true), { memory } = session
  session.memory = { ...memory, guest: slot('occupied') }
  session.phase = 'running'
  const page = await pressable(compact)
  page.clock.to(2000)
  session.phase = 'done'
  session.snapshot = { generation: 1, comparison: {} } as never
  if (saving) session.memory = { ...memory, status: 'saving', saving: true, pending: true, guest: slot('occupied') }
  await nextTick()
  for (const time of [2020, 2150, 2499]) await page.press('Compare flights', time)
  expect(page.button('Compare flights'), 'it is still there').toBeTruthy()
  // The end of the save moves Next level's half second, but Compare has been in sight all along.
  session.memory = { ...memory, guest: slot('occupied') }
  await nextTick()
  await page.press('Compare flights', 2500)
  expect(page.button('Compare flights')).toBeUndefined()
  page.close()
})

it.each(['Stop', 'Resume', 'Pause training'])('takes %s half a second after it was drawn, also on a page that keeps freezing', async name => {
  const session = selectBot(false), pressed = vi.fn()
  for (const way of ['cancel', 'resume', 'pause'] as const) session[way] = pressed
  session.phase = 'done'
  const page = await pressable(false)
  session.phase = name === 'Pause training' ? 'running' : 'paused'
  await nextTick()
  // One freeze right at the change, and one just before the press.
  page.clock.freeze(300)
  page.clock.pass(50)
  page.clock.freeze(400)
  await page.press(name, performance.now())
  expect(pressed).not.toHaveBeenCalled()
  page.clock.freeze(50)
  await page.press(name, performance.now())
  expect(pressed).toHaveBeenCalledTimes(1)
  page.close()
})

const slot = (status: 'occupied' | 'checking' | 'empty') => ({ status, choices: [], archived: 0, memoryOnly: false })
it.each([100, 300, 420, 499, 800])('pauses nothing with the second tap on Train when the storage takes %i ms', async check => {
  const session = selectBot(true), pause = session.pause = vi.fn(), { memory } = session
  session.memory = { ...memory, guest: slot('occupied') }
  session.phase = 'done'
  const page = await pressable(true)
  // Train is in the choice over these buttons. The save is checked, and only then the level runs.
  page.clock.to(2000)
  session.memory = { ...memory, guest: slot('checking') }
  await nextTick()
  page.clock.to(2000 + check)
  session.memory = { ...memory, guest: slot('occupied') }
  session.phase = 'running'
  await nextTick()
  for (const gap of [20, 200, 499]) await page.press('Pause training', 2000 + check + gap)
  expect(pause).not.toHaveBeenCalled()
  await page.press('Pause training', 2000 + check + 500)
  expect(pause).toHaveBeenCalledTimes(1)
  page.close()
})

it('pauses nothing with the second tap on Train when a busy page draws Pause late', async () => {
  const session = selectBot(true), pause = session.pause = vi.fn()
  session.phase = 'done'
  const page = await pressable(true)
  page.clock.drawing(false)
  session.phase = 'running'
  await nextTick()
  // The page has the button long before the player sees it.
  page.clock.pass(400)
  page.clock.drawing(true)
  const drawn = performance.now()
  for (const gap of [20, 200, 499]) await page.press('Pause training', drawn + gap)
  expect(pause).not.toHaveBeenCalled()
  await page.press('Pause training', drawn + 500)
  expect(pause).toHaveBeenCalledTimes(1)
  page.close()
})

it.each([100, 420, 800, 3000])('tries only once with a double tap on Try again when the storage takes %i ms', async check => {
  // A new bot, on a device that lets no training worker start.
  const session = useSession(), { memory } = session, start = session.start = vi.fn()
  session.memory = { ...memory, guest: slot('empty') }
  session.phase = 'failed'
  const page = await pressable(false)
  await page.press('Try again', 2000)
  expect(start).toHaveBeenCalledTimes(1)
  session.memory = { ...memory, guest: slot('checking') }
  await nextTick()
  page.clock.to(2000 + check)
  // It failed again, so the same button is back.
  session.memory = { ...memory, guest: slot('empty') }
  await nextTick()
  for (const gap of [20, 200, 480]) await page.press('Try again', 2000 + check + gap)
  expect(start).toHaveBeenCalledTimes(1)
  expect(page.blinks).toHaveBeenCalledTimes(3)
  await page.press('Try again', 2000 + check + 550)
  expect(start).toHaveBeenCalledTimes(2)
  page.close()
})

it.each([true, false])('starts nothing with the second tap on Stop when the last save takes its time, on a phone: %s', async compact => {
  for (const wait of [100, 420, 800]) for (const [name, done] of [['Resume this level', false], ['Next level', true]] as const) {
    setActivePinia(createPinia())
    const session = selectBot(done), start = session.start = vi.fn(), { memory } = session
    session.memory = { ...memory, status: 'saving', saving: true, pending: true, guest: slot('occupied') }
    session.phase = 'paused'
    const page = await pressable(compact)
    await page.press('Stop', 2000)
    expect(session.phase).toBe('cancelled')
    page.clock.to(2000 + wait)
    session.memory = { ...memory, guest: slot('occupied') }
    await nextTick()
    if (compact && done) {
      // A phone only asks, so this one could be pressed all the time. No other button came with the save.
      await page.press(name, Math.max(2500, 2000 + wait + 50))
      expect(page.choose, name + ' ' + wait).toHaveBeenCalledTimes(1)
      page.close()
      continue
    }
    // Only now the buttons have their final places.
    await page.press(name, 2000 + wait + 50)
    await page.press(name, 2000 + wait + 480)
    for (const act of [page.recover, page.choose, start]) expect(act, name + ' ' + wait).not.toHaveBeenCalled()
    expect(page.blinks).toHaveBeenCalledTimes(2)
    await page.press(name, 2000 + wait + 560)
    expect([page.recover, page.choose, start].reduce((sum, act) => sum + act.mock.calls.length, 0), name + ' ' + wait).toBe(1)
    page.close()
  }
})

it('asks about the next level on a phone only when the bot can fly and nothing in its plan is unfinished', async () => {
  const session = selectBot(true), { memory } = session
  session.phase = 'done'
  const off = async (props: { pendingSetup?: 'seed'; invalidRewards?: boolean } = {}) => {
    const html = await renderToString(h(RunControls, { lang: 'en', config: session.config, comparing: false, compact: true, ...props }))
    return html.match(/<button[^>]*data-testid="training-action"[^>]*>/)![0].includes(' disabled')
  }
  expect(await off()).toBe(false)
  // A save on its way holds back Train, not the question.
  session.memory = { ...memory, status: 'saving', pending: true }
  expect(await off()).toBe(false)
  session.memory = memory
  expect(await off({ pendingSetup: 'seed' })).toBe(true)
  expect(await off({ invalidRewards: true })).toBe(true)
  // The engine refuses this save, so no level can build on it.
  session.phase = 'failed'
  session.error = 'incompatible Pip checkpoint rules'
  expect(await off()).toBe(true)
})

it('takes Pause right after a new bot is saved for the first time', async () => {
  const session = selectBot(false), pause = session.pause = vi.fn(), selected = session.memory.selected
  const memory = (status: 'empty' | 'occupied') => { session.memory = { ...session.memory, guest: { status, choices: [], archived: 0, memoryOnly: false }, selected: status === 'empty' ? undefined : selected } as never }
  memory('empty')
  session.phase = 'running'
  const page = await pressable(true)
  await page.press('Pause training', 2000)
  // The save arrives after the first generation. No button has moved.
  memory('occupied')
  await nextTick()
  await page.press('Pause training', 2150)
  expect(pause).toHaveBeenCalledTimes(2)
  page.close()
})

it('starts nothing with a tap that was meant for Pause or Stop', async () => {
  const session = selectBot(true), start = session.start = vi.fn()
  session.phase = 'running'
  const page = await pressable(true)
  // The level ends by itself, with the finger on its way to Pause.
  session.phase = 'done'
  await nextTick()
  await page.press('Next level', 1120)
  expect(page.choose).not.toHaveBeenCalled()
  // A stopped level offers to go on where Stop was.
  selectBot(false)
  session.cancel = vi.fn(() => { session.phase = 'cancelled' })
  session.phase = 'paused'
  await nextTick()
  await page.press('Stop', 3000)
  await page.press('Resume this level', 3200)
  await page.press('Next level', 3300)
  expect(page.recover).not.toHaveBeenCalled()
  expect(page.choose).not.toHaveBeenCalled()
  expect(start).not.toHaveBeenCalled()
  await page.press('Resume this level', 3600)
  expect(page.recover).toHaveBeenCalledTimes(1)
  page.close()
})

it('starts nothing with the second tap on Try again', async () => {
  const session = selectBot(true), start = session.start = vi.fn(), { memory } = session
  const guest = { choices: [], archived: 0, memoryOnly: false }
  session.memory = { ...memory, list: 'failed', guest: { ...guest, status: 'blocked' } }
  session.retryList = vi.fn(async () => { session.memory = { ...memory, guest: { ...guest, status: 'occupied' } }; return true })
  const page = await pressable(true)
  await page.press('Try again', 2000)
  await page.press('Next level', 2250)
  expect(page.choose).not.toHaveBeenCalled()
  await page.press('Next level', 2600)
  expect(page.choose).toHaveBeenCalledTimes(1)
  expect(start).not.toHaveBeenCalled()
  page.close()
})

it('presses once for a key that is held down', async () => {
  selectBot(true).phase = 'done'
  const page = await pressable(true), actions = page.root.find(item => item.props.class === 'actions')!
  for (const [repeat, presses] of [[false, true], [true, false]] as const) {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Enter', repeat })
    actions.props.onKeydown(event)
    expect(!event.defaultPrevented).toBe(presses)
  }
  page.close()
})

it.each([['en', 'Open Bot'], ['fr', 'Ouvrir Bot']] as const)('gives a phone the button that its message about an unusable save names in %s', async (lang, open) => {
  selectBot(false)
  useSession().error = 'incompatible Pip checkpoint rules'
  const notice = (html: string) => html.match(/<p class="notice"[^>]*>.*?<\/p>/s)?.[0] ?? ''
  const phone = notice(await small(lang))
  expect(phone).toMatch(/role="alert"/)
  expect(phone).toMatch(new RegExp(`<button[^>]*data-testid="notice-bot"[^>]*>${open}</button>`))
  // A large screen has the bot's own button in the same place all the time.
  expect(notice(await render(lang))).not.toContain('<button')
})
