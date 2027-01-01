import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope, h, reactive, shallowRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { defaultConfig, type Config, type Snapshot } from '../types'
import { startTraining } from '../runtime'
import { listBots, loadBot, saveBot, type BotMeta, type BotSave } from '../bot-store'
import { useSession } from '../session'
import BotMemory from '../components/BotMemory.vue'
import RunControls from '../components/RunControls.vue'
import { botName, screensFor } from './memory'
import { useTabWarning } from './tabWarning'
import { namedLook, portraitLabel } from './look'
import { useTrainingLook } from './trainingLook'
import { shownLook, type Access } from '../workshop/entitlements'
import { grants, useTestGrants } from '../workshop/testGrants'

vi.mock('../runtime', () => ({ startTraining: vi.fn() }))
// This adapter exercises a library without a guest limit. The real guest
// adapter and its session contract are exercised by bot-store/guest.test.ts.
vi.mock('../bot-store', () => ({ listBots: vi.fn(), loadBot: vi.fn(), saveBot: vi.fn() }))

const start = vi.mocked(startTraining)
const saves = new Map<string, BotSave>()
const workshop = { name: 'Guest', palette: 'mint', expression: 'wink', accessory: 'crown' }
const config: Config = {
  ...defaultConfig(), generations: 3, style: 'custom',
  route: { version: 4, seed: 91, screens: 2, picks: [4, 0] },
  sections: [
    { shape: 'rise', difficulty: 'easy' }, { shape: 'dip', difficulty: 'medium' },
  ],
}
const step = (generation: number, done = false): Snapshot => ({
  generation, evaluated: 0, population: 256, done,
  summary: { best: 7, median: 4, completion: 0, progress: .2, meanHp: 1, terms: { time: -1 } },
})
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
const record = (id: string, marker: number): BotSave => ({
  id, name: 'Pip', seed: 8, total: 14, revision: 5, updated: 500, done: false,
  config, generation: 2, history: [step(1), step(2)], size: 1, bytes: Uint8Array.of(marker),
})
function complete(generation: number, marker: number, done = false) {
  const update = step(generation, done)
  const [, , receive, , memory] = start.mock.calls.at(-1)!
  memory!.onCheckpoint(Uint8Array.of(marker), update)
  receive(update)
}
async function commit(bot: BotSave) {
  const saved = structuredClone(bot)
  if (saved.revision !== (saves.get(saved.id)?.revision ?? 0)) throw new Error('conflict')
  saved.revision++
  saves.set(bot.id, saved)
  return saved
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  saves.clear()
  start.mockReturnValue({ setVisible: vi.fn(), setPace: vi.fn(), pause: vi.fn(), resume: vi.fn(), stop: vi.fn() })
  vi.mocked(listBots).mockImplementation(async () => Array.from(saves.values(), ({ bytes: _, ...meta }) => meta))
  vi.mocked(loadBot).mockImplementation(async id => saves.get(id))
  vi.mocked(saveBot).mockImplementation(commit)
})

it.each([
  [0, 2], [4, 2], [5, 3], [9, 3], [10, 4], [14, 4], [15, 5], [19, 5], [20, 6], [101, 6],
])('allows a bot with %i completed lifetime generations up to %i screens', (total, limit) => {
  expect(screensFor(total)).toBe(limit)
})

it('clamps a stale draft per bot, unlocks only future levels and reloads the committed total', async () => {
  const long: Config = {
    ...config, route: { version: 4, seed: 103, screens: 6, picks: [0, 4, 1, 3, 2, 4] },
    sections: Array.from({ length: 6 }, () => ({ shape: 'arch', difficulty: 'hard', hazard: 'ice' } as const)),
  }
  saves.set('a', { ...record('a', 8), config: long, total: 20 })
  saves.set('b', { ...record('b', 9), total: 4 })
  const session = useSession()
  await session.chooseBot()
  expect(session.maxScreens).toBe(6)
  expect(session.config.route).toEqual(long.route)
  const stale = session.config
  await session.chooseBot('')
  expect(session.maxScreens).toBe(2)
  expect(session.config.style).toBe('chamber')
  expect(session.config.route?.screens).toBe(2)
  expect(session.config.sections).toBeUndefined()
  await session.chooseBot('b')
  expect(session.maxScreens).toBe(2)
  session.start(stale)
  expect(session.plan?.route).toEqual({ version: 4, seed: 103, screens: 2, picks: [0, 4] })
  expect(session.plan?.sections).toHaveLength(2)
  expect(session.config.route).toEqual(session.plan?.route)
  expect(stale.route?.screens).toBe(6)
  start.mock.calls[0]![2](step(1))
  expect(session.maxScreens).toBe(2)
  complete(1, 10)
  expect(session.maxScreens).toBe(3)
  expect(session.plan?.route?.screens).toBe(2)
  expect(session.memory.selected).toMatchObject({ total: 5, generation: 1 })
  session.cancel()
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))

  setActivePinia(createPinia())
  const reloaded = useSession()
  await reloaded.chooseBot()
  expect(reloaded.maxScreens).toBe(6)
  expect(reloaded.config).toEqual(long)
  await reloaded.chooseBot('b')
  expect(reloaded.maxScreens).toBe(3)
  expect(reloaded.config.route).toEqual(session.plan?.route)
  reloaded.start(long)
  expect(reloaded.plan?.route).toEqual({ version: 4, seed: 103, screens: 3, picks: [0, 4, 1] })
  expect(reloaded.plan?.sections).toHaveLength(3)
  expect(start.mock.calls.at(-1)![4]?.from?.bytes).toEqual(Uint8Array.of(10))
})

it('upgrades a separate draft without rewriting a single-room save on selection or resume', async () => {
  const { route: _, ...legacy } = config
  const saved = { ...record('old', 7), config: legacy }
  saves.set('old', saved)
  const session = useSession()
  await session.chooseBot()
  const original = structuredClone(session.memory.selected!.config)
  expect(original).toEqual(legacy)
  for (const lang of ['en', 'fr'] as const) {
    const markup = await renderToString(h(BotMemory, { lang }))
    expect(markup).toContain(lang === 'fr' ? 'un seul écran' : 'single-screen cave')
  }
  expect(session.config.route?.version).toBe(4)
  const planSeed = session.config.route!.seed
  session.config.sections![0].difficulty = 'hard'
  session.config.route!.picks![0] = 3
  expect(session.memory.selected!.config).toEqual(original)
  expect(saveBot).not.toHaveBeenCalled()
  session.start({ ...session.config, visible: 0 }, 'resume')
  expect(session.plan).toEqual({ ...legacy, visible: 0 })
  expect(start.mock.calls[0]![1]).toBe(saved.seed)
  expect(start.mock.calls[0]![4]?.from).toEqual({ mode: 'resume', generation: 2, bytes: saved.bytes })
  complete(3, 11, true)
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  expect(saves.get('old')!.config).toEqual({ ...legacy, visible: 0 })
  expect(session.config.route!.seed).toBe(planSeed)
  session.start({ ...session.config, visible: session.visible })
  expect(session.plan?.route).toMatchObject({ version: 4, seed: planSeed, screens: 2 })
  expect(session.plan?.route?.picks).toHaveLength(2)
  expect(session.plan?.visible).toBe(0)
  expect(start.mock.calls[1]![4]?.from).toEqual({ mode: 'continue', generation: 0, bytes: Uint8Array.of(11) })
})

it('keeps a repeated layout seed but replaces a repeated training seed only on continuation', async () => {
  const prior = 0xffff_ffff
  const plan: Config = { ...config, route: { ...config.route!, seed: prior } }
  saves.set('a', { ...record('a', 8), config: plan, seed: prior })
  const session = useSession()
  await session.chooseBot()
  const draw = vi.fn((buffer: Uint32Array) => buffer.fill(prior))
  vi.stubGlobal('crypto', { getRandomValues: draw })
  try {
    session.start(session.config, 'resume')
    expect(draw).not.toHaveBeenCalled()
    expect(start.mock.calls[0]![1]).toBe(prior)
    session.cancel()
    session.start(session.config)
    expect(draw).toHaveBeenCalledOnce()
    expect(start.mock.calls[1]![1]).toBe(1)
    expect(session.seed).toBe(1)
    expect(session.plan?.route).toEqual(plan.route)
    expect(session.memory.selected?.seed).toBe(prior)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('recovers the exact level with current visibility and continues using its own last generation', async () => {
  saves.set('a', record('a', 8))
  const session = useSession()
  await session.chooseBot()
  expect(start).not.toHaveBeenCalled()
  expect(session.config.sections).toEqual(config.sections)
  expect(session.config.route).toEqual(config.route)
  expect(session.maxScreens).toBe(4)
  session.start({ ...defaultConfig(), generations: 50, visible: 0 }, 'resume')
  const [submitted, seed, , , memory] = start.mock.calls[0]!
  expect(submitted).toEqual({ ...config, visible: 0 })
  expect(seed).toBe(8)
  expect(memory?.from).toEqual({ mode: 'resume', bytes: Uint8Array.of(8), generation: 2 })
  expect(session.origin).toBe(12)
  complete(3, 10, true)
  expect(session.memory.selected?.total).toBe(15)
  expect(session.maxScreens).toBe(5)
  expect(session.plan?.route).toEqual(config.route)
  for (const lang of ['en', 'fr'] as const) {
    const markup = await renderToString(h(BotMemory, { lang }))
    expect(markup).toContain('data-max-screens="5"')
    expect(markup).toContain(lang === 'fr' ? 'grottes de 5 écrans' : '5-screen caves')
  }
  expect(session.history.map(s => s.generation)).toEqual([1, 2, 3])
  expect(session.memory.selected).not.toHaveProperty('bytes')
  session.start(defaultConfig(), 'resume')
  expect(start).toHaveBeenCalledOnce()
  session.start(reactive({ ...config, visible: 9 }))
  const [next, , , , continuation] = start.mock.calls[1]!
  expect(next.sections).toEqual(config.sections)
  expect(continuation?.from).toEqual({ mode: 'continue', bytes: Uint8Array.of(10), generation: 0 })
  expect(session.origin).toBe(15)
  expect(session.history).toEqual([])
  complete(1, 11)
  session.cancel()
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  expect(saves.get('a')).toMatchObject({ total: 16, generation: 1, revision: 7, history: [step(1)] })
  expect(saves.get('a')?.config.visible).toBe(9)
})

// These screens stay if the owner takes the reward cards back. A bot that trained with cards must
// then go on, with the eight rewards that these screens show.
it('finishes a level with cards exactly as saved, then trains the next one with the rewards it can show', async () => {
  const cards: Config = {
    ...config, weights: { ...config.weights, time: 10, damage: 2 },
    extras: { near: 1, idle: -3 }, cards: ['quick', null, 'distance'],
  }
  const { extras: _extras, cards: _cards, ...known } = cards
  const plain = { ...known, weights: { ...cards.weights, time: 3 } }
  saves.set('a', { ...record('a', 8), config: cards })
  const session = useSession()
  await session.chooseBot()
  expect(session.config).toEqual(plain)

  await session.start(session.config, 'resume')
  expect(start.mock.calls.at(-1)![0]).toEqual(cards)
  expect(start.mock.calls.at(-1)![4]?.from).toEqual({ mode: 'resume', bytes: Uint8Array.of(8), generation: 2 })
  expect(session.config).toEqual(plain)
  complete(3, 9, true)
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  // The finished level still says how it was trained.
  expect(saves.get('a')!.config).toEqual(cards)

  // Even a plan from an older tab can't bring them back.
  for (const plan of [session.config, cards]) {
    await session.start(plan)
    expect(start.mock.calls.at(-1)![0]).toEqual(plain)
    expect(start.mock.calls.at(-1)![4]?.from?.mode).toBe('continue')
    session.cancel()
  }
  await session.start(session.config)
  complete(1, 10)
  await vi.waitFor(() => expect(saves.get('a')!.bytes).toEqual(Uint8Array.of(10)))
  expect(saves.get('a')!.config).toEqual(plain)
})

// The numbers are written out on purpose: the goals may leave the game, but not the bots that trained with them.
it.each([
  ['Pass every gate', 'precision', { checkpoint: 2 }],
  ['Stay safe', 'safety', { damage: 2, health: 2, loss: 1.5 }],
  ['Be fast', 'speed', { time: 2, progress: 1.5 }],
] as const)('keeps the rewards of a bot that trained with the goal %s', async (_goal, preset, changed) => {
  const weights = { ...config.weights, ...changed }
  const trained: Config = { ...config, preset, weights }
  saves.set('a', { ...record('a', 8), config: trained })
  const session = useSession()
  await session.chooseBot()
  expect(session.config.weights).toEqual(weights)

  await session.start(session.config, 'resume')
  expect(start.mock.calls.at(-1)![0]).toEqual(trained)
  complete(3, 9, true)
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  expect(saves.get('a')!.config.weights).toEqual(weights)

  await session.start(session.config)
  expect(start.mock.calls.at(-1)![0].weights).toEqual(weights)
  expect(start.mock.calls.at(-1)![4]?.from?.mode).toBe('continue')
  complete(1, 10)
  await vi.waitFor(() => expect(saves.get('a')!.bytes).toEqual(Uint8Array.of(10)))
  expect(saves.get('a')!.config.weights).toEqual(weights)
})

it('separates duplicate names, renames by identity, and ignores a cancelled worker’s late checkpoint', async () => {
  const session = useSession()
  await session.chooseBot()
  session.start(config)
  const first = start.mock.calls[0]![4]!
  expect(first.from).toBeUndefined()
  complete(1, 5)
  session.cancel()
  const a = session.memory.id
  await session.chooseBot('')
  session.draftName = ' Pip '
  session.start(config)
  expect(start.mock.calls[1]![4]?.from).toBeUndefined()
  first.onCheckpoint(Uint8Array.of(99), step(2))
  complete(1, 12)
  session.cancel()
  const b = session.memory.id
  expect(a).not.toBe(b)
  expect(session.memory.bots.map(bot => bot.name)).toEqual(['Pip', 'Pip'])
  session.renameBot(' E\u0301toile ')
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  expect(saves.get(b)).toMatchObject({ name: 'Étoile', bytes: Uint8Array.of(12), revision: 2 })
  await session.chooseBot(a)
  session.start(config)
  expect(start.mock.calls[2]![4]?.from?.bytes).toEqual(Uint8Array.of(5))
})

it('coalesces slow writes per bot without losing histories or restoring an old selection', async () => {
  const session = useSession()
  const slow = deferred<void>()
  vi.mocked(saveBot).mockImplementationOnce(async input => { await slow.promise; return commit(input) })
  session.start(config)
  complete(1, 5)
  complete(2, 6)
  complete(3, 7, true)
  const a = session.memory.id
  expect(session.memory.pending).toBe(true)
  session.start(config)
  expect(start).toHaveBeenCalledOnce()
  session.applyLook(reactive(workshop))
  session.renameBot('Luna')
  await session.chooseBot('')
  expect(saveBot).toHaveBeenCalledOnce()
  session.start(config)
  complete(1, 9)
  const b = session.memory.id
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  slow.resolve()
  await vi.waitFor(() => expect(saves.get(a)?.generation).toBe(3))
  expect(session.memory.id).toBe(b)
  expect(vi.mocked(saveBot).mock.calls.filter(([bot]) => bot.id === a).map(([bot]) => bot.generation)).toEqual([1, 3])
  expect(saves.get(a)).toMatchObject({
    revision: 2, bytes: Uint8Array.of(7), name: 'Luna', look: { ...workshop, name: 'Luna' },
    done: true, history: [step(1), step(2), step(3, true)],
  })
  expect(session.look).toEqual(namedLook('Pip 2'))
})

it('keeps only the latest pending checkpoint through a whole level and ignores duplicate updates', async () => {
  const session = useSession()
  const slow = deferred<void>()
  vi.mocked(saveBot).mockImplementationOnce(async input => { await slow.promise; return commit(input) })
  session.start({ ...config, population: 1024, generations: 100 })
  const [, , receive, , memory] = start.mock.calls[0]!
  for (let generation = 1; generation <= 100; generation++) {
    const update = { ...step(generation, generation === 100), population: 1024 }
    memory!.onCheckpoint(Uint8Array.of(generation), update)
    memory!.onCheckpoint(Uint8Array.of(0), update)
    receive(update)
  }
  expect(saveBot).toHaveBeenCalledOnce()
  expect(session.memory.selected?.generation).toBe(100)
  expect(session.canStart).toBe(false)
  slow.resolve()
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  expect(session.canStart).toBe(true)
  expect(saveBot).toHaveBeenCalledTimes(2)
  const saved = saves.get(session.memory.id)!
  expect(saved).toMatchObject({ generation: 100, done: true, bytes: Uint8Array.of(100) })
  expect(saved.history.map(update => update.generation)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1))
})

it('copies workshop cosmetics on request and keeps each bot’s identity through reload and recovery', async () => {
  const session = useSession()
  saves.set('a', { ...record('a', 8), name: 'Aurore' })
  saves.set('b', { ...record('b', 9), name: 'Lune', look: { ...workshop, palette: 'orchid' } })
  await session.chooseBot()
  expect(session.look).toEqual(namedLook('Aurore'))
  await session.chooseBot('b')
  expect(session.look).toEqual({ ...workshop, name: 'Lune', palette: 'orchid' })
  await session.chooseBot('a')
  expect(saveBot).not.toHaveBeenCalled()
  const accepted = reactive({ ...workshop })
  session.applyLook(accepted)
  session.applyLook(accepted)
  accepted.palette = 'sunrise'
  expect(session.look).toEqual({ ...workshop, name: 'Aurore' })
  expect(portraitLabel(session.look, 'en')).toBe('Aurore, Mint, wink, crown')
  expect(portraitLabel(session.look, 'fr')).toBe('Aurore, Menthe, clin d’œil, couronne')
  expect(saveBot).toHaveBeenCalledOnce()
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  expect(saves.get('a')).toMatchObject({ bytes: Uint8Array.of(8), total: 14, revision: 6, history: [step(1), step(2)] })

  setActivePinia(createPinia())
  const reloaded = useSession()
  await reloaded.chooseBot()
  expect(reloaded.look).toEqual({ ...workshop, name: 'Aurore' })
  reloaded.start(config, 'resume')
  reloaded.applyLook(accepted)
  complete(3, 10, true)
  await vi.waitFor(() => expect(reloaded.memory.status).toBe('saved'))
  expect(saves.get('a')).toMatchObject({ look: { ...accepted, name: 'Aurore' }, total: 15, bytes: Uint8Array.of(10) })
  expect(saves.get('b')).toMatchObject({ revision: 5, look: { palette: 'orchid' } })
  expect(accepted.name).toBe('Guest')
})

useTestGrants()
const holding = (reason = grants[0].reason): Access =>
  ({ account: 'a', entitlements: { status: 'ready', account: 'a', grants: [{ ...grants[0], reason }] } })
const owner = holding()

it('keeps a hidden scarf when applying a new colour in Training and reveals it when grants return', async () => {
  const raw = { ...workshop, name: 'Pip', accessory: 'scarf' }
  saves.set('a', { ...record('a', 8), look: raw })
  const session = useSession()
  await session.chooseBot()
  const access = shallowRef<Access>({ account: 'a', entitlements: { status: 'checking', account: 'a' } })
  const saved = shallowRef({ ...workshop, accessory: 'none' })
  const { look, matchesWorkshop, applyWorkshop } = useTrainingLook(session, saved, access)
  expect(look.value.accessory).toBe('none')
  expect(matchesWorkshop.value).toBe(true)
  applyWorkshop()
  expect(saveBot).not.toHaveBeenCalled()

  saved.value = { ...workshop, palette: 'orchid', accessory: 'scarf' }
  expect(matchesWorkshop.value).toBe(false)
  applyWorkshop()
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  expect(saves.get('a')?.look).toEqual({ ...raw, palette: 'orchid' })
  expect(look.value.accessory).toBe('none')
  access.value = holding('backup-restored')
  expect(look.value.accessory).toBe('none')
  access.value = owner
  expect(look.value.accessory).toBe('scarf')
  expect(matchesWorkshop.value).toBe(true)
  expect(saveBot).toHaveBeenCalledOnce()
})

it('rechecks the active library and selection when the Training look button is pressed', async () => {
  const session = useSession()
  const bot = { ...record('a', 8), look: { ...workshop, name: 'Pip', accessory: 'beret' } }
  saves.set('a', bot)
  await session.chooseBot()
  const apply = vi.spyOn(session, 'applyLook').mockImplementation(() => {})
  const saved = shallowRef({ ...workshop, accessory: 'scarf' })
  const { matchesWorkshop, applyWorkshop } = useTrainingLook(session, saved, shallowRef(owner))
  expect(matchesWorkshop.value).toBe(false)
  const guest = { choices: [bot], archived: 1, memoryOnly: false }
  session.memory = { ...session.memory, guest: { ...guest, status: 'occupied', choices: [] } }
  expect(matchesWorkshop.value).toBe(true)
  applyWorkshop()
  expect(apply).not.toHaveBeenCalled()
  saved.value = { ...saved.value, palette: 'orchid' }
  applyWorkshop()
  expect(apply).toHaveBeenCalledWith({ ...saved.value, accessory: 'beret' })
  session.memory = { bots: [], id: '', status: 'local', guest: { ...guest, status: 'choose' } }
  expect(matchesWorkshop.value).toBe(false)
  applyWorkshop()
  expect(apply).toHaveBeenCalledOnce()
  expect(bot.look.accessory).toBe('beret')
})

it('keeps denied and unknown choices through a checkpoint, rename and reload', async () => {
  const raw = { ...workshop, name: 'Pip', palette: 'aurora-2', accessory: 'scarf' }
  saves.set('a', { ...record('a', 8), look: raw })
  const session = useSession()
  await session.chooseBot()
  const offline = shownLook(session.look, { account: 'a', entitlements: { status: 'unavailable', account: 'a' } })
  expect(offline).toEqual({ ...raw, palette: 'sunrise', accessory: 'none' })
  await session.start(config, 'resume')
  complete(3, 10, true)
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  expect(saves.get('a')?.look).toEqual(raw)
  session.renameBot('Lune')
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  setActivePinia(createPinia())
  const reloaded = useSession()
  await reloaded.chooseBot()
  expect(reloaded.look).toEqual({ ...raw, name: 'Lune' })
})

it('stores a new look with the first checkpoint and preserves its name after a change of pace', async () => {
  const session = useSession()
  await session.chooseBot()
  session.applyLook(workshop)
  session.draftName = 'Ciel'
  expect(saveBot).not.toHaveBeenCalled()
  session.start(config)
  complete(1, 5)
  session.cancel()
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  const id = session.memory.id
  session.setPace('maximum')
  await session.chooseBot('')
  await session.chooseBot(id)
  expect(session.look).toEqual({ ...workshop, name: 'Ciel' })
  expect(session.visible).toBe(0)
  session.start(config, 'resume')
  expect(start.mock.calls[1]![0].visible).toBe(0)
})

it('uses only the most recent load request and blocks a fresh run if a selected save is missing', async () => {
  saves.set('a', record('a', 11))
  saves.set('b', record('b', 22))
  const session = useSession()
  await session.chooseBot()
  const slow = deferred<BotSave>()
  vi.mocked(loadBot).mockReturnValueOnce(slow.promise)
  const pending = session.chooseBot('b')
  session.start(config)
  expect(start).not.toHaveBeenCalled()
  await session.chooseBot('a')
  slow.resolve(record('b', 22))
  await pending
  expect(session.memory.id).toBe('a')
  saves.delete('b')
  await session.chooseBot('b')
  expect(session.memory.status).toBe('failed')
  session.start(config)
  expect(start).not.toHaveBeenCalled()
})

it('keeps unsaved generations usable across switches when a write fails', async () => {
  saves.set('a', record('a', 4))
  const session = useSession()
  await session.chooseBot()
  vi.mocked(saveBot).mockRejectedValueOnce(new DOMException('Full', 'QuotaExceededError'))
  session.start(config)
  complete(1, 15)
  complete(2, 16)
  session.cancel()
  await vi.waitFor(() => expect(session.memory.status).toBe('tab'))
  expect(session.memory.issue).toBe('quota')
  await session.chooseBot('')
  await session.chooseBot('a')
  session.start(config)
  expect(start.mock.calls[1]![4]?.from?.bytes).toEqual(Uint8Array.of(16))
  expect(saveBot).toHaveBeenCalledOnce()
  expect(saves.get('a')?.bytes).toEqual(Uint8Array.of(4))
})

it.each(['resume', 'continue'] as const)('protects a scrolling save rejected by the engine on %s', async mode => {
  const saved = record('old', 4)
  saves.set('old', saved)
  saves.set('other', record('other', 8))
  const session = useSession()
  await session.chooseBot()
  session.start(config, mode)
  const [, , , fail, memory] = start.mock.calls[0]!
  expect(memory?.from).toMatchObject({ mode, bytes: saved.bytes })
  fail('incompatible Pip checkpoint rules, input order or pilot layout')
  expect(session.phase).toBe('failed')
  expect(session.canStart).toBe(false)
  expect(session.memory.selected).toMatchObject({ id: 'old', total: 14, revision: 5 })
  expect(session.history).toEqual(saved.history)
  expect(session.origin).toBe(12)
  expect(session.seed).toBe(saved.seed)
  for (const lang of ['en', 'fr'] as const) {
    const report = await renderToString(h(RunControls, { config, lang, comparing: false }))
    expect(report).toContain(lang === 'fr' ? 'Elle reste intacte' : 'It remains unchanged')
    expect(report).toContain(lang === 'fr' ? 'Ouvrez « Bot » pour en choisir un autre ou en créer un' : 'Open Bot to choose another or start a new one')
    expect(report).not.toMatch(/WebAssembly|Pip checkpoint/)
    const panel = await renderToString(h(BotMemory, { lang }))
    expect(panel).not.toContain('data-testid="bot-resume"')
    expect(panel).toContain('data-testid="bot-new"')
    expect(session.guestSlot).toBeUndefined()
  }
  session.renameBot('Luna')
  session.applyLook(workshop)
  session.start(config)
  complete(3, 99, true)
  expect(start).toHaveBeenCalledOnce()
  expect(saveBot).not.toHaveBeenCalled()
  expect(saves.get('old')).toEqual(record('old', 4))

  await session.chooseBot('other')
  expect(session.incompatibleSave).toBe(false)
  session.start(config, 'resume')
  expect(start.mock.calls[1]![4]?.from?.bytes).toEqual(Uint8Array.of(8))
  start.mock.calls[1]![3]('Training worker failed')
  expect(session.canStart).toBe(true)
})

it('leaves incompatible saves intact, explains recovery in both languages and accepts another bot', async () => {
  saves.set('old', record('old', 4))
  saves.set('other', record('other', 8))
  vi.mocked(loadBot).mockRejectedValueOnce(new DOMException('Invalid checkpoint', 'DataError'))
  const session = useSession()
  await session.chooseBot()
  expect(session.memory).toMatchObject({ id: 'old', status: 'failed', issue: 'incompatible' })
  session.start(config)
  session.renameBot('New name')
  session.applyLook(workshop)
  expect(start).not.toHaveBeenCalled()
  expect(saveBot).not.toHaveBeenCalled()
  for (const lang of ['en', 'fr'] as const) {
    const markup = await renderToString(h(BotMemory, { lang }))
    expect(markup).toContain(lang === 'fr' ? 'incompatible ou endommagée' : 'incompatible or damaged')
    expect(markup).toContain('data-testid="bot-new"')
    expect(markup).toContain('data-testid="bot-option" data-id="other"')
  }
  await session.chooseBot('other')
  expect(session.memory.issue).toBeUndefined()
  session.start(config)
  expect(start.mock.calls[0]![4]?.from?.bytes).toEqual(Uint8Array.of(8))
  complete(1, 22)
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  expect(saves.get('old')).toEqual(record('old', 4))
})

it('allows a new session-only bot without storage and validates normalized names', async () => {
  vi.mocked(listBots).mockRejectedValueOnce(new Error('Blocked'))
  const session = useSession()
  const seed = session.config.route?.seed
  await session.chooseBot()
  expect(session.memory.status).toBe('tab')
  expect(session.config.route?.seed).toBe(seed)
  expect(botName('🪐'.repeat(24))).toHaveLength(48)
  for (const invalid of [' ', 'x'.repeat(25), 'P\u200bi', 'P\ni', '\nPip', 'Pip\u2029']) {
    session.draftName = invalid
    session.start(config)
  }
  expect(start).not.toHaveBeenCalled()
  session.draftName = 'Pip'
  session.start(config)
  complete(1, 9)
  session.cancel()
  session.start(config, 'resume')
  expect(start.mock.calls[1]![4]?.from?.bytes).toEqual(Uint8Array.of(9))
  complete(2, 10)
  complete(3, 11, true)
  session.start(config)
  complete(1, 12)
  complete(2, 13)
  session.cancel()
  const id = session.memory.id
  expect(session.maxScreens).toBe(3)
  await session.chooseBot('')
  expect(session.maxScreens).toBe(2)
  await session.chooseBot(id)
  expect(session.maxScreens).toBe(3)
  expect(session.memory.status).toBe('tab')
  expect(saveBot).not.toHaveBeenCalled()
})

it('retries a denied list once per request without selecting a bot or resetting the draft', async () => {
  const denied = new DOMException('Denied', 'SecurityError')
  const slow = deferred<BotMeta[]>()
  vi.mocked(listBots).mockRejectedValueOnce(denied).mockRejectedValueOnce(denied).mockReturnValueOnce(slow.promise)
  const session = useSession()
  await session.chooseBot()
  session.draftName = 'Ciel'
  session.applyLook(workshop)
  session.config.generations = 11
  const { config: draft, draftKey, look } = session
  expect(await session.retryList()).toBe(false)
  for (const lang of ['en', 'fr'] as const) {
    const panel = await renderToString(h(BotMemory, { lang }))
    expect(panel).toContain('data-testid="bot-retry-list"')
    expect(panel).toContain(lang === 'fr' ? 'Recharger la liste des bots' : 'Retry loading bots')
    expect(panel).not.toContain('data-testid="bot-retry-save"')
    expect(panel).not.toContain('data-testid="bot-unsaved"')
  }
  const first = session.retryList()
  await session.retryList()
  expect(listBots).toHaveBeenCalledTimes(3)
  expect(session.memory.list).toBe('retrying')
  const { bytes: _, ...bot } = record('existing', 4)
  slow.resolve([bot, bot])
  expect(await first).toBe(true)
  expect(session.memory).toMatchObject({ status: 'local', id: '', bots: [bot] })
  expect(session.memory.list).toBeUndefined()
  expect(session.config).toBe(draft)
  expect(session.config.generations).toBe(11)
  expect(session.draftKey).toBe(draftKey)
  expect(session.draftName).toBe('Ciel')
  expect(session.look).toEqual(look)
  expect(loadBot).not.toHaveBeenCalled()
  expect(saveBot).not.toHaveBeenCalled()
})

it('keeps the newest local checkpoint through repeated denial and saves it when listing recovers', async () => {
  const blocked = new Error('Storage unavailable')
  vi.mocked(listBots).mockRejectedValueOnce(blocked).mockRejectedValueOnce(blocked)
  saves.set('other', record('other', 4))
  const session = useSession()
  await session.chooseBot()
  session.start(config)
  complete(1, 21)
  const id = session.memory.id
  await session.retrySave()
  expect(session.memory).toMatchObject({ id, status: 'tab', list: 'failed', unsaved: [id] })
  expect(saveBot).not.toHaveBeenCalled()
  complete(2, 22)
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  expect(session.memory.id).toBe(id)
  expect(session.memory.bots.map(bot => bot.id)).toEqual([id, 'other'])
  expect(session.history).toEqual([step(1), step(2)])
  expect(session.active).toBe(true)
  expect(session.memory.unsaved).toEqual([])
  expect(saveBot).toHaveBeenCalledOnce()
  expect(saves.get(id)).toMatchObject({ generation: 2, bytes: Uint8Array.of(22), revision: 1 })
  expect(saves.get('other')).toEqual(record('other', 4))
})

it('keeps a different draft and the original local checkpoint when a retry finishes listing late', async () => {
  const slow = deferred<BotMeta[]>()
  vi.mocked(listBots).mockRejectedValueOnce(new Error('Blocked')).mockReturnValueOnce(slow.promise)
  const session = useSession()
  await session.chooseBot()
  session.start(config)
  complete(1, 21)
  session.cancel()
  const id = session.memory.id
  const retry = session.retrySave()
  await session.chooseBot('')
  session.draftName = 'Atlas'
  slow.resolve([])
  await retry
  expect(saveBot).not.toHaveBeenCalled()
  expect(session.memory).toMatchObject({ id: '', status: 'local', unsaved: [id] })
  expect(session.draftName).toBe('Atlas')
  await session.chooseBot(id)
  await session.retrySave()
  expect(saveBot).toHaveBeenCalledOnce()
  expect(saves.get(id)).toMatchObject({ revision: 1, bytes: Uint8Array.of(21) })
})

it.each([true, false])('tries a failed save again when the final exam ends (new champion: %s)', async changed => {
  saves.set('a', record('a', 8))
  const session = useSession()
  await session.chooseBot()
  vi.mocked(saveBot).mockRejectedValueOnce(new DOMException('Full', 'QuotaExceededError'))
  session.start(config)
  const exam = { pilots: 16, caves: 16, flown: 0 }
  const send = (update: Snapshot, marker?: number) => {
    const [, , receive, , memory] = start.mock.lastCall!
    if (marker) memory!.onCheckpoint(Uint8Array.of(marker), update)
    receive(update)
  }
  const last = { ...step(config.generations, true), exam }
  send(last, 11)
  await vi.waitFor(() => expect(session.memory.issue).toBe('quota'))
  const { summary: _, ...progress } = last
  send({ ...progress, exam: { ...exam, flown: 3 } })
  expect(saveBot).toHaveBeenCalledOnce()
  const comparison = changed ? {} as Snapshot['comparison'] : undefined
  send({ ...progress, comparison, exam: { ...exam, flown: 16, finishes: 9 } }, 12)
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  expect(saves.get('a')).toMatchObject({ done: true, bytes: Uint8Array.of(changed ? 12 : 11), history: [{ exam: { finishes: 9 } }] })
})

it('recovers the latest queued save and edits once, even if a retry is pressed twice', async () => {
  saves.set('a', record('a', 8))
  const session = useSession()
  await session.chooseBot()
  vi.mocked(saveBot).mockRejectedValueOnce(new DOMException('Full', 'QuotaExceededError'))
  session.start(config)
  complete(1, 11)
  complete(2, 12)
  session.cancel()
  await vi.waitFor(() => expect(session.memory.issue).toBe('quota'))
  for (const lang of ['en', 'fr'] as const) {
    const panel = await renderToString(h(BotMemory, { lang }))
    expect(panel).toContain('data-testid="bot-retry-save"')
    expect(panel).toContain(lang === 'fr' ? 'Réessayer la sauvegarde' : 'Retry save')
    expect(panel).toContain('data-testid="bot-unsaved"')
    expect(panel).toContain(lang === 'fr' ? 'sans prévenir' : 'without warning')
  }
  session.renameBot('Lune')
  const pending = deferred<BotSave>()
  vi.mocked(loadBot).mockReturnValueOnce(pending.promise)
  const retry = session.retrySave()
  await session.retrySave()
  expect(session.memory.status).toBe('saving')
  expect(session.memory.unsaved).toEqual(['a'])
  session.start(config)
  expect(start).toHaveBeenCalledOnce()
  expect(session.memory.issue).toBeUndefined()
  session.applyLook(workshop)
  expect(session.memory.pending).toBe(true)
  expect(loadBot).toHaveBeenCalledTimes(2)
  expect(saveBot).toHaveBeenCalledOnce()
  pending.resolve(saves.get('a')!)
  await retry
  await session.retrySave()
  expect(saveBot).toHaveBeenCalledTimes(2)
  expect(session.memory).toMatchObject({ status: 'saved', pending: false, saving: false, unsaved: [] })
  expect(session.history).toEqual([step(1), step(2)])
  expect(saves.get('a')).toMatchObject({
    revision: 6, total: 16, bytes: Uint8Array.of(12), history: session.history,
    name: 'Lune', look: { ...workshop, name: 'Lune' },
  })
  session.start(config, 'resume')
  expect(start.mock.calls[1]![4]?.from).toEqual({ mode: 'resume', generation: 2, bytes: Uint8Array.of(12) })
})

it('automatically retries a transient save on a later completed generation, including hidden training', async () => {
  const session = useSession()
  await session.chooseBot()
  vi.mocked(saveBot).mockRejectedValueOnce(new Error('Blocked'))
  session.start({ ...config, visible: 0 })
  complete(1, 40)
  await vi.waitFor(() => expect(session.memory.status).toBe('tab'))
  expect(saveBot).toHaveBeenCalledOnce()
  const id = session.memory.id
  complete(2, 41)
  complete(3, 42, true)
  await vi.waitFor(() => expect(session.memory.status).toBe('saved'))
  expect(start).toHaveBeenCalledOnce()
  expect(saveBot).toHaveBeenCalledTimes(2)
  expect(saves.get(id)).toMatchObject({
    revision: 1, total: 3, generation: 3, done: true, config: { visible: 0 },
    bytes: Uint8Array.of(42), history: [step(1), step(2), step(3, true)],
  })
})

it('retries the queued generation from the revision actually committed by this tab', async () => {
  const session = useSession()
  await session.chooseBot()
  const slow = deferred<void>()
  vi.mocked(saveBot)
    .mockImplementationOnce(async input => { await slow.promise; return commit(input) })
    .mockRejectedValueOnce(new Error('Interrupted'))
  session.start(config)
  complete(1, 21)
  complete(2, 22)
  session.cancel()
  const id = session.memory.id
  slow.resolve()
  await vi.waitFor(() => expect(session.memory.status).toBe('tab'))
  expect(saves.get(id)).toMatchObject({ revision: 1, generation: 1, bytes: Uint8Array.of(21) })
  await session.retrySave()
  expect(vi.mocked(saveBot).mock.calls.map(([bot]) => bot.revision)).toEqual([0, 1, 1])
  expect(saves.get(id)).toMatchObject({ revision: 2, generation: 2, bytes: Uint8Array.of(22) })
})

it('never adopts a conflicting revision when a previously hidden bot is discovered', async () => {
  vi.mocked(listBots).mockRejectedValueOnce(new Error('Denied'))
  const session = useSession()
  await session.chooseBot()
  session.start(config)
  complete(1, 1)
  const id = session.memory.id
  const other = record(id, 88)
  saves.set(id, other)
  await session.retryList()
  expect(session.memory.bots).toHaveLength(1)
  expect(session.memory.selected).toMatchObject({ id, revision: 0, generation: 1 })
  expect(session.history).toEqual([step(1)])
  await session.retrySave()
  expect(session.memory.issue).toBe('conflict')
  complete(2, 2)
  session.cancel()
  await session.retrySave()
  expect(saveBot).not.toHaveBeenCalled()
  expect(saves.get(id)).toEqual(other)
  session.start(config, 'resume')
  expect(start.mock.calls[1]![4]?.from?.bytes).toEqual(Uint8Array.of(2))
})

it.each(['changed', 'deleted', 'incompatible', 'during commit'])('protects another writer or rejected data on retry (%s)', async scenario => {
  saves.set('a', record('a', 8))
  const session = useSession()
  await session.chooseBot()
  vi.mocked(saveBot).mockRejectedValueOnce(new Error('Interrupted'))
  session.start(config)
  complete(1, 21)
  await vi.waitFor(() => expect(session.memory.status).toBe('tab'))
  const changed = { ...record('a', 99), revision: 6 }
  if (scenario === 'changed') saves.set('a', changed)
  if (scenario === 'deleted') saves.delete('a')
  if (scenario === 'incompatible') vi.mocked(loadBot).mockRejectedValueOnce(new DOMException('Bad save', 'DataError'))
  if (scenario === 'during commit') vi.mocked(saveBot).mockImplementationOnce(async input => {
    expect(input.revision).toBe(5)
    saves.set('a', changed)
    throw new DOMException('Changed after verification', 'ConflictError')
  })
  await session.retrySave()
  expect(session.memory.issue).toBe(scenario === 'incompatible' ? 'incompatible' : 'conflict')
  complete(2, 22)
  session.cancel()
  await session.chooseBot('')
  await session.chooseBot('a')
  await session.retrySave()
  expect(session.memory.status).toBe('tab')
  expect(session.memory.selected).toMatchObject({ generation: 2, total: 16, revision: 5 })
  const panel = await renderToString(h(BotMemory, { lang: 'en' }))
  expect(panel).not.toContain('data-testid="bot-retry-save"')
  expect(panel).toContain('data-testid="bot-unsaved"')
  expect(saveBot).toHaveBeenCalledTimes(scenario === 'during commit' ? 2 : 1)
  expect(saves.get('a')).toEqual(scenario === 'deleted' ? undefined : scenario === 'incompatible' ? record('a', 8) : changed)
  session.start(config, 'resume')
  expect(start.mock.calls[1]![4]?.from?.bytes).toEqual(Uint8Array.of(22))
})

it('warns across switches and removes the unload handler after recovery and on teardown', async () => {
  saves.set('a', record('a', 1))
  saves.set('b', record('b', 2))
  const session = useSession()
  await session.chooseBot()
  const target = new EventTarget()
  const warn = () => !target.dispatchEvent(new Event('beforeunload', { cancelable: true }))
  const scope = effectScope()
  vi.stubGlobal('window', target)
  try {
    scope.run(() => useTabWarning(session))
    expect(warn()).toBe(false)
    const slow = deferred<BotSave>()
    vi.mocked(loadBot).mockReturnValueOnce(slow.promise)
    vi.mocked(saveBot).mockRejectedValueOnce(new Error('Unavailable'))
    session.start(config)
    complete(1, 3)
    expect(warn()).toBe(true)
    session.cancel()
    const switchBot = session.chooseBot('b')
    await vi.waitFor(() => expect(session.memory.unsaved).toEqual(['a']))
    expect(session.memory).toMatchObject({ status: 'loading', id: 'b' })
    expect(warn()).toBe(true)
    slow.resolve(saves.get('b')!)
    await switchBot
    expect(session.memory).toMatchObject({ status: 'saved', id: 'b' })
    expect(warn()).toBe(true)
    await session.retrySave()
    expect(saveBot).toHaveBeenCalledOnce()
    await session.chooseBot('a')
    const verify = deferred<BotSave>()
    vi.mocked(loadBot).mockReturnValueOnce(verify.promise)
    const retry = session.retrySave()
    await session.chooseBot('b')
    expect(warn()).toBe(true)
    verify.resolve(saves.get('a')!)
    await retry
    expect(session.memory).toMatchObject({ id: 'b', status: 'saved', unsaved: [] })
    expect(saves.get('a')?.bytes).toEqual(Uint8Array.of(3))
    expect(warn()).toBe(false)
    session.start(config, 'resume')
    start.mock.calls[1]![2](step(3))
    expect(session.checkpointMissed).toBe(true)
    expect(warn()).toBe(true)
    session.pause()
    expect(warn()).toBe(true)
    // The generation is lost once training stops, so closing the tab costs nothing more.
    session.cancel()
    expect(session.checkpointMissed).toBe(true)
    expect(warn()).toBe(false)
    session.start(config, 'resume')
    start.mock.calls[2]![2](step(3))
    expect(warn()).toBe(true)
    scope.stop()
    expect(warn()).toBe(false)
  } finally {
    scope.stop()
    vi.unstubAllGlobals()
  }
})

it('keeps the previous checkpoint if only a summary arrives and reports a stale writer', async () => {
  saves.set('a', record('a', 8))
  const session = useSession()
  await session.chooseBot()
  session.start(config)
  start.mock.calls[0]![2](step(1))
  expect(session.checkpointMissed).toBe(true)
  expect(await renderToString(h(BotMemory, { lang: 'en' }))).toContain('Any previous save is unchanged.')
  expect(await renderToString(h(BotMemory, { lang: 'fr' }))).toContain('Toute sauvegarde précédente reste intacte.')
  expect(session.memory.selected?.total).toBe(14)
  expect(saveBot).not.toHaveBeenCalled()
  vi.mocked(saveBot).mockRejectedValueOnce(new DOMException('Other writer', 'ConflictError'))
  complete(2, 55)
  expect(session.checkpointMissed).toBe(false)
  await vi.waitFor(() => expect(session.memory.issue).toBe('conflict'))
  session.cancel()
  session.start(config, 'resume')
  expect(start.mock.calls[1]![4]?.from?.bytes).toEqual(Uint8Array.of(55))
  expect(saves.get('a')?.bytes).toEqual(Uint8Array.of(8))
})

it('labels recovery, accumulated generations and origin in both languages', async () => {
  saves.set('a', record('a', 8))
  const session = useSession()
  await session.chooseBot()
  for (const lang of ['en', 'fr'] as const) {
    const markup = await renderToString(h(BotMemory, { lang }))
    expect(markup).toContain(lang === 'fr' ? 'Reprendre ce niveau' : 'Resume this level')
    expect(markup).toContain('data-state="saved"')
    expect(markup).toContain('>14</b>')
    expect(markup).toContain('· 12')
    const origin = markup.match(/<p data-testid="bot-origin"[^>]*>(.*?)<\/p>/s)?.[1]
    expect(origin).toContain(lang === 'fr' ? 'Graine 8 (entraînement)' : 'Seed 8 (training)')
    expect(origin).not.toContain(String(config.route!.seed))
  }
})
