import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

export interface Notice { names: string[]; texts: string[] }

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url))
export const rust = local('./rust/')
const modules = local('../../node_modules/')
const fonts = local('../../../arcade/fonts/')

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
  engine: group(readdirSync(rust).sort().map(crate => [crate.replace(/-(?=\d)/, ' '), read(rust + crate + '/')])),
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

export default function notices(): Plugin {
  return {
    name: 'notices',
    resolveId: id => id === 'virtual:notices' ? '\0virtual:notices' : undefined,
    load: id => id === '\0virtual:notices' ? 'export default ' + JSON.stringify(collect()) : undefined,
    generateBundle(_, bundle) {
      const missing = uncredited(Object.values(bundle).flatMap(file => file.type === 'chunk'
        ? Object.entries(file.modules).filter(([, module]) => module.renderedLength).map(([id]) => id) : []))
      if (missing.length) this.error('Add these bundled packages to src/notices/plugin.ts: ' + missing.join(', '))
    },
  }
}
