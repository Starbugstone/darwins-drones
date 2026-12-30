import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { wasm } from './notices/plugin.ts'

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url))

// Vite names modules by their real path, so a linked generated folder would otherwise never match.
function real(id: string) {
  const path = id.split('?')[0]!
  return existsSync(path) ? realpathSync(path) : path
}

/** Embeds the game engine once in the training worker, and stops a build that ships it any other way. */
export function embeddedEngine(files = {
  worker: local('./training.worker.ts'), bindings: local('../generated/dd_web.js'), wasm,
}) {
  let checked = false

  const worker: Plugin = {
    name: 'embedded-engine',
    enforce: 'pre',
    // wasm-bindgen's async fallback survives tree shaking because initSync sets
    // a property on it. Use the same import as the worker for both initializers.
    transform(code, id) {
      if (real(id) !== real(files.bindings)) return
      return "import embedded from './dd_web_bg.wasm?url&inline'\n" +
        code.replace("new URL('dd_web_bg.wasm', import.meta.url)", 'embedded')
    },
    generateBundle(_, bundle) {
      const output = Object.values(bundle)
      const chunks = output.filter(file => file.type === 'chunk')
      const modules = new Set(chunks.flatMap(chunk => Object.keys(chunk.modules)).map(real))
      const trains = modules.has(real(files.worker)), bound = modules.has(real(files.bindings))
      if (!trains && !bound) return
      const copies = chunks.map(chunk => chunk.code).join('\n').split(readFileSync(files.wasm, 'base64')).length - 1
      if (!bound || copies !== 1 || output.some(file => file.fileName.endsWith('.wasm'))) {
        this.error('The worker must embed exactly one copy of the game engine.')
      }
      checked ||= trains
    },
  }

  // Vite bundles workers before it writes the client, so a missed worker shows up here.
  const client: Plugin = {
    name: 'embedded-engine-client',
    apply: 'build',
    configResolved() { checked = false },
    generateBundle() {
      if (!checked) {
        this.error('No training worker with the game engine was built. ' +
          'If src/training.worker.ts moved, update src/embedded-engine.ts.')
      }
    },
  }

  return { worker, client }
}
