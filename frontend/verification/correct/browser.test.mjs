import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { read, root, sources, workflows } from './sources.mjs'

const journey = 'frontend/verification/journey/journey.mjs'
const performance = 'frontend/verification/performance/run.mjs'
const parity = 'frontend/verification/parity/run.mjs'
const preview = 'preview-checks/smoke.mjs'
const preprod = 'tests/o2switch/play-preprod.mjs'
// These two import Playwright by name, so run a copy beside the stub, as arcade-verify.sh does.
const arcade = 'arcade-tests/smoke.mjs'
const probe = '.agents/skills/verify-arcade-ui/scripts/probe.mjs'
const stock = { executablePath: null, args: [], ignoreDefaultArgs: [], channel: null }
const local = 'http://127.0.0.1:1'

// This runner also has a flagged mode. Its own suite checks the options of both launches.
const elsewhere = { 'tools/phase0/compare.cjs': 'tools/phase0/compare.test.cjs' }

let folder
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'dd-launch-'))
  const playwright = join(folder, 'node_modules/playwright')
  await mkdir(playwright, { recursive: true })
  await writeFile(join(playwright, 'package.json'), '{"version":"1.61.1"}')
  await writeFile(join(playwright, 'index.js'), `
    exports.chromium = { async launch({ executablePath = null, args = [], ignoreDefaultArgs = [], channel = null } = {}) {
      require('node:fs').writeFileSync(process.env.LAUNCH, JSON.stringify({ executablePath, args, ignoreDefaultArgs, channel }))
      throw Error('Launch recorded')
    } }`)
  await writeFile(join(folder, 'index.html'), '')
})
afterAll(() => rm(folder, { recursive: true, force: true }))

// Run the real script up to its launch and return the options it passed.
async function launch(script, name, args) {
  const record = join(folder, name + '.json')
  let file = join(root, script)
  if (script === arcade || script === probe) await copyFile(file, file = join(folder, basename(script)))
  const env = { ...process.env, PLAYWRIGHT_ROOT: folder, LAUNCH: record, ARCADE_SCREENSHOTS: folder }
  delete env.CHROME_BIN
  const output = await new Promise(resolve => execFile(process.execPath, [file, ...args], { env, timeout: 20_000 },
    (_, stdout, stderr) => resolve(stdout + stderr)))
  if (!existsSync(record)) throw Error(`${script} stopped before its launch. Update its arguments in browser.test.mjs.\n${output}`)
  return JSON.parse(await readFile(record, 'utf8'))
}

describe('browser runs', () => {
  const page = () => join(folder, 'index.html')
  const runs = [
    ...['desktop', 'mobile', 'memory'].map(mode => [journey, mode, () => [page(), join(folder, mode), '--only=' + mode]]),
    [performance, 'default', () => [page()]],
    [performance, 'phone', () => [page(), '--mobile']],
    [preview, 'replay', () => ['replay', join(root, 'replay-preview/index.html'), join(folder, 'replay')]],
    [preprod, 'preprod', () => [local]],
    [arcade, 'arcade', () => [local + '/', 'solo']],
    [probe, 'probe', () => [local + '/', 'solo', 'shell']],
    [parity, 'parity', () => []],
  ]
  // The parity runner reads the Wasm build first. CI always has one.
  const built = existsSync(join(root, 'frontend/generated/dd_web_bg.wasm')) || !!process.env.CI

  it.concurrent.each(runs.filter(([script]) => script !== parity || built))(
    '%s %s uses stock Playwright Chromium', async (script, name, args) => {
      expect(await launch(script, name, args()),
        `${script} must launch stock Chromium by default. Put rendering flags behind an explicit option such as --swiftshader.`)
        .toEqual(stock)
    }, 30_000)

  it('covers every script that launches a browser', () => {
    const found = sources.filter(path => /\.[cm]?[jt]s$/.test(path) && !path.startsWith('frontend/verification/correct/') &&
      /\.launch\w*\(/.test(read(path)) && /playwright|puppeteer/.test(read(path)))
    expect(found, 'Add the script and its default arguments to the runs in browser.test.mjs.')
      .toEqual([...new Set(runs.map(([script]) => script)), ...Object.keys(elsewhere)].sort())
    expect(Object.values(elsewhere).filter(path => !sources.includes(path))).toEqual([])
  })

  it('clears CHROME_BIN wherever a workflow installs Playwright Chromium', () => {
    const jobs = workflows.flatMap(path => read(path).split(/^(?= {2}[\w-]+:$)/m).map(job => [path, job]))
    const installs = jobs.filter(([, job]) => /\bplaywright["']? +install\b/.test(job))
    expect([...new Set(installs.map(([path]) => path))]).toEqual(workflows.filter(path => /\bplaywright\b.*\binstall\b/.test(read(path))))
    expect(installs.filter(([, job]) => !/^\s+CHROME_BIN: ''$/m.test(job)).map(([path]) => path),
      "GitHub's runner presets CHROME_BIN to its own browser. Set CHROME_BIN: '' in this job's env.").toEqual([])
  })
})
