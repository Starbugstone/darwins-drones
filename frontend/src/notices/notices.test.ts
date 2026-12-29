import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createPinia } from 'pinia'
import type { Plugin } from 'vite'
import { afterEach, expect, it, vi } from 'vitest'
import { createSSRApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { renderToString } from 'vue/server-renderer'
import notices from 'virtual:notices'
import App from '../App.vue'
import config from '../../vite.config'
import { packages, rust, uncredited } from './plugin'

afterEach(() => vi.unstubAllGlobals())

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const entries = Object.values(notices).flat()
const names = entries.flatMap(entry => entry.names)
const crates = readdirSync(rust)

// These crates run in the compiler and add no library code to the game.
const compiler = [
  'bumpalo', 'log', 'proc-macro2', 'quote', 'rustversion', 'serde_derive', 'syn', 'unicode-ident',
  'wasm-bindgen-backend', 'wasm-bindgen-macro', 'wasm-bindgen-macro-support', 'wasm-bindgen-shared',
]
// Rust 1.85.0 links these from its own build. Neither the lockfile nor the toolchain supplies their notices.
// Add each folder to rust/ from the crate's source, then remove it here.
const unavailable = ['compiler_builtins-0.1.140', 'dlmalloc-0.2.7']

async function open(language: string) {
  vi.stubGlobal('document', { documentElement: { toggleAttribute() {} } })
  vi.stubGlobal('navigator', { language })
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }))
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['training', 'workshop', 'profile'].map(name => ({ path: '/' + name, name, component: { render: () => null } })),
  })
  await router.push('/training')
  return renderToString(createSSRApp(App).use(createPinia()).use(router))
}

it.each([['en', 'Credits and licenses', 'Flight engine'], ['fr', 'Crédits et licences', 'Moteur de vol']])(
  'puts every notice in the %s footer', async (language, title, engine) => {
    const html = await open(language)
    const footer = html.slice(html.indexOf('<footer'), html.indexOf('</footer>'))
    expect(html.indexOf('<footer')).toBeGreaterThan(html.indexOf('</main>'))
    expect(footer).toMatch(new RegExp(`<details[^>]*><summary[^>]*>${title}</summary>`))
    expect(footer).toContain(`>${engine}</h2>`)
    const text = footer.replace(/<[^>]*>/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>')
      .replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&')
    for (const entry of entries) {
      expect(text).toContain(entry.names.join(', '))
      for (const license of entry.texts) expect(text.includes(license), entry.names[0]).toBe(true)
    }
    expect(footer.match(/<pre[^>]*>/g)!.every(tag => tag.includes('lang="en"'))).toBe(true)
  })

it('credits each runtime dependency at its locked version', () => {
  const lock = JSON.parse(read('../../package-lock.json')).packages
  for (const name of Object.keys(lock[''].dependencies)) expect(packages).toContain(name)
  for (const name of packages) expect(names).toContain(name + ' ' + lock['node_modules/' + name].version)
  for (const [name, text] of [
    ['vue ', 'Yuxi (Evan) You'], ['three ', 'three.js authors'], ['wasm-bindgen ', 'Alex Crichton'],
    ['rust ', 'The Rust Project is dual-licensed'], ['Exo 2', 'SIL Open Font License'], ['Manrope', 'SIL Open Font License'],
  ]) expect(entries.find(entry => entry.names.some(item => item.startsWith(name)))?.texts.join(''), name).toContain(text)
})

it('has a notice for every crate in the engine lockfile', () => {
  const lock = [...read('../../../engine/web/Cargo.lock').matchAll(/name = "(.+)"\nversion = "(.+)"\nsource/g)]
  const linked = lock.filter(([, name]) => !compiler.includes(name)).map(([, name, version]) => name + '-' + version)
  expect(crates.filter(crate => !crate.startsWith('rust-')).sort(),
    'Copy the license files from each locked crate to src/notices/rust. List it under compiler if it adds no library code.').toEqual(linked.sort())
})

// CI fetches the crates and the toolchain before npm test. Local runs may have neither.
const registry = join(process.env.CARGO_HOME || join(homedir(), '.cargo'), 'registry/src')
const source = (crate: string) => existsSync(registry)
  ? readdirSync(registry).map(index => join(registry, index, crate)).find(folder => existsSync(folder)) : undefined

it.skipIf(!source('wasm-bindgen-0.2.100') && !process.env.CI)('keeps the crate notices identical to their sources', () => {
  for (const crate of crates.filter(crate => !crate.startsWith('rust-'))) {
    const from = source(crate)
    expect(from, crate).toBeDefined()
    const files = readdirSync(from!).filter(file => /^(?:license|unlicense|copying|notice)/i.test(file)).sort()
    expect(readdirSync(join(rust, crate)).sort()).toEqual(files)
    for (const file of files) expect(readFileSync(join(rust, crate, file)).equals(readFileSync(join(from!, file))), crate + '/' + file).toBe(true)
  }
})

function toolchain() {
  try {
    const version = execFileSync('rustc', ['--version'], { encoding: 'utf8' }).split(' ')[1]
    return { version, docs: join(execFileSync('rustc', ['--print', 'sysroot'], { encoding: 'utf8' }).trim(), 'share/doc/rust') }
  } catch { return undefined }
}

it('keeps the Rust notice identical to the toolchain that builds the engine', context => {
  const pinned = read('../../../.github/workflows/game-checks.yml').match(/RUSTUP_TOOLCHAIN: '(.+)'/)![1]
  expect(crates.filter(crate => crate.startsWith('rust-')), 'Copy the notices from share/doc/rust in the new toolchain.').toEqual(['rust-' + pinned])
  const installed = toolchain()
  if (installed?.version !== pinned && !process.env.CI) return context.skip()
  for (const file of ['COPYRIGHT', 'LICENSE-APACHE', 'LICENSE-MIT']) {
    expect(readFileSync(join(rust, 'rust-' + pinned, file)).equals(readFileSync(join(installed!.docs, file))), file).toBe(true)
  }
})

const wasm = new URL('../../generated/dd_web_bg.wasm', import.meta.url)
it.skipIf(!existsSync(wasm) && !process.env.CI)('has a notice for every library named in the Wasm module', () => {
  const text = readFileSync(wasm, 'latin1')
  const found = [...text.matchAll(/(?:registry\/src\/[^/]+|rust\/deps)\/([\w-]+-\d+\.\d+\.\d+)\//g)].map(([, crate]) => crate)
  expect(found).toContain('wasm-bindgen-0.2.100')
  // Its functions carry a name but no path or version.
  if (text.includes('compiler_builtins::')) found.push('compiler_builtins-0.1.140')
  expect([...new Set(found)].filter(crate => !crates.includes(crate)).sort(),
    'Add the license files for each new library to src/notices/rust.').toEqual(unavailable)
})

it('names bundled packages without a notice', () => {
  const at = '/home/pip/game/frontend/node_modules/'
  expect(uncredited([
    at + 'vue/dist/vue.runtime.esm-bundler.js', at + '@floating-ui/core/dist/floating-ui.core.mjs', at + 'three/build/three.core.js?v=1',
    '\0vite/preload-helper.js', '\0rolldown/runtime.js', '\0plugin-vue:export-helper', '\0virtual:notices', '/game/src/main.ts',
  ])).toEqual([])
  expect(uncredited([
    at + 'ohash/dist/index.mjs', at + '@internationalized/date/src/index.ts', '\0' + at + 'ohash/dist/a.js?commonjs-module',
    at + 'vue-router/node_modules/@vue/devtools-api/lib/index.js',
  ])).toEqual(['@internationalized/date', 'ohash', 'vue-router/node_modules/@vue/devtools-api'])
})

it.each(['production', 'offline'])('stops the %s build and its worker if a bundled package has no notice', mode => {
  const { plugins, worker } = config({ command: 'build', mode })
  const main = (plugins as Plugin[]).flat().find(item => item && item.name === 'notices')
  const inside = (worker!.plugins as () => Plugin[])().find(item => item.name === 'notices')
  const bundle = (id: string, renderedLength: number) => ({
    'index.js': { type: 'chunk', modules: { ['/x/node_modules/' + id]: { renderedLength } } }, 'index.css': { type: 'asset' },
  })
  for (const check of [main, inside]) {
    const run = (output: object) => (check!.generateBundle as Function)
      .call({ error(message: string) { throw new Error(message) } }, {}, output)
    expect(() => run(bundle('ohash/dist/index.mjs', 120))).toThrow('src/notices/plugin.ts: ohash')
    expect(() => run(bundle('ohash/dist/index.mjs', 0))).not.toThrow()
    expect(() => run(bundle('vue/index.js', 120))).not.toThrow()
  }
})
