import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { sameCheckpoint } from './play.mjs'
import { checkLiveTiming, checkRoute, checkPosition, checkProgress, checkTraining, current, expectedPilots, screenMs } from './route.mjs'

export function verifyCheckpoints(node, worker, count, label, digest) {
  assert.equal(node.length, count, label + ' Node checkpoint count')
  assert.equal(worker.length, count, label + ' worker checkpoint count')
  return node.map((bytes, i) => {
    sameCheckpoint(bytes, worker[i], `${label} run[${i}]`)
    digest.update(bytes)
    return bytes.length
  })
}

// Practice records rounded milliseconds. At 120 Hz a recorded time identifies
// a unique tick, but events between consecutive frames are not timestamped.
const tickAt = ms => Math.round(ms * 120 / 1000)

// Only descend on failure. Never print an entire tape or array.
export function equal(expected, actual, path) {
  if (isDeepStrictEqual(expected, actual)) return
  const container = x => x !== null && typeof x === 'object'
  if (container(expected) && container(actual) && Array.isArray(expected) === Array.isArray(actual)) {
    for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
      const field = Array.isArray(expected) ? `[${key}]` : `.${key}`
      const t = path.endsWith('.frames') ? expected[key]?.t ?? actual[key]?.t : undefined
      const at = t === undefined ? '' : `@${t}ms (tick ${tickAt(t)})`
      equal(expected[key], actual[key], path + field + at)
    }
  }
  const describe = x => {
    if (container(x)) return Array.isArray(x) ? 'array' : 'object'
    return Object.is(x, -0) ? '-0' : JSON.stringify(x)
  }
  throw Error(`${path}: expected ${describe(expected)}, got ${describe(actual)}`)
}

export function sameTrace(expected, actual, label) {
  for (let i = 0; i < Math.max(expected.length, actual.length); i++) {
    if (expected[i] === actual[i]) continue
    const path = `${label} reply[${i}]`
    assert(expected[i] && actual[i], path + ' missing')
    const left = JSON.parse(expected[i])
    equal(left, JSON.parse(actual[i]), `${path} generation=${left.generation} evaluated=${left.evaluated}`)
    throw Error(path + ' differs in JSON encoding')
  }
}

function tuple(values, size) {
  assert(Array.isArray(values) && values.length === size && values.every(Number.isFinite))
}

const spacing = { chamber: 8, gentle: 8, starter: 4, breeze: 4, custom: 4, random: 4 }

function wallY(wall, x) {
  const i = Math.floor(x / wall[1][0])
  const [left, a] = wall[i], [right, b] = wall[i + 1]
  return a + (b - a) * ((x - left) / (right - left))
}

function windowBounds(room, line, label) {
  const x = room[line]
  const key = line + 'Window'
  const band = room[key]
  const where = `${label} ${key} at x=${x}`
  assert(Array.isArray(band) && band.length === 2 && band.every(Number.isFinite),
    `${where} requires [lowY, highY]`)
  const [low, high] = band
  const bottom = wallY(room.floor, x), top = wallY(room.roof, x)
  assert(bottom < low && low < high && high < top,
    `${where} [${low}, ${high}] must be ascending and inside [${bottom}, ${top}]`)
}

export function chamberRanges(samples) {
  const ranges = {}
  for (const key of ['gateWindow', 'finishWindow']) {
    const centres = samples.map(room => (room[key][0] + room[key][1]) / 2)
    const low = Math.min(...centres), high = Math.max(...centres)
    assert(low < high, `chamber ${key} centre stayed at ${low} across ${samples.length} layouts`)
    ranges[key] = [low, high]
  }
  return ranges
}

export function checkCourse(room, config, label) {
  if (config.route) return checkRoute(room, config, label)
  const { style, sections = [] } = config
  const { length, height, gate, finish, roof, floor, hazards } = room
  tuple([length, height, gate, finish], 4)
  assert.equal(length, 96, label + ' length')
  assert.equal(height, 44, label + ' height')
  assert(0 < gate && gate < finish && finish < length, label + ' gate order')
  assert(Object.hasOwn(spacing, style), `${label} unknown style ${style}`)
  const step = spacing[style]
  for (const [name, wall] of Object.entries({ roof, floor })) {
    assert(Array.isArray(wall), label + ' missing ' + name)
    assert.equal(wall.length, length / step + 1, `${label} ${style} ${name} knot count`)
    wall.forEach((point, i) => {
      tuple(point, 2)
      assert.equal(point[0], i * step, `${label} ${name}[${i}] x`)
      assert(point[1] >= 0 && point[1] <= height, `${label} ${name}[${i}] outside room`)
    })
  }
  const fields = ['finish', 'floor', 'gate', 'height', 'length', 'roof']
  if ('hazards' in room) fields.push('hazards')
  if (style === 'starter') {
    assert(!('gateWindow' in room || 'finishWindow' in room), label + ' starter must omit both windows')
  } else {
    fields.push('gateWindow', 'finishWindow')
    windowBounds(room, 'gate', label)
    windowBounds(room, 'finish', label)
  }
  equal(fields.sort(), Object.keys(room).sort(), label + ' course fields')
  assert(floor.every((point, i) => point[1] < roof[i][1]), label + ' closed passage')
  const middle = roof.map(([, y], i) => (y + floor[i][1]) / 2)
  const bend = Math.max(...middle) - Math.min(...middle)
  if (style === 'starter' || style === 'breeze') {
    assert(bend > 0 && bend < 7, label + ' expected a shallow bend')
    checkIntro(room, style, label)
  }
  if (style === 'random') {
    assert(bend >= 12, 'random cave lacks a vertical run')
    assert(Array.isArray(hazards) && hazards.length >= 1 && hazards.length <= 5, 'random hazards')
  } else {
    // Section joins are fixed knots and never move when a hazard is added.
    const join = i => 3 + Math.floor(20 * i / sections.length)
    let n = 0
    sections.forEach(({ shape, hazard }, i) => {
      const start = join(i), end = join(i + 1)
      if (shape === 'chimney') assert(middle[end] > middle[start], 'missing chimney')
      if (shape === 'drop') assert(middle[end] < middle[start], 'missing drop')
      if (!hazard || hazard === 'none') return
      const marker = hazards?.[n++]
      assert(marker && marker.start >= start * step && marker.end <= end * step, 'hazard outside section')
      if (hazard !== 'random') assert.equal(marker.kind, hazard)
    })
    if (n === 0) assert.equal(hazards, undefined, 'unexpected hazards')
    else assert(Array.isArray(hazards) && hazards.length === n, 'wrong hazard count')
  }
  let previous = 12
  for (const marker of hazards ?? []) {
    equal(['end', 'kind', 'side', 'start', 'tip'], Object.keys(marker).sort(), 'hazard fields')
    const { kind, side, start, tip, end } = marker
    assert(['ice', 'magma', 'thorns'].includes(kind))
    assert(side === 'roof' ? kind !== 'magma' : side === 'floor' && kind !== 'ice', 'wrong hazard side')
    assert(start >= previous && end <= 92, 'overlapping or misplaced hazards')
    const wall = side === 'roof' ? roof : floor
    const i = wall.findIndex(([x]) => x === tip)
    assert(i > 0 && i < wall.length - 1 && wall[i - 1][0] === start && wall[i + 1][0] === end,
      'hazard must mark three consecutive wall knots')
    const sign = side === 'roof' ? -1 : 1
    assert(sign * wall[i][1] > Math.max(sign * wall[i - 1][1], sign * wall[i + 1][1]), 'flat hazard')
    previous = end
  }
}

function checkIntro({ floor, roof, finish, gate }, style, label) {
  assert(finish >= 86 && finish <= 91, label + ' introductory exit')
  const gap = roof.map(([, y], i) => y - floor[i][1])
  const opening = style === 'starter' ? 30 : 25.5
  assert(Math.min(...gap) >= opening - 0.0001, label + ' narrow introductory passage')
  const crest = floor.reduce((best, point, i) => point[1] > floor[best][1] ? i : best, 0)
  assert(Math.abs(floor[crest][0] - gate) <= spacing[style], label + ' crest far from checkpoint')
  assert(floor[crest][1] > floor[0][1] + 1, label + ' missing crest')
  for (const wall of [floor, roof]) {
    for (let i = 1; i < wall.length; i++) {
      const change = wall[i][1] - wall[i - 1][1]
      assert(i <= crest ? change >= 0 : change <= 0, label + ' expected a single bend')
    }
  }
}

// Pip leans for show only, at most this many radians either way.
const LEAN = 0.35

function fourPowers(values, high, valid, label) {
  assert(Array.isArray(values) && values.length === 4 && values.every(v => valid(v) && v >= 0 && v <= high),
    `${label} must be four numbers in [0, ${high}]`)
  assert(!(values[0] && values[1]) && !(values[2] && values[3]), `${label} fired opposing jets`)
}

function poses(track, room, label) {
  assert(track.length >= 2)
  let time = -1, health = 100
  for (const pose of track) {
    tuple(pose, 9)
    const [t, x, y, lean, hp, ...jets] = pose
    assert(Number.isInteger(t) && t > time && t <= (room.timeLimitMs ?? 10000), label + ' invalid pose time ' + t)
    if (room.screenWidth) checkPosition(room, x, y, label + ' at ' + t + 'ms')
    assert(Math.abs(lean) <= LEAN, label + ' invalid lean at ' + t + 'ms')
    fourPowers(jets, 100, Number.isInteger, label + ' jets at ' + t + 'ms')
    assert(health > 0, label + ' pose after zero HP at ' + time + 'ms')
    assert(Number.isInteger(hp) && hp >= 0 && hp <= health, label + ' invalid HP at ' + t + 'ms')
    time = t
    health = hp
  }
  equal([0, 0, 100, 0, 0, 0, 0], [track[0][0], ...track[0].slice(3)], label + ' initial pose')
}

function start(course, x, y, style) {
  assert(x > 1.25 && x < course.gate, 'start must precede checkpoint')
  assert.equal(y, Math.fround(course.floor[0][1] + 1.25), 'start on ledge')
  if (!course.screenWidth && (style === 'starter' || style === 'breeze')) {
    const fraction = style === 'starter' ? 1 / 3 : 2 / 3
    const distance = course.finish - x
    assert(distance >= 75 * fraction && distance <= 86 * fraction, style + ' route length')
    assert.equal(wallY(course.floor, x + 2.5), course.floor[0][1], style + ' launch ledge')
  }
}

function checkSample({ generation, tracks, pilots, trackDeadlinesMs, ...room }, round, count, config, label, continued) {
  assert.equal(generation, round)
  assert.equal(tracks.length, count)
  if (config.route) {
    equal(expectedPilots(config.population, count, round > 1 || continued), pilots, label + ' pilots')
  } else assert.equal(pilots, undefined, 'legacy sample must omit pilots')
  checkCourse(room, config, label + ' sample')
  start(room, tracks[0][0][1], tracks[0][0][2], config.style)
  if (room.gateLimitsMs) assert.equal(trackDeadlinesMs.length, count)
  for (const [i, track] of tracks.entries()) {
    poses(track, room, label + ' sample')
    if (config.route) checkLiveTiming(track, label)
    else assert(track.length <= 100)
    equal(tracks[0][0], track[0], 'shared starting pose')
    const [ms, x, , , hp] = track.at(-1)
    const limit = trackDeadlinesMs?.[i] ?? room.timeLimitMs ?? 10000
    assert(ms <= limit && limit <= (room.timeLimitMs ?? 10000))
    assert(ms === limit || hp === 0 || x >= room.finish, 'missing terminal training pose')
  }
  if (count > 1) assert(tracks.some(t => !isDeepStrictEqual(t, tracks[0])), 'duplicate tracks')
}

function stats(value, trials) {
  assert.equal(value.trials, trials)
  tuple([value.completion, value.progress, value.meanHp], 3)
  assert(value.completion >= 0 && value.completion <= 1 && value.progress >= 0 && value.progress <= 1)
  assert(value.meanHp >= 0 && value.meanHp <= 100)
  if (value.completion === 0) assert.equal(value.medianMs, null)
  else assert(Number.isFinite(value.medianMs) && value.medianMs > 0)
}

function replay(run, config, label) {
  assert.equal(typeof run.finished, 'boolean')
  assert.equal(typeof run.checkpoint, 'boolean')
  tuple([run.progress, run.hp, run.ms], 3)
  const { frames, ...geometry } = run.tape
  checkCourse(geometry, config, label)
  for (const [i, frame] of frames.entries()) {
    const tick = i === frames.length - 1 ? tickAt(run.ms) : i * 8
    assert.equal(frame.t, Math.round(tick * 1000 / 120), 'unexpected recorded frame time')
    assert(tick <= i * 8, 'missing replay frame')
    assert(Array.isArray(frame.choices) && frame.choices.length === 2 &&
      frame.choices.every(value => Number.isFinite(value) && Math.abs(value) <= 1), `${label} frame ${i} choices`)
    fourPowers(frame.jets, 1, Number.isFinite, `${label} frame ${i} jets`)
    if (i === 0) {
      equal([0, 0], frame.choices, `${label} initial choices`)
      equal([0, 0, 0, 0], frame.jets, `${label} initial jets`)
    }
    tuple(frame.memory, current.memory)
    assert.equal(frame.rays.length, 22)
    for (const point of frame.rays) tuple(point, 2)
  }
  // Group tracks hold the same powers as whole percentages.
  const percent = jets => jets.map(power => Math.round(power * 100))
  poses(frames.map(f => [f.t, f.x, f.y, f.a, f.hp, ...percent(f.jets)]), geometry, label)
  assert.equal(frames.at(-1).hp, run.hp)
  assert.equal(frames.at(-1).t, run.ms)
  const { t, x, y, a, hp } = frames[0]
  start(geometry, x, y, config.style)
  assert(frames[0].memory.every(v => v === 0))
  const limit = run.deadlineMs ?? geometry.timeLimitMs ?? 10000
  assert(run.ms <= limit && limit <= (geometry.timeLimitMs ?? 10000))
  if (geometry.gateLimitsMs && !run.passedCheckpoints) assert.equal(limit, geometry.gateLimitsMs[0])
  if (config.route) checkProgress(run, label)
  else assert(!('passedCheckpoints' in run || 'checkpointCount' in run), label + ' unexpected route counts')
  if (run.finished) {
    assert(run.checkpoint && run.hp > 0 && run.ms < limit && run.progress === 1)
    assert(frames.at(-1).x >= geometry.finish)
  } else assert(run.hp === 0 || run.ms === limit)
  return { geometry, start: { t, x, y, a, hp } }
}

// Use each generation's current winner once. Repeating the cached early
// replay or changing the sample size does not provide another observation.
export function recordReplays(examples, { seed, style }, results) {
  for (const { generation, comparison } of results) {
    const { tape, finished, checkpoint, ms, hp, progress } = comparison.latest
    const result = { seed, style, generation, replaySeed: comparison.seed,
      finished, checkpoint, progress, ms, terminalTick: tickAt(ms), hp }
    if (tape.checkpoints) {
      result.passedCheckpoints = comparison.latest.passedCheckpoints
      result.checkpointCount = comparison.latest.checkpointCount
    }
    if (finished && hp === 100) examples.cleanFinish ??= result
    if (!finished && ms === (comparison.latest.deadlineMs ?? tape.timeLimitMs ?? 10000) && hp > 0) examples.timeout ??= result
    if (hp < 100 && !examples.hpLoss) {
      const i = tape.frames.findIndex(frame => frame.hp < 100)
      const before = tape.frames[i - 1], after = tape.frames[i]
      examples.hpLoss = { ...result, firstDrop: { fromMs: before.t, toMs: after.t, lost: before.hp - after.hp } }
    }
  }
}

function boundary({ generation, population, summary, comparison: c, validation }, first, config, label, changedCourse) {
  tuple([summary.best, summary.median, summary.completion, summary.progress, summary.meanHp], 5)
  const limit = population * 3 * (config.route ? config.route.screens * screenMs : 10000)
  assert(Number.isInteger(summary.simulatedMs) && summary.simulatedMs > 0 && summary.simulatedMs <= limit,
    `${label} simulatedMs must be an integer from 1 to ${limit}, got ${summary.simulatedMs}`)
  // Match Terms::values in score.rs independently of JSON key order.
  const terms = ['finish', 'progress', 'checkpoint', 'health', 'time', 'damage', 'spin', 'loss']
    .map(key => summary.terms[key])
  tuple(terms, 8)
  assert(Number.isInteger(c.seed))
  if (config.route) {
    checkTraining(summary, config, label)
    const total = terms.reduce((sum, term) => sum + term) + (summary.terms.backtrack ?? 0)
    assert.equal(summary.best, total, label + ' summary.best differs from term sum')
  }
  equal(replay(c.early, config, label + ' early'), replay(c.latest, config, label + ' latest'), label + ' replay course')
  stats(c.earlyStats, 8)
  stats(c.latestStats, 8)
  assert.equal(c.seed, first.seed)
  equal(changedCourse ? first.early : first.latest, c.early, 'frozen early replay')
  equal(changedCourse ? first.earlyStats : first.latestStats, c.earlyStats, 'frozen early stats')
  if (generation === 10) {
    assert.equal(validation.seeds.length, 3)
    assert.equal(new Set([...validation.seeds, c.seed]).size, 4)
    stats(validation.initial, population * 3)
    equal([1, 10], validation.champions.map(champion => champion.generation), 'validation champions')
    for (const champion of validation.champions) stats(champion.stats, 3)
  } else assert.equal(validation, undefined)
}

/** The replies of a final exam. Returns the winner's finishes, and whether she is a new champion. */
export function checkExam(replies, { config: { population, generations } }, label) {
  let result
  replies.forEach((raw, i) => {
    const { exam, comparison, validation, ...reply } = JSON.parse(raw)
    const { finishes, ...progress } = exam ?? {}
    assert.deepEqual(reply, { generation: generations, evaluated: 0, population, done: true }, `${label} exam reply ${i + 1}`)
    assert.deepEqual(progress, { pilots: replies.length, caves: 16, flown: i + 1 }, `${label} exam progress ${i + 1}`)
    if (i < replies.length - 1) assert(!comparison && !validation && finishes === undefined, label + ' early exam result')
    else {
      assert(Number.isInteger(finishes) && finishes >= 0 && finishes <= 16, `${label} exam finishes ${finishes}`)
      result = { finishes, newChampion: !!comparison }
    }
  })
  return result
}

export function inspect(trace, { seed, config, batch, visible }, { inherited, reference, changedCourse } = {}) {
  const { population, generations } = config
  const samples = [], results = [], updates = []
  let i = 0
  for (let g = 1; g <= generations; g++) {
    const label = `${config.style} seed=${seed} generation=${g}`
    const count = visible[g - 1]
    const lastSlot = config.route && count > 1 ? population - 1 : count - 1
    for (let slot = 0; slot < population; slot += batch) {
      const { sample, ...reply } = JSON.parse(trace[i++])
      updates.push(reply)
      const end = slot + batch >= population
      assert.equal(reply.population, population)
      assert.equal(reply.generation, end ? g : g - 1)
      assert.equal(reply.evaluated, end ? 0 : slot + batch)
      assert.equal(reply.done, end && g === generations)
      if (slot <= lastSlot && lastSlot < slot + batch) {
        assert(sample, label + ' missing sample for slot ' + lastSlot)
        checkSample(sample, g, count, config, label, changedCourse || !!inherited)
        samples[g - 1] = sample
        if (reference) {
          const all = reference.samples[g - 1]
          if (config.route) {
            const slots = sample.pilots.map(p => p.slot)
            const tracks = slots.map(s => all.tracks[s])
            const pilots = slots.map(s => all.pilots[s])
            const deadlines = all.trackDeadlinesMs && { trackDeadlinesMs: slots.map(s => all.trackDeadlinesMs[s]) }
            equal({ ...all, ...deadlines, tracks, pilots }, sample, 'sample ' + g)
          } else equal({ ...all, tracks: all.tracks.slice(0, count) }, sample, 'sample ' + g)
        }
      } else assert(sample === undefined, label + ' unexpected sample at slot ' + slot)
      // The first batch fixes visibility for this whole generation.
      const hidden = end && count === 0 && !reply.done
      if (end) {
        assert.equal('comparison' in reply, !hidden, label + (hidden
          ? ' hidden generation must omit comparison' : ' missing comparison'))
        results.push(reply)
        if (!reference) boundary(reply, inherited ?? results[0].comparison, config, label, changedCourse)
      } else {
        for (const key of ['summary', 'comparison', 'validation']) assert(!(key in reply))
      }
      if (reference && (end || reference.batch === batch)) {
        const expected = end ? reference.results[g - 1] : reference.updates[i - 1]
        const { comparison, ...rest } = expected
        equal(hidden ? rest : expected, reply, `batch=${batch} visible=${visible} reply[${i - 1}]`)
      }
    }
  }
  assert.equal(i, trace.length)
  return { samples, results, updates, batch }
}
