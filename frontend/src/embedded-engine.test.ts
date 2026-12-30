import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, type Plugin, type Rolldown } from 'vite'
import { afterAll, beforeAll, expect, it } from 'vitest'
import config from '../vite.config'
import { embeddedEngine } from './embedded-engine'

// A tiny game with the real layout. Its engine is too large for Vite to inline by itself.
const engine = Buffer.from(Array.from({ length: 6000 }, (_, i) => (i * 131 + (i >> 8)) % 256))
let folder: string
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'dd-engine-'))
  for (const path of ['game/src', 'game/generated']) mkdirSync(join(folder, path), { recursive: true })
  const write = (path: string, text: string | Buffer) => writeFileSync(join(folder, 'game', path), text)
  write('generated/dd_web_bg.wasm', engine)
  // wasm-bindgen keeps its async loader the same way, by setting a property on it.
  write('generated/dd_web.js', `let wasm
    async function init(path) { wasm = await fetch(path ?? new URL('dd_web_bg.wasm', import.meta.url)) }
    function initSync(module) { init.module = module; return wasm }
    export { initSync }
    export default init`)
  write('src/training.worker.ts', `import { initSync } from '../generated/dd_web.js'
    import url from '../generated/dd_web_bg.wasm?url&inline'
    const prefix = /^data:[^,]*;base64,/.exec(url)
    initSync(atob(url.slice(prefix[0].length)))`)
  write('src/empty.worker.ts', "postMessage('No engine')")
  // The same game, using an engine built in another folder.
  cpSync(join(folder, 'game/src'), join(folder, 'linked/src'), { recursive: true })
  symlinkSync(join(folder, 'game/generated'), join(folder, 'linked/generated'))
})
afterAll(() => rmSync(folder, { recursive: true, force: true }))

async function bundle({ root = 'game', worker = 'training', bindings = 'dd_web', built = ['training'], query = '?worker' } = {}) {
  const at = (path: string) => join(folder, root, path)
  const plugins = embeddedEngine({
    worker: at(`src/${worker}.worker.ts`), bindings: at(`generated/${bindings}.js`), wasm: at('generated/dd_web_bg.wasm'),
  })
  const entry: Plugin = {
    name: 'entry',
    resolveId: id => id === 'entry' ? '\0entry' : undefined,
    load: id => id === '\0entry' ? built.map((name, i) =>
      `import W${i} from ${JSON.stringify(at(`src/${name}.worker.ts`) + query)}\nnew W${i}()`).join('\n') : undefined,
  }
  const { output } = await build({
    root: at(''), configFile: false, logLevel: 'silent', plugins: [entry, plugins.client],
    worker: { plugins: () => [plugins.worker] },
    build: { write: false, rolldownOptions: { input: 'entry' } },
  }) as Rolldown.RolldownOutput
  const text = output.map(file => file.type === 'chunk' ? file.code : String(file.source)).join('\n')
  return { copies: text.split(engine.toString('base64')).length - 1, wasm: output.filter(file => file.fileName.endsWith('.wasm')).length }
}

const once = { copies: 1, wasm: 0 }

it.each([['separate', '?worker'], ['inlined', '?worker&inline']])('embeds one engine in the %s worker, also from a linked generated folder', async (_, query) => {
  expect(await bundle({ query })).toEqual(once)
  expect(await bundle({ query, root: 'linked' })).toEqual(once)
})

it('leaves an unrelated worker alone', async () => {
  expect(await bundle({ built: ['empty', 'training'] })).toEqual(once)
})

it.each([
  ['the bindings are not where the guard looks', { bindings: 'moved' }, 'exactly one copy'],
  ['the training worker has no engine', { worker: 'empty', built: ['empty'] }, 'exactly one copy'],
  ['the training worker is not where the guard looks', { worker: 'moved' }, 'No training worker with the game engine'],
  ['neither file is where the guard looks', { worker: 'moved', bindings: 'moved' }, 'No training worker with the game engine'],
  ['only an unrelated worker is built', { built: ['empty'] }, 'No training worker with the game engine'],
])('stops the build if %s', async (_, options, message) => {
  await expect(bundle(options)).rejects.toThrow(message)
})

it.each(['production', 'offline'])('guards the worker and the client in the %s build', mode => {
  const { plugins, worker } = config({ command: 'build', mode })
  expect((plugins as Plugin[]).flat().filter(item => item && item.name === 'embedded-engine-client')).toHaveLength(1)
  expect((worker!.plugins as () => Plugin[])().filter(item => item.name === 'embedded-engine')).toHaveLength(1)
})
