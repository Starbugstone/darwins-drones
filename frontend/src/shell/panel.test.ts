import { expect, it } from 'vitest'
import { createSSRApp, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { renderToString } from 'vue/server-renderer'
import { trainingLink, usePanel } from './panel'

/** Vue Router's memory history doesn't remember where Back leads. A browser does. */
function browserHistory() {
  const history = createMemoryHistory(), entries = ['/']
  let at = 0
  const { push, replace, go } = history
  history.push = (to, data) => { entries.splice(++at, Infinity, to); push.call(history, to, data) }
  history.replace = (to, data) => { entries[at] = to; replace.call(history, to, data) }
  history.go = (delta, trigger) => { at += delta; go.call(history, delta, trigger) }
  Object.defineProperty(history, 'state', { get: () => ({ back: entries[at - 1] ?? null }) })
  return { history, entries: () => entries.slice(0, at + 1) }
}

async function setup(small: boolean, path = '/') {
  const { history, entries } = browserHistory()
  const page = { render: () => null }
  const router = createRouter({ history, routes: [{ path: '/', name: 'training', component: page }, { path: '/workshop', name: 'workshop', component: page }] })
  await router.replace(path)
  const compact = ref(small)
  let sheet!: ReturnType<typeof usePanel>
  const app = createSSRApp({ setup() { sheet = usePanel(compact); return () => null } }).use(router)
  await renderToString(app)
  const back = () => new Promise<void>(resolve => { const stop = router.afterEach(() => { stop(); resolve() }); router.back() })
  return { router, sheet, entries, back }
}

it('closes a sheet with the phone’s Back button and leaves no trace of it', async () => {
  const { sheet, entries, back, router } = await setup(true)
  await sheet.show('plan')
  expect(entries()).toEqual(['/', '/?panel=plan'])
  await back()
  expect(router.currentRoute.value.fullPath).toBe('/')
  // The close button takes the same way, so Back doesn't open the sheet again.
  await sheet.show('results')
  await sheet.hide()
  expect(entries()).toEqual(['/'])
})

it('goes from one sheet to the next in one step', async () => {
  const { sheet, entries } = await setup(true)
  await sheet.show('menu')
  await sheet.show('bot')
  expect(entries()).toEqual(['/', '/?panel=bot'])
  await sheet.hide()
  expect(entries()).toEqual(['/'])
})

it('closes a sheet that was opened by its address without leaving the game', async () => {
  const { sheet, entries } = await setup(true, '/?panel=plan')
  await sheet.hide()
  expect(entries()).toEqual(['/'])
})

it('keeps the other parts of the address', async () => {
  const { sheet, router } = await setup(true, '/workshop?look=scarf')
  await sheet.show('menu')
  expect(router.currentRoute.value.query).toEqual({ look: 'scarf', panel: 'menu' })
  await sheet.hide()
  expect(router.currentRoute.value.fullPath).toBe('/workshop?look=scarf')
})

it('never leads back into a sheet on a phone, and into the open panel on a large screen', async () => {
  await setup(true, '/?panel=results')
  expect(trainingLink.value.query).toEqual({})
  await setup(false, '/?panel=results')
  expect(trainingLink.value.query).toEqual({ panel: 'results' })
})
