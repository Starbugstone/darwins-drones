// Flies one brain through one official cave, then ends. src/Challenge/Engine.php starts it in the folder of the race,
// with the brain as its input. Nobody needs to start it by hand.
//
// The cave is a secret. So this never says what went wrong, and the server throws away everything but these lines:
//   ready      The engine and the cave are fine. What fails before this is not the brain's fault.
//   refused    The engine doesn't take this brain. It says so before the first step, so it tells nothing about the cave.
//   {...}      How the flight went. The next line is its recording, in base64.
// With "practice" it flies the engine's own three fixed flights instead, which need no secret.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const say = line => process.stdout.write(`${line}\n`)
const engine = await import(pathToFileURL('dd_web.mjs').href)
engine.initSync({ module: readFileSync('dd_web_bg.wasm') })

if (process.argv[2] === 'practice') {
  const digest = createHash('sha256').update(engine.practiceFixtures()).digest('hex')
  say(JSON.stringify({ node: process.version, digest, kilobytes: process.resourceUsage().maxRSS }))
} else {
  const cave = new engine.OfficialCave(readFileSync('cave.json'))
  say('ready')
  const brain = readFileSync(0)
  try {
    const flight = cave.fly(brain)
    say(flight.summary)
    say(Buffer.from(flight.recording).toString('base64'))
  } catch (error) {
    // The engine's own words are a string. Anything else means that it broke.
    if (typeof error !== 'string') throw error
    say('refused')
  }
}
