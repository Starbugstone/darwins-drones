import { expect, it } from 'vitest'
import { anchors, read, sources } from './sources.mjs'

// Each folder with code, and each page of the game, next to the section that asks for it.
const asked = {
  'docs/project-brief.md#player-experience': ['frontend', 'arcade', 'presentation-preview', 'workshop-preview', '/', '/workshop'],
  'docs/implementation-baseline.md#accounts-and-access': ['profile-preview', '/profile'],
  'docs/project-brief.md#observation-and-replay': ['replay-preview'],
  'docs/implementation-baseline.md#stack-and-repository-layout': ['engine', 'arcade-tests', 'preview-checks'],
  'docs/first-experiment.md#phase-01-browser-and-node-comparison': ['tools'],
  'docs/deployment.md#what-reaches-the-host': ['site', 'scripts', 'tests', 'local-arcade'],
  'docs/project-brief.md#character-art-and-animation-approved-backlog': ['arcade-source'],
}
const help = 'Build only what the project brief or baseline asks for. Add this to scope.test.mjs under the section that asks for it. ' +
  'If none does, ask the owner before building it.'

it('has a section of the specification for every folder and page', () => {
  const folders = sources.filter(path => /^[^./][^/]*\/.*\.(?:html|[cm]?[jt]sx?|vue|rs|php|py)$/.test(path)).map(path => path.split('/')[0])
  const pages = [...read('frontend/src/main.ts').matchAll(/\bpath: '([^']*)'(?!, redirect:)/g)].map(([, path]) => path)
  expect(pages.length).toBeGreaterThan(0)
  expect([...new Set([...folders, ...pages])].sort(), help).toEqual(Object.values(asked).flat().sort())
})

it('names sections that exist', () => {
  expect(Object.keys(asked).filter(link => {
    const [path, anchor] = link.split('#')
    return !anchors(path).has(anchor)
  }), help).toEqual([])
})
