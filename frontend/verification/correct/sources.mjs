import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../../../', import.meta.url))
const outputs = new Set(['.git', 'node_modules', 'target', 'generated', 'dist', 'dist-offline'])

// Walk the files instead of asking Git, so an exported source tree gets the same checks.
function* walk(folder) {
  for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
    if (outputs.has(entry.name)) continue
    if (entry.isDirectory()) yield* walk(folder + entry.name + '/')
    else if (entry.isFile()) yield folder + entry.name
  }
}

export const sources = [...walk('')].sort()
export const read = path => readFileSync(join(root, path), 'utf8')
export const workflows = sources.filter(path => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(path))
