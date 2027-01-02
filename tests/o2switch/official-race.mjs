// What the rehearsal needs for an official race: a cave that nobody has seen before, some bots, and how they must fly.
// The cave is made up in each run, so none is in the repository. A "secret" is a number that only this cave has.
//   node official-race.mjs ENGINE FOLDER    writes FOLDER/cave.json and prints the brain kind, bots and secrets
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { fly, longHall, straightOn } from '../../frontend/verification/parity/official.mjs'

const [engineFolder, folder] = process.argv.slice(2).map(path => resolve(path))
const engine = await import(pathToFileURL(join(engineFolder, 'dd_web.mjs')).href)
engine.initSync({ module: readFileSync(join(engineFolder, 'dd_web_bg.wasm')) })

// The same hall, but longer by a random part and at a random height.
const cave = longHall()
const [longer, higher] = [1 + Math.random() / 10, 1 + Math.random()]
const move = ([x, y]) => [Math.fround(x * longer), Math.fround(y + higher)]
cave.size = move(cave.size)
cave.start = move(cave.start)
cave.rings = cave.rings.map(ring => ring.map(move))
cave.rooms = cave.rooms.map(room => ({ ...room, x: room.x.map(x => move([x, 0])[0]), y: room.y.map(y => move([0, y])[1]) }))
cave.gates = cave.gates.map(gate => {
  const [a, b] = [move(gate.a), move(gate.b)]
  return { ...gate, a, b, span: [a, b], s: a[0] - cave.start[0] }
})
writeFileSync(join(folder, 'cave.json'), JSON.stringify(cave))
for (const { a } of cave.gates) console.log(`secret ${String(a[0]).slice(0, 9)}`)

console.log('kind ' + engine.brainKind())
const finish = straightOn()
const bots = { finish, hover: new Uint8Array(finish.length), refused: new Uint8Array(finish.length).fill(255) }
for (const [name, brain] of Object.entries(bots)) {
  const [{ summary, recording, error }] = fly(engine, [{ cave, brain }])
  const { outcome, hp, gates, ms, reached } = summary ?? {}
  const result = error ? 'refused' : [outcome, hp, gates.length, ms ?? 'NULL', reached ?? 'NULL', createHash('sha256').update(recording).digest('hex')].join(' ')
  console.log(`bot ${name} ${Buffer.from(brain).toString('hex')} ${result}`)
}
