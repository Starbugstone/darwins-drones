import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { h, nextTick, ref, ssrContextKey } from 'vue'
import { renderToString } from 'vue/server-renderer'
import CardSlots from '../cards/CardSlots.vue'
import { startTraining } from '../runtime'
import { useSession } from '../session'
import SimpleChoice from '../setup/SimpleChoice.vue'
import { settling } from '../shell/settled'
import { useClock } from '../shell/testClock'
import { defaultConfig, type Lang } from '../types'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import ChoiceSheet from './ChoiceSheet.vue'
import Sheet from './Sheet.vue'
import StartFix from './StartFix.vue'
import StartLevel from './StartLevel.vue'

vi.mock('../runtime', () => ({ startTraining: vi.fn() }))

beforeEach(() => {
  setActivePinia(createPinia())
  // A sheet looks for the focus as soon as it opens.
  vi.stubGlobal('document', { activeElement: undefined, body: undefined, getElementById: () => null, querySelector: () => null })
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

function selectBot(done: boolean) {
  const session = useSession()
  const selected = { id: 'a', name: 'Nova', seed: 8, total: 14, revision: 5, updated: 500, done, config: defaultConfig(), generation: done ? 10 : 2, history: [], size: 1 }
  session.memory = { selected, id: 'a', bots: [selected], status: 'saved' }
  session.phase = done ? 'done' : 'cancelled'
  return session
}

type Props = { pendingSetup?: 'seed' | 'budget'; invalidRewards?: boolean; disabled?: boolean }
const render = (lang: Lang, props: Props = {}) => renderToString(h(ChoiceSheet, { open: true, lang, config: useSession().config, disabled: false, ...props }))
const words = (html: string) => html.replace(/<!--.*?-->/gs, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
const train = (html: string) => html.match(/<button[^>]*data-testid="choice-train".*?<\/button>/s)![0]
const disabled = /^<button[^>]* disabled/

/** What stands between the questions and the button, and belongs to that button for a screen reader too. */
function price(html: string) {
  const id = train(html).match(/aria-describedby="([^"]+)"/)?.[1]
  const [, text] = html.match(new RegExp(`<p id="${id}"[^>]*>(.*?)</p>`, 's')) ?? []
  expect(text).toBeTruthy()
  // In the part of the sheet that never scrolls, before the button.
  const foot = html.slice(html.indexOf('class="sheet-foot'))
  expect(foot.indexOf(`id="${id}"`)).toBeGreaterThan(0)
  expect(foot.indexOf(`id="${id}"`)).toBeLessThan(foot.indexOf('data-testid="choice-train"'))
  return words(text!)
}

it.each([
  ['en', {
    kept: 'The first saved generation replaces the current pilots for good.',
    interrupted: 'A new level replaces this save after one generation. You can also resume this level.', lost: 'Once a new level saves, you can’t get the current pilots back.',
    recover: 'To continue this level, choose Resume this level.', missed: 'Nova’s latest champion is lost.',
    retry: 'The first successful save of the new level replaces this bot’s stored population, if any.', tab: 'Any existing save stays unchanged.',
  }],
  ['fr', {
    kept: 'La première génération sauvegardée remplace définitivement les pilotes actuels.',
    interrupted: 'Un nouveau niveau remplacera la sauvegarde après une génération. Vous pouvez aussi reprendre ce niveau.', lost: 'Dès la première sauvegarde du nouveau niveau, les pilotes actuels seront perdus.',
    recover: 'Pour continuer ce niveau, choisissez « Reprendre ce niveau ».', missed: 'Nova a perdu sa dernière championne.',
    retry: 'La première sauvegarde du nouveau niveau remplace la population enregistrée de ce bot, s’il en a une.', tab: 'La sauvegarde reste intacte.',
  }],
] as const)('says above Train what the new level replaces, whatever the state of the save, in %s', async (lang, says) => {
  const session = selectBot(true), saved = session.memory
  for (const phase of ['ready', 'done', 'cancelled'] as const) {
    session.phase = phase
    expect(price(await render(lang))).toBe(says.kept)
  }
  selectBot(false)
  expect(price(await render(lang))).toBe(says.interrupted + ' ' + says.lost)
  session.phase = 'failed'
  expect(price(await render(lang))).toBe(says.kept + ' ' + says.recover)
  session.memory = saved
  session.phase = 'done'
  session.checkpointMissed = true
  expect(price(await render(lang)).replace('Nova ’s', 'Nova’s')).toContain(says.missed)
  session.checkpointMissed = false
  for (const [memory, text] of [
    [{ status: 'tab', issue: 'quota' }, says.retry], [{ status: 'saving' }, says.retry], [{ status: 'tab', issue: 'conflict' }, says.tab],
  ] as const) {
    session.memory = { ...saved, ...memory, unsaved: ['a'] }
    const html = await render(lang)
    expect(price(html)).toContain(text)
    // The unsaved progress itself is said first, before the questions.
    expect(html.indexOf('data-testid="sheet-save-notice"')).toBeGreaterThan(0)
    expect(html.indexOf('data-testid="sheet-save-notice"')).toBeLessThan(html.indexOf('<legend'))
  }
})

it('hides no word of the choice on any screen', () => {
  for (const file of ['./ChoiceSheet.vue', './StartFix.vue', './StartLevel.vue', '../setup/SimpleChoice.vue', '../cards/CardSlots.vue']) {
    expect(readFileSync(new URL(file, import.meta.url), 'utf8'), file).not.toMatch(/display:\s*none|visibility:\s*hidden/)
  }
})

it.each([
  ['en', 'Let’s practise!', 'Teach Pip to fly', 'Start training', 'Where next?', 'Train', 'A new run starts fresh, with random brains, and replaces these results.'],
  ['fr', 'On s’entraîne !', 'Entraînez Pip', 'Démarrer', 'Où aller ensuite ?', 'Entraîner', 'Un nouvel essai part de zéro, avec des cerveaux aléatoires, et remplace ces résultats.'],
] as const)('has nothing to replace on a first visit in %s', async (lang, first, teach, start, again, more, fresh) => {
  const session = useSession()
  session.draftName = 'Pip'
  const html = await render(lang)
  expect(words(html.match(/<h2.*?<\/h2>/s)![0]).replace(/\u00a0/g, ' ')).toBe(first)
  expect(words(train(html))).toBe(teach)
  expect(train(html)).not.toMatch(/aria-describedby| disabled/)
  expect(html).not.toContain('next-level-notice')
  session.draftName = ''
  const nameless = await render(lang)
  expect(words(train(nameless))).toBe(start)
  expect(train(nameless)).toMatch(disabled)
  expect(nameless).toContain('data-testid="fix-name"')
  // Stopped before the first save: there are results, and no pilots to go on from.
  session.draftName = 'Pip'
  session.phase = 'cancelled'
  expect(price(await render(lang))).toBe(fresh)
  selectBot(true)
  const returning = await render(lang)
  expect(words(returning.match(/<h2.*?<\/h2>/s)![0]).replace(/\u00a0/g, ' ')).toBe(again)
  expect(words(train(returning))).toBe(more)
})

it('keeps Train off while something is missing, and offers the one thing to fix', async () => {
  const session = selectBot(true), saved = session.memory
  expect(train(await render('en'))).not.toMatch(disabled)
  for (const [props, fix] of [
    [{ pendingSetup: 'seed' }, 'data-pending="seed"'], [{ pendingSetup: 'budget', invalidRewards: true }, 'data-pending="budget"'], [{ invalidRewards: true }, 'Fix reward values before starting'],
  ] as const) {
    const html = await render('en', props)
    expect(train(html)).toMatch(disabled)
    expect(html).toContain(fix)
    expect(html.match(/class="fix"/g)).toHaveLength(1)
  }
  // A save on its way can still change what the next level starts from.
  session.memory = { ...saved, status: 'saving', pending: true }
  const waiting = await render('en')
  expect(train(waiting)).toMatch(disabled)
  expect(waiting).not.toContain('class="fix"')
})

it('starts only with Train, and never with the tap that opened it', async () => {
  for (const [component, file] of [[ChoiceSheet, './ChoiceSheet.vue'], [Sheet, './Sheet.vue'], [StartFix, './StartFix.vue'], [StartLevel, './StartLevel.vue'], [SimpleChoice, '../setup/SimpleChoice.vue'], [CardSlots, '../cards/CardSlots.vue']] as const) useBrowserTemplate(component, new URL(file, import.meta.url))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const session = selectBot(true), clock = useClock(), root = new Item(), asked: string[] = [], open = ref(false)
  const app = renderer.createApp({ render: () => h(ChoiceSheet, {
    open: open.value, lang: 'en', config: session.config, disabled: false, onTrain: () => { asked.push('train') }, onPlan: () => { asked.push('plan') }, onCards: () => { asked.push('cards') }, onClose: () => { asked.push('close') },
  }) })
  app.provide(ssrContextKey, {})
  app.mount(root)
  open.value = true
  await nextTick()
  const sheet = root.find(item => item.props.role === 'dialog')!
  const press = (button: Item) => {
    const event = { detail: 1, clientX: 180, clientY: 690, preventDefault: vi.fn(), stopPropagation: vi.fn() }
    sheet.props.onClickCapture(event)
    if (!event.stopPropagation.mock.calls.length) button.props.onClick(event)
  }
  const button = root.find(item => item.props['data-testid'] === 'choice-train')!
  clock.pass(settling - 50)
  press(button)
  expect(asked).toEqual([])
  clock.pass(100)
  press(button)
  press(root.find(item => item.props.id === 'open-full-plan')!)
  press(root.find(item => item.props.id === 'open-cards')!)
  expect(asked).toEqual(['train', 'plan', 'cards'])
  // Training.vue closes the sheet and starts the level.
  expect(startTraining).not.toHaveBeenCalled()
  app.unmount()
  clock.restore()
})
