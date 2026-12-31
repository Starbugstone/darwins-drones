import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, type ConfigEnv, type Plugin } from 'vite'
import { afterAll, beforeAll, expect, it } from 'vitest'
import config from '../vite.config'
import { places } from './setup/places'
import { webBuild, webFiles } from './web-build'

// A tiny game with the same kinds of files. Each asset is too large for Vite to inline by itself.
const bytes = (seed: number) => Buffer.from(Array.from({ length: 6000 }, (_, i) => (i * seed + (i >> 8)) % 256))
const font = bytes(131), pip = bytes(137), engine = bytes(139), other = bytes(149)
// An editor loads the same font under its own name, so that it also works alone.
const editor = (weight = '') => `@font-face { font-family: "Editor Pip"; ${weight} src: url('../font.woff2') format("woff2") }
  .editor { --title: "Editor Pip", serif } .editor p { font: 700 1rem/1.4 "Editor Pip", sans-serif }`
let folder: string
const at = (path: string) => join(folder, path)
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'dd-web-'))
  mkdirSync(at('src/editor'), { recursive: true })
  for (const [path, text] of Object.entries({
    'index.html': '<!doctype html><html><head><link rel="icon" href="data:,"></head><body><script type="module" src="./src/main.js"></script></body></html>',
    'src/main.js': `import './style.css'
      import './editor/editor.css'
      import pip from './pip.webp'
      import Worker from './training.worker.js?worker&inline'
      document.body.dataset.pip = pip
      document.body.onclick = () => import('./panel.js').then(panel => panel.open(new Worker()))`,
    'src/panel.js': "export const open = worker => worker.postMessage('Settings opened')",
    'src/training.worker.js': "import engine from './engine.wasm?url&inline'\nonmessage = () => postMessage('Trained with ' + engine)",
    'src/style.css': `@font-face { font-family: Pip; src: url("./font.woff2") format("woff2") }
      body { font-family: Pip; background: url("./cave.svg") }`,
    'src/editor/editor.css': editor(),
    'src/cave.svg': `<svg xmlns="http://www.w3.org/2000/svg"><path fill="url(#rock)" d="M0 0${' L1 1'.repeat(1500)}"/></svg>`,
    'src/font.woff2': font, 'src/pip.webp': pip, 'src/engine.wasm': engine, 'src/other.webp': other,
  })) writeFileSync(at(path), text)
})
afterAll(() => rmSync(folder, { recursive: true, force: true }))

async function bundle({ page = 'font.woff2', script = 'pip.webp', wasm = 'engine.wasm', mode = 'production', extra = {} as Partial<Plugin> } = {}) {
  await build({
    root: folder, base: './', mode, configFile: false, logLevel: 'silent', build: { modulePreload: false },
    plugins: [webBuild({ style: at('src/style.css'), page: [at('src/' + page)], script: [at('src/' + script), at('src/' + wasm)] }), { name: 'extra', ...extra }],
  })
  const names = readdirSync(at('dist/assets')).sort()
  return { names, page: readFileSync(at('dist/index.html'), 'utf8'), script: readFileSync(at('dist/assets/' + names[0]), 'utf8') }
}

it('builds a page and one script, with the worker and every asset inside', async () => {
  const { names, page, script } = await bundle()
  expect(names).toEqual([expect.stringMatching(/^index-.+\.js$/)])
  expect(readdirSync(at('dist')).sort()).toEqual(['assets', 'index.html'])

  // Decode what the browser would use, and compare it with the files.
  const embedded = (text: string, type: string) => Buffer.from(text.match(new RegExp(`data:${type};base64,([\\w+/=]+)`))![1]!, 'base64')
  expect(embedded(page, 'font/woff2').equals(font)).toBe(true)
  expect(embedded(script, 'image/webp').equals(pip)).toBe(true)
  expect(embedded(script, 'application/wasm').equals(engine)).toBe(true)
  expect(page).toContain('data:image/svg+xml,')

  // The editor's text uses the page's copy of the font.
  expect(page.match(/@font-face/g)).toHaveLength(1)
  expect(page).not.toContain('Editor Pip')
  expect(page).toMatch(/--title: ?Pip, ?serif/)
  expect(page).toMatch(/1rem\/1\.4 Pip, ?sans-serif/)
  expect(page).not.toMatch(/rel="stylesheet"[^>]*href/)

  // Neither settings nor training may need another file. The worker starts from the script's own copy.
  expect(script).toContain('Settings opened')
  expect(script).toContain('Trained with ')
  expect(script).toContain('createObjectURL')
})

it.each([
  ['another file is written', { extra: { generateBundle() { this.emitFile({ type: 'asset', fileName: 'assets/late.webp', source: 'late' }) } } as Partial<Plugin> }, 'Found assets/index-'],
  ['the page asks for another file', { extra: { transformIndexHtml: () => [{ tag: 'link', attrs: { rel: 'preload', href: './late.woff2' } }] } as Partial<Plugin> }, 'must load only its script'],
  ['a font is missing', { page: 'other.webp' }, 'must embed'],
  ['the artwork is missing', { script: 'other.webp' }, 'must embed'],
  ['the engine is missing', { wasm: 'other.webp' }, 'must embed'],
  ['a font and the artwork swap places', { page: 'pip.webp', script: 'font.woff2' }, 'must embed pip.webp in its page'],
  ['the script has the font too', { extra: { transform: (code, id) => id.endsWith('main.js') ? code + "\nimport late from './font.woff2'\ndocument.body.dataset.late = late" : undefined } as Partial<Plugin> }, 'must embed font.woff2 once. Found 2 copies'],
  ['the page has the artwork too', { extra: { enforce: 'pre', transform: (code, id) => id.endsWith('src/style.css') ? code + '\n.late { background: url("./pip.webp") }' : undefined } as Partial<Plugin> }, 'must embed pip.webp once. Found 2 copies'],
  ['the page has the engine too', { extra: { transformIndexHtml: () => [{ tag: 'meta', attrs: { content: 'data:application/wasm;base64,' + engine.toString('base64') } }] } as Partial<Plugin> }, 'must embed engine.wasm once. Found 2 copies'],
  ['the worker is a separate file', { extra: { enforce: 'pre', resolveId(id, from) { if (id.endsWith('?worker&inline')) return this.resolve(id.replace('&inline', ''), from) } } as Partial<Plugin> }, 'training.worker-'],
])('stops the build if %s', async (_, options, message) => {
  await expect(bundle(options)).rejects.toThrow(message)
})

it('keeps a font that would draw differently, and stops the build over the second copy', async () => {
  writeFileSync(at('src/editor/editor.css'), editor('font-weight: 900;'))
  try {
    await expect(bundle()).rejects.toThrow('must embed font.woff2 once. Found 2 copies')
  } finally {
    writeFileSync(at('src/editor/editor.css'), editor())
  }
})

it('leaves other builds alone', async () => {
  const { names } = await bundle({ mode: 'other' })
  expect(names.filter(name => /\.(?:css|webp|woff2|svg)$/.test(name))).toHaveLength(4)
})

it.each([
  ['build', 'production', 3], ['build', 'offline', 0], ['build', 'accounts', 0], ['serve', 'production', 0], ['serve', 'development', 0],
] as [ConfigEnv['command'], string, number][])('sets %s in %s mode to use it %i times', (command, mode, count) => {
  const { plugins } = config({ command, mode })
  const own = (plugins as Plugin[]).flat().filter(item => item && typeof item.apply === 'function' && ['vite:singlefile', 'web-build-fonts', 'web-build'].includes(item.name))
  expect(own).toHaveLength(3)
  expect(own.filter(item => (item.apply as Function)({}, { command, mode }))).toHaveLength(count)
})

it('checks every picture of the simple choice in the real build', () => {
  expect(webFiles.script.map(path => path.split('/').slice(-2).join('/'))).toEqual(expect.arrayContaining(Object.keys(places).map(place => `places/${place}.webp`)))
})
