import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../../../', import.meta.url))
const outputs = new Set(['.git', 'node_modules', 'target', 'generated', 'dist', 'dist-offline', 'dist-accounts'])
const serverOutputs = new Set(['backend/vendor', 'backend/var'])

// Walk the files instead of asking Git, so an exported source tree gets the same checks.
function* walk(folder) {
  for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
    if (outputs.has(entry.name) || serverOutputs.has(folder + entry.name)) continue
    if (entry.isDirectory()) yield* walk(folder + entry.name + '/')
    else if (entry.isFile()) yield folder + entry.name
  }
}

export const sources = [...walk('')].sort()
export const read = path => readFileSync(join(root, path), 'utf8')
export const workflows = sources.filter(path => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(path))

export const prose = path => read(path).replace(/^(`{3,}|~{3,})[\s\S]*?^\1/gm, '')
const slug = title => title.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim().toLowerCase()
  .replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')

export function anchors(path) {
  const seen = new Map()
  return new Set([...prose(path).matchAll(/^#{1,6} +(.+?)(?: +#+)?$/gm)].map(([, title]) => {
    const id = slug(title), count = seen.get(id) ?? 0
    seen.set(id, count + 1)
    return count ? `${id}-${count}` : id
  }))
}
