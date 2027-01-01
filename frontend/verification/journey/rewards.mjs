import assert from 'node:assert/strict'

export const testRewards = run => run.id === 'desktop' || run.id === 'mobile'

// Keep Chromium's headless clipboard separate from the desktop session.
export function clipboardOptions(run) {
  if (!testRewards(run)) return {}
  const env = { ...process.env }
  for (const key of ['DISPLAY', 'WAYLAND_DISPLAY', 'WAYLAND_SOCKET', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS']) {
    delete env[key]
  }
  return { headless: true, env }
}

/** Explorer is visible on the first plan. No other reward can leak into the worker. */
export function checkCardScore({ plan }) {
  assert.deepEqual(plan.weights, { progress: .3, finish: 0, checkpoint: 0, health: 0, loss: 0, damage: 0, time: 0, spin: 0 })
  assert.equal(plan.extras, undefined)
}
