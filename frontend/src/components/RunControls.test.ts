import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { startTraining } from '../runtime'
import { useSession } from '../session'
import { defaultConfig, type Lang } from '../types'
import RunControls from './RunControls.vue'

vi.mock('../runtime', () => ({ startTraining: vi.fn() }))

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

function nextLevelNotice(html: string, state = 'saved') {
  const notice = html.match(/<span[^>]*data-testid="next-level-notice"[^>]*>.*?<\/span>/s)?.[0]
  const id = notice?.match(/ id="([^"]+)"/)?.[1]
  expect(id).toBeTruthy()
  const action = html.match(/<button[^>]*data-testid="training-action"[^>]*>/)?.[0]
  expect(action).toContain(`aria-describedby="${id}"`)
  expect(action).toContain(`data-state="${state}"`)
  return notice
}

it.each([
  ['en', 'Next level', 'learned population', 'current settings', 'first saved generation replaces the previous population',
    'History keeps results only', 'Resume this level', 'in this tab only'],
  ['fr', 'Niveau suivant', 'population entraînée', 'réglages actuels', 'première génération sauvegardée remplace la population précédente',
    'L’historique ne garde que les résultats', 'Reprendre ce niveau', 'dans cet onglet uniquement'],
] as const)('explains what Next level replaces after completion, reload or failure in %s',
  async (lang, next, learned, settings, overwrite, history, resume, tab) => {
    const session = selectBot(true)
    for (const phase of ['done', 'ready', 'failed'] as const) {
      session.phase = phase
      const html = await render(lang)
      expect(html).toContain(next)
      const notice = nextLevelNotice(html)
      for (const part of [learned, settings, overwrite, history]) expect(notice).toContain(part)
      expect(notice).not.toContain(resume)
    }

    selectBot(false)
    session.error = 'Worker unavailable'
    const failed = await render(lang)
    expect(failed).toContain('role="alert"')
    expect(failed).toContain(session.error)
    const notice = nextLevelNotice(failed)
    for (const part of [overwrite, history, resume]) expect(notice).toContain(part)
    session.phase = 'cancelled'
    const stopped = nextLevelNotice(await render(lang))
    for (const part of [learned, history, lang === 'en' ? 'resume it in Bot memory' : 'reprendre ce niveau dans Mémoire du bot']) {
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
