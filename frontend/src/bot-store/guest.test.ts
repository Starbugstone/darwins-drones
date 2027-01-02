import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { useSession } from '../session'
import { startTraining } from '../runtime'
import { defaultConfig, type Snapshot } from '../types'
import { canRetrySave, needsReload } from '../bot-ui/memory'
import { guest, listBots, loadBot, saveBot, type BotSave } from './index'
import { recordedBody } from './metadata'
import { transaction } from './database'
import { assertGuestWrite } from './guest'
import { seedLegacy, storage } from './storage.fixture'

vi.mock('../runtime', () => ({ startTraining: vi.fn() }))
const start = vi.mocked(startTraining)
const slotKey = JSON.stringify(['guest-slot'])
const config = defaultConfig()
const tab = () => useSession(createPinia())

function checkpoint(generation = 1): Snapshot {
  return {
    generation, population: 16, evaluated: 16, done: false,
    summary: { best: 1, median: 0, completion: 0, progress: .5, meanHp: 1, terms: {} },
  }
}

function bot(id: string): BotSave {
  return {
    id, name: 'Pip', seed: 2, generation: 1, total: 1, revision: 0, updated: 1, done: false,
    size: 2, config, bytes: Uint8Array.of(4, id.charCodeAt(0)), history: [checkpoint()],
  }
}

function complete(generation = 1) {
  const [, , receive, , memory] = start.mock.calls.at(-1)!
  const step = checkpoint(generation)
  memory!.onCheckpoint(Uint8Array.of(generation), step)
  receive(step)
}

beforeEach(() => {
  start.mockReset().mockReturnValue({ setVisible: vi.fn(), setPace: vi.fn(), pause: vi.fn(), resume: vi.fn(), stop: vi.fn() })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('serializes competing creations with the marker, checkpoint and metadata in one v2 transaction', async () => {
  const { db, open, createObjectStore, transaction } = storage(2)
  const result = await Promise.allSettled([saveBot(bot('a')), saveBot(bot('b'))])
  expect(result.filter(item => item.status === 'fulfilled')).toHaveLength(1)
  expect(result.find(item => item.status === 'rejected')?.reason).toMatchObject({ name: 'ConflictError' })
  expect(transaction.mock.calls).toEqual(Array(2).fill([['bots', 'checkpoints', 'levels'], 'readwrite']))
  expect(open).toHaveBeenCalledWith('darwins-drones-bots', 2)
  expect(createObjectStore).not.toHaveBeenCalled()
  const [id] = db.bots.keys()
  expect([...db.checkpoints.keys()]).toEqual([id])
  expect(db.guest.get(slotKey)).toEqual({ state: 'occupied', id })
  expect(await listBots()).toHaveLength(1)
  expect(await loadBot(id)).toMatchObject({ id, bytes: bot(id).bytes })
})

it('checks before starting and admits one identity across double clicks, tabs and an interrupted first run', async () => {
  const { db } = storage()
  const a = tab(), b = tab()
  expect(a.guestSlot).toMatchObject({ status: 'checking', limit: 1, canReset: false })
  await a.start(config)
  await a.chooseBot('')
  expect(start).not.toHaveBeenCalled()
  await Promise.all([a.chooseBot(), b.chooseBot()])
  expect(a.guestSlot).toMatchObject({ status: 'empty', memoryOnly: false })
  a.draftName = 'Lune'
  const first = a.start(config)
  expect(a.guestSlot?.status).toBe('checking')
  expect(a.canStart).toBe(false)
  await Promise.all([first, a.start(config), b.start(config)])
  expect(start).toHaveBeenCalledOnce()
  expect(a.phase).toBe('running')
  expect(b.guestSlot?.status).toBe('blocked')
  expect(db.bots.size).toBe(0)
  const draft = (await guest.inspect()).draft!
  expect(draft.name).toBe('Lune')
  a.cancel()
  const recovered = tab()
  await recovered.chooseBot()
  expect(recovered.draftName).toBe('Lune')
  await recovered.start(config)
  complete()
  recovered.cancel()
  await vi.waitFor(() => expect(recovered.memory.status).toBe('saved'))
  expect(recovered.memory.id).toBe(draft.id)
  expect(recovered.guestSlot).toMatchObject({ status: 'occupied', canReset: true })
  expect(await b.retryList()).toBe(true)
  expect(b.memory.selected).toMatchObject({ id: draft.id, name: 'Lune' })
  await b.chooseBot('')
  await b.chooseBot('other')
  await b.start(config, 'resume')
  expect(start.mock.calls.at(-1)![4]?.from).toMatchObject({ mode: 'resume', bytes: Uint8Array.of(1) })
  expect([...db.bots.keys()]).toEqual([draft.id])
})

it('remembers the last body started before a first checkpoint across a reload and a garage visit', async () => {
  const { db } = storage()
  const player = tab()
  await player.chooseBot()
  player.chooseChassis('racer')
  await player.start({ ...config, chassis: 'scout' })
  expect(db.guest.get(slotKey)).toMatchObject({ state: 'draft', name: 'Zip', chassis: 'racer' })
  expect(db.bots.size).toBe(0)
  player.cancel()

  const reopened = tab()
  await reopened.chooseBot()
  expect(reopened.look).toMatchObject({ name: 'Zip', chassis: 'racer' })
  expect(reopened.bodyLocked).toBe(false)
  const garage = { listBots: async () => [], loadBot: vi.fn(), saveBot: vi.fn() }
  expect(await reopened.switchLibrary({ slot: 1, store: garage })).toBe(true)
  expect(reopened.name).toBe('Pip')
  reopened.chooseChassis('scout')
  expect(await reopened.switchLibrary()).toBe(true)
  expect(reopened.look).toMatchObject({ name: 'Zip', chassis: 'racer' })
  await reopened.start(config)
  expect(start.mock.lastCall![0].chassis).toBe('racer')
  reopened.cancel()
  expect(reopened.plan?.chassis).toBe('racer')
  reopened.chooseChassis('acrobat')
  expect(reopened.plan).toBeUndefined()
  expect(reopened.look).toMatchObject({ name: 'Luma', chassis: 'acrobat' })
  await reopened.start(config)
  expect(start.mock.lastCall![0].chassis).toBe('acrobat')
  expect((await guest.inspect()).draft).toMatchObject({ name: 'Luma', chassis: 'acrobat' })
  reopened.cancel()
})

it.each([undefined, 'unknown'])('opens a draft with a %s body without guessing from its name', async chassis => {
  const { db } = storage()
  db.guest.set(slotKey, { state: 'draft', id: 'a', name: 'Zip', ...chassis && { chassis } })
  const player = tab()
  expect(await player.chooseBot()).toBe(true)
  expect(player.name).toBe('Zip')
  await player.start(config)
  expect(start.mock.lastCall![0]).not.toHaveProperty('chassis')
  expect(player.bodyLocked).toBe(true)
  player.cancel()
})

it('lets the first checkpoint decide when two tabs train one draft in different bodies', async () => {
  storage()
  const first = await guest.reserve('a', 'Zip', '', 'racer')
  expect(first.draft).toEqual({ id: 'a', name: 'Zip', chassis: 'racer' })
  const second = await guest.reserve('a', 'Luma', first.version, 'acrobat')
  expect((await guest.inspect()).draft).toEqual(second.draft)
  const save = ({ id, name, chassis }: NonNullable<typeof first.draft>) => {
    const header = new TextEncoder().encode(JSON.stringify({ chassis }))
    const bytes = Uint8Array.of(80, 73, 80, 83, 7, header.length, 0, ...header, 1)
    return saveBot({ ...bot(id), name, config: { ...config, chassis }, bytes })
  }
  const winner = await save(first.draft!)
  await expect(save(second.draft!)).rejects.toMatchObject({ name: 'ConflictError' })
  expect(await loadBot('a')).toEqual(winner)
  const next = tab()
  await next.chooseBot()
  expect(next.look).toMatchObject({ name: 'Zip', chassis: 'racer' })
  expect(next.bodyLocked).toBe(true)
})

it.each(['pip', 'racer'] as const)('uses the saved %s flight instead of an old Workshop choice until the guest erases it', async body => {
  const { db } = storage()
  const previous = bot('one')
  if (body !== 'pip') previous.config = { ...config, chassis: body }
  const header = new TextEncoder().encode(JSON.stringify(body === 'pip' ? {} : { chassis: body }))
  previous.bytes = Uint8Array.of(80, 73, 80, 83, 7, header.length, 0, ...header, 1, 2, 3)
  previous.look = { name: 'Pip', chassis: 'scout', palette: 'mint', expression: 'grin', accessory: 'bow', scarf: 'sky' }
  const stored = await saveBot(previous)
  const original = structuredClone(db.bots.get(stored.id))
  const player = tab()
  await player.chooseBot()
  expect(player.bodyLocked).toBe(true)
  player.chooseChassis('acrobat')
  expect(player.look).toEqual({ ...previous.look, chassis: body })
  expect(db.bots.get(stored.id)).toStrictEqual(original)
  await player.start({ ...config, chassis: 'scout' })
  expect(start.mock.lastCall![0].chassis ?? 'pip').toBe(body)
  expect(start.mock.lastCall![4]!.from?.bytes).toEqual(previous.bytes)
  player.cancel()
  expect(await player.resetGuestBot(stored.id, stored.revision + 1)).toBe(false)
  expect(player.bodyLocked).toBe(true)
  expect(await player.resetGuestBot(stored.id, stored.revision)).toBe(true)
  expect(await loadBot(stored.id)).toBeUndefined()
  expect(player.bodyLocked).toBe(false)
  player.chooseChassis('acrobat')
  expect(player.name).toBe('Luma')
  await player.start(config)
  expect(start.mock.lastCall![0].chassis).toBe('acrobat')
  expect(start.mock.lastCall![4]!.from).toBeUndefined()
  expect((await guest.inspect()).draft?.id).not.toBe(stored.id)
  player.cancel()
})

it('requires a single explicit legacy choice and preserves inactive records through training, reset and recovery', async () => {
  const { db } = storage(2)
  const a = await seedLegacy(db, bot('a'))
  const b = await seedLegacy(db, bot('b'))
  db.levels.push({ ...bot('a'), revision: 1 }, { ...bot('b'), revision: 7 })
  const archive = () => structuredClone([db.bots.get('b'), db.checkpoints.get('b'), db.levels.filter(item => item.id === 'b')])
  const original = archive()
  const player = tab(), stale = tab()
  await Promise.all([player.chooseBot(), stale.chooseBot()])
  expect(player.guestSlot).toMatchObject({ status: 'choose', limit: 1 })
  expect(player.guestSlot?.choices.map(item => item.id).sort()).toEqual(['a', 'b'])
  expect(player.guestSlot?.choices[0]).not.toHaveProperty('bytes')
  expect(player.guestSlot?.choices[0]).not.toHaveProperty('integrity')
  expect(player.memory.selected).toBeUndefined()
  expect(player.memory.bots).toEqual([])
  expect(await player.chooseBot('')).toBe(false)
  expect(await player.chooseBot('invalid')).toBe(false)
  expect(await player.resetGuestBot('a', a.revision)).toBe(false)
  await player.start(config)
  expect(start).not.toHaveBeenCalled()
  await expect(saveBot(a)).rejects.toMatchObject({ name: 'ConflictError' })
  await expect(guest.reserve('c', 'New', '')).rejects.toMatchObject({ name: 'ConflictError' })
  expect(db.guest.size).toBe(0)
  expect(await player.chooseBot('a')).toBe(true)
  expect(await stale.chooseBot('b')).toBe(false)
  expect(stale.guestSlot?.status).toBe('blocked')
  expect(await player.chooseBot('b')).toBe(false)
  expect(player.guestSlot).toMatchObject({ status: 'occupied', archived: 1, choices: [] })
  expect(player.memory.bots.map(item => item.id)).toEqual(['a'])
  await expect(saveBot({ ...b, name: 'Hidden' })).rejects.toMatchObject({ name: 'ConflictError' })
  await player.start(config)
  expect(start.mock.calls[0]![4]?.from?.bytes).toEqual(a.bytes)
  complete()
  player.cancel()
  await vi.waitFor(() => expect(player.memory.status).toBe('saved'))
  expect(archive()).toStrictEqual(original)
  const reloaded = tab()
  await reloaded.chooseBot()
  expect(reloaded.memory.selected).toMatchObject({ id: 'a', total: 2, revision: 2 })
  expect(await reloaded.resetGuestBot('b', 1)).toBe(false)
  expect(await reloaded.resetGuestBot('a', 1)).toBe(false)
  expect(reloaded.guestSlot?.resetError).toBe('conflict')
  const releasing = reloaded.resetGuestBot('a', 2)
  expect(reloaded.guestSlot?.canReset).toBe(false)
  expect(await reloaded.resetGuestBot('a', 2)).toBe(false)
  expect(await releasing).toBe(true)
  expect(reloaded.history).toEqual([])
  expect(reloaded.memory.selected).toBeUndefined()
  expect(reloaded.brainCheckpoint).toBeUndefined()
  expect(await loadBot('a')).toBeUndefined()
  expect(db.levels.map(item => item.id)).toEqual(['b'])
  expect(archive()).toStrictEqual(original)
  const vacant = tab()
  await vacant.chooseBot()
  expect(vacant.guestSlot).toMatchObject({ status: 'empty', archived: 1, choices: [{ id: 'b' }] })
  expect(vacant.memory.selected).toBeUndefined()
  expect(await vacant.chooseBot('b')).toBe(true)
  expect(vacant.memory.selected).toMatchObject({ id: 'b' })
  expect(archive()).toStrictEqual(original)
  expect(await listBots()).toHaveLength(1)
})

it('keeps rollback clients able to read a single legacy bot with no migration on load', async () => {
  const { db, transaction } = storage(2)
  await seedLegacy(db, bot('a'))
  const raw = structuredClone(db.bots.get('a'))
  transaction.mockClear()
  const player = tab()
  await player.chooseBot()
  expect(player.memory.id).toBe('a')
  expect(transaction.mock.calls.every(([, mode]) => mode === 'readonly')).toBe(true)
  expect(db.guest.size).toBe(0)
  expect(db.bots.get('a')).toStrictEqual(raw)
  player.renameBot('Lune')
  await vi.waitFor(() => expect(player.memory.status).toBe('saved'))
  expect(await loadBot('a')).toMatchObject({ name: 'Lune', bytes: bot('a').bytes })
  expect([...db.bots.keys()]).toEqual(['a'])
})

it('keeps a newer occupied save and its older neighbour intact on rollback', async () => {
  const { db } = storage(2)
  const first = await seedLegacy(db, bot('a'))
  await seedLegacy(db, bot('b'))
  await guest.choose(first, '')
  const stale = tab()
  await stale.chooseBot()
  expect(stale.memory.id).toBe('a')

  // Simulate a newer writer after the choice. Keep the payload and digest
  // otherwise valid so a reader that ignores the version will accept them.
  const next = await saveBot({ ...first, seed: 3, total: 2, bytes: Uint8Array.of(7, 8) })
  const meta = db.bots.get('a')!
  meta.integrity = meta.integrity!.replace(/^v2:/, 'v3:')
  expect(db.levels).toMatchObject([{ id: 'a', revision: 1 }])
  const records = [db.bots, db.checkpoints, db.levels, db.guest]
  const before = structuredClone(records)

  expect(await stale.resetGuestBot('a', first.revision)).toBe(false)
  await stale.start(config)
  await expect(saveBot(first)).rejects.toMatchObject({ name: 'ConflictError' })
  await expect(saveBot(next)).rejects.toMatchObject({ name: 'DataError' })
  await expect(guest.release('a', next.revision, 'empty')).rejects.toMatchObject({ name: 'DataError' })
  const player = tab()
  expect(await player.chooseBot()).toBe(false)
  expect(await player.retryList()).toBe(false)
  expect(player.guestSlot).toMatchObject({
    status: 'blocked', memoryOnly: false, choices: [], archived: 1,
    incompatible: { id: 'a', revision: next.revision }, canReset: true,
  })
  expect(player.memory.selected).toBeUndefined()
  expect(await player.chooseBot('b')).toBe(false)
  expect(await player.playInTab()).toBe(false)
  await player.start(config, 'resume')
  await player.start(config)
  expect(start).not.toHaveBeenCalled()
  expect(records).toStrictEqual(before)

  // Only confirming “Keep inactive” may vacate the slot. Neither bot is erased.
  expect(await player.resetGuestBot('a', next.revision)).toBe(true)
  expect(player.formerName).toBe('')
  expect(player.guestSlot).toMatchObject({ status: 'empty', archived: 2 })
  expect(records.slice(0, 3)).toStrictEqual(before.slice(0, 3))
})

it('blocks stale releases, resumes and late writes after the slot changes elsewhere', async () => {
  storage()
  const saved = await saveBot(bot('a'))
  const player = tab(), old = tab()
  await Promise.all([player.chooseBot(), old.chooseBot()])
  player.renameBot('Nova')
  expect(player.guestSlot?.canReset).toBe(false)
  await vi.waitFor(() => expect(player.memory.status).toBe('saved'))
  expect(await old.resetGuestBot('a', saved.revision)).toBe(false)
  expect(old.guestSlot).toMatchObject({ status: 'blocked', resetError: 'conflict' })
  expect(await old.retryList()).toBe(true)
  expect(old.memory.selected?.name).toBe('Nova')
  expect(player.formerName).toBe('')
  expect(await player.resetGuestBot('a', 2)).toBe(true)
  // The next bot can take the name, but nobody chose it yet.
  expect(player).toMatchObject({ formerName: 'Nova', name: 'Pip' })
  await old.start(config, 'resume')
  expect(start).not.toHaveBeenCalled()
  expect(old.guestSlot?.status).toBe('blocked')
  await expect(saveBot(saved)).rejects.toMatchObject({ name: 'ConflictError' })
  await expect(saveBot(bot('a'))).rejects.toMatchObject({ name: 'ConflictError' })
  await expect(guest.reserve('x', 'Stale', '')).rejects.toMatchObject({ name: 'ConflictError' })
  await player.start(config)
  complete()
  player.cancel()
  await vi.waitFor(() => expect(player.memory.status).toBe('saved'))
  expect(player.memory.id).not.toBe('a')
  expect(await listBots()).toHaveLength(1)
})

it('aborts a partial release and keeps an unreadable or uncertain slot blocked until retry', async () => {
  const { db } = storage()
  const a = await saveBot(bot('a'))
  db.levels.push(a)
  db.error = new DOMException('Unavailable', 'InvalidStateError')
  const player = tab()
  await player.chooseBot()
  expect(player.guestSlot).toMatchObject({ status: 'blocked', memoryOnly: false, canReset: false })
  expect(player.memory.list).toBe('failed')
  await player.chooseBot('')
  await player.start(config)
  expect(start).not.toHaveBeenCalled()
  db.error = undefined
  expect(await player.retryList()).toBe(true)
  db.failDelete = true
  expect(await player.resetGuestBot('a', 1)).toBe(false)
  expect(player.guestSlot).toMatchObject({ status: 'occupied', resetError: 'failed' })
  expect(await loadBot('a')).toEqual(a)
  expect(db.levels).toEqual([a])
  expect(db.guest.get(slotKey)).toMatchObject({ state: 'occupied', id: 'a' })
})

it.each(['legacy', 'damaged', 'engine'])('requires confirmation to keep a %s checkpoint inactive, without deleting it', async fault => {
  const { db } = storage(2)
  await seedLegacy(db, bot('a'))
  if (fault === 'legacy') delete db.bots.get('a')!.integrity
  if (fault === 'damaged') db.checkpoints.get('a')![0]++
  const raw = structuredClone([db.bots.get('a'), db.checkpoints.get('a')])
  const player = tab()
  await player.chooseBot()
  if (fault === 'engine') {
    await player.start(config)
    start.mock.calls[0]![3]('incompatible Pip checkpoint rules')
  }
  expect(player.canStart).toBe(false)
  expect(player.guestSlot).toMatchObject({ canReset: true, incompatible: { id: 'a', revision: 1 } })
  expect(await player.chooseBot('')).toBe(false)
  expect(await player.resetGuestBot('wrong', 1)).toBe(false)
  expect(db.guest.size).toBe(0)
  expect(await player.resetGuestBot('a', 1)).toBe(true)
  expect(player.guestSlot).toMatchObject({ status: 'empty', archived: 1 })
  await player.start(config)
  complete()
  player.cancel()
  await vi.waitFor(() => expect(player.memory.status).toBe('saved'))
  expect(player.memory.id).not.toBe('a')
  expect([db.bots.get('a'), db.checkpoints.get('a')]).toStrictEqual(raw)
  expect(player.guestSlot?.archived).toBe(1)
})

it('keeps exactly one in-memory identity when there is no database, including after a retry', async () => {
  vi.stubGlobal('indexedDB', undefined)
  const player = tab()
  await player.chooseBot()
  expect(player.guestSlot).toMatchObject({ status: 'empty', memoryOnly: true })
  await player.start(config)
  complete()
  const id = player.memory.id
  const revision = player.memory.selected!.revision
  expect(player.guestSlot?.canReset).toBe(false)
  player.cancel()
  expect(await player.chooseBot('')).toBe(false)
  expect(await player.retryList()).toBe(false)
  expect(canRetrySave(player.memory)).toBe(false)
  await player.start(config, 'resume')
  expect(start.mock.calls.at(-1)![4]?.from?.bytes).toEqual(Uint8Array.of(1))
  complete(2)
  player.cancel()
  expect(player.memory.id).toBe(id)
  expect(player.memory.unsaved).toEqual([id])
  expect(await player.resetGuestBot(id, revision)).toBe(false)
  expect(await player.resetGuestBot(id, player.memory.selected!.revision)).toBe(true)
  expect(player.memory.bots).toEqual([])
  expect(player.guestSlot?.status).toBe('empty')
})

// As over plain http. Random numbers are still there.
const insecure = { getRandomValues: (array: Uint8Array<ArrayBuffer>) => webcrypto.getRandomValues(array) }
it('plays without saves, and never opens the ones it holds, on a page where the browser gives no checksum', async () => {
  const { db, open } = storage()
  await saveBot(bot('a'))
  const stored = structuredClone([db.bots, db.checkpoints, db.levels, db.guest])
  open.mockClear()
  vi.stubGlobal('crypto', insecure)
  const player = tab()
  expect(await player.chooseBot()).toBe(true)
  expect(player.guestSlot).toMatchObject({ status: 'empty', memoryOnly: true, unverified: true, choices: [], archived: 0, limit: 1 })
  expect(player.guestSlot?.tabOnly).toBeUndefined()
  expect(player.canStart).toBe(true)
  await player.start(config)
  complete()
  player.cancel()
  const { id } = player.memory
  expect(id).not.toBe('a')
  expect(player.memory).toMatchObject({ status: 'tab', unsaved: [id], selected: { total: 1 } })
  expect(canRetrySave(player.memory)).toBe(false)
  await player.retrySave()
  player.renameBot('Brume')
  await player.start(config)
  complete()
  player.cancel()
  expect(player.memory.selected).toMatchObject({ id, name: 'Brume', total: 2 })
  expect(await player.resetGuestBot(id, player.memory.selected!.revision)).toBe(true)
  expect(player.guestSlot).toMatchObject({ status: 'empty', memoryOnly: true, unverified: true })
  expect(open).not.toHaveBeenCalled()
  expect([db.bots, db.checkpoints, db.levels, db.guest]).toStrictEqual(stored)

  // The same saves open where the browser can check them.
  vi.stubGlobal('crypto', webcrypto)
  const secure = tab()
  await secure.chooseBot()
  expect(secure.memory.selected).toMatchObject({ id: 'a' })
  expect(secure.guestSlot).toMatchObject({ status: 'occupied', memoryOnly: false, unverified: false })
})

it('names a missing database as the reason, even without a checksum', () => {
  vi.stubGlobal('indexedDB', undefined)
  vi.stubGlobal('crypto', insecure)
  expect(tab().guestSlot).toMatchObject({ memoryOnly: true, unverified: false })
})

const refusals = ['throw', 'event'] as const
const denied = (name: string) => new DOMException('The user denied permission to access the database.', name)

it.each(refusals)('plays in one tab when the browser definitely refuses to open storage by %s', async by => {
  const { db, open, transaction } = storage()
  db.refusal = { by, error: denied('SecurityError') }
  const player = tab()
  expect(await player.chooseBot()).toBe(true)
  expect(player.guestSlot).toMatchObject({ status: 'empty', memoryOnly: true, limit: 1, canReset: false })
  expect(player.guestSlot?.tabOnly).toBeUndefined()
  expect(player.memory).toMatchObject({ status: 'tab', bots: [] })
  expect(player.memory.list).toBeUndefined()
  open.mockClear()
  // Storage that comes back later must not turn this bot into a second guest save.
  db.refusal = undefined
  await player.start(config)
  complete()
  player.cancel()
  const { id } = player.memory
  expect(player.memory.unsaved).toEqual([id])
  expect(canRetrySave(player.memory)).toBe(false)
  await player.retrySave()
  await player.start(config)
  complete()
  player.cancel()
  expect(player.memory.selected).toMatchObject({ id, total: 2 })
  expect(await player.chooseBot('')).toBe(false)
  expect(await player.resetGuestBot(id, player.memory.selected!.revision)).toBe(true)
  expect(player.guestSlot).toMatchObject({ status: 'empty', memoryOnly: true })
  expect(open).not.toHaveBeenCalled()
  expect(transaction).not.toHaveBeenCalled()
  expect(db.bots.size + db.guest.size).toBe(0)
})

// Chromium reports blocked site data and a store it can't open under one name.
it.each(refusals.flatMap(by => ['UnknownError', 'QuotaExceededError'].map(name => [by, name] as const)))(
  'asks before playing without saves that may exist, after a refusal by %s with %s', async (by, name) => {
    const { db, open, transaction } = storage()
    const saved = await saveBot(bot('a'))
    const stored = structuredClone([db.bots, db.checkpoints, db.levels, db.guest])
    db.refusal = { by, error: denied(name) }
    const player = tab()
    expect(await player.chooseBot()).toBe(false)
    const offer = { status: 'blocked', memoryOnly: false, tabOnly: 'offered', canReset: false }
    expect(player.guestSlot).toMatchObject(offer)
    await player.start(config)
    expect(await player.chooseBot('')).toBe(false)
    expect(start).not.toHaveBeenCalled()
    expect(await player.retryList()).toBe(false)
    expect(player.guestSlot).toMatchObject(offer)
    // Retry opens the real save as soon as the browser allows it, and the offer is gone.
    const patient = tab()
    await patient.chooseBot()
    db.refusal = undefined
    expect(await patient.retryList()).toBe(true)
    expect(patient.memory.selected).toMatchObject({ id: 'a', revision: saved.revision })
    expect(patient.guestSlot?.tabOnly).toBeUndefined()
    expect(await patient.playInTab()).toBe(false)
    expect(patient.guestSlot).toMatchObject({ status: 'occupied', memoryOnly: false })

    open.mockClear()
    transaction.mockClear()
    expect(await player.playInTab()).toBe(true)
    expect(player.guestSlot).toMatchObject({ status: 'empty', memoryOnly: true, tabOnly: 'chosen', limit: 1, choices: [], archived: 0 })
    expect(await player.playInTab()).toBe(false)
    await player.start(config)
    complete()
    player.cancel()
    await player.retrySave()
    player.renameBot('Brume')
    const { id } = player.memory
    expect(id).not.toBe('a')
    expect(player.memory).toMatchObject({ status: 'tab', unsaved: [id], selected: { name: 'Brume', total: 1 } })
    expect(await player.chooseBot('')).toBe(false)
    expect(await player.resetGuestBot(id, player.memory.selected!.revision)).toBe(true)
    expect(open).not.toHaveBeenCalled()
    expect(transaction).not.toHaveBeenCalled()
    expect([db.bots, db.checkpoints, db.levels, db.guest]).toStrictEqual(stored)
  })

const noRoom = { status: 'blocked', full: true, tabOnly: 'offered', memoryOnly: false, canReset: false }

it('says that storage is full when a new bot can’t start, and keeps it as the player set it up', async () => {
  const { db } = storage()
  const player = tab()
  await player.chooseBot()
  player.draftName = 'Lune'
  player.applyLook(look)
  player.config = { ...player.config, population: 40 }
  const asSetUp = () => [player.name, player.look.palette, player.config.population]
  db.full = true
  for (let attempt = 0; attempt < 2; attempt++) {
    await player.start(player.config)
    expect(player.guestSlot).toMatchObject(noRoom)
    expect(player.canStart).toBe(false)
    // The saves can be read, so trying again leads back to Start with nothing lost.
    expect(await player.retryList()).toBe(true)
    expect(player.guestSlot).toMatchObject({ status: 'empty', full: false, memoryOnly: false })
    expect(player.guestSlot?.tabOnly).toBeUndefined()
    expect(asSetUp()).toEqual(['Lune', 'mint', 40])
  }
  expect(start).not.toHaveBeenCalled()
  expect(db.guest.size).toBe(0)

  db.full = false
  await player.start(player.config)
  complete()
  player.cancel()
  await vi.waitFor(() => expect(player.memory.status).toBe('saved'))
  expect(player.memory.selected).toMatchObject({ name: 'Lune', config: { population: 40 } })

  // Another tab ran out of room before that. Trying again opens the bot that was saved since.
  db.bots.clear()
  db.checkpoints.clear()
  db.guest.clear()
  const late = tab()
  await late.chooseBot()
  late.draftName = 'Brume'
  db.full = true
  await late.start(config)
  db.full = false
  await saveBot(bot('a'))
  expect(await late.retryList()).toBe(true)
  expect(late.memory.selected).toMatchObject({ id: 'a', name: 'Pip' })
  expect(late.history).toHaveLength(1)
})

it.each(['try again', 'play in the tab'])('keeps a new bot as set up when a full browser refuses an older one, then can %s', async next => {
  const { db } = storage()
  await seedLegacy(db, bot('a'))
  await seedLegacy(db, bot('b'))
  const player = tab()
  await player.chooseBot()
  await player.chooseBot('a')
  expect(await player.resetGuestBot('a', 1)).toBe(true)
  player.draftName = 'Lune'
  player.applyLook(look)
  player.config = { ...player.config, population: 40 }
  const asSetUp = () => [player.name, player.look, player.config.population]
  const setUp = ['Lune', { ...look, name: 'Lune' }, 40]
  expect(asSetUp()).toEqual(setUp)
  db.full = true
  expect(await player.chooseBot('b')).toBe(false)
  expect(player.guestSlot).toMatchObject(noRoom)
  expect(asSetUp()).toEqual(setUp)
  if (next === 'try again') {
    expect(await player.retryList()).toBe(true)
    expect(player.guestSlot).toMatchObject({ status: 'empty', choices: [{ id: 'b' }] })
    expect(asSetUp()).toEqual(setUp)
    // With room again, the older bot opens with its own look.
    db.full = false
    expect(await player.chooseBot('b')).toBe(true)
    expect(asSetUp()).toEqual(['Pip', expect.not.objectContaining({ palette: 'mint' }), config.population])
  } else {
    expect(await player.playInTab()).toBe(true)
    expect(asSetUp()).toEqual(setUp)
  }
})

it('can play a new bot in the tab when storage is full, with every saved bot left alone', async () => {
  const { db, open } = storage()
  const player = tab()
  await player.chooseBot()
  player.draftName = 'Lune'
  player.config = { ...player.config, population: 40 }
  db.full = true
  await player.start(player.config)
  open.mockClear()
  expect(await player.playInTab()).toBe(true)
  expect(player.guestSlot).toMatchObject({ status: 'empty', full: true, tabOnly: 'chosen', memoryOnly: true, choices: [], archived: 0 })
  expect([player.name, player.config.population, player.canStart]).toEqual(['Lune', 40, true])
  await player.start(player.config)
  complete()
  player.cancel()
  expect(player.memory).toMatchObject({ status: 'tab', selected: { name: 'Lune', total: 1 } })
  expect(open).not.toHaveBeenCalled()

  // Keeping the choice between several saved bots needs the same small write.
  await seedLegacy(Object.assign(db, { full: false }), bot('a'))
  await seedLegacy(db, bot('b'))
  const stored = structuredClone([db.bots, db.checkpoints, db.levels, db.guest])
  db.full = true
  const chooser = tab()
  await chooser.chooseBot()
  expect(await chooser.chooseBot('a')).toBe(false)
  expect(chooser.guestSlot).toMatchObject(noRoom)
  expect(await chooser.retryList()).toBe(true)
  expect(chooser.guestSlot).toMatchObject({ status: 'choose', full: false })
  expect(await chooser.chooseBot('b')).toBe(false)
  expect(await chooser.playInTab()).toBe(true)
  expect(chooser.guestSlot).toMatchObject({ status: 'empty', memoryOnly: true, choices: [] })
  await chooser.start(config)
  complete()
  chooser.cancel()
  expect(chooser.memory).toMatchObject({ status: 'tab', selected: { name: 'Pip', total: 1 } })
  expect(['a', 'b']).not.toContain(chooser.memory.id)
  expect([db.bots, db.checkpoints, db.levels, db.guest]).toStrictEqual(stored)
})

it('takes over an old bot’s name and look in a full browser, once', async () => {
  const { db } = storage()
  await seedLegacy(db, trained('a'))
  db.guest.set(slotKey, { state: 'occupied', id: 'a' })
  const original = raw(db, 'a')
  const player = tab()
  await player.chooseBot()
  db.full = true
  await player.start(player.config)
  expect(player.guestSlot).toMatchObject(noRoom)
  await player.playInTab()
  expect(player.guestSlot).toMatchObject({ status: 'empty', memoryOnly: true, before: { id: 'a' } })
  expect([player.name, player.look, player.config.population]).toEqual(['Nova', look, 40])
  await player.start(player.config)
  complete()
  player.cancel()
  const { id, revision } = player.memory.selected!
  expect(await player.resetGuestBot(id, revision)).toBe(true)
  expect(player.guestSlot).toMatchObject({ status: 'empty', memoryOnly: true })
  expect(player.guestSlot?.before).toBeUndefined()
  expect(player.name).toBe('Pip')
  await player.start(config)
  complete()
  expect(player.memory.id).not.toBe(id)
  expect(raw(db, 'a')).toStrictEqual(original)
  expect(db.guest.get(slotKey)).toEqual({ state: 'occupied', id: 'a' })
})

it('never offers to leave an open bot behind because storage is full', async () => {
  const { db } = storage()
  await saveBot(bot('a'))
  const player = tab()
  await player.chooseBot()
  db.refusal = { by: 'event', error: denied('QuotaExceededError') }
  await player.start(config)
  expect(player.guestSlot).toMatchObject({ status: 'blocked', full: false })
  expect(player.guestSlot?.tabOnly).toBeUndefined()
  expect(await player.playInTab()).toBe(false)
  expect(await player.retryList()).toBe(false)
  expect(player.guestSlot?.tabOnly).toBeUndefined()
  expect(player.memory.selected?.id).toBe('a')
  expect(start).not.toHaveBeenCalled()
})

it.each([
  ['another tab holding an older version', 'blocked'],
  ['a newer version', new DOMException('Newer', 'VersionError')],
  ['an aborted upgrade', new DOMException('Aborted', 'AbortError')],
  ['an unnamed failure', new Error('Unavailable')],
  ['a failure while reading', 'transaction'],
] as const)('keeps a guest blocked with no way past the saves after %s', async (_, fault) => {
  const { db, open } = storage()
  await saveBot(bot('a'))
  if (fault === 'transaction') db.error = denied('UnknownError')
  else if (fault === 'blocked') {
    open.mockImplementationOnce(() => {
      const request = { onblocked: () => {} }
      queueMicrotask(() => request.onblocked())
      return request as never
    })
  } else db.refusal = { by: 'event', error: fault }
  const player = tab()
  expect(await player.chooseBot()).toBe(false)
  expect(player.guestSlot).toMatchObject({ status: 'blocked', memoryOnly: false })
  expect(player.guestSlot?.tabOnly).toBeUndefined()
  expect(await player.playInTab()).toBe(false)
  await player.start(config)
  expect(start).not.toHaveBeenCalled()
  db.error = undefined
  db.refusal = undefined
  expect(await player.retryList()).toBe(true)
  expect(player.memory.selected?.id).toBe('a')
})

it.each(['SecurityError', 'UnknownError'])('keeps the bot and its unsaved progress when storage refuses to open later with %s', async name => {
  const { db, open } = storage()
  await saveBot(bot('a'))
  const player = tab()
  await player.chooseBot()
  await player.start(config, 'resume')
  db.refusal = { by: 'throw', error: denied(name) }
  complete(2)
  player.cancel()
  await vi.waitFor(() => expect(player.memory.unsaved).toEqual(['a']))
  await player.start(config)
  const held = { status: 'blocked', memoryOnly: false, canReset: false }
  expect(player.guestSlot).toMatchObject(held)
  expect(await player.retryList()).toBe(false)
  expect(player.guestSlot).toMatchObject(held)
  expect(player.guestSlot?.tabOnly).toBeUndefined()
  expect(await player.playInTab()).toBe(false)
  expect(player.memory.selected).toMatchObject({ id: 'a', generation: 2 })
  expect(start).toHaveBeenCalledOnce()
  db.refusal = undefined
  expect(await player.retryList()).toBe(true)
  await player.retrySave()
  expect(await loadBot('a')).toMatchObject({ generation: 2, bytes: Uint8Array.of(2) })

  // The list proves that a guest is here even if the population can't be read next.
  const work = open.getMockImplementation()!
  open.mockImplementationOnce(work).mockImplementationOnce(() => { throw denied(name) })
  const reopened = tab()
  expect(await reopened.chooseBot()).toBe(false)
  expect(reopened.guestSlot).toMatchObject(held)
  expect(await reopened.playInTab()).toBe(false)
  expect(await reopened.retryList()).toBe(true)
  // An empty place that was read once is known too.
  expect(await reopened.resetGuestBot('a', 2)).toBe(true)
  db.refusal = { by: 'event', error: denied(name) }
  await reopened.start(config)
  expect(await reopened.retryList()).toBe(false)
  expect(reopened.guestSlot).toMatchObject(held)
  expect(await reopened.playInTab()).toBe(false)
  expect(start).toHaveBeenCalledOnce()
})

it('stops a running stale tab at the next checkpoint without resurrecting its released bot', async () => {
  const { db } = storage()
  await saveBot(bot('a'))
  const player = tab(), writer = tab()
  await Promise.all([player.chooseBot(), writer.chooseBot()])
  await writer.start(config)
  const worker = start.mock.results.at(-1)!.value
  expect(await player.resetGuestBot('a', 1)).toBe(true)
  complete()
  await vi.waitFor(() => expect(writer.guestSlot?.status).toBe('blocked'))
  expect(writer.phase).toBe('cancelled')
  expect(worker.stop).toHaveBeenCalledOnce()
  expect(writer.memory).toMatchObject({ issue: 'conflict', unsaved: ['a'] })
  expect(await writer.retryList()).toBe(false)
  expect(await writer.resetGuestBot('a', 1)).toBe(false)
  await writer.retrySave()
  await writer.start(config)
  expect(start).toHaveBeenCalledOnce()
  expect(db.bots.size).toBe(0)
  expect(db.guest.get(slotKey)).toMatchObject({ state: 'empty' })
})

it('erases a bot after a generation that was never kept, but never progress that can still be saved', async () => {
  const { db } = storage()
  await saveBot(bot('a'))
  const player = tab()
  await player.chooseBot()
  await player.start(config, 'resume')
  // The worker can send a summary without a checkpoint.
  const miss = (generation: number) => start.mock.calls.at(-1)![2](checkpoint(generation))
  miss(2)
  expect(player.checkpointMissed).toBe(true)
  expect(player.guestSlot?.canReset).toBe(false)
  // The next generation reaches this tab but not the browser, and the one after is missed again.
  db.error = new DOMException('Full', 'QuotaExceededError')
  complete(3)
  miss(4)
  player.cancel()
  await vi.waitFor(() => expect(player.memory.issue).toBe('quota'))
  expect(player.checkpointMissed).toBe(true)
  expect(player.guestSlot?.canReset).toBe(false)
  expect(await player.resetGuestBot('a', player.memory.selected!.revision)).toBe(false)
  db.error = undefined
  await player.retrySave()
  await vi.waitFor(() => expect(player.memory).toMatchObject({ status: 'saved', unsaved: [], selected: { generation: 3 } }))
  // Generation 4 is gone, and no save can bring it back.
  expect(player.checkpointMissed).toBe(true)
  expect(player.guestSlot?.canReset).toBe(true)
  expect(await player.resetGuestBot('a', player.memory.selected!.revision + 1)).toBe(false)
  expect(db.bots.has('a')).toBe(true)
  expect(await player.resetGuestBot('a', player.memory.selected!.revision)).toBe(true)
  expect(db.bots.size).toBe(0)
  expect(player.checkpointMissed).toBe(false)
})

it('recovers the latest tab checkpoint after both a failed save and a failed admission read', async () => {
  const { db } = storage()
  await saveBot(bot('a'))
  const player = tab()
  await player.chooseBot()
  await player.start(config, 'resume')
  db.error = new DOMException('Full', 'QuotaExceededError')
  complete(2)
  player.cancel()
  await vi.waitFor(() => expect(player.memory.issue).toBe('quota'))
  expect(player.guestSlot?.canReset).toBe(false)
  expect(player.bodyLocked).toBe(true)
  player.chooseChassis('racer')
  expect(player.name).toBe('Pip')
  await player.start(config)
  expect(player.guestSlot?.status).toBe('blocked')
  db.error = undefined
  expect(await player.retryList()).toBe(true)
  expect(player.memory.selected?.generation).toBe(2)
  expect(player.memory.unsaved).toEqual(['a'])
  await player.retrySave()
  expect(player.memory.status).toBe('saved')
  expect(await loadBot('a')).toMatchObject({ generation: 2, bytes: Uint8Array.of(2) })
})

// The first check already sees the rival, or it fails to read and only Retry sees it.
it.each((['changes', 'erases'] as const).flatMap(rival => [[rival, 'start'], [rival, 'retry']] as const))(
  'offers only a reload once another tab %s a bot whose save was full, found on %s', async (rival, found) => {
    const { db } = storage()
    await saveBot(bot('a'))
    const player = tab(), other = tab()
    await Promise.all([player.chooseBot(), other.chooseBot()])
    await player.start(config, 'resume')
    db.error = new DOMException('Full', 'QuotaExceededError')
    complete(2)
    player.cancel()
    await vi.waitFor(() => expect(player.memory.issue).toBe('quota'))
    expect(canRetrySave(player.memory)).toBe(true)
    if (found === 'retry') {
      db.error = new DOMException('Unavailable', 'InvalidStateError')
      await player.start(config)
      expect(player.memory.list).toBe('failed')
      expect(needsReload(player.memory)).toBe(false)
    }
    db.error = undefined
    if (rival === 'changes') {
      other.renameBot('Nova')
      await vi.waitFor(() => expect(other.memory.status).toBe('saved'))
    } else expect(await other.resetGuestBot('a', 1)).toBe(true)
    const stored = structuredClone([db.bots, db.checkpoints, db.levels, db.guest])
    const before = player.brainCheckpoint
    expect(before).toBeDefined()

    if (found === 'start') await player.start(config)
    else expect(await player.retryList()).toBe(false)
    const taken = { status: 'tab', issue: 'conflict', unsaved: ['a'], selected: { id: 'a', generation: 2 } }
    for (const retry of [() => player.retryList(), () => player.retrySave(), () => player.start(config), () => player.chooseBot()]) {
      expect(player.memory).toMatchObject(taken)
      expect(player.guestSlot).toMatchObject({ status: 'blocked', memoryOnly: false, canReset: false })
      expect(needsReload(player.memory)).toBe(true)
      expect(canRetrySave(player.memory)).toBe(false)
      await retry()
    }
    // The checkpoint keeps its identity only while the same bytes are held.
    expect(player.brainCheckpoint).toBe(before)
    expect(start).toHaveBeenCalledOnce()
    expect([db.bots, db.checkpoints, db.levels, db.guest]).toStrictEqual(stored)
  })

it('never interprets a missing active save, orphaned population or unknown marker as an empty slot', async () => {
  const { db } = storage()
  const player = tab()
  db.guest.set(slotKey, { state: 'occupied', id: 'a' })
  expect(await player.chooseBot()).toBe(false)
  db.guest.set(slotKey, { state: 'unknown' })
  expect(await player.retryList()).toBe(false)
  db.guest.clear()
  db.checkpoints.set('a', bot('a').bytes)
  expect(await player.retryList()).toBe(false)
  expect(player.guestSlot).toMatchObject({ status: 'blocked', canReset: false })
  expect(player.guestSlot?.incompatible).toBeUndefined()
  expect(player.canStart).toBe(false)
  await expect(saveBot(bot('b'))).rejects.toMatchObject({ name: 'DataError' })
  expect(db.bots.size).toBe(0)
})

it('can retry an unreadable legacy choice and use the good save without touching the other record', async () => {
  const { db } = storage()
  await seedLegacy(db, bot('a'))
  await seedLegacy(db, bot('b'))
  delete db.bots.get('a')!.integrity
  const player = tab()
  await player.chooseBot()
  expect(await player.chooseBot('a')).toBe(false)
  expect(player.guestSlot?.incompatible?.id).toBe('a')
  expect(db.guest.size).toBe(0)
  expect(await player.retryList()).toBe(true)
  expect(player.guestSlot?.status).toBe('choose')
  expect(await player.chooseBot('b')).toBe(true)
  expect(player.memory.selected?.id).toBe('b')
  expect(db.checkpoints.get('a')).toEqual(bot('a').bytes)
  expect(db.bots.get('a')).not.toHaveProperty('integrity')
})

/** A save with the start every format shares. Format 3 came with the four jets, format 4 with 32 memory cells, format 5 with the first brain. */
const pips = (format: number, ...rest: number[]) => Uint8Array.of(80, 73, 80, 83, format, ...rest)
const look = { name: 'Nova', palette: 'mint', expression: 'wink', accessory: 'bow' }
const trained = (id: string, extra: Partial<BotSave> = {}): BotSave => {
  const bytes = extra.bytes ?? pips(3, id.charCodeAt(0))
  return { ...bot(id), name: 'Nova', look, bytes, size: bytes.length, config: { ...config, population: 40, generations: 7 }, ...extra }
}
type Db = ReturnType<typeof storage>['db']
const raw = ({ bots, checkpoints, levels }: Db, ...ids: string[]) => structuredClone(
  ids.map(id => [bots.get(id), checkpoints.get(id), levels.filter(item => item.id === id)]))

it('gives an explicit Pip draft priority over the body of a retired bot while keeping its outfit', async () => {
  const { db } = storage()
  await seedLegacy(db, trained('old', { look: { ...look, chassis: 'scout' } }))
  const original = raw(db, 'old')
  const player = tab()
  await player.chooseBot()
  expect(player.look).toMatchObject({ ...look, chassis: 'scout' })
  player.chooseChassis('pip')
  await player.start(config)
  player.cancel()
  const reopened = tab()
  await reopened.chooseBot()
  expect(reopened.look).toEqual({ ...look, chassis: 'pip' })
  expect(raw(db, 'old')).toEqual(original)
})

it.each([1, 2, 3, 4, 5, 6])('rejects a format %i write and protects the occupied retired record', async format => {
  const { db } = storage(2)
  const header = new TextEncoder().encode(JSON.stringify({ chassis: 'scout' }))
  const old = trained('a', { bytes: pips(format, header.length, 0, ...header) })
  await expect(saveBot(old)).rejects.toMatchObject({ name: 'DataError' })
  expect([db.bots.size, db.checkpoints.size, db.guest.size]).toEqual([0, 0, 0])

  const saved = await seedLegacy(db, old)
  db.guest.set(slotKey, { state: 'occupied', id: old.id })
  const original = raw(db, old.id)
  for (const seed of [saved.seed, saved.seed + 1]) {
    await expect(saveBot({ ...saved, seed, bytes: pips(7, 1) })).rejects.toMatchObject({ name: 'DataError' })
  }
  expect(raw(db, old.id)).toStrictEqual(original)
  expect(db.guest.get(slotKey)).toEqual({ state: 'occupied', id: old.id })
})

it.each([5, 6])('keeps the verified plan without decoding a format %i body', async format => {
  const { db } = storage(2)
  const header = new TextEncoder().encode(JSON.stringify({ chassis: 'scout' }))
  const bytes = pips(format, header.length, 0, ...header)
  expect(recordedBody(bytes)).toBeUndefined()
  await seedLegacy(db, trained('old', { bytes, look: { ...look, chassis: 'scout' } }))
  const original = raw(db, 'old')
  const player = tab()
  await player.chooseBot()
  expect(player.guestSlot).toMatchObject({ status: 'empty', retired: 1 })
  expect(player.config).toMatchObject({ population: 40, generations: 7 })
  expect(player.look).toMatchObject({ chassis: 'scout' })
  expect(raw(db, 'old')).toStrictEqual(original)
})

it.each([1, 2, 3, 4, 5, 6])('starts a fresh bot with the name, look and plan of one saved in format %i, and never changes the old one', async format => {
  const { db, transaction } = storage(2)
  await seedLegacy(db, trained('a', { bytes: pips(format, 97), config: { ...config, population: 40, generations: 7, route: { version: 4, seed: 9, screens: 5 }, weights: { ...config.weights, spin: 2, time: 3 } } }))
  db.levels.push({ ...trained('a', { bytes: pips(format, 97) }), revision: 1 })
  db.guest.set(slotKey, { state: 'occupied', id: 'a' })
  const original = raw(db, 'a')
  await expect(loadBot('a')).rejects.toMatchObject({ name: 'DataError' })
  transaction.mockClear()

  // Every visit finds the same fresh bot. Looking changes nothing, so an earlier game could still open the old one.
  for (let visit = 0; visit < 2; visit++) {
    const player = tab()
    expect(await player.chooseBot()).toBe(true)
    expect(player.guestSlot).toMatchObject({ status: 'empty', before: { id: 'a', name: 'Nova' }, archived: 1, retired: 1, choices: [] })
    expect(player.memory.selected).toBeUndefined()
    expect([player.name, player.look, player.canStart]).toEqual(['Nova', look, true])
    // Screens unlock from zero again.
    expect(player.config).toMatchObject({ population: 40, generations: 7, route: { seed: 9, screens: 2 }, weights: { time: 0 }, cards: ['far', null] })
  }
  expect(transaction.mock.calls.every(([, mode]) => mode === 'readonly')).toBe(true)
  expect(db.guest.get(slotKey)).toEqual({ state: 'occupied', id: 'a' })

  // Stopped before the first save, the fresh bot still explains itself after a reload.
  const first = tab()
  await first.chooseBot()
  await first.start(first.config)
  expect(start.mock.calls.at(-1)![4]?.from).toBeUndefined()
  first.cancel()
  const player = tab()
  await player.chooseBot()
  expect(player.guestSlot).toMatchObject({ status: 'empty', before: { id: 'a' } })
  expect([player.name, player.look]).toEqual(['Nova', look])

  await player.start(player.config)
  complete()
  player.cancel()
  await vi.waitFor(() => expect(player.memory.status).toBe('saved'))
  expect(player.memory.selected).toMatchObject({ name: 'Nova', look, total: 1 })
  expect(player.memory.id).not.toBe('a')
  expect(player.guestSlot).toMatchObject({ status: 'occupied', archived: 1, retired: 1 })
  expect(player.guestSlot?.before).toBeUndefined()
  expect(raw(db, 'a')).toStrictEqual(original)

  // Erasing the new bot leaves a blank start, not another reset.
  expect(await player.resetGuestBot(player.memory.id, player.memory.selected!.revision)).toBe(true)
  const later = tab()
  await later.chooseBot()
  expect(later.guestSlot).toMatchObject({ status: 'empty', archived: 1, choices: [] })
  expect(later.guestSlot?.before).toBeUndefined()
  expect(later.name).toBe('Pip')
  expect(raw(db, 'a')).toStrictEqual(original)
})

it('opens the active bot when another one can’t be read, and says so only once that one is chosen', async () => {
  const { db } = storage(2)
  await seedLegacy(db, trained('a', { bytes: pips(7, 1) }))
  await seedLegacy(db, trained('b', { name: 'Comet', bytes: pips(7, 2) }))
  db.guest.set(slotKey, { state: 'occupied', id: 'a' })
  db.unreadable.add('b')
  const original = raw(db, 'a', 'b')
  const player = tab()
  expect(await player.chooseBot()).toBe(true)
  expect(player.memory.selected?.id).toBe('a')
  expect(player.guestSlot).toMatchObject({ status: 'occupied', archived: 1, retired: 0 })

  // The bot in the slot has no stand-in. Nothing may start over it.
  db.unreadable.add('a')
  const stuck = tab()
  expect(await stuck.chooseBot()).toBe(false)
  expect(stuck.guestSlot).toMatchObject({ status: 'blocked', canReset: false })
  expect(stuck.canStart).toBe(false)

  // A fresh bot can start from an old one beside it.
  db.unreadable.delete('a')
  db.checkpoints.set('a', pips(3, 1))
  const fresh = tab()
  expect(await fresh.chooseBot()).toBe(true)
  expect(fresh.guestSlot).toMatchObject({ status: 'empty', before: { id: 'a' }, retired: 1, choices: [{ id: 'b' }] })
  expect(await fresh.chooseBot('b')).toBe(false)
  expect(fresh.guestSlot?.status).toBe('blocked')
  expect(await fresh.retryList()).toBe(true)
  expect(fresh.guestSlot).toMatchObject({ status: 'empty', before: { id: 'a' } })
  expect(db.guest.get(slotKey)).toEqual({ state: 'occupied', id: 'a' })
  expect(raw(db, 'b')).toStrictEqual(original.slice(1))
})

it('keeps the name, look and plan of an old bot when a damaged one is set aside', async () => {
  const { db } = storage(2)
  await seedLegacy(db, trained('a'))
  const spare = await seedLegacy(db, trained('b', { name: 'Comet', bytes: pips(7, 1) }))
  delete db.bots.get('b')!.integrity
  db.guest.set(slotKey, { state: 'occupied', id: 'a' })
  const original = raw(db, 'a', 'b')
  const player = tab()
  await player.chooseBot()
  expect(await player.chooseBot('b')).toBe(false)
  expect(player.guestSlot).toMatchObject({ canReset: true, incompatible: { id: 'b' } })
  expect(await player.resetGuestBot('b', spare.revision)).toBe(true)
  const reopened = tab()
  await reopened.chooseBot()
  for (const page of [player, reopened]) {
    expect(page.guestSlot).toMatchObject({ status: 'empty', before: { id: 'a' }, archived: 2, choices: [{ id: 'b' }] })
    expect([page.name, page.look, page.config.population]).toEqual(['Nova', look, 40])
  }
  expect(db.guest.get(slotKey)).toEqual({ state: 'empty', version: expect.any(String), before: 'a' })
  await reopened.start(reopened.config)
  complete()
  reopened.cancel()
  await vi.waitFor(() => expect(reopened.memory.status).toBe('saved'))
  expect(reopened.memory.selected?.name).toBe('Nova')
  expect(raw(db, 'a', 'b')).toStrictEqual(original)
})

it.each([
  ['a plan that changed', { config: { ...config, population: 5e8, route: undefined } }],
  ['no plan', { config: undefined }],
])('gives a fresh bot the default plan when the old record has %s', async (_, damage) => {
  const { db } = storage(2)
  await seedLegacy(db, trained('a'))
  Object.assign(db.bots.get('a')!, damage)
  db.guest.set(slotKey, { state: 'occupied', id: 'a' })
  const original = raw(db, 'a')
  const player = tab()
  expect(await player.chooseBot()).toBe(true)
  expect(player.guestSlot).toMatchObject({ status: 'empty', before: { id: 'a', name: 'Nova' } })
  expect([player.name, player.look, player.canStart]).toEqual(['Nova', look, true])
  expect(player.config).toMatchObject({ population: config.population, generations: config.generations, style: config.style })
  await player.start(player.config)
  expect(player.phase).toBe('running')
  expect(raw(db, 'a')).toStrictEqual(original)
})

it('follows the bot used last when several with an older brain are stored, without asking', async () => {
  const { db } = storage(2)
  for (const [id, name, updated] of [['a', 'Lune', 5], ['b', 'Nova', 9], ['c', 'Biscuit', 7]] as const) {
    await seedLegacy(db, trained(id, { name, bytes: pips({ a: 2, b: 3, c: 1 }[id], 0) }))
    db.bots.get(id)!.updated = updated
  }
  const original = raw(db, 'a', 'b', 'c')
  const player = tab()
  await player.chooseBot()
  expect(player.guestSlot).toMatchObject({ status: 'empty', before: { id: 'b' }, archived: 3, retired: 3, choices: [] })
  expect(player.name).toBe('Nova')
  for (const id of ['a', 'b', 'c']) expect(await player.chooseBot(id)).toBe(false)
  await player.start(player.config)
  complete()
  player.cancel()
  await vi.waitFor(() => expect(player.memory.status).toBe('saved'))
  expect(raw(db, 'a', 'b', 'c')).toStrictEqual(original)
})

it('stops a tab still running the older game once the fresh bot starts, and keeps what it had saved', async () => {
  const { db } = storage(2)
  const old = await seedLegacy(db, trained('a'))
  db.guest.set(slotKey, { state: 'occupied', id: 'a' })
  const player = tab()
  await player.chooseBot()
  // The older game saves again before the player presses Start, which the fresh bot doesn't mind.
  const oldTabMayWrite = () => transaction(['bots', 'checkpoints', 'levels'], 'readwrite',
    tx => assertGuestWrite(tx, old.id, true))
  await oldTabMayWrite()
  await seedLegacy(db, { ...old, bytes: pips(3, 1), total: 2, generation: 2 })
  await player.start(player.config)
  expect(player.phase).toBe('running')
  const original = raw(db, 'a')
  await expect(oldTabMayWrite()).rejects.toMatchObject({ name: 'ConflictError' })
  complete()
  player.cancel()
  await vi.waitFor(() => expect(player.memory.status).toBe('saved'))
  expect(raw(db, 'a')).toStrictEqual(original)
})

it('offers a bot of this game again after a trip back to an earlier one', async () => {
  const { db } = storage(2)
  await seedLegacy(db, trained('a'))
  await seedLegacy(db, trained('b', { name: 'Comet', bytes: pips(7, 1) }))
  // The earlier game set the newer bot aside and opened the old one.
  db.guest.set(slotKey, { state: 'occupied', id: 'a' })
  const original = raw(db, 'a', 'b')
  const player = tab()
  await player.chooseBot()
  expect(player.guestSlot).toMatchObject({ status: 'empty', before: { id: 'a' }, archived: 2, retired: 1, choices: [{ id: 'b' }] })
  expect(await player.chooseBot('b')).toBe(true)
  expect(player.memory.selected).toMatchObject({ id: 'b', name: 'Comet' })
  expect(player.guestSlot).toMatchObject({ status: 'occupied', archived: 1, retired: 1 })
  expect(player.guestSlot?.before).toBeUndefined()
  expect(raw(db, 'a', 'b')).toStrictEqual(original)
})

it('never explains a reset to a new player, or without saves', async () => {
  storage()
  const fresh = tab()
  await fresh.chooseBot()
  expect(fresh.guestSlot).toMatchObject({ status: 'empty', archived: 0, retired: 0 })
  expect(fresh.guestSlot?.before).toBeUndefined()
  vi.stubGlobal('indexedDB', undefined)
  const alone = tab()
  await alone.chooseBot()
  expect(alone.guestSlot).toMatchObject({ status: 'empty', memoryOnly: true, archived: 0 })
  expect(alone.guestSlot?.before).toBeUndefined()
})
