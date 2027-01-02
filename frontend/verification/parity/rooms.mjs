import assert from 'node:assert/strict'
import { checkExam, sameTrace } from './check.mjs'
import { caveFile, longHall, readRecording, straightOn } from './official.mjs'
import { examPilots, sameCheckpoint } from './play.mjs'

// Two rooms are the first cave, four turn back and go down, six are the longest.
const lengths = [2, 4, 6]
const seed = 731
const vertical = rooms => ({ style: 'random', route: { version: 5, seed: 4729, rooms } })

function custom(kinds) {
  const plan = kinds.map((kind, i) => ({
    kind, stamp: i + 1, mover: 'none', difficulty: ['easy', 'hard', 'medium'][i % 3],
    hazard: ['none', 'ice', 'magma', 'thorns'][i % 4],
  }))
  return { style: 'custom', route: { version: 5, seed: 4729, rooms: plan.length, plan } }
}

// Opposite signs on elapsed time make the two alternating memories observable.
function memory(course, time) {
  return { ...course, preset: 'balanced', generations: 1, population: 16,
    weights: { finish: 0, progress: 0, checkpoint: 0, health: 0, time, damage: 0, spin: 0, loss: 0 } }
}

// The engine's own tests cover walls and gates, and the page's tests what it
// draws. Here it's enough to know that these replies hold real cave flights.
function checkLevel(level, rooms, label) {
  assert.equal(level.gateLimitsMs.length, level.gates.length)
  assert.equal(level.gateLimitsMs.reduce((sum, ms) => sum + ms, 0), level.timeLimitMs)
  assert.equal(level.layout, 5, label + ' layout')
  assert.equal(level.rooms.length, rooms, label + ' rooms')
  assert(!('screenWidth' in level) && !('route' in level) && !('path' in level), label + ' shows the way through')
  assert.equal(level.rooms.at(-1).x1, level.gates.at(-1).a[0], label + ' finish')
  return JSON.stringify(level.rings)
}

function checkReplies(trace, { config }, label) {
  const replies = trace.map(reply => JSON.parse(reply))
  const samples = replies.filter(reply => reply.sample).map(reply => reply.sample)
  const results = replies.filter(reply => reply.comparison)
  assert.equal(samples.length, config.generations, label + ' groups')
  assert.equal(results.length, config.generations, label + ' results')
  const { rooms } = config.route
  const caves = samples.map(sample => {
    assert.equal(sample.tracks.length, config.visible, label + ' tracks')
    return checkLevel(sample.level, rooms, label)
  })
  for (const { comparison: { early, latest } } of results) {
    for (const flight of [early, latest]) {
      const { level, frames } = flight.tape
      assert.equal(checkLevel(level, rooms, label), JSON.stringify(results[0].comparison.early.tape.level.rings))
      assert.equal(frames.at(-1).t, flight.ms, label + ' ending')
      assert(flight.ms <= flight.deadlineMs && flight.deadlineMs <= level.timeLimitMs, label + ' ran over its time')
      if (!flight.finished && flight.hp) assert.equal(flight.ms, flight.deadlineMs)
      if (!flight.passedCheckpoints) assert.equal(flight.deadlineMs, level.gateLimitsMs[0])
      assert.equal(flight.checkpointCount, level.gates.length - 1, label + ' checkpoints')
    }
  }
  assert.equal(new Set(caves).size, caves.length, label + ' repeated a cave')
  const { level } = samples[0]
  return { rooms, kinds: level.rooms.map(room => room.kind), size: level.size, timeLimitMs: level.timeLimitMs,
    progress: results.map(result => result.summary.progress) }
}

function checkRules(bytes, rewards, label) {
  const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const { rules } = JSON.parse(view.toString('utf8', 7, 7 + view.readUInt16LE(5)))
  assert.deepEqual([rules.generator, rules.motion, rules.rewards], [5, 9, rewards], label + ' save rules')
}

// Give the synthetic file the same final deadline. Official files always use a single clock.
function checkOfficial({ error, brain, summary, recording }, { finished, ms, passedCheckpoints, tape }, label) {
  assert.equal(error, undefined, label)
  assert.equal(brain.length, 26456, label + ' brain')
  const shown = tape.frames.map(({ t, x, y, a, hp, jets }) => [t, x, y, a, hp, ...jets.map(jet => Math.round(jet * 100))])
  assert.deepEqual(readRecording(recording), shown, label + ' flew differently')
  assert.equal(summary.hp, shown.at(-1)[4], label + ' HP')
  assert.equal(summary.gates.length, passedCheckpoints, label + ' gates')
  assert.equal(summary.outcome === 'finished', finished, label + ' outcome')
  assert.equal(summary.ms, finished ? ms : undefined, label + ' time')
  assert.equal(summary.reached === undefined, finished, label + ' distance')
  return summary
}

async function checkRefusals(official, save) {
  const cave = longHall()
  const brain = straightOn()
  const refused = await official('refusals', [
    { cave, brain: brain.subarray(1) },
    { cave, brain: save },
    { cave: { ...cave, version: 2 }, brain },
    { cave, save: brain },
  ])
  assert.deepEqual(refused.map(({ error }) => error),
    ['not a brain that can fly', 'not a brain that can fly', 'another version of the file', 'not a Pip checkpoint'])
}

export async function verifyRooms(compare, plan, official, example) {
  const cases = []
  let trained
  const built = custom(['shaft-down', 'passage', 'hall', 'hook-up', 'random', 'zigzag'])
  const cavern = { ...custom(['cavern', 'passage']), waypoints: true }
  const turns = custom(Array(6).fill('hook-down'))
  assert.equal((await example(turns.route, seed)).gates.length - 1, 17)
  for (const course of [...lengths.map(vertical), built, cavern]) {
    const { rooms } = course.route
    const label = course.style + ` rooms=${rooms}`
    const exam = rooms === lengths[0] || course === built
    const run = plan({ ...course, seed, generations: 2, ...(exam && { extras: { near: 1 } }) }, 8, [5])
    if (course === built) {
      run.parent = trained
      run.memories = [memory(vertical(2), 1), memory(turns, -1)]
    }
    const control = await compare(label, [run], { compareSaves: true, exam })
    const resumed = await compare(label + ' resume', [run], { checkpointAt: 1, compareSaves: true, exam })
    sameTrace(control.traces[0], resumed.traces[0], label + ' resume')
    sameCheckpoint(control.checkpoints[0], resumed.checkpoints[1], label + ' resumed final')
    checkRules(control.checkpoints[0], exam ? 7 : 6, label)
    // The exam comes last, and can put another pilot first.
    const replies = control.traces[0].map(reply => JSON.parse(reply))
    const { latest, seed: replay } = replies.findLast(reply => reply.comparison).comparison
    if (course === cavern) {
      const first = latest.tape.frames[0]
      assert.equal(first.clearance.length, 22)
      assert(first.clearance.every(n => n >= 0 && n <= 1))
    }
    if (course === built) {
      const { path, ...view } = await example(course.route, replay)
      assert.deepEqual(path[0], view.start)
      assert.deepEqual(view, latest.tape.level, 'custom preview differs from replay')
      assert.deepEqual(replies.filter(r => r.summary).map(r => Math.sign(r.summary.terms.memory)), [-1, 1])
      for (const { sample } of replies.filter(r => r.sample)) {
        const { level } = sample
        assert.equal(level.hazards.length, 4)
        course.route.plan.forEach(({ kind, difficulty, hazard }, i) => {
          const room = level.rooms[i]
          if (kind === 'random') assert.notEqual(room.kind, kind)
          else assert.equal(room.kind, kind)
          assert.deepEqual([room.difficulty, room.hazard, room.mover], [difficulty, hazard, 'none'])
        })
      }
    }
    const [flown] = await official(label + ' official', [{ cave: { ...caveFile(latest.tape.level), ticks: Math.round(latest.deadlineMs * 120 / 1000) }, save: control.checkpoints[0] }])
    if (rooms === lengths[0]) {
      await checkRefusals(official, control.checkpoints[0])
      trained = control.checkpoints[0]
    }
    const examined = exam ? control.traces[0].splice(-examPilots) : []
    cases.push({
      ...checkReplies(control.traces[0], run, label), saveBytes: control.sizes,
      official: checkOfficial(flown, latest, label + ' official'),
      ...(exam && { exam: checkExam(examined, run, label) }),
    })
  }

  const [hall, champion] = await official('twelve rooms', [{ cave: longHall(), brain: straightOn() }, { cave: longHall(), save: trained }])
  assert.equal(hall.summary?.outcome, 'finished', 'twelve rooms')
  assert.equal(hall.summary.gates.length, 11, 'twelve rooms gates')
  assert(champion.summary, 'twelve rooms: ' + champion.error)

  // The way that the game suggests: an easier course first, then its rooms.
  const label = 'gentle turns to rooms'
  const child = plan({ ...vertical(2), seed: 1987, generations: 2 }, 16, [5])
  const easy = { style: 'gentle', route: { version: 4, seed: 4729, screens: 2 }, seed, generations: 1 }
  const { children } = await compare(label, [{ ...plan(easy, 16, [1]), child }], { checkpointAt: 1 })
  checkReplies(children[0], child, label)
  return { generator: 5, motion: 9, rewards: 6, cases, twelveRooms: [hall.summary, champion.summary], continued: easy.style }
}
