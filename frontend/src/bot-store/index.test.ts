import { afterEach, expect, it, vi } from 'vitest'
import { defaultConfig, type RoutePlan } from '../types'
import { parameterCount } from '../brain-data/shape'
import { archive, unpack } from '../accounts/garage'
import { deal } from '../cards/plan'
import { chooseCourse, roomCard, roomCourse } from '../setup/course'
import { memoryPlans, remember } from '../setup/memories'
import { firstBrainMark } from './firstBrain'
import { storage, seedLegacy } from './storage.fixture'
import { guest, listBots, loadBot, saveBot, type BotSave } from './index'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function bot(): BotSave {
  return {
    id: 'a', name: 'Pip', revision: 0, updated: 0, total: 1, config: defaultConfig(),
    seed: 42, generation: 1, done: false, size: 0, bytes: Uint8Array.of(9, 2, 3).subarray(1),
    history: [{
      generation: 1, evaluated: 256, population: 256, done: false,
      summary: { best: 1, median: 0, completion: 0, progress: 0, meanHp: 1, terms: {} },
      sample: { generation: 1, length: 1, height: 1, gate: 1, finish: 1, roof: [], floor: [], tracks: [] },
    }],
  }
}

it('lists recent metadata without loading checkpoints or exposing internal digests', async () => {
  const { db, transaction, createObjectStore } = storage()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(100)
  const saved = await saveBot({ ...bot(), training: 'normal' })
  expect((await loadBot(saved.id))?.training).toBe('normal')
  clock.mockReturnValue(101)
  await seedLegacy(db, { ...bot(), id: 'b' })
  const list = await listBots()
  expect(createObjectStore.mock.calls.map(([name]) => name)).toEqual(['bots', 'checkpoints', 'levels'])
  expect(list.map(item => item.id)).toEqual(['b', 'a'])
  expect(transaction).toHaveBeenLastCalledWith(['bots'], 'readonly')
  expect(list[0]).not.toHaveProperty('bytes')
  expect(list[0]).not.toHaveProperty('integrity')
  expect(await loadBot('a')).toEqual(saved)
})

it('copies just the view at call time and keeps samples out of metadata', async () => {
  const { db } = storage()
  const input = bot()
  input.name = '  E\u0301' + '🪐'.repeat(23) + ' '
  const pending = saveBot(input)
  input.bytes[0] = 4
  const { bytes, ...meta } = await pending
  expect(input.bytes).toEqual(Uint8Array.of(4, 3))
  expect(bytes).toEqual(Uint8Array.of(2, 3))
  expect(bytes.buffer.byteLength).toBe(2)
  expect(meta).toMatchObject({ name: 'É' + '🪐'.repeat(23), revision: 1, size: 2 })
  expect(meta.updated).toBeGreaterThan(0)
  expect(db.bots.get('a')!.history[0]).not.toHaveProperty('sample')
  expect(db.checkpoints.get('a')).toEqual(bytes)
})

it('reloads compact validation stats and the exam without retaining tapes or extra fields', async () => {
  const { db } = storage()
  const input = bot()
  const seeds: [number, number, number] = [11, 22, 33]
  const initial = { trials: 768, completion: 0, progress: .2, meanHp: 1, medianMs: null }
  const stats = { trials: 3, completion: 1, progress: 1, meanHp: 70, medianMs: 1250 }
  const tape = { frames: [1, 2, 3] }
  const validation = {
    seeds, initial: { ...initial, tape }, tape,
    champions: [{ generation: 1, stats: initial }, { generation: 10, stats: { ...stats, tape }, tape }],
  }
  const update = { ...input.history[0], generation: 10, done: true, validation, exam: { pilots: 16, caves: 16, flown: 16, finishes: 13 } }
  await saveBot({ ...input, generation: 10, total: 10, done: true, history: [update] })
  const loaded = await loadBot(input.id)
  expect(loaded?.history).toStrictEqual([{
    generation: 10, evaluated: 256, population: 256, done: true, summary: update.summary,
    validation: { seeds, initial, champions: [{ generation: 1, stats: initial }, { generation: 10, stats }] },
    exam: { pilots: 16, caves: 16, flown: 16, finishes: 13 },
  }])
  const stored = db.bots.get(input.id)!.history[0]
  Reflect.deleteProperty(stored, 'validation')
  await expect(loadBot(input.id)).rejects.toMatchObject({ name: 'DataError' })
})

it('rejects invalid names before accessing storage', async () => {
  for (const name of ['  ', 'a\u200Fb', '🪐'.repeat(25)]) {
    await expect(saveBot({ ...bot(), name })).rejects.toMatchObject({ name: 'DataError' })
  }
})

it('rejects stale writes and archives prior level summaries even on a repeated seed', async () => {
  const { db, transaction } = storage()
  const current = await saveBot(bot())
  const saved = await saveBot({ ...current, total: 2, bytes: Uint8Array.of(4, 5) })
  expect(transaction).toHaveBeenLastCalledWith(['bots', 'checkpoints', 'levels'], 'readwrite')
  await expect(saveBot(current)).rejects.toMatchObject({ name: 'ConflictError' })
  expect(await loadBot('a')).toEqual(saved)
  expect(saved.revision).toBe(2)
  expect(db.levels).toMatchObject([{ id: 'a', seed: 42, history: current.history }])
  db.checkpoints.set('a', current.bytes)
  await expect(loadBot('a')).rejects.toMatchObject({ name: 'DataError' })
})

it('never treats an existing record with a damaged revision as a fresh bot', async () => {
  const { db } = storage()
  const original = await saveBot(bot())
  const damaged = { ...db.bots.get('a')!, revision: 0 }
  db.bots.set('a', damaged)
  await expect(saveBot({ ...bot(), bytes: Uint8Array.of(42) })).rejects.toMatchObject({ name: 'ConflictError' })
  expect(db.bots.get('a')).toEqual(damaged)
  expect(db.checkpoints.get('a')).toEqual(original.bytes)
  expect(db.levels).toEqual([])
})

it('rejects equal-length bytes swapped between bots, shifted or shortened', async () => {
  const { db } = storage()
  const a = await saveBot(bot())
  const b = await seedLegacy(db, { ...bot(), id: 'b', bytes: Uint8Array.of(7, 8) })
  for (const wrong of [b.bytes, Uint8Array.of(a.bytes[1], 0), a.bytes.slice(1), bot().bytes]) {
    db.checkpoints.set('a', wrong)
    await expect(loadBot('a')).rejects.toMatchObject({ name: 'DataError' })
    expect(db.checkpoints.get('a')).toBe(wrong)
  }
  db.checkpoints.delete('a')
  await expect(loadBot('a')).rejects.toMatchObject({ name: 'DataError' })
  expect(await loadBot('b')).toEqual(b)
})

it('binds the key, level, revision and progression to the bytes', async () => {
  const { db } = storage()
  await saveBot(bot())
  const meta = db.bots.get('a')!
  const changes = [
    { id: 'b' }, { revision: 2 }, { seed: 43 }, { total: 2 }, { generation: 2 }, { done: true },
    { history: [] }, { config: { ...meta.config, weights: { ...meta.config.weights, spin: 2 } } },
  ]
  for (const change of changes) {
    db.bots.set('a', { ...meta, ...change })
    await expect(loadBot('a')).rejects.toMatchObject({ name: 'DataError' })
  }
  db.bots.set('b', { ...meta, id: 'b' })
  db.checkpoints.set('b', db.checkpoints.get('a')!)
  await expect(loadBot('b')).rejects.toMatchObject({ name: 'DataError' })
})

it('archives the original single-room rules and binds the new route and choices to its checkpoint', async () => {
  const { db } = storage()
  const input = bot()
  delete input.config.route
  const legacy = await saveBot(input)
  expect(await loadBot(input.id)).toStrictEqual(legacy)
  const next = await saveBot({
    ...legacy, total: 2, bytes: Uint8Array.of(6, 8),
    config: {
      ...legacy.config, style: 'custom',
      route: { version: 4, seed: 91, screens: 2, picks: [4, 0] },
      sections: [{ shape: 'rise', difficulty: 'easy' }, { shape: 'dip', difficulty: 'medium' }],
    },
  })
  expect(db.levels[0].config).toStrictEqual(legacy.config)
  expect(await loadBot(input.id)).toStrictEqual(next)
  const stored = db.bots.get(input.id)!
  for (const change of [{ seed: 90 }, { screens: 3 }, { picks: [0, 4] }]) {
    stored.config.route = { ...next.config.route as RoutePlan, ...change }
    await expect(loadBot(input.id)).rejects.toMatchObject({ name: 'DataError' })
  }
})

it('keeps name, appearance and visible count editable independently of progress', async () => {
  const { db } = storage()
  const original = await saveBot(bot())
  const meta = db.bots.get('a')!
  meta.config.visible = 0
  meta.name = 'Nova'
  meta.look = { name: 'Nova', palette: 'sky', expression: 'smile', accessory: 'none' }
  const changed = (await loadBot('a'))!
  expect(changed).toMatchObject({ name: 'Nova', look: meta.look, config: { visible: 0 }, bytes: original.bytes })
  const saved = await saveBot(changed)
  expect(await loadBot('a')).toEqual({ ...changed, revision: 2, updated: saved.updated })
})

it('leaves old records listed and intact, refusing to load or overwrite them', async () => {
  const { db, open, createObjectStore } = storage(1)
  const { bytes, ...legacy } = { ...bot(), revision: 1, size: 2 }
  db.bots.set('a', legacy)
  db.checkpoints.set('a', bytes.slice())
  expect(await listBots()).toEqual([legacy])
  expect(open).toHaveBeenCalledWith('darwins-drones-bots', 2)
  expect(createObjectStore).not.toHaveBeenCalled()
  await expect(loadBot('a')).rejects.toMatchObject({ name: 'DataError' })
  await expect(saveBot({ ...legacy, bytes })).rejects.toMatchObject({ name: 'DataError' })
  expect(db.bots.get('a')).toEqual(legacy)
  expect(db.checkpoints.get('a')).toEqual(bytes)
})

it('leaves out only the copy of the first brain when the browser is full, and puts it back once there is room', async () => {
  const { db } = storage()
  const copy = new Uint8Array(4 + 4 * (1 + parameterCount) + 4).fill(7)
  copy.set(firstBrainMark)
  const training = Uint8Array.of(80, 73, 80, 83, 7, 1, 2, 3)
  const bytes = Uint8Array.of(...training, ...copy)
  const first = await saveBot({ ...bot(), bytes })
  expect(await loadBot('a')).toEqual({ ...first, bytes })

  // This browser has room for the training alone.
  db.room = training.length
  const second = await saveBot({ ...first, total: 2, generation: 2 })
  expect(second).toMatchObject({ revision: 2, generation: 2, size: training.length, bytes: training })
  expect(await loadBot('a')).toEqual(second)

  db.room = Infinity
  const third = await saveBot({ ...second, bytes, total: 3, generation: 3 })
  expect(third.bytes).toEqual(bytes)
  expect(await loadBot('a')).toEqual(third)

  // With no room at all, the last save stays and the player hears about it.
  db.room = 1
  await expect(saveBot({ ...third, total: 4 })).rejects.toMatchObject({ name: 'QuotaExceededError' })
  // A save without the copy has nothing to leave out, even if it's long enough.
  await expect(saveBot({ ...third, total: 4, bytes: new Uint8Array(bytes.length) })).rejects.toMatchObject({ name: 'QuotaExceededError' })
  expect(await loadBot('a')).toEqual(third)
})

it('distinguishes missing data, failed commits and unavailable verification or storage', async () => {
  const { db } = storage()
  expect(await loadBot('a')).toBeUndefined()
  const saved = await saveBot(bot())
  db.error = new DOMException('Full', 'QuotaExceededError')
  await expect(saveBot({ ...saved, total: 2 })).rejects.toMatchObject({ name: 'QuotaExceededError' })
  db.error = undefined
  expect(await loadBot('a')).toEqual(saved)
  vi.stubGlobal('crypto', undefined)
  await expect(loadBot('a')).rejects.toThrow(/verification unavailable/i)
  await expect(saveBot(saved)).rejects.toThrow(/verification unavailable/i)
  vi.stubGlobal('indexedDB', undefined)
  await expect(listBots()).rejects.toThrow(/unavailable/i)
})

it.each(['scout', 'racer', 'acrobat'] as const)('leaves a plan older games can read and restores %s from the flight', async chassis => {
  const { db } = storage()
  const input = bot()
  const plan = input.config
  input.config = { ...plan, chassis }
  // An older version could leave an unused body choice in the outfit.
  input.look = { name: 'Pip', chassis: 'pip', palette: 'mint', accessory: 'none', expression: 'smile' }
  const header = new TextEncoder().encode(JSON.stringify({ rules: { motion: 10 }, chassis }))
  input.bytes = Uint8Array.of(80, 73, 80, 83, 7, header.length, 0, ...header, 1, 2, 3)
  const saved = await saveBot(input)
  const record = db.bots.get('a')!
  // The old engine checks the plan before the checkpoint. An unknown
  // option here would hide its incompatible-save warning.
  expect(record.config).toStrictEqual(plan)
  expect(saved.config.chassis).toBe(chassis)
  expect((await listBots())[0]?.config.chassis).toBe(chassis)
  expect(record).toHaveProperty('flightBody', chassis)
  expect(await loadBot('a')).toStrictEqual(saved)
  // Older games can rename a bot and drop details they don't know.
  Reflect.deleteProperty(record, 'flightBody')
  record.name = 'Rocket'
  expect(await loadBot('a')).toStrictEqual({ ...saved, name: 'Rocket' })
  expect((await guest.inspect()).active?.config.chassis).toBe(chassis)
  await expect(saveBot({ ...saved, total: 2, config: defaultConfig(), bytes: bot().bytes })).rejects.toMatchObject({ name: 'DataError' })
  expect(db.levels).toHaveLength(0)
  const next = await saveBot({ ...saved, name: 'Rocket', total: 2 })
  expect(await loadBot('a')).toStrictEqual(next)
  expect(db.bots.get('a')).toHaveProperty('flightBody', chassis)
  await expect(saveBot({ ...next, config: defaultConfig(), bytes: bot().bytes })).rejects.toMatchObject({ name: 'DataError' })
  expect(await loadBot('a')).toStrictEqual(next)
})

it('cannot replace a Pip checkpoint with another body under the same ID', async () => {
  const { db } = storage()
  const first = await saveBot(bot())
  const header = new TextEncoder().encode(JSON.stringify({ chassis: 'racer' }))
  const bytes = Uint8Array.of(80, 73, 80, 83, 7, header.length, 0, ...header, 1)
  await expect(saveBot({ ...first, bytes })).rejects.toMatchObject({ name: 'DataError' })
  await expect(saveBot({ ...first, seed: 87, bytes, config: { ...first.config, chassis: 'racer' } })).rejects.toMatchObject({ name: 'DataError' })
  expect(await loadBot(first.id)).toStrictEqual(first)
  expect(db.levels).toHaveLength(0)
})

it('rejects a stored level label that disagrees with the verified flight', async () => {
  const { db } = storage()
  await saveBot(bot())
  Object.assign(db.bots.get('a')!, { flightBody: 'racer' })
  await expect(loadBot('a')).rejects.toMatchObject({ name: 'DataError' })
})

it('round trips a custom room course alongside both kinds of Custom memory in guest and garage saves', async () => {
  const { db } = storage()
  const first = await saveBot({ ...bot(), config: chooseCourse(defaultConfig(), 'custom') })
  const descent = roomCourse(deal(first.config, ['far:flip', 'safe']), [
    roomCard('shaft-down'), { ...roomCard('passage'), hazard: 'ice', difficulty: 'hard' },
  ])
  const second = await saveBot({ ...first, config: descent, total: 2, practice: remember(first, [1, null]) })
  const latest = roomCourse(defaultConfig(), [roomCard('random'), roomCard('zigzag')])
  const third = await saveBot({ ...second, config: latest, total: 3, practice: remember(second, [2, 1]) })
  const loaded = (await loadBot(first.id))!
  expect(loaded).toStrictEqual(third)
  expect(db.levels.map(level => level.config)).toEqual([first.config, descent])
  const copy = unpack(archive(loaded), first.name)
  expect(copy).toEqual(loaded)
  const plans = memoryPlans(copy.practice).map(json => JSON.parse(json))
  expect(plans).toEqual([descent, first.config].map(({ cards: _, ...plan }) => plan))

  const malformed = structuredClone(copy)
  if (malformed.config.route?.version !== 5) throw Error('Missing current room plan')
  malformed.config.route.plan![0].stamp = 0
  expect(() => unpack(archive(malformed), first.name)).toThrow()

  // Neither reader may restore a malformed course from the memory menu.
  const history = copy.practice!.recent[0].config.route!
  if (history.version !== 5) throw Error('Missing remembered room plan')
  history.plan![0].stamp = 0
  expect(() => unpack(archive(copy), first.name)).toThrow()
  db.bots.get(first.id)!.practice = copy.practice
  await expect(loadBot(first.id)).rejects.toMatchObject({ name: 'DataError' })
})

it('keeps active memories beyond the recent levels and excludes manual or duplicate choices', async () => {
  storage()
  let saved = await saveBot(bot())
  expect(remember({ ...saved, config: { ...saved.config, cards: [] } }, [1, null])).toBeUndefined()
  expect(remember(saved, [1, 1])?.slots).toEqual([1, null])
  for (let total = 2; total <= 18; total++) {
    saved = await saveBot({ ...saved, total, practice: remember(saved, [null, 1]) })
  }
  const read = await loadBot(saved.id)
  expect(read?.practice?.recent).toHaveLength(13)
  expect(read?.practice?.slots).toEqual([null, 1])
  const plans = memoryPlans(read?.practice)
  expect(plans).toHaveLength(1)
  expect(JSON.parse(plans[0])).not.toHaveProperty('cards')
  expect(JSON.parse(plans[0]).weights).toEqual(saved.config.weights)
})
