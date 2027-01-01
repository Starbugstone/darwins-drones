// Shared verbatim by Node and the dedicated module worker. Opaque checkpoint
// bytes travel back to the local test runner for comparison only.
export function sameCheckpoint(expected, actual, label) {
  if (!(actual instanceof Uint8Array)) throw Error(label + ' invalid checkpoint')
  if (actual.length !== expected.length) throw Error(label + ' checkpoint length differs')
  const offset = actual.findIndex((byte, i) => byte !== expected[i])
  if (offset >= 0) throw Error(label + ' checkpoint differs at byte ' + offset)
}

// After the last generation each reply of the final exam is one pilot.
export const examPilots = 16

export function play(Practice, runs, { checkpointAt, compareSaves, exam } = {}) {
  const sessions = []
  const traces = runs.map(() => [])
  const checkpoints = []
  const children = []

  function checkpoint(session) {
    const bytes = session.checkpoint()
    if (!(bytes instanceof Uint8Array) || !bytes.length) throw Error('Empty or invalid checkpoint')
    checkpoints.push(bytes)
    return bytes
  }

  // Like the game, store the optional memory choices beside the save and
  // reapply them to the new instance at the same generation boundary.
  function add(session, { memories }) {
    sessions.push(session)
    if (memories) session.setMemories(memories.map(plan => JSON.stringify(plan)))
  }

  function round(session, { config, batch, visible }, index, trace) {
    for (let slot = 0; slot < config.population; slot += batch) {
      trace.push(session.advance(Math.min(batch, config.population - slot)))
      if (slot === 0 && visible[index + 1] !== undefined && visible[index + 1] !== visible[index]) {
        session.setVisible(visible[index + 1])
      }
    }
  }

  try {
    for (const run of runs) {
      const { config, seed, parent } = run
      const json = JSON.stringify(config)
      add(parent === undefined ? new Practice(json, seed) : Practice.continueOn(parent, json, seed), run)
    }
    for (let index = 0; index < runs[0].config.generations; index++) {
      runs.forEach((run, i) => round(sessions[i], run, index, traces[i]))
      if (index + 1 !== checkpointAt) continue

      const saves = sessions.map(checkpoint)
      while (sessions.length) sessions.pop().free()
      saves.forEach((bytes, i) => add(Practice.resume(bytes), runs[i]))

      // Run a different plan while the resumed populations are still live.
      runs.forEach(({ child }, i) => {
        if (!child) return
        const branch = Practice.continueOn(saves[i], JSON.stringify(child.config), child.seed)
        const trace = []
        try {
          for (let j = 0; j < child.config.generations; j++) round(branch, child, j, trace)
          children.push(trace)
        } finally {
          branch.free()
        }
      })
    }
    if (exam) {
      sessions.forEach((session, i) => {
        for (let pilot = 0; pilot < examPilots; pilot++) traces[i].push(session.advance(runs[i].batch))
      })
    }
    if (compareSaves) {
      // Only after every final reply, give the saved display preference
      // the same value. Compare the entire save without parsing its header.
      for (const session of sessions) session.setVisible(0)
      const [hidden, ...shown] = sessions.map(checkpoint)
      shown.forEach((bytes, i) => {
        const label = `seed=${runs[i + 1].seed} visible=${runs[i + 1].config.visible}`
        sameCheckpoint(hidden, bytes, label)
      })
    }
    return { traces, checkpoints, children }
  } finally {
    while (sessions.length) sessions.pop().free()
  }
}
