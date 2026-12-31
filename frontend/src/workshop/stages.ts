import { createScene, type Plan, type WorkshopScene } from './scene'
import { pageDrawn } from './steps'

/** Builds Pip's 3D stage while the player already uses the page. `prepare` draws
 * her first picture, out of sight, because that one takes the longest. Undefined
 * when nobody waits for the stage any more, or when 3D failed. */
export async function openStage({ wanted, ...plan }: Plan, prepare: (stage: WorkshopScene) => void) {
  await pageDrawn(wanted)
  if (!wanted()) return
  let open = false
  // A canvas never gets a second context, so each stage brings its own.
  const stage = await createScene(document.createElement('canvas'), { ...plan, wanted: () => open || wanted() })
  if (!stage) return
  try {
    prepare(stage)
    await stage.drawn()
    open = wanted()
  } catch { /* The browser has taken the context back. */ }
  if (open) return stage
  stage.dispose()
}
