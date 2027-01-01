import { execFile } from 'node:child_process'
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { commands, jobs, parse } from './ci.mjs'
import { read, root, sources } from './sources.mjs'

const journey = 'frontend/verification/journey/journey.mjs'
const performance = 'frontend/verification/performance/run.mjs'
const parity = 'frontend/verification/parity/run.mjs'
const preview = 'preview-checks/smoke.mjs'
const preprod = 'tests/o2switch/play-preprod.mjs'
const arcade = 'arcade-tests/smoke.mjs'
const accounts = 'frontend/verification/accounts/run.mjs'
const web = 'frontend/verification/web/run.mjs'
const probe = '.agents/skills/verify-arcade-ui/scripts/probe.mjs'
const replay = '.agents/skills/verify-playable-game/scripts/replay.mjs'
const stock = { executablePath: null, args: [], ignoreDefaultArgs: [], channel: null }
const fallback = { ...stock, args: ['--disable-webgl'], ignoreDefaultArgs: ['--enable-unsafe-swiftshader'] }
const local = 'http://127.0.0.1:1'

// This runner also has a flagged mode. Its own suite checks the options of both launches.
const elsewhere = { 'tools/phase0/compare.cjs': 'tools/phase0/compare.test.cjs' }

const code = /\.(?:[cm]?[jt]sx?|vue|html|py|sh|php)$/
const launches = text => /\.launch\w*\(|\bconnect(?:OverCDP|_over_cdp)\(/.test(text)
const flagged = text => /--use-gl|--use-angle|swiftshader|--disable-gpu|--disable-webgl/.test(text) ||
  (launches(text) && /\bchannel\s*[:=]/.test(text))

let folder
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'dd-launch-'))
  const playwright = join(folder, 'node_modules/playwright')
  await mkdir(playwright, { recursive: true })
  await writeFile(join(playwright, 'package.json'), '{"version":"1.61.1"}')
  await writeFile(join(playwright, 'index.js'), `
    exports.chromium = { async launch({ executablePath = null, args = [], ignoreDefaultArgs = [], channel = null } = {}) {
      require('node:fs').appendFileSync(process.env.LAUNCH, JSON.stringify({ executablePath, args, ignoreDefaultArgs, channel }) + '\\n')
      throw Error('Launch recorded')
    } }`)
  await writeFile(join(folder, 'index.html'), '')
  // The parity runner reads the Wasm build before it launches. Give a copy of it an empty one.
  await cp(join(root, 'frontend/verification/parity'), join(folder, 'frontend/verification/parity'), { recursive: true })
  await mkdir(join(folder, 'frontend/generated'))
  await writeFile(join(folder, 'frontend/generated/dd_web_bg.wasm'), '')
  await writeFile(join(folder, 'frontend/generated/dd_web.js'),
    'export class Practice {}\nexport const initSync = () => {}, practiceFixtures = () => {}')
})
afterAll(() => rm(folder, { recursive: true, force: true }))

// Run the real script up to each launch and return the options it passed.
async function launch(script, name, args) {
  const record = join(folder, name + '.jsonl')
  let file = join(root, script)
  if (script === parity) file = join(folder, script)
  // These two import Playwright by name, so run a copy beside the stub, as arcade-verify.sh does.
  if (script === arcade || script === probe) await copyFile(file, file = join(folder, name + '.mjs'))
  const env = { ...process.env, PLAYWRIGHT_ROOT: folder, LAUNCH: record, ARCADE_SCREENSHOTS: folder }
  delete env.CHROME_BIN
  const output = await new Promise(resolve => execFile(process.execPath, [file, ...args], { env, timeout: 20_000 },
    (_, stdout, stderr) => resolve(stdout + stderr)))
  const found = await readFile(record, 'utf8').catch(() => '')
  if (!found) throw Error(`${script} stopped before its launch. Update its arguments in browser.test.mjs.\n${output}`)
  return found.trim().split('\n').map(line => JSON.parse(line))
}

describe('browser runs', () => {
  const page = () => join(folder, 'index.html')
  const parityModes = commands.filter(words => words[1] === parity).map(words => words.slice(2))
  const runs = [
    ...['desktop', 'mobile', 'memory', 'vertical'].map(mode => [journey, mode, () => [page(), join(folder, mode), '--only=' + mode]]),
    [journey, 'all', () => [page(), join(folder, 'all'), '--memory'], [stock, stock, fallback, stock, stock, stock, stock]],
    // Once with a mouse and once with a finger.
    [journey, 'cards', () => [page(), join(folder, 'cards'), '--only=cards'], [stock, stock]],
    [performance, 'default', () => [page()]],
    [performance, 'phone', () => [page(), '--mobile']],
    ...['workshop', 'profile', 'replay'].map(mode =>
      [preview, mode, () => [mode, join(root, mode + '-preview/index.html'), join(folder, mode)]]),
    [preview, 'composed', () => ['composed', page(), join(folder, 'composed')]],
    [preprod, 'preprod', () => [local]],
    [accounts, 'accounts', () => ['http://localhost:1', local]],
    [web, 'web', () => [folder]],
    ...['all', 'solo', 'composed', 'tiles', 'club'].map(mode => [arcade, 'arcade-' + mode, () => [local + '/', mode]]),
    ...['shell', 'replay', 'studio', 'profile', 'a11y'].map(mode => [probe, 'probe-' + mode, () => [local + '/', 'solo', mode]]),
    [replay, 'web-replay', () => [local + '/', page(), folder]],
    ...[[], ...parityModes].map(args => [parity, ['parity', ...args].join(''), () => args]),
  ]

  it.concurrent.each(runs)('%s %s uses stock Playwright Chromium', async (script, name, args, expected = [stock]) => {
    expect(await launch(script, name, args()),
      `${script} must launch stock Chromium by default. Put rendering flags behind an explicit option such as --swiftshader.`)
      .toEqual(expected)
  }, 30_000)

  it('covers every script that launches a browser', () => {
    // Shell scripts can start one inline, so they get only the flag check below.
    const found = sources.filter(path => code.test(path) && !path.endsWith('.sh') &&
      !path.startsWith('frontend/verification/correct/') && launches(read(path)))
    expect(found, 'Launch browsers from a JavaScript file, and add it with its arguments to the runs in browser.test.mjs.')
      .toEqual([...new Set(runs.map(([script]) => script)), ...Object.keys(elsewhere)].sort())
    expect(Object.values(elsewhere).filter(path => !sources.includes(path))).toEqual([])
  })

  it('limits rendering flags to the two runners with an explicit option for them', () => {
    expect(sources.filter(path => code.test(path) && !path.startsWith('frontend/verification/correct/') && flagged(read(path))),
      'Launch stock Chromium here. Use the performance runner for software rendering.').toEqual([journey, performance])
  })

  it.each([
    "import { chromium } from './browser.mjs'\nchromium.launch({ args: ['--use-angle=swiftshader'] })",
    "export const args = values.ticks ? ['--use-gl=swiftshader'] : []",
    "chromium.launch({ channel: 'chrome' })",
    "p.chromium.launch(channel='chrome')",
  ])('recognises a forced browser in %j', text => expect(flagged(text)).toBe(true))

  it.each(["chromium.connectOverCDP(url)", 'p.chromium.connect_over_cdp(url)', 'chromium.launchPersistentContext(folder)'])(
    'recognises %s as a launch', text => expect(launches(text)).toBe(true))

  // GitHub's runner presets CHROME_BIN to its own browser. Only the job's env reaches every step.
  const exposed = jobs => jobs.filter(({ body }) => /playwright/i.test(body)).filter(({ body, job }) =>
    !job.env?.body.some(line => /^ {6}CHROME_BIN: (?:''|"") *$/.test(line)) ||
    body.split('\n').some(line => line.includes('CHROME_BIN') && !/^\s+CHROME_BIN: (?:''|"") *$/.test(line)))

  it('clears CHROME_BIN for every step of a workflow job that uses Playwright', () => {
    expect(jobs.some(({ body }) => /playwright/i.test(body))).toBe(true)
    expect(exposed(jobs).map(({ path, name }) => `${path}: ${name}`),
      "Set CHROME_BIN: '' in the env of the job itself, and don't set it again in a step.").toEqual([])
  })

  it.each([
    ['missing', "      CHROME_BIN: ''\n", ''],
    ['set in one step only', /( {6}CHROME_BIN: ''\n)([^]*? {10}PLAYWRIGHT_ROOT: .*\n)/, "$2          CHROME_BIN: ''\n"],
    ['overridden in a step', / {10}PLAYWRIGHT_ROOT: .*\n/, '$&          CHROME_BIN: /usr/bin/google-chrome\n'],
    ['exported by a script', '          game="$RUNNER_TEMP/game"\n', '          export CHROME_BIN=/usr/bin/google-chrome\n$&'],
  ])('rejects a hosting job with CHROME_BIN %s', (_, from, to) => {
    const workflow = read('.github/workflows/ci.yml')
    const changed = workflow.replace(from, to)
    expect(changed, 'The file no longer has this text. Update the example.').not.toBe(workflow)
    expect(exposed(parse(changed).jobs).map(({ name }) => name)).toEqual(['hosting'])
  })
})
