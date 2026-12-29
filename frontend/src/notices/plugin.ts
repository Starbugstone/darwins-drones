import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

export interface Notice { names: string[]; texts: string[] }

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url))
export const rust = local('./rust/')
const modules = local('../../node_modules/')
const fonts = local('../../../arcade/fonts/')
export const wasm = local('../../generated/dd_web_bg.wasm')

// See README.md for where each text came from.
export const pins: {
  toolchain: { version: string; commit: string }
  standardLibrary: string[]
  archives: Record<string, string>
  files: Record<string, string>
} = JSON.parse(readFileSync(local('./rust.json'), 'utf8'))
export const crates = [...new Set(Object.keys(pins.files).map(file => file.split('/')[0]))]

// npm packages with code in either build. The last three supply small runtime helpers.
export const packages = [
  'vue', '@vue/reactivity', '@vue/runtime-core', '@vue/runtime-dom', '@vue/shared', 'vue-router', 'pinia',
  'reka-ui', '@floating-ui/vue', '@floating-ui/dom', '@floating-ui/core', '@floating-ui/utils',
  '@vueuse/core', '@vueuse/shared', 'aria-hidden', 'three',
  '@vitejs/plugin-vue', 'rolldown', 'vite',
]
const helpers: Record<string, string> = { 'plugin-vue': '@vitejs/plugin-vue', rolldown: 'rolldown', vite: 'vite' }

function read(folder: string) {
  const files = readdirSync(folder).filter(file => /^(?:licen[cs]e|unlicense|notice|copying|copyright)/i.test(file)).sort()
  if (!files.length) throw new Error('No license file in ' + folder)
  return files.map(file => readFileSync(folder + file, 'utf8'))
}

function npm(name: string): [string, string[]] {
  const { version } = JSON.parse(readFileSync(modules + name + '/package.json', 'utf8'))
  const texts = read(modules + name + '/')
  // The rest of this file covers Vite's own tools, which stay out of the game.
  return [name + ' ' + version, name === 'vite' ? [texts[0].split('\n# Licenses of bundled dependencies')[0]] : texts]
}

/** Read a Rust notice, or stop if it isn't the exact text that was checked. */
export function pinned(file: string, sha256: string) {
  const bytes = readFileSync(rust + file)
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error('Restore src/notices/rust/' + file)
  return bytes.toString('utf8')
}

function crate(name: string): [string, string[]] {
  const files = Object.entries(pins.files).filter(([file]) => file.startsWith(name + '/'))
  return [name.replace(/-(?=\d)/, ' '), files.map(([file, sha256]) => pinned(file, sha256))]
}

// List packages with the same texts together.
function group(entries: [string, string[]][]) {
  const notices = new Map<string, Notice>()
  for (const [name, texts] of entries) {
    const key = texts.join('\0')
    const same = notices.get(key)
    if (same) same.names.push(name)
    else notices.set(key, { names: [name], texts })
  }
  return [...notices.values()]
}

export const collect = () => ({
  interface: group(packages.map(npm)),
  engine: group(crates.map(crate)),
  fonts: group(['Exo 2', 'Manrope'].map(name =>
    [name, [readFileSync(fonts + name.toLowerCase().replace(' ', '-') + '-LICENSE.txt', 'utf8')]])),
})

/** Packages behind these bundled modules that have no notice. */
export function uncredited(ids: string[]) {
  const owners = ids.map(id =>
    id.match(/\/node_modules\/((?:(?:@[^/]+\/)?[^/]+\/node_modules\/)*(?:@[^/]+\/)?[^/?]+)/)?.[1] ??
    helpers[id.match(/^\0(plugin-vue|rolldown|vite)\b/)?.[1] ?? ''])
  return [...new Set(owners)].filter(name => name && !packages.includes(name)).sort()
}

/** Rust code named in the Wasm module that has no notice. */
export function uncreditedRust(module: string) {
  const all = (pattern: RegExp) => [...module.matchAll(pattern)].map(match => match[1])
  const math = crate('compiler_builtins-0.1.140')[1].join('')
  return [...new Set([
    ...all(/(?:registry\/src\/[^/]+|rust\/deps)\/([\w-]+?-\d+\.\d+\.\d+[^/]*)\//g).filter(name => !crates.includes(name)),
    // Standard library crates may appear only in function names, without a version.
    ...all(/(addr2line|adler|compiler_builtins|dlmalloc|gimli|hashbrown|miniz_oxide|(?<!_)object|rustc_demangle)::/g)
      .filter(name => !crates.some(crate => crate.startsWith(name + '-'))),
    ...all(/compiler_builtins::math::libm::(\w+)::/g).map(name => `libm/src/math/${name}.rs`).filter(path => !math.includes(path)),
    ...all(/\/rustc\/([0-9a-f]{40})\//g).filter(commit => commit !== pins.toolchain.commit).map(commit => 'rustc ' + commit),
  ])].sort()
}

export default function notices(): Plugin {
  return {
    name: 'notices',
    resolveId: id => id === 'virtual:notices' ? '\0virtual:notices' : undefined,
    load: id => id === '\0virtual:notices' ? 'export default ' + JSON.stringify(collect()) : undefined,
    generateBundle(_, bundle) {
      const missing = uncredited(Object.values(bundle).flatMap(file => file.type === 'chunk'
        ? Object.entries(file.modules).filter(([, module]) => module.renderedLength).map(([id]) => id) : []))
      if (missing.length) this.error('Add these bundled packages to src/notices/plugin.ts: ' + missing.join(', '))
      const engine = existsSync(wasm) ? uncreditedRust(readFileSync(wasm, 'latin1')) : []
      if (engine.length) this.error('Add notices for this Rust code as src/notices/README.md describes: ' + engine.join(', '))
    },
  }
}
