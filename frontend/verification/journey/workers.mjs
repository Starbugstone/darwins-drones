// The game stores each save in a short worker of its own, which it names "save". Keep those apart from
// the workers that train pilots and read a brain. A game from before the save worker has none.
const saves = new WeakMap()

export async function observeSaves(context) {
  const seen = new Set()
  saves.set(context, seen)
  await context.exposeBinding('journeySaving', (_, url) => { seen.add(url) })
  await context.addInitScript(() => {
    window.Worker = class extends Worker {
      constructor(url, options) {
        if (options?.name === 'save') {
          // A test that breaks this page's storage breaks it for the worker too. The page then saves itself.
          if (window.journeySaveFault && !window.journeyRoom) url = 'data:text/javascript,onmessage=()=>postMessage(false)'
          window.journeySaving(String(url))
        }
        super(url, options)
        // The training worker, for a test that makes it crash.
        if (options?.name !== 'save') window.journeyTrainer = this
      }
    }
  })
}

const seen = context => {
  const found = saves.get(context)
  if (!found) throw Error('Call observeSaves before the first page opens')
  return found
}

/** How many save workers this browser profile has started. */
export const saveWorkers = context => seen(context).size

/** The running workers that train or read a brain. */
export const running = page => page.workers().filter(worker => !seen(page.context()).has(worker.url()))

/** Calls back for each worker that trains or reads a brain, even one that stops at once. */
export function onWorker(page, started) {
  page.on('worker', worker => { if (!seen(page.context()).has(worker.url())) started(worker) })
}
