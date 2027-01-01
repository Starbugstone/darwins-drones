import assert from 'node:assert/strict'
import { deck, openPart, panel as openPanel, settled } from './deck.mjs'
import { running } from './workers.mjs'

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

async function paste(page, field, text) {
  assert.equal(process.platform, 'linux', 'Run paste checks in isolated headless Chromium on Linux')
  const context = page.context()
  const event = await field.evaluateHandle((input, expected) => {
    const observed = {}
    input.addEventListener('paste', e => {
      observed.trusted = e.isTrusted
      observed.matches = e.clipboardData?.getData('text/plain') === expected
    }, { capture: true, passive: true, once: true })
    return observed
  }, text)
  try {
    await context.grantPermissions(['clipboard-write'])
    await page.evaluate(value => navigator.clipboard.writeText(value), text)
    await page.keyboard.press('Control+v')
    await page.waitForFunction(result => 'trusted' in result, event)
    const observed = await event.jsonValue()
    assert.deepEqual(observed, { trusted: true, matches: true }, 'Expected a trusted paste of ' + text)
    return observed
  } finally {
    await context.clearPermissions()
    await event.dispose()
  }
}

export async function elapsedEditor(page, run) {
  await openPanel(page, 'plan')
  const { fr } = run
  const setup = page.locator('.setup')
  const panel = setup.locator('details.tune')
  const toggle = panel.locator(':scope > summary')
  await setup.locator('input[value=manual]').check()
  if (await panel.getAttribute('open') === null) await toggle.press('Enter')
  assert.match(await toggle.innerText(), fr ? /^Régler les récompenses/ : /^Tune rewards/)
  await openPart(panel, 'speed')
  const label = { name: fr ? 'Temps écoulé' : 'Elapsed time', exact: true }
  const field = panel.getByRole('spinbutton', label)
  const slider = panel.getByRole('slider', label)
  const step = verb => panel.getByRole('button', { name: verb + ' ' + label.name, exact: true })
  const increase = step(fr ? 'Augmenter' : 'Increase')
  const decrease = step(fr ? 'Diminuer' : 'Decrease')
  const reset = panel.getByRole('button', { name: fr ? 'Annuler mes modifications' : 'Undo all my changes', exact: true })
  const primary = page.getByTestId('training-action')
  run.rewardEdits ??= []

  async function read() {
    const reading = await field.evaluate(input => {
      const effect = input.id + '-effect'
      const error = input.id + '-error'
      const ids = input.getAttribute('aria-describedby')?.split(/\s+/)
      const current = input.getAttribute('aria-valuenow')
      return {
        display: input.value, number: current === null ? null : Number(current), mode: input.inputMode,
        valid: input.validity.valid, invalid: input.getAttribute('aria-invalid'),
        effect: ids?.includes(effect) ? document.getElementById(effect)?.innerText : null,
        error: ids?.includes(error) ? document.getElementById(error)?.innerText : null,
        validation: input.validationMessage,
      }
    })
    return {
      ...reading, slider: await slider.inputValue(), warning: await setup.locator('.alerts').innerText(),
      canReset: await reset.isEnabled(), blocked: await primary.isDisabled(),
    }
  }

  async function record(action, expected, extra) {
    run.rewardEdits.push({ action, expected, ...extra, ...await read() })
  }

  async function enter(text, method, commit) {
    await field.click()
    await page.keyboard.press('ControlOrMeta+a')
    let clipboard
    if (method === 'paste') clipboard = await paste(page, field, text)
    else if (!text) await page.keyboard.press('Backspace')
    else for (const key of text) await page.keyboard.press(key)
    const draft = await field.inputValue()
    await page.keyboard.press(commit)
    return { text, method, draft, clipboard, commit }
  }

  async function invalid(text, method = 'paste', commit = 'Tab') {
    const previous = await slider.inputValue()
    const edit = { primary: await primary.innerText(), ...await enter(text, method, commit), ...await read() }
    run.invalidRewards ??= []
    run.invalidRewards.push(edit)
    assert.equal(edit.draft, text, 'Invalid characters were dropped during input')
    assert.equal(edit.display, text, 'Invalid draft changed on ' + commit)
    assert.equal(edit.invalid, 'true', text)
    assert(!edit.valid && edit.blocked, 'Training must be blocked by ' + JSON.stringify(text))
    const message = fr ? 'Entrez une valeur de −3 à 10 par pas de 0,1. Utilisez une seule virgule ou un seul point.'
      : 'Enter −3 to 10 in steps of 0.1. Use one decimal point or comma.'
    assert.equal(edit.error, message)
    assert.equal(edit.validation, message)
    assert(await increase.isDisabled() && await decrease.isDisabled())
    assert.equal(running(page).length, 0)
    // A single paste has no valid intermediate keystrokes to update the slider.
    if (method === 'paste') {
      assert.equal(edit.slider, previous, 'Invalid paste changed the multiplier')
      assert.equal(edit.number, Number(previous), 'Invalid paste changed the accessible value')
    }
  }

  return {
    panel, record, invalid, close: () => toggle.press('Enter'),
    async apply(text, method = 'type', commit = 'Tab') {
      const input = await enter(text, method, commit)
      await record(method + ' ' + text, Number(text.replace(',', '.')), input)
    },
    async steps() {
      for (const [control, up, down] of [[field, 'ArrowUp', 'ArrowDown'], [slider, 'ArrowRight', 'ArrowLeft']]) {
        await control.press(up)
        await record(up, -0.4)
        await control.press(down)
        await record(down, -0.5)
      }
      for (const [control, name, expected] of [[increase, 'Increase', -0.4], [decrease, 'Decrease', -0.5]]) {
        if (fr) await control.tap()
        else await control.press('Enter')
        await record(name, expected)
      }
    },
    async keypad() {
      // Some mobile decimal keyboards have no minus key.
      await field.press('ControlOrMeta+a')
      await page.keyboard.press('0')
      const name = fr ? 'Changer le signe de Temps écoulé' : 'Change sign for Elapsed time'
      const sign = panel.getByTestId('reward-sign-time').and(panel.getByRole('button', { name, exact: true }))
      if (fr) await sign.tap()
      else await sign.press('Enter')
      await field.and(page.locator(':focus')).waitFor()
      assert.equal(await field.inputValue(), '-0')
      await page.keyboard.press(fr ? ',' : '.')
      await page.keyboard.press('5')
      await page.keyboard.press('Tab')
      await record(name, -0.5, { method: 'keypad' })
    },
    async restore() {
      await reset.press('Enter')
      await record('Undo all my changes', 1)
    },
    async courseWarning() {
      const reward = name => panel.getByRole('spinbutton', { name, exact: true })
      const finish = reward(fr ? 'Arrivée' : 'Finish')
      const progress = reward(fr ? 'Record de progression' : 'New best progress')
      const checkpoint = reward(fr ? 'Premier passage à chaque point de contrôle' : 'First pass of each checkpoint')
      const alerts = setup.locator('.alerts[role=status]')
      const warning = fr
        ? 'Certains objectifs du parcours rapportent des points, d’autres en retirent. Vérifiez les signes pour la progression, les points de contrôle et l’arrivée.'
        : 'Some course goals add points while others deduct them. Check the signs for progress, checkpoints and the finish.'
      await openPart(panel, 'gates')
      await finish.fill('0')
      await finish.press('Tab')
      run.courseWarnings = []
      for (const sign of [-1, 1]) {
        await panel.getByTestId('reward-sign-checkpoint').press('Enter')
        const values = await Promise.all([finish, progress, checkpoint].map(input => input.getAttribute('aria-valuenow')))
        const message = await alerts.innerText()
        const enabled = await primary.isEnabled()
        run.courseWarnings.push({ values, message, enabled })
        assert.deepEqual(values, ['0', '1', String(sign)])
        assert.equal(message, sign < 0 ? warning : '')
        if (sign < 0) assert(await alerts.isVisible())
        assert(enabled, 'A course reward warning blocked training')
      }
      await reset.press('Enter')
      assert.equal(await finish.inputValue(), '1')
    },
    async invalidNextLevel() {
      await invalid('-0,,5')
      await toggle.press('Enter')
      const name = fr ? 'Corriger les récompenses avant de démarrer' : 'Fix reward values before starting'
      await deck(page)
      await page.getByRole('button', { name, exact: true }).press('Enter')
      await field.and(page.locator(':focus')).waitFor()
      await settled(page)
      await invalid('-0.5x')
      await invalid('-3.1', 'paste', 'Enter')
      await slider.press('ArrowRight')
      await record('Correct with slider', 1.1)
      await invalid('', 'type')
      await panel.getByTestId('reward-undo-time').press('Enter')
      await record('Undo this change', 1)
    },
  }
}

// Check after submission so a broken sign or separator leaves worker evidence.
export function checkElapsedReward(job, multiplier) {
  assert.equal(job.plan.weights.time, multiplier, 'Worker received the wrong Elapsed time multiplier')
  assert.equal(job.plan.preset, 'balanced')
  const points = job.recordings.firstSummary.timePoints
  assert(Number.isFinite(points) && points * multiplier < 0, 'Elapsed time points have the wrong sign')
}

export function checkRewardFields(run) {
  const warning = run.fr ? 'Le temps écoulé rapporte des points. Les pilotes risquent d’apprendre à attendre.'
    : 'Extra time earns points. Pilots may learn to wait.'
  for (const edit of run.rewardEdits) {
    const { action, expected } = edit
    assert.equal(edit.display, run.fr ? String(expected).replace('.', ',') : String(expected), action)
    assert.equal(edit.mode, 'decimal', action)
    assert(edit.valid && edit.invalid !== 'true' && !edit.blocked, action)
    assert.equal(edit.number, expected, action)
    assert.equal(Number(edit.slider), expected, action)
    const effect = expected < 0 ? (run.fr ? 'Bonus' : 'Reward') : (run.fr ? 'Malus' : 'Penalty')
    assert.equal(edit.effect, effect, action)
    assert.equal(edit.warning, expected < 0 ? warning : '', action)
    assert.equal(edit.canReset, expected !== 1, action)
  }
}
