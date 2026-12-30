import { existsSync } from 'node:fs'
import { join, posix } from 'node:path'
import { expect, it } from 'vitest'
import { anchors, prose, root, sources } from './sources.mjs'

function broken(path) {
  const links = prose(path).matchAll(/\]\(<?([^)\s>]+)|^\[[^\]]+\]: +<?([^\s>]+)/gm)
  return [...links].map(([, inline, reference]) => inline ?? reference).filter(link => {
    if (/^[a-z][a-z+.-]*:/i.test(link)) return false
    const [file, anchor] = link.split('#')
    const target = file ? posix.join(posix.dirname(path), decodeURIComponent(file)) : path
    if (!existsSync(join(root, target))) return true
    return !!anchor && target.endsWith('.md') && !anchors(target).has(anchor)
  }).map(link => `${path}: ${link}`)
}

it('resolves every relative link and heading in the documentation', () => {
  expect(sources.filter(path => path.endsWith('.md')).flatMap(broken),
    'Fix the path or heading. If a later pull request adds the target, name it in plain text until then.').toEqual([])
})
