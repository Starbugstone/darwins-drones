import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createPinia } from 'pinia'
import type { Plugin } from 'vite'
import { afterEach, expect, it, vi } from 'vitest'
import { createSSRApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { renderToString } from 'vue/server-renderer'
import notices from 'virtual:notices'
import App from '../App.vue'
import config from '../../vite.config'
import { crates, packages, pinned, pins, rust, uncredited, uncreditedRust, wasm } from './plugin'

afterEach(() => vi.unstubAllGlobals())

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const entries = Object.values(notices).flat()
const names = entries.flatMap(entry => entry.names)

// These crates run in the compiler and add no library code to the game.
const compiler = [
  'bumpalo', 'log', 'proc-macro2', 'quote', 'rustversion', 'serde_derive', 'syn', 'unicode-ident',
  'wasm-bindgen-backend', 'wasm-bindgen-macro', 'wasm-bindgen-macro-support', 'wasm-bindgen-shared',
]

async function open(language: string, page = '/bot') {
  vi.stubGlobal('document', { documentElement: { toggleAttribute() {} } })
  vi.stubGlobal('navigator', { language })
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }))
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['training', 'bot', 'record', 'workshop', 'profile'].map(name => ({ path: '/' + name, name, component: { render: () => null } })),
  })
  await router.push(page)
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

// The flight fills the Training page, so its settings lead to the footer instead.
it.each([['en', 'Credits and licenses'], ['fr', 'Crédits et licences']])('links the training page to the credits in %s', async (language, title) => {
  // The settings popover opens in a portal, which a server render leaves out.
  const app = read('../App.vue')
  expect(app).toContain("<RouterLink :to=\"{ name: 'profile', hash: creditsHash }\">{{ t.credits }}</RouterLink>")
  expect(app).toContain(`credits: '${title}'`)
  expect(await open(language, '/training')).not.toContain('<footer')
})

it('credits each runtime dependency at its locked version', () => {
  const lock = JSON.parse(read('../../package-lock.json')).packages
  for (const name of Object.keys(lock[''].dependencies)) expect(packages).toContain(name)
  for (const name of packages) expect(names).toContain(name + ' ' + lock['node_modules/' + name].version)
  for (const [name, text] of [
    ['vue ', 'Yuxi (Evan) You'], ['three ', 'three.js authors'], ['wasm-bindgen ', 'Alex Crichton'],
    ['rust ', 'The Rust Project is dual-licensed'], ['dlmalloc 0.2.7', 'Alex Crichton'],
    ['compiler_builtins 0.1.140', 'compiler-builtins as a whole'], ['compiler_builtins 0.1.140', 'Sun Microsystems'],
    ['compiler_builtins 0.1.140', 'Copyright (c) 2018 Jorge Aparicio'], ['compiler_builtins 0.1.140', 'Rich Felker, et al.'],
    ['Exo 2', 'SIL Open Font License'], ['Manrope', 'SIL Open Font License'],
  ]) expect(entries.find(entry => entry.names.some(item => item.startsWith(name)))?.texts.join(''), name).toContain(text)
})

it('has a notice from the exact archive of every crate in the engine lockfile', () => {
  const lock = [...read('../../../engine/web/Cargo.lock').matchAll(/name = "(.+)"\nversion = "(.+)"\nsource = .+\nchecksum = "(.+)"/g)]
  const linked = lock.filter(([, name]) => !compiler.includes(name)).map(([, name, version, sha256]) => [name + '-' + version, sha256])
  expect(linked.length).toBeGreaterThan(0)
  expect(Object.entries(pins.archives).filter(([crate]) => !pins.standardLibrary.includes(crate)).sort(),
    'Follow src/notices/README.md. List a crate under compiler if it adds no library code.').toEqual(linked.sort())
})

it('pins the notices of the crates that Rust links from its own build', () => {
  expect(read('../../../.github/workflows/game-checks.yml').match(/RUSTUP_TOOLCHAIN: '(.+)'/)?.[1],
    'Check the toolchain and standard library notices as src/notices/README.md describes.').toBe(pins.toolchain.version)
  expect(pins.standardLibrary).toEqual(['compiler_builtins-0.1.140', 'dlmalloc-0.2.7'])
  for (const crate of pins.standardLibrary) expect(read('./README.md')).toContain(pins.archives[crate])
  expect([...crates].sort()).toEqual([...Object.keys(pins.archives), 'rust-' + pins.toolchain.version].sort())
})

it('ships only the exact Rust texts that were checked', () => {
  const stored = crates.flatMap(crate => readdirSync(rust + crate).map(file => crate + '/' + file))
  expect(readdirSync(rust).sort()).toEqual([...crates].sort())
  expect(stored.sort()).toEqual(Object.keys(pins.files).sort())
  for (const [file, sha256] of Object.entries(pins.files)) expect(pinned(file, sha256).length).toBeGreaterThan(0)
  expect(() => pinned('dlmalloc-0.2.7/LICENSE-MIT', '0'.repeat(64))).toThrow('Restore src/notices/rust/dlmalloc-0.2.7/LICENSE-MIT')
  expect(() => pinned('dlmalloc-0.2.7/MISSING', '0'.repeat(64))).toThrow('ENOENT')
})

it('names Rust code without a notice', () => {
  const rustc = '/rustc/' + pins.toolchain.commit + '/library/core/src/option.rs '
  const known = '/cargo/registry/src/index.crates.io-1/serde_json-1.0.157/src/de.rs /rust/deps/dlmalloc-0.2.7/src/dlmalloc.rs ' +
    'Pcompiler_builtins::math::libm::sinf::sinf::h1 dd_experiment::plan_object::h2 core::slice::memchr::memchr_aligned::h3 '
  expect(uncreditedRust(rustc + known)).toEqual([])
  expect(uncreditedRust(rustc + known + '/rust/deps/dlmalloc-0.2.8/src/a.rs /cargo/registry/src/index.crates.io-1/rand-core-0.9.0/src/a.rs ' +
    'ahashbrown::raw::h1 compiler_builtins::math::libm::powf::powf::h2 /rustc/' + 'a'.repeat(40) + '/library/a.rs'))
    .toEqual(['dlmalloc-0.2.8', 'hashbrown', 'libm/src/math/powf.rs', 'rand-core-0.9.0', 'rustc ' + 'a'.repeat(40)])
})

// CI builds the module before npm test, so a missing one fails there. Local runs may not have a build.
it.skipIf(!existsSync(wasm) && !process.env.CI)('has a notice for all Rust code named in the shared Wasm module', () => {
  const module = readFileSync(wasm, 'latin1')
  // Make sure the paths, function names and compiler commit are still there to check.
  for (const text of ['/wasm-bindgen-0.2.100/', '/dlmalloc-0.2.7/', 'compiler_builtins::math::libm::', '/rustc/' + pins.toolchain.commit]) {
    expect(module.includes(text), text).toBe(true)
  }
  expect(uncreditedRust(module), 'Add these as src/notices/README.md describes.').toEqual([])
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
