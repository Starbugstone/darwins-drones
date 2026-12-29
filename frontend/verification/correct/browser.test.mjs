import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { read, root, sources, workflows } from './sources.mjs'

const journey = 'frontend/verification/journey/journey.mjs'
const performance = 'frontend/verification/performance/run.mjs'
const rendering = /--use-gl|--use-angle|swiftshader|--disable-gpu|--disable-webgl|\bchannel:/

let folder
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'dd-launch-'))
  const playwright = join(folder, 'node_modules/playwright')
  await mkdir(playwright, { recursive: true })
  await writeFile(join(playwright, 'package.json'), '{"version":"0.0.0"}')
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
  await new Promise(resolve => execFile(process.execPath, [join(root, script), join(folder, 'index.html'), ...args], {
    env: { ...process.env, PLAYWRIGHT_ROOT: folder, CHROME_BIN: '', LAUNCH: record },
  }, resolve))
  return JSON.parse(await readFile(record, 'utf8'))
}

describe('browser runs', () => {
  it.concurrent.each([
    [journey, 'desktop'], [journey, 'mobile'], [journey, 'memory'],
    [performance, 'default'], [performance, 'phone', '--mobile'],
  ])('%s %s uses stock Playwright Chromium', async (script, name, ...args) => {
    const options = script === journey ? [join(folder, name), '--only=' + name] : args
    expect(await launch(script, name, options),
      `${script} must launch stock Chromium by default. Put rendering flags behind an explicit option such as --swiftshader.`)
      .toEqual({ executablePath: null, args: [], ignoreDefaultArgs: [], channel: null })
  })

  it('limits rendering flags to the runners checked above', () => {
    const found = sources.filter(path => /\.[cm]?js$/.test(path) && !path.startsWith('frontend/verification/correct/') &&
      /\.launch\(/.test(read(path)) && rendering.test(read(path)))
    expect(found.filter(path => path !== journey && path !== performance),
      'Launch stock Chromium here, or add the runner and its default mode to browser.test.mjs.').toEqual([])
  })

  it('clears CHROME_BIN wherever a workflow installs Playwright Chromium', () => {
    const jobs = workflows.flatMap(path => read(path).split(/^(?= {2}[\w-]+:$)/m).map(job => [path, job]))
    expect(jobs.filter(([, job]) => /playwright install/.test(job) && !/^\s+CHROME_BIN: ''$/m.test(job)).map(([path]) => path),
      "GitHub's runner presets CHROME_BIN to its own browser. Set CHROME_BIN: '' in this job's env.").toEqual([])
  })
})
