import assert from 'node:assert/strict'

/** Flight time that the engine gives for each screen of a scrolling cave. */
export const screenMs = 15000
export const returnCost = 0.1

const radius = 1.25
// Allow a few Float32 rounding steps near the far end of a 384-unit course.
const clearance = radius - 0.0001

// The header stores reward multipliers as u64 bit patterns. Use the original
// JSON digits for numeric array entries so a low bit cannot get rounded away.
function exactBits(_key, value, context) {
  return Array.isArray(this) && typeof value === 'number' ? BigInt(context.source) : value
}

// What the current engine writes. A study of an older release passes its own.
export const current = { save: 7, motion: 9, rewards: 6, memory: 32 }

// Inspect only the bounded header of our own test saves. Never print it or
// decode any binary pilot records.
export function checkSaveRules(bytes, scrolling, label, child, expected = current) {
  const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  assert(view.length >= 7 && view.toString('utf8', 0, 4) === 'PIPS' && view[4] === expected.save, label + ' save prefix')
  const size = view.readUInt16LE(5)
  assert(size > 0 && size <= 2048 && 7 + size < view.length, label + ' save header length')
  let header
  try {
    header = JSON.parse(view.toString('utf8', 7, 7 + size), child ? exactBits : undefined)
  } catch {
    throw Error(label + ' invalid save header')
  }
  const rules = header?.rules
  assert.equal(rules?.generator, scrolling ? 4 : 3, label + ' generator version')
  assert.equal(rules?.rewards, expected.rewards, label + ' rewards version')
  assert.equal(rules?.motion, expected.motion, label + ' motion version')
  assert.equal(header.chassis, expected.chassis, label + ' saved body')
  if (child) {
    assert(header.continued === true && header.generation === child.generation, label + ' continued generation')
    assert(header.preset === child.preset, label + ' continued preset')
    const names = ['finish', 'progress', 'checkpoint', 'health', 'time', 'damage', 'spin', 'loss']
    const weights = Float64Array.from(names, name => child.weights[name] ?? 1)
    const bits = new BigUint64Array(weights.buffer)
    assert(Array.isArray(header.weights) && header.weights.length === bits.length &&
      bits.every((value, i) => value === header.weights[i]), label + ' continued reward multipliers')
  }
}

// Check the public labels against the current 5% quotas. Only the engine
// can verify the underlying draws that produced these pilots.
export function expectedPilots(population, count, bred) {
  const quota = Math.max(1, Math.floor((population + 10) / 20))
  return Array.from({ length: count }, (_, i) => {
    const slot = count === 1 ? 0 : Math.floor(i * (population - 1) / (count - 1))
    let origin = 'fresh'
    if (bred && slot < population - quota) origin = slot < quota ? 'unchanged' : 'mutated'
    return { slot, origin }
  })
}

function heightAt(wall, x) {
  const i = Math.floor(x / wall[1][0])
  const [a, low] = wall[i], [b, high] = wall[i + 1]
  return low + (high - low) * (x - a) / (b - a)
}

export function checkPosition({ length, floor, roof }, x, y, label) {
  assert(x >= clearance && x <= length - clearance, label + ' end contact')
  assert(y >= heightAt(floor, x) && y <= heightAt(roof, x), label + ' outside passage')
  // Project onto each nearby wall segment, including the corner endpoints.
  const step = floor[1][0]
  for (const wall of [floor, roof]) {
    const first = Math.max(0, Math.floor((x - radius) / step))
    const last = Math.min(wall.length - 2, Math.floor((x + radius) / step))
    for (let i = first; i <= last; i++) {
      const [x0, y0] = wall[i], dy = wall[i + 1][1] - y0
      const t = ((x - x0) * step + (y - y0) * dy) / (step * step + dy * dy)
      const u = Math.max(0, Math.min(1, t))
      const distance = Math.hypot(x - x0 - u * step, y - y0 - u * dy)
      assert(distance >= clearance, `${label} intersects ${wall === floor ? 'floor' : 'roof'} segment ${i}`)
    }
  }
}

export function checkRoute(room, { route, style, sections }, label, time = screenMs) {
  const { length, height, floor, roof, checkpoints, gate, finish } = room
  assert.equal(route.version, 4)
  assert.equal(room.screenWidth, 64, label + ' screen width')
  assert.equal(room.timeLimitMs, time * route.screens, label + ' time limit')
  if (room.gateLimitsMs) assert.deepEqual(room.gateLimitsMs, Array(route.screens).fill(time))
  assert.equal(length, 64 * route.screens, label + ' length')
  assert.equal(height, 44, label + ' height')
  for (const wall of [floor, roof]) {
    assert(Array.isArray(wall) && wall.length === length / 4 + 1, label + ' wall knot count')
    wall.forEach((point, i) => {
      assert(Array.isArray(point) && point.length === 2 && point[0] === 4 * i &&
        Number.isFinite(point[1]) && point[1] >= 0 && point[1] <= height, label + ' wall knot ' + i)
    })
  }
  assert(floor.every((p, i) => roof[i][1] - p[1] > 2 * radius), label + ' insufficient passage')
  assert(Array.isArray(checkpoints) && checkpoints.length === route.screens - 1, label + ' checkpoint count')
  assert.equal(gate, checkpoints[0].x, label + ' gate')
  assert.deepEqual(room.gateWindow, checkpoints[0].window, label + ' gate window')
  checkpoints.forEach(({ x }, i) => assert.equal(x, (i + 1) * 64, label + ' gate order at ' + i))
  assert.equal(finish, length - 5, label + ' finish')
  for (const { x, window } of [...checkpoints, { x: finish, window: room.finishWindow }]) {
    if (style === 'starter') assert.equal(window, undefined, label + ' starter window')
    else {
      assert(Array.isArray(window) && window.length === 2 && window.every(Number.isFinite) &&
        heightAt(floor, x) < window[0] && window[0] < window[1] && window[1] < heightAt(roof, x),
        label + ' invalid window at ' + x)
    }
  }
  const { hazards = [] } = room
  assert(Array.isArray(hazards), label + ' hazard list')
  let end = 0
  for (const h of hazards) {
    assert(['ice', 'magma', 'thorns'].includes(h.kind), label + ' hazard kind')
    assert(h.side === 'roof' ? h.kind !== 'magma' : h.side === 'floor' && h.kind !== 'ice', label + ' hazard side')
    assert(h.tip % 4 === 0 && h.tip % 64 !== 0 && h.start >= end &&
      h.start === h.tip - 4 && h.end === h.tip + 4 && h.end <= length, label + ' hazard extent')
    end = h.end
    const wall = h.side === 'roof' ? roof : floor
    const sign = h.side === 'roof' ? -1 : 1
    assert(sign * wall[h.tip / 4][1] > Math.max(sign * wall[h.start / 4][1], sign * wall[h.end / 4][1]),
      label + ' flat hazard')
  }
  const screens = new Map(hazards.map(h => [Math.floor(h.tip / 64), h.kind]))
  assert.equal(screens.size, hazards.length, label + ' duplicate hazard on one screen')
  if (style === 'custom') {
    sections.forEach(({ hazard }, i) => {
      if (hazard === 'random') assert(screens.has(i), label + ' missing random marker')
      else assert.equal(screens.get(i), hazard === 'none' ? undefined : hazard, label + ' hazard at screen ' + i)
    })
  } else if (style === 'random') {
    const alternating = start => {
      for (let i = start; i < route.screens; i += 2) if (!screens.has(i)) return false
      return true
    }
    assert(alternating(0) || alternating(1), label + ' missing alternating hazards')
  } else assert.equal(room.hazards, undefined, label + ' unexpected hazards')
}

export function checkProgress(run, label) {
  const { tape, progress, checkpoint, checkpointCount, passedCheckpoints: passed } = run
  const total = tape.checkpoints?.length ?? checkpointCount
  assert(Number.isInteger(total) && total >= 1 && total <= 5 && checkpointCount === total,
    label + ' invalid checkpointCount')
  assert(Number.isInteger(passed) && passed >= 0 && passed <= total, label + ' invalid passedCheckpoints')
  assert.equal(checkpoint, passed === total, label + ' checkpoint flag')
  assert.equal(typeof run.finished, 'boolean', label + ' finish flag')
  assert(!run.finished || passed === total, label + ' finish without checkpoint sequence')
  assert(Number.isFinite(progress) && progress >= 0 && progress <= 1, label + ' progress outside route')
  if (!tape.checkpoints) return
  const start = tape.frames[0].x
  const fraction = i => (tape.checkpoints[i].x - start) / (tape.finish - start)
  if (passed > 0) assert(progress >= fraction(passed - 1) - 1e-6, label + ' progress behind gate')
  if (passed < total) assert(progress <= fraction(passed) + 1e-6, label + ' progress past missed gate')
}

export function checkLiveTiming(track, label) {
  const last = track.at(-1)[0]
  const tick = Math.round(last * 120 / 1000)
  assert.equal(last, Math.round(tick * 1000 / 120), label + ' terminal tick')
  const earlier = Math.ceil(tick / 8)
  const stride = Math.min(3, Math.max(1, Math.ceil(earlier / 99)))
  assert.equal(track.length, Math.ceil(earlier / stride) + 1, label + ' live pose count')
  for (let i = 0; i < track.length - 1; i++) {
    assert.equal(track[i][0], Math.round(i * stride * 1000 / 15), label + ' live pose time ' + i)
  }
}

export function checkTraining(summary, { population, route, weights }, label) {
  const { completion, progress, meanHp, terms } = summary
  assert(completion >= 0 && progress >= completion && progress <= 1, label + ' training progress')
  assert(meanHp >= 0 && meanHp <= 100, label + ' mean HP')
  const whole = n => Math.abs(n - Math.round(n)) < 1e-5
  const trials = population * 3
  assert(whole(completion * trials) && whole(meanHp * trials), label + ' trial counts')
  assert(Math.round(meanHp * trials) >= Math.round(completion * trials), label + ' training finishes without HP')
  const finishes = terms.finish / 1000 * 3
  assert(terms.finish >= 0 && terms.finish <= 1000 && whole(finishes), label + ' finish normalization')
  assert(terms.progress >= 0 && terms.progress <= 500, label + ' progress normalization')
  // Recover the winner's total passes, then repeat Score::for_trials
  // exactly. Dividing each cave's count separately can break a tie.
  const gates = route.screens - 1
  const total = 3 * gates
  const cost = terms.backtrack ?? 0
  const returns = Math.round(-cost / returnCost * 3)
  assert(returns >= 0 && returns <= total && cost === -returnCost * returns / 3, label + ' backtrack normalization')
  const points = (weights?.checkpoint ?? 1) * 200
  if (points === 0) {
    assert(terms.checkpoint === 0, label + ' disabled checkpoint reward')
    return
  }
  const passes = Math.round(terms.checkpoint / points * total)
  assert(Number.isFinite(terms.checkpoint) && passes >= 0 && passes <= total &&
    terms.checkpoint === points * (passes / total),
    `${label} checkpoint normalization failed for ${terms.checkpoint}`)
  assert(returns <= passes, label + ' return without a cleared checkpoint')
  assert(Math.round(finishes) * gates <= passes, label + ' finish without checkpoint sequence')
}

// Each visible final pose contributes one of the three outcomes per pilot.
export function checkBatch({ tracks, timeLimitMs, trackDeadlinesMs, gateLimitsMs }, summary, label) {
  let time = 0, health = 0, finishes = 0
  for (const [i, track] of tracks.entries()) {
    const [ms, , , , hp] = track.at(-1)
    time += ms
    health += hp
    if (ms < (trackDeadlinesMs?.[i] ?? timeLimitMs) && hp > 0) finishes++
  }
  const trials = tracks.length * 3, remaining = tracks.length * 2
  const otherMs = summary.simulatedMs - time
  const otherHp = Math.round(summary.meanHp * trials) - health
  const otherFinishes = Math.round(summary.completion * trials) - finishes
  assert(otherFinishes >= 0 && otherFinishes <= remaining, label + ' three-trial finishes')
  // A finish needs at least one integer HP and must precede the last tick.
  // Any remaining HP beyond the finishers' capacity requires live timeouts.
  assert(otherHp >= otherFinishes && otherHp <= remaining * 100, label + ' three-trial health')
  const minTimeouts = Math.max(0, Math.ceil(otherHp / 100) - otherFinishes)
  const tickMs = Math.round(1000 / 120)
  const minMs = minTimeouts * (gateLimitsMs?.[0] ?? timeLimitMs) + (remaining - minTimeouts) * tickMs
  const maxMs = remaining * timeLimitMs - otherFinishes * tickMs
  assert(otherMs >= minMs && otherMs <= maxMs, label + ' three-trial time budget')
}
