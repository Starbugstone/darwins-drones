import { createScene, type Plan, type WorkshopScene } from './scene'
import { pageDrawn } from './steps'

/** Pip's 3D stage while nobody sees it. It draws nothing then. Every page that
 * shows her takes this one, so the game has two WebGL contexts at most: hers and
 * the flights'. */
let kept: WorkshopScene | undefined
/** The stage that a page shows now. */
let used: WorkshopScene | undefined
/** False with 2D graphics, where no page will ask for a stage. */
let sparing = true

function take() {
  const stage = kept
  if (!stage) return
  kept = undefined
  document.removeEventListener('webglcontextlost', dropStage, true)
  stage.canvas.removeEventListener('webglcontextlost', dropStage)
  return stage
}

/** Gives the kept stage back to the browser. */
export function dropStage() { take()?.dispose() }

/** Ends the stage that a page shows. */
export function endStage(stage?: WorkshopScene) {
  if (used === stage) used = undefined
  stage?.dispose()
}

export function spareStages(on: boolean) {
  sparing = on
  if (!on) dropStage()
}

/** Keeps a stage that nobody sees now for the next page that asks. */
export function keepStage(stage: WorkshopScene) {
  dropStage()
  if (used === stage) used = undefined
  // The next page may have built its own by now.
  if (used || !sparing || stage.lost()) return stage.dispose()
  stage.park()
  kept = stage
  stage.canvas.addEventListener('webglcontextlost', dropStage)
  // When the browser runs out of memory for 3D, the flights need it more.
  document.addEventListener('webglcontextlost', dropStage, true)
}

/** Brings Pip's 3D stage while the player already uses the page: the kept one, or
 * a new one. `prepare` draws her first picture, out of sight, because that one
 * takes the longest. Undefined when nobody waits for the stage any more, or when
 * 3D failed. */
export async function openStage({ wanted, ...plan }: Plan, prepare: (stage: WorkshopScene) => void) {
  async function show(stage?: WorkshopScene) {
    try {
      await stage?.ready()
      if (stage && wanted()) {
        prepare(stage)
        await stage.drawn()
      }
    } catch {
      // The browser has taken the context back.
      return void stage?.dispose()
    }
    if (!stage || !wanted()) return void (stage && keepStage(stage))
    // An earlier visit may have finished one meanwhile.
    dropStage()
    return used = stage
  }
  const earlier = kept && await show(take())
  // A kept one can be lost without a word. That is no failure, so another one is built.
  if (earlier || !wanted()) return earlier
  await pageDrawn(wanted)
  if (!wanted()) return
  // The last page may have been left so quickly that its stage comes back only now.
  const late = kept && await show(take())
  if (late || !wanted()) return late
  let built = false
  // A canvas never gets a second context, so each stage brings its own.
  const stage = await createScene(document.createElement('canvas'), { ...plan, wanted: () => built || wanted() })
  built = true
  return show(stage)
}
