// Trains Sample Pip with the game's own engine and writes frontend/src/learn/sample.json.
// Usage: node frontend/verification/learn/sample.mjs [SEED] [--write]
// The seeds are practice seeds. Never use a seed of the monthly challenge here.
import { readFileSync, writeFileSync } from 'node:fs'
import { initSync, inspectChampion, Practice, replayChampion } from '../../generated/dd_web.js'
import { makeLesson, testCaves } from '../../src/learn/lesson.ts'

const file = path => new URL('../../' + path, import.meta.url)
const seed = Number(process.argv[2] ?? 21)
initSync({ module: readFileSync(file('generated/dd_web_bg.wasm')) })
const plan = {
  population: 256, generations: 10, visible: 12, style: 'chamber', preset: 'balanced', route: { version: 4, seed: 77, screens: 2 },
}
const practice = new Practice(JSON.stringify(plan), seed)
const history = [], tests = []
while (history.length < plan.generations) {
  const reply = JSON.parse(practice.advance(plan.population))
  history.push(reply)
  tests.push(Math.round(reply.comparison.latestStats.completion * testCaves))
}
const { frames } = history.at(-1).comparison.latest.tape
const save = practice.checkpoint()
practice.free()

const lesson = makeLesson(JSON.parse(inspectChampion(save)), JSON.parse(replayChampion(save)), history)
const { weights, earlier } = lesson
const same = weights.filter((value, i) => value === earlier.weights[i]).length
const end = ({ finished, progress, hp, ms }) => ({ finished, progress, hp, ms })
console.log({
  seed, finished: lesson.rounds.map(round => round.finished), tests, same, share: same / weights.length,
  first: end(earlier.flight), latest: end(lesson.flight),
  crowds: [lesson.first, lesson.current].map(({ tracks }) => tracks.filter(track => track.finished).length),
})

if (process.argv.includes('--write')) {
  // A new player has no earlier brain to compare, so the sample leaves hers out.
  const { earlier: _, ...rest } = lesson
  const round = digits => value => Number(value.toFixed(digits))
  const short = JSON.stringify({
    ...rest, champions: tests, lastAnswers: frames.at(-1).choices,
    weights: Buffer.from(Float32Array.from(weights).buffer).toString('base64'),
    inputs: lesson.inputs.map(values => values.map(round(4))),
  }, (key, value) => ['path', 'roof', 'floor', 'window'].includes(key) ? value.map(item => Array.isArray(item) ? item.map(round(1)) : round(1)(item)) : value)
  writeFileSync(file('src/learn/sample.json'), short + '\n')
  console.log(short.length + ' bytes')
}
