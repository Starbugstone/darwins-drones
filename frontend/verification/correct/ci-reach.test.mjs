import { execFile } from 'node:child_process'
import { join, matchesGlob, posix } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { read, root, sources, workflows } from './sources.mjs'

const parity = 'frontend/verification/parity/run.mjs'
const game = '.github/workflows/game-checks.yml'
const suite = /\.(?:test|spec)\.[cm]?[jt]sx?$|\.node\.mjs$/
const harness = /-test\.(?:sh|php)$|(?:^|\/)test_[^/]+\.py$/

// Keep the steps that run on pull requests and whose failure stops the job.
const steps = workflows.map(read).filter(text => /^ {2}pull_request:/m.test(text))
  .flatMap(text => text.replace(/(?:^|\s)#.*$/gm, '').replace(/\\\n\s*/g, ' ').split(/^ {6}- /m).slice(1))
  .filter(step => !/^\s+(?:if: (?:\$\{\{ *)?false\b|continue-on-error: true)/m.test(step))
const commands = steps.flatMap(step => step.split('\n')).filter(line => !/\|\| *(?:true|:)/.test(line))
  .map(line => line.trim().replace(/^run: /, '').split(/[\s"']+/))
const vitest = steps.some(step => /^\s+working-directory: frontend$/m.test(step) && /^\s*(?:run: )?npm (?:run )?test$/m.test(step))

const named = path => commands.some(words => words.some(word => matchesGlob(path, word.replace(/^\.\//, ''))))

function reached() {
  const found = new Set(sources.filter(path => suite.test(path) &&
    (named(path) || (vitest && /^frontend\/.*\.(?:test|spec)\./.test(path)))))
  for (const path of found) {
    for (const [, target] of read(path).matchAll(/^import (?:[^'"\n]* from )?['"](\.[^'"]+)['"]/gm)) {
      const imported = posix.join(posix.dirname(path), target)
      if (suite.test(imported)) found.add(imported)
    }
  }
  return found
}

// Let the runner declare its own options, so a new suite cannot be missed here.
async function parityOptions() {
  const preload = `
    import { writeSync } from 'node:fs'
    import { syncBuiltinESMExports } from 'node:module'
    import util from 'node:util'
    util.parseArgs = ({ options }) => { writeSync(1, JSON.stringify(Object.keys(options))); process.exit() }
    syncBuiltinESMExports()`
  const { stdout } = await promisify(execFile)(process.execPath,
    ['--import', 'data:text/javascript,' + encodeURIComponent(preload), join(root, parity)])
  return JSON.parse(stdout)
}

function documented(path) {
  for (let folder = posix.dirname(path); ; folder = posix.dirname(folder)) {
    const guide = posix.join(folder, 'README.md')
    if (sources.includes(guide) && read(guide).includes(path)) return true
    if (folder === '.') return false
  }
}

// The app branch has no game workflow until the engine pull request lands. CI always checks.
describe.skipIf(!workflows.includes(game) && !process.env.CI)('pull request checks', () => {
  it('run these checks', () => {
    expect(vitest, `Run npm test with working-directory: frontend in ${game}.`).toBe(true)
  })

  it('run every JavaScript and Vue test file', () => {
    const found = reached()
    expect(sources.filter(path => suite.test(path) && !found.has(path)),
      `Add these to ${game}, or import them from a suite that CI already runs.`).toEqual([])
  })

  it('run every option of the parity runner', async () => {
    const options = await parityOptions()
    expect(options.length).toBeGreaterThan(0)
    const runs = commands.filter(words => words.includes(parity))
    expect(options.filter(name => !runs.some(words => words.some(word => word.split('=')[0] === '--' + name))),
      `Run ${parity} with each of these options in ${game}.`).toEqual([])
  }, 30_000)

  it('play the built game in the disposable preprod release', () => {
    const [release, play] = ['tests/o2switch/site-test.sh', 'tests/o2switch/play-preprod.mjs']
    expect(commands.some(words => words.includes(release) && words.includes('preprod')),
      `Run ${release} preprod in a pull request step. It is the only check that the published build trains and reloads a save.`).toBe(true)
    expect(read(release).split('\n').filter(line => !/^\s*#|\|\| *(?:true|:)/.test(line) && line.includes(`node ${play} `)),
      `Run ${play} against the release in ${release}, and let its failure stop the script.`).toHaveLength(1)
  })

  it('leave out only the shell, PHP and Python harnesses whose README gives the command', () => {
    expect(sources.filter(path => harness.test(path) && !named(path) && !documented(path)),
      'Run this harness in a workflow, or give its full command in the README beside it.').toEqual([])
  })
})
