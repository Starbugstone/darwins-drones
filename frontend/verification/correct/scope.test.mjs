import { expect, it, vi } from 'vitest'
import { anchors, read, sources } from './sources.mjs'

// Run main.ts with its pages stubbed, so the router itself reports every page however it is written.
const added = vi.hoisted(() => [])
vi.mock('vue-router', () => ({
  createWebHashHistory() {}, createWebHistory() {},
  createRouter({ routes }) {
    added.push(...routes)
    return { addRoute: (...route) => { added.push(route.at(-1)) }, beforeEach() {}, afterEach() {} }
  },
}))
vi.mock('vue', () => ({ createApp: () => ({ use() { return this }, mount() {} }) }))
vi.mock('pinia', () => ({ createPinia() {} }))
vi.mock('../../src/sound/speaker', () => ({ useSpeaker: () => ({ listen() {} }) }))
vi.mock('virtual:uno.css', () => ({}))
vi.mock('../../src/style.css', () => ({}))
for (const page of ['App', 'Training', 'pages/Bot', 'pages/Profile', 'learn/Learn']) vi.doMock(`../../src/${page}.vue`, () => ({ default: {} }))

// Each folder with code, and each page of the game, next to the section that asks for it.
const asked = {
  'docs/project-brief.md#player-experience': ['frontend', 'arcade', 'presentation-preview', 'workshop-preview', '/', '/workshop'],
  'docs/project-brief.md#simple-first-nerdy-on-demand': ['/learn'],
  'docs/implementation-baseline.md#accounts-and-access': ['profile-preview', '/profile'],
  'docs/project-brief.md#observation-and-replay': ['replay-preview', '/bot', '/bot/record'],
  'docs/implementation-baseline.md#stack-and-repository-layout': ['engine', 'backend', 'arcade-tests', 'preview-checks'],
  'docs/first-experiment.md#phase-01-browser-and-node-comparison': ['tools'],
  'docs/deployment.md#what-reaches-the-host': ['site', 'scripts', 'tests', 'local-arcade'],
  'docs/project-brief.md#character-art-and-animation-approved-backlog': ['arcade-source'],
}
const help = 'Build only what the project documents ask for. Add this to scope.test.mjs under the section that asks for it. ' +
  'If none does, ask the owner before building it. If it is local output, keep it outside the checkout.'

const code = /\.(?:html|css|[cm]?[jt]sx?|vue|rs|php|py|sh)$/
const folders = (paths, open) => [...new Set(paths.filter(path => /^[^./][^/]*\//.test(path) &&
  (code.test(path) || (!/\.[^/]*$/.test(path) && open(path).startsWith('#!')))).map(path => path.split('/')[0]))]
const pages = (routes, parent = '') => routes.flatMap(({ path, redirect, children = [] }) => {
  const full = path.startsWith('/') ? path : `${parent.replace(/\/$/, '')}/${path}`
  return [...redirect === undefined ? [full] : [], ...pages(children, full)]
})

it('has a section of the project documents for every folder and page', async () => {
  await import('../../src/main.ts')
  expect(added.length).toBeGreaterThan(0)
  expect([...folders(sources, read), ...pages(added)].sort(), help).toEqual(Object.values(asked).flat().sort())
})

it('maps each game page to its address in the verification guide', async () => {
  await import('../../src/main.ts')
  const guide = '.agents/skills/verify-playable-game/features/README.md'
  const addresses = [...read(guide).matchAll(/^\|[^|]*\| *`#(\/[^`]*)` *\|/gm)].map(match => match[1])
  expect(addresses.sort(), `Update the page table in ${guide} to match the router.`).toEqual(pages(added).sort())
})

it('names sections that exist', () => {
  expect(Object.keys(asked).filter(link => {
    const [path, anchor] = link.split('#')
    return !anchors(path).has(anchor)
  }), help).toEqual([])
})

it('finds nested and lazy pages', () => {
  expect(pages([{ path: '/', children: [{ path: 'party', component: () => {} }] }, { path: '/old', redirect: '/' }])).toEqual(['/', '/party'])
})

it.each(['play.js', 'levels.mts', 'art.css', 'index.html', 'run.sh', 'play.py', 'src/lib.rs', 'src/Kernel.php', 'bin/party'])(
  'finds a folder that holds only %s', file => expect(folders(['party/' + file], () => '#!/usr/bin/env bash')).toEqual(['party']))

it('ignores folders with only documents, images or binaries', () => {
  expect(folders(['notes/README.md', 'diagrams/a.svg', 'tools-bin/wasm-bindgen'], () => '\x7fELF')).toEqual([])
})
