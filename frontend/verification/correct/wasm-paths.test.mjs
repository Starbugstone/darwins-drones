import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { expect, it } from 'vitest'
import { root } from './sources.mjs'

const wasm = new URL('../../generated/dd_web_bg.wasm', import.meta.url)
const machine = /\/(?:home|Users|root|tmp|private|mnt|opt|__w)\/[\w .@+~/-]+/g

// CI builds the module before npm test, so a missing one fails there. Local runs may not have a build.
it.skipIf(!existsSync(wasm) && !process.env.CI)('keeps paths from the build machine out of the shared Wasm module', () => {
  const text = readFileSync(wasm, 'latin1')
  const leaks = new Set(text.match(machine))
  for (const path of [root, homedir() + '/']) if (path !== '/' && text.includes(path)) leaks.add(path)
  expect([...leaks].map(path => path.slice(0, 120)),
    'Map each directory that Cargo compiles from with --remap-path-prefix in engine/web/build.sh, including temporary workspaces.').toEqual([])
})
