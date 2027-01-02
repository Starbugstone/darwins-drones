import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { AccountError, client, type Request } from './api'
import { archive, download, exportData, openSlot, unpack, upload, type Garage } from './garage'
import { privacy } from './privacy'
import { defaultConfig } from '../types'
import { parameterCount } from '../brain-data/shape'
import { firstBrainMark, withoutFirstBrain } from '../bot-store/firstBrain'
import type { BotSave } from '../bot-store'

afterEach(() => vi.unstubAllGlobals())

function checkpoint(): BotSave {
  const bytes = Uint8Array.from({ length: 821009 }, (_, i) => (i * 13 + 19) & 255)
  bytes.set([80, 73, 80, 83, 7, 2, 0, 123, 125])
  bytes.set(firstBrainMark, bytes.length - (4 + 4 * (1 + parameterCount) + 4))
  return {
    id: 'test', training: 'advanced', name: 'Étoile', seed: 7, revision: 1, total: 14, updated: 42, generation: 1, done: false,
    history: [{ generation: 1, done: false, evaluated: 0, population: 16 }],
    config: { ...defaultConfig(), population: 16, cards: ['up+', null, 'calm'] },
    look: { name: 'Étoile', palette: 'mint', expression: 'wink', accessory: 'bow' }, size: bytes.length, bytes,
  }
}

it('round trips the whole population, first brain, look and plan through multiple chunks and the account export', async () => {
  const bot = checkpoint()
  const buffers: Buffer[] = []
  const garage: Garage = { nickname: '@Pip', bots: [] }
  const request = vi.fn(async (path, method, body) => {
    if (path === 'garage/upload' && method === 'POST') {
      expect(body).toMatchObject({ name: bot.name, slot: 4, revision: '' })
      garage.bots = [{ ...body, revision: 'new', name: '@' + bot.name, size: body.size + ' B' }]
      return { upload: 'new' }
    }
    if (path === 'garage/upload') {
      expect(body.index).toBe(buffers.length)
      buffers.push(Buffer.from(body.data, 'base64'))
      return { status: 'received' }
    }
    if (path.startsWith('garage/chunk?revision=new&index=')) {
      return { data: 'data:application/octet-stream;base64,' + buffers[Number(path.split('=').at(-1))].toString('base64') }
    }
    if (path === 'account/export') return { account: { email: 'pilot@example.test' }, ...garage }
    expect(path).toBe('garage/commit')
    return garage
  }) as Request
  const { bots } = await upload(request, 4, '', bot)
  expect(buffers).toHaveLength(3)
  const { bytes, ...meta } = unpack(await download(request, bots[0]), bot.name)
  const { bytes: original, ...expected } = bot
  expect(meta).toEqual(expected)
  expect(Buffer.compare(bytes, original)).toBe(0)
  expect(withoutFirstBrain(bytes)).toBeDefined()
  const file = JSON.parse(await (await exportData(request, 'secret')).text())
  expect(file.account.email).toBe('pilot@example.test')
  expect(Buffer.compare(Buffer.from(file.bots[0].archiveBase64, 'base64'), archive(bot))).toBe(0)
  buffers[1][10] ^= 1
  await expect(download(request, bots[0])).rejects.toMatchObject({ name: 'DataError' })
  await expect(exportData(request, 'secret')).rejects.toMatchObject({ name: 'DataError' })
})

it.each([5, 6])('sets aside format %i before trying to recover a garage bot’s body and never uploads it', async version => {
  const bot = checkpoint()
  bot.config.chassis = 'racer'
  bot.bytes = Uint8Array.of(80, 73, 80, 83, version, 0, 0)
  bot.size = bot.bytes.length
  const data = archive(bot)
  const slot = { slot: 1, revision: 'old', name: '@' + bot.name, updatedAt: '', size: String(data.length),
    sha256: Buffer.from(await crypto.subtle.digest('SHA-256', data)).toString('hex') }
  const request = vi.fn(async () => ({ data: 'data:application/octet-stream;base64,' + Buffer.from(data).toString('base64') }))
  await expect(openSlot(request as Request, 1, slot, vi.fn())).rejects.toEqual(new AccountError('older_brain'))
  const empty = await openSlot(request as Request, 2, undefined, vi.fn())
  await expect(empty.saveBot({ ...bot, revision: 0, config: defaultConfig() })).rejects.toMatchObject({ name: 'DataError' })
  expect(request).toHaveBeenCalledTimes(1)
})

it('rejects swapped names and truncated or incompatible archives', () => {
  const bot = checkpoint()
  expect(() => unpack(archive(bot), 'Other')).toThrow()
  expect(() => unpack(archive(bot).slice(0, -1), bot.name)).toThrow()
  expect(() => unpack(archive({ ...bot, history: [] }), bot.name)).toThrow()
})

it('checks the garage plan against the body in the checkpoint, independently of the outfit', () => {
  const bot = checkpoint()
  const header = new TextEncoder().encode(JSON.stringify({ chassis: 'racer' }))
  bot.bytes.set([80, 73, 80, 83, 7, header.length, 0, ...header])
  bot.look!.chassis = 'scout'
  bot.config.chassis = 'racer'
  expect(unpack(archive(bot), bot.name).config.chassis).toBe('racer')
  delete bot.config.chassis
  expect(unpack(archive(bot), bot.name).config.chassis).toBe('racer')
  bot.config.chassis = 'scout'
  expect(() => unpack(archive(bot), bot.name)).toThrow()
})

it('rejects a different body or bot in an occupied slot before starting an upload', async () => {
  const send = vi.fn(async (path, method) => {
    if (path === 'garage/commit') return { bots: [{ slot: 3, revision: 'one' }] }
    return method === 'POST' ? { upload: 'one' } : { status: 'received' }
  })
  const slot = await openSlot(send as Request, 3, undefined, vi.fn())
  const first = await slot.saveBot({ ...checkpoint(), revision: 0 })
  send.mockClear()
  const header = new TextEncoder().encode(JSON.stringify({ chassis: 'scout' }))
  const bytes = Uint8Array.of(80, 73, 80, 83, 7, header.length, 0, ...header, 1)
  await expect(slot.saveBot({ ...first, bytes })).rejects.toMatchObject({ name: 'DataError' })
  await expect(slot.saveBot({ ...first, bytes, config: { ...first.config, chassis: 'scout' } })).rejects.toMatchObject({ name: 'DataError' })
  await expect(slot.saveBot({ ...first, id: 'another' })).rejects.toMatchObject({ name: 'DataError' })
  expect(send).not.toHaveBeenCalled()
  expect(await slot.loadBot(first.id)).toBe(first)
})

it('never commits a partial upload or adopts another session after a token rejection', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ upload: 'new' }))
    .mockResolvedValueOnce(Response.json({ error: { code: 'invalid_csrf' } }, { status: 403 }))
  vi.stubGlobal('fetch', fetch)
  const update = vi.fn()
  const store = await openSlot(client('original'), 1, undefined, update)
  await expect(store.saveBot({ ...checkpoint(), revision: 0 })).rejects.toEqual(new AccountError('invalid_csrf'))
  expect(fetch).toHaveBeenCalledTimes(2)
  for (const [url, init] of fetch.mock.calls) {
    expect(url).toBe('/api/garage/upload')
    expect(init.headers.get('X-CSRF-Token')).toBe('original')
    expect(init.mode).toBe('same-origin')
  }
  expect(update).not.toHaveBeenCalled()
  expect(await store.listBots()).toEqual([])
})

it('only displays public settings from the requested language and supports no minimum age', () => {
  const draft = readFileSync(new URL('../../../docs/privacy-draft.md', import.meta.url), 'utf8')
  const env = { PRIVACY_DOMAIN: 'example.test', PRIVACY_MINIMUM_AGE: '0', PRIVACY_SECRET: 'must-never-appear' }
  const { en, fr } = privacy(draft, env)
  expect(en).toContain('no minimum age')
  expect(fr).toContain('pas d’âge minimum')
  expect(en).toContain('their brains')
  expect(fr).toContain('leurs cerveaux')
  for (const page of [en, fr]) {
    expect(page).toContain('example.test')
    expect(page).toContain('[CONTACT]')
    expect(page).not.toContain('Notes for the person')
    expect(page).not.toContain('[AGE]')
    expect(page).not.toContain('must-never-appear')
  }
  const example = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8')
  const complete = Object.fromEntries([...example.matchAll(/^(PRIVACY_\w+)=/gm)].map(([, key]) => [key, key === 'PRIVACY_MINIMUM_AGE' ? '0' : key]))
  for (const page of Object.values(privacy(draft, complete))) {
    expect(page).not.toMatch(/\[[A-Z ]+\]/)
    for (const key of Object.keys(complete)) if (key !== 'PRIVACY_MINIMUM_AGE') expect(page).toContain(key)
  }
  expect(privacy(draft, { ...env, PRIVACY_MINIMUM_AGE: '16' }).fr).toContain('16 ans')
})
