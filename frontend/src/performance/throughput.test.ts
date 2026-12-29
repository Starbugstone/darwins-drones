import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope, h, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { listBots, loadBot } from '../bot-store'
import PerformanceReadout from '../components/PerformanceReadout.vue'
import RunControls from '../components/RunControls.vue'
import { startTraining } from '../runtime'
import { useSession } from '../session'
import { defaultConfig, type Snapshot } from '../types'
import * as throughput from './throughput'

vi.mock('../runtime', () => ({ startTraining: vi.fn() }))
vi.mock('../bot-store', () => ({ listBots: vi.fn(), loadBot: vi.fn(), saveBot: vi.fn(async bot => bot) }))

const config = { ...defaultConfig(), population: 32, generations: 3 }
const partial: Snapshot = { population: 32, generation: 0, evaluated: 8, done: false }
const boundary: Snapshot = {
  ...partial, generation: 1, evaluated: 0,
  summary: { best: 7, median: 3, completion: 0, progress: .4, meanHp: 1, terms: {} },
}
function timed(generation: number, simulatedMs: number): Snapshot {
  const summary = { ...boundary.summary!, simulatedMs }
  return { ...boundary, generation, summary }
}
const latest = () => vi.mocked(startTraining).mock.calls.at(-1)!
let scope: ReturnType<typeof effectScope>

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
  setActivePinia(createPinia())
  vi.mocked(startTraining).mockReturnValue({
    pause: vi.fn(), resume: vi.fn(), setVisible: vi.fn(), stop: vi.fn(),
  })
  scope = effectScope()
})
afterEach(() => {
  scope.stop()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('counts pilots once across boundaries and excludes pauses, even when visibility changes', () => {
  const session = useSession()
  const reading = scope.run(() => throughput.useThroughput(session, ref(true)))!
  expect(reading.value).toBeUndefined()
  session.start(config)
  const send = latest()[2]
  send(partial)
  vi.advanceTimersByTime(250)
  session.setVisible(4)
  expect(reading.value?.pilots).toBe(0)
  vi.advanceTimersByTime(250)
  expect(reading.value).toEqual({ pilots: 8, generations: 0, ms: 500 })
  send({ ...boundary, evaluated: 32 })
  vi.advanceTimersByTime(150)
  session.pause()
  expect(vi.getTimerCount()).toBe(0)
  session.setVisible(0)
  vi.advanceTimersByTime(9000)
  expect(reading.value).toEqual({ pilots: 32, generations: 1, ms: 650 })
  session.resume()
  send({ ...partial, generation: 1 })
  vi.advanceTimersByTime(350)
  session.cancel()
  expect(reading.value).toEqual({ pilots: 40, generations: 1, ms: 1000 })
  session.start(config)
  send({ ...boundary, done: true })
  expect(reading.value).toEqual({ pilots: 0, generations: 0, ms: 0 })
  latest()[3]('interrupted')
  expect(reading.value).toBeUndefined()
  expect(vi.getTimerCount()).toBe(0)
})

it('stops sampling off screen but includes the background work and time', () => {
  const session = useSession()
  const inView = ref(true)
  const reading = scope.run(() => throughput.useThroughput(session, inView))!
  session.start(config)
  Object.assign(document, { hidden: true })
  document.dispatchEvent(new Event('visibilitychange'))
  expect(vi.getTimerCount()).toBe(0)
  latest()[2](boundary)
  vi.advanceTimersByTime(5000)
  expect(reading.value?.pilots).toBe(0)
  Object.assign(document, { hidden: false })
  document.dispatchEvent(new Event('visibilitychange'))
  expect(reading.value).toEqual({ pilots: 32, generations: 1, ms: 5000 })
  inView.value = false
  expect(vi.getTimerCount()).toBe(0)
  inView.value = true
  expect(vi.getTimerCount()).toBe(1)
  scope.stop()
  document.dispatchEvent(new Event('visibilitychange'))
  expect(vi.getTimerCount()).toBe(0)
})

it('measures only new work after recovery and clears results on selection', async () => {
  const session = useSession()
  const reading = scope.run(() => throughput.useThroughput(session, ref(true)))!
  session.start(config)
  latest()[4]!.onCheckpoint(new Uint8Array(512), boundary)
  latest()[2](boundary)
  session.cancel()
  session.start(defaultConfig(), 'resume')
  expect(reading.value?.pilots).toBe(0)
  vi.advanceTimersByTime(2500)
  latest()[2]({ ...boundary, generation: 3, done: true })
  vi.advanceTimersByTime(2000)
  expect(reading.value).toEqual({ pilots: 64, generations: 2, ms: 2500 })
  await session.chooseBot('')
  expect(reading.value).toBeUndefined()
  expect(vi.getTimerCount()).toBe(0)
})

it('counts each completed generation once across partial updates, background work and a pause', () => {
  const session = useSession()
  const reading = scope.run(() => throughput.useThroughput(session, ref(true)))!
  session.start(config)
  const send = latest()[2]
  send(timed(1, 12000))
  send({ ...partial, generation: 1 })
  vi.advanceTimersByTime(500)
  expect(reading.value?.simulatedMs).toBe(12000)
  Object.assign(document, { hidden: true })
  document.dispatchEvent(new Event('visibilitychange'))
  send(timed(2, 8000))
  send({ ...partial, generation: 2 })
  vi.advanceTimersByTime(1500)
  session.pause()
  vi.advanceTimersByTime(7000)
  expect(reading.value).toEqual({ pilots: 72, generations: 2, ms: 2000, simulatedMs: 20000 })
  session.resume()
  vi.advanceTimersByTime(1000)
  send({ ...timed(3, 4000), done: true })
  expect(reading.value).toEqual({ pilots: 96, generations: 3, ms: 3000, simulatedMs: 24000 })
  session.start(config)
  expect(reading.value?.simulatedMs).toBeUndefined()
})

it('excludes both old and timed summaries when reloading a checkpoint', async () => {
  const bot = {
    id: 'pip', name: 'Pip', seed: 8, revision: 1, updated: 500, total: 7, generation: 2,
    config, history: [boundary, timed(2, 90000)], done: false, size: 1, bytes: Uint8Array.of(1),
  }
  vi.mocked(listBots).mockResolvedValueOnce([bot])
  vi.mocked(loadBot).mockResolvedValueOnce(bot)
  const session = useSession()
  const reading = scope.run(() => throughput.useThroughput(session, ref(true)))!
  await session.chooseBot()
  expect(reading.value).toBeUndefined()
  session.start(config, 'resume')
  vi.advanceTimersByTime(1000)
  expect(reading.value?.simulatedMs).toBeUndefined()
  latest()[2]({ ...timed(3, 16000), done: true })
  expect(reading.value).toEqual({ pilots: 32, generations: 1, ms: 1000, simulatedMs: 16000 })
})

it('withholds the aggregate when any new generation lacks timing', () => {
  const session = useSession()
  const reading = scope.run(() => throughput.useThroughput(session, ref(true)))!
  session.start(config)
  latest()[2](boundary)
  latest()[2](timed(2, 12000))
  vi.advanceTimersByTime(500)
  expect(reading.value?.generations).toBe(2)
  expect(reading.value?.simulatedMs).toBeUndefined()
})

it.each(['en', 'fr'] as const)('reports game time per active second and optional playback FPS in %s', async lang => {
  const session = useSession()
  const reading = scope.run(() => throughput.useThroughput(session, ref(true)))!
  vi.spyOn(throughput, 'useThroughput').mockReturnValue(reading)
  const render = (fps?: number) => renderToString(h(PerformanceReadout, { lang, fps }))
  const fr = lang === 'fr'
  session.start(config)
  const pending = await render()
  expect(pending).toContain(fr ? 'Aucune génération complète' : 'No full generation')
  expect(pending).toContain(fr ? 'À l’arrêt ou en attente' : 'Inactive or waiting')
  latest()[2](timed(1, 25750))
  latest()[2](timed(2, 16500))
  vi.advanceTimersByTime(2500)
  const measured = await render(59.6)
  expect(measured).toContain(fr ? 'Secondes de jeu / s' : 'Game seconds / s')
  expect(measured).toContain(fr ? '>16,9</dd>' : '>16.9</dd>')
  expect(measured).toContain(fr ? 'Images / s en lecture (est.)' : 'Playback frames / s (est.)')
  expect(measured).toContain(fr ? '>59,6</dd>' : '>59.6</dd>')
  expect(measured).toContain(fr ? 'hors validation et relecture' : 'excluding validation and replays')
  latest()[2]({ ...boundary, generation: 3, done: true })
  expect(await render()).toContain(fr ? 'Indisponible' : 'Unavailable')
})

it.each(['en', 'fr'] as const)('shows localised averages and only the current level’s checkpoint in %s', async lang => {
  const session = useSession()
  const reading = scope.run(() => throughput.useThroughput(session, ref(true)))!
  vi.spyOn(throughput, 'useThroughput').mockReturnValue(reading)
  const render = () => renderToString(h(RunControls, { config, lang, comparing: false }))
  expect(await render()).not.toContain('training-performance')
  session.start(config)
  vi.advanceTimersByTime(12000)
  latest()[4]!.onCheckpoint(new Uint8Array(512), boundary)
  latest()[2](boundary)
  session.pause()
  const html = await render()
  expect(html).toContain(lang === 'fr' ? 'Pilotes évalués / s' : 'Pilots evaluated / s')
  expect(html).toContain(lang === 'fr' ? '2,7' : '2.7')
  expect(html).toContain('>5</dd>')
  expect(html).toContain('12 s')
  const size = lang === 'fr' ? '512 octets' : '512 bytes'
  const save = html.match(/<div data-testid="run-save"[^>]*>.*?<\/div>/s)?.[0]
  expect(save).toContain('data-generation="1"')
  expect(save).toContain(lang === 'fr' ? 'Sauvegarde · gén. 1<' : 'Save · gen 1<')
  expect(save).toContain(size)
  session.cancel()
  session.start(config)
  expect(await render()).not.toContain(size)
})
