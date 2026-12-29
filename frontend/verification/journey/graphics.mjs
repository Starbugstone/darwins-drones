import assert from 'node:assert/strict'

// Observe the game's own requests. An unavailable WebGL context and an
// explicit choice to skip WebGL both display 2D, for different reasons.
export function observeRenderer() {
  const contexts = new WeakMap()
  const attempted = new WeakSet()
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (...args) {
    if (args[0] === 'webgl2') attempted.add(this)
    const result = getContext.apply(this, args)
    if (result) contexts.set(this, { type: args[0], context: result })
    return result
  }
  window.journeyContext = canvas => {
    const observed = contexts.get(canvas)
    return {
      type: observed?.type, lost: observed?.context.isContextLost?.(),
      bitmapX: observed?.context.getTransform?.().e, requestedWebGL: attempted.has(canvas),
    }
  }
}

export async function graphicsMenu(page, { fr, fallback }) {
  const trigger = page.getByRole('button', { name: fr ? 'Affichage' : 'Display settings', exact: true })
  await trigger.scrollIntoViewIfNeeded()
  await trigger.press('Enter')
  const panel = page.locator('.preferences')
  const checkbox = name => panel.getByRole('checkbox', { name, exact: true })
  const choice = checkbox(fr ? 'Utiliser le rendu 2D' : 'Use 2D graphics').and(page.getByTestId('use-2d'))
  const reduced = checkbox(fr ? 'Réduire les animations' : 'Reduced motion')
  const status = panel.getByRole('status').and(page.getByTestId('graphics-status'))
  const labels = fr ? {
    webgl2: 'WebGL 2 actif.', '2d': 'Rendu 2D actif.', off: 'Aucune scène active.',
    fallback: 'WebGL indisponible. Rendu 2D actif.',
  } : {
    webgl2: 'WebGL 2 active.', '2d': '2D graphics active.', off: 'No active scene.',
    fallback: 'WebGL unavailable. Using 2D graphics.',
  }
  await choice.waitFor()

  async function read(manual, off = false) {
    const mode = off ? 'off' : manual || fallback ? '2d' : 'webgl2'
    assert.equal(await choice.isChecked(), manual)
    assert.equal(await reduced.isChecked(), fr)
    await status.waitFor()
    assert.equal(await status.getAttribute('data-renderer'), mode)
    const text = await status.innerText()
    assert.equal(text, labels[!off && !manual && fallback ? 'fallback' : mode])
    return { manual, mode, text }
  }
  return {
    panel, read,
    async tabToChoice() {
      await panel.getByRole('button', { name: fr ? 'Fermer' : 'Close', exact: true }).press('Tab')
      const focused = choice.and(page.locator(':focus-visible'))
      const count = await panel.getByRole('checkbox').count()
      for (let i = 1; i < count && !await focused.isVisible(); i++) await page.keyboard.press('Tab')
      assert(await focused.isVisible(), 'The renderer control is missing from keyboard navigation')
      assert(await focused.evaluate(el => {
        const box = el.getBoundingClientRect()
        return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth &&
          parseFloat(getComputedStyle(el).outlineWidth) > 0
      }), 'The renderer control has no visible keyboard focus')
    },
    async switchTo(manual) {
      assert.equal(await choice.isChecked(), !manual)
      assert(await choice.isEnabled())
      await choice.press('Space')
      assert(await choice.and(page.locator(':focus-visible')).isVisible())
      return read(manual)
    },
    async close() {
      await page.keyboard.press('Escape')
      await trigger.and(page.locator(':focus-visible')).waitFor()
    },
  }
}

export async function surfaceState(page, { fallback }, manual) {
  const canvases = page.locator('.dd-stage canvas')
  assert.equal(await canvases.count(), 4)
  const surface = canvases.last()
  const actual = await surface.evaluate(el => window.journeyContext(el))
  const gpu = !manual && !fallback
  assert.equal(actual.requestedWebGL, !manual, 'Only automatic mode should request WebGL')
  assert.equal(actual.type, gpu ? 'webgl2' : undefined)
  assert.equal(await surface.isVisible(), gpu, 'Unused WebGL surface must be hidden')
  assert(!actual.lost)
  return actual
}

// Sample the background, cave walls and replay overlay in a separate small
// bitmap. A valid context alone does not establish that it was painted.
export function artwork(layers) {
  const copy = document.createElement('canvas')
  copy.width = 128
  copy.height = 64
  const brush = copy.getContext('2d', { willReadFrequently: true })
  return layers.slice(0, 3).map(layer => {
    brush.clearRect(0, 0, copy.width, copy.height)
    brush.drawImage(layer, 0, 0, copy.width, copy.height)
    const { data } = brush.getImageData(0, 0, copy.width, copy.height)
    const colours = new Set()
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]) colours.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
    }
    return colours.size
  })
}
