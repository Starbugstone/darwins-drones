import { execFile, spawnSync } from 'node:child_process'
import { join, posix } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { command, commands, jobs, named, parse, steps } from './ci.mjs'
import { read, root, sources, workflows } from './sources.mjs'

const parity = 'frontend/verification/parity/run.mjs'
const journey = 'frontend/verification/journey/journey.mjs'
const game = '.github/workflows/game-checks.yml'
const suite = /\.(?:test|spec)\.[cm]?[jt]sx?$|\.node\.mjs$/
const harness = /-test\.(?:sh|php)$|(?:^|\/)test_[^/]+\.py$/

const vitest = steps.some(step => !step.paths && step.folder === 'frontend' &&
  step.commands.some(words => words.join(' ') === 'npm run test:full'))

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
    expect(vitest, `Run npm run test:full with working-directory: frontend in ${game}.`).toBe(true)
    const { scripts } = JSON.parse(read('frontend/package.json'))
    expect(scripts['test:full'], 'Keep filters out of the full Vitest run.').toBe('vitest run')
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

  const source = read(journey)
  const journeys = source.match(/--only=\(([\w|]+)\)/)[1].split('|').sort()

  it('offer every browser journey in the playable game skill', () => {
    const skill = '.agents/skills/verify-playable-game'
    const script = skill + '/scripts/game-verify.sh'
    const guide = skill + '/features/README.md'
    const { status, stderr } = spawnSync('bash', [join(root, script)], { encoding: 'utf8' })
    expect(status, stderr).toBe(2)
    const offered = stderr.match(/offline RUN \[([\w|]+)\]/)?.[1].split('|')
    expect.soft(offered?.sort(), `Update the offline journeys in ${script}.`).toEqual(journeys)
    const rows = read(guide).split('\n').filter(line => line.startsWith('| ['))
    const mapped = rows.flatMap(row => [...row.split('|').at(-2).matchAll(/`(\w+)`/g)].map(match => match[1]))
    expect([...new Set(mapped)].sort(), `List each journey under Offline in ${guide}.`).toEqual(journeys)
  })

  it('run every browser journey', () => {
    const scenarios = source.match(/^const scenarios = \[(.*)\]$/m)[1].match(/\w+/g)
    expect([...scenarios, 'memory'].sort(), `Let --only in ${journey} choose every scenario.`).toEqual(journeys)
    const runs = jobs.filter(({ steps }) => steps.some(step => step.commands.some(words => words[1] === journey)))
    expect(runs.flatMap(({ body }) => body.match(/^ {8}journey: \[(.*)\]$/m)?.[1].split(', ')).sort(),
      `List each of these once under matrix.journey in ${game}.`).toEqual(journeys)
    for (const { body } of runs) expect(body).toContain(' --only=${{ matrix.journey }}\n')
  })

  it('pass the game check only when every other job in its workflow passed', () => {
    const parts = jobs.filter(({ path }) => path === game)
    const { job, body } = parts.find(({ name }) => name === 'game')
    expect(job.needs.value.match(/[\w-]+/g).sort(), `Add the new job to the needs of the game job in ${game}.`)
      .toEqual(parts.map(({ name }) => name).filter(name => name !== 'game').sort())
    expect(job.if.value, 'GitHub counts a skipped check as passed.').toBe('always()')
    expect(body).toContain(`run: jq -e 'all(. == "success")' <<< '\${{ toJSON(needs.*.result) }}'`)
  })

  // The release script plays the published build. Both files are read, not run.
  const release = 'tests/o2switch/site-test.sh', play = 'tests/o2switch/play-preprod.mjs'
  const releases = parsed => parsed.steps.some(step => !step.paths &&
    step.commands.some(words => words[0] === 'bash' && words[1] === release && words[2] === 'preprod'))
  const plays = script => /^set -euo pipefail$/m.test(script) && !/^\s*set \+/m.test(script) &&
    script.split('\n').filter(line => command(line)?.slice(0, 3).join(' ') === `node ${play} $base`).length === 1

  it('play the built game in the disposable preprod release', () => {
    expect(releases({ steps }), `Run bash ${release} preprod in a step that pull requests into develop reach and that can fail.`).toBe(true)
    expect(plays(read(release)), `Run node ${play} "$base" on its own line in ${release}, so its failure stops the script.`).toBe(true)
  })

  const hosting = '.github/workflows/ci.yml'

  // GitHub blocks every merge into develop until checks with exactly these names pass.
  // A name line or a matrix changes the name it sees, and a path filter can leave it waiting for good.
  const reports = (parsed, check) => parsed.jobs.some(({ name, job, steps }) => name === check &&
    !job.name && !job.strategy && steps.length > 0 && steps.every(step => !step.paths))
  const required = [['hosting', hosting], ['game', game]]

  it.each(required)('report %s, which every merge into develop needs', (check, path) => {
    expect(reports(parse(read(path)), check),
      `Keep the ${check} job in ${path}, and run it on every pull request. To rename it, change the ruleset on develop first.`).toBe(true)
  })

  it.each(required.flatMap(([check, path]) => [
    [check, 'under a new id', path, `\n  ${check}:\n`, `\n  ${check}-checks:\n`],
    [check, 'under a new name', path, `\n  ${check}:\n`, `\n  ${check}:\n    name: All checks\n`],
    [check, 'once for each part of a matrix', path, `\n  ${check}:\n`, `\n  ${check}:\n    strategy:\n      matrix:\n        part: [1, 2]\n`],
    [check, 'for some paths only', path, '  pull_request:\n', "  pull_request:\n    paths: ['frontend/**']\n"],
  ]))('reject %s reported %s', (check, _, path, from, to) => {
    const changed = read(path).replace(from, to)
    expect(changed, 'The file no longer has this text. Update the example.').not.toBe(read(path))
    expect(reports(parse(changed), check)).toBe(false)
  })

  // Two jobs with one name make the required check ambiguous, and GitHub can then block every merge.
  const reporters = (all, check) => all.filter(({ name, job }) =>
    (job.name?.value ?? name).replace(/^(['"])(.*)\1$/, '$2') === check).map(({ path }) => path)

  it.each(required)('report %s from one job only', (check, path) => {
    expect(reporters(jobs, check), `Only the job in ${path} may be called ${check}. Rename the other one.`).toEqual([path])
  })

  it.each(required.flatMap(([check, path]) => [
    [check, 'id', path, `${check}:\n    runs-on: ubuntu-latest`],
    [check, 'name', path, `other:\n    name: '${check}'`],
  ]))('see a second %s job by its %s', (check, _, path, job) => {
    const second = parse(`jobs:\n  ${job}\n`).jobs.map(job => ({ path: 'second.yml', ...job }))
    expect(reporters([...jobs, ...second], check)).toEqual([path, 'second.yml'])
  })

  const step = '          bash tests/o2switch/site-test.sh preprod "$game"'
  const gate = "if: env.PREPROD == 'true'\n        env:"
  it.each([
    ['a push-only step', gate, "if: github.event_name == 'push'\n        env:"],
    ['a variable that is false on pull requests', '(github.base_ref || github.ref_name)', 'github.ref_name'],
    ['a disabled step', gate, 'if: false\n        env:'],
    ['an ignored step', gate, gate.replace('\n', '\n        continue-on-error: true\n')],
    ['a trigger for main only', 'pull_request:\n    branches: [develop, main]', 'pull_request:\n    branches: [main]'],
    ['a trigger for some paths', 'pull_request:\n', "pull_request:\n    paths: ['site/**']\n"],
    ['a swallowed failure', step, step + " || echo 'skipping'"],
    ['a condition in the script', step, `          if [[ -n "$CI" ]]; then\n  ${step}\n          fi`],
    ['a syntax check', step, step.replace('bash', 'bash -n')],
    ['a printed command', step, step.replace('bash', 'echo bash')],
    ['a comment', step, step.replace('bash', '# bash')],
    ['the production release', step, step.replace('preprod', 'production')],
  ])('reject %s for the preprod release', (_, from, to) => {
    const changed = read(hosting).replace(from, to)
    expect(changed, 'The file no longer has this text. Update the example.').not.toBe(read(hosting))
    expect(releases(parse(changed))).toBe(false)
  })

  it.each([" || echo 'skipping browser'", ' || true', ' &', ' | cat', '; true'])('reject %j after the preprod play check', ending => {
    const changed = read(release).replace(`${play} "$base"`, call => call + ending)
    expect(changed, 'The file no longer has this text. Update the example.').not.toBe(read(release))
    expect(plays(changed)).toBe(false)
  })

  it('leave out only the shell, PHP and Python harnesses whose README gives the command', () => {
    expect(sources.filter(path => harness.test(path) && !named(path) && !documented(path)),
      'Run this harness in a workflow, or give its full command in the README beside it.').toEqual([])
  })
})
