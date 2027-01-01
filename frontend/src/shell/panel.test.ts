import { afterEach, expect, it, vi } from 'vitest'
import { createSSRApp, nextTick, ref } from 'vue'
import { createRouter } from 'vue-router'
import { renderToString } from 'vue/server-renderer'
import { browserHistory } from './browserHistory'
import { Item, renderer } from '../workshop/testPage'
import { goingBack, trainingLink, usePanel } from './panel'
import { useClock } from './testClock'

afterEach(() => vi.useRealTimers())

/** Long enough for a step too many to arrive. */
const late = () => new Promise(done => setTimeout(done, 15))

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
  return { router, sheet, entries, back, history }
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

it('goes back only once, however often the player asks to close the sheet', async () => {
  const { sheet, entries, router } = await setup(true)
  const back = vi.spyOn(router, 'back')
  // The game is not the first page of this tab. One step too many would leave it.
  await router.push('/workshop')
  await sheet.show('plan')
  expect(entries()).toEqual(['/', '/workshop', '/workshop?panel=plan'])
  // The close button, the place outside the sheet and Escape all end here.
  await Promise.all([sheet.hide(), sheet.hide(), sheet.hide()])
  await late()
  expect(back).toHaveBeenCalledTimes(1)
  expect(entries()).toEqual(['/', '/workshop'])
  // The next sheet closes as well.
  await sheet.show('menu')
  await sheet.hide()
  expect(entries()).toEqual(['/', '/workshop'])
})

it('shares that one step between the top bar and Training, which both close sheets', async () => {
  const { sheet, entries, router } = await setup(true)
  let other!: ReturnType<typeof usePanel>
  await renderToString(createSSRApp({ setup() { other = usePanel(ref(true)); return () => null } }).use(router))
  await router.push('/workshop')
  await sheet.show('plan')
  await Promise.all([sheet.hide(), other.hide()])
  await late()
  expect(entries()).toEqual(['/', '/workshop'])
})

it('opens a sheet in one step when its button is pressed twice', async () => {
  const { sheet, entries } = await setup(true)
  await Promise.all([sheet.show('plan'), sheet.show('plan')])
  expect(entries()).toEqual(['/', '/?panel=plan'])
})

it('opens the sheet that the player asks for while the last one closes', async () => {
  const { sheet, entries, router } = await setup(true)
  await sheet.show('plan')
  await Promise.all([sheet.hide(), sheet.show('results')])
  await late()
  expect(router.currentRoute.value.fullPath).toBe('/?panel=results')
  expect(entries()).toEqual(['/', '/?panel=results'])
})

it('stays closed and in the game when a link is pressed in the same moment', async () => {
  const { sheet, router } = await setup(true)
  await router.push('/workshop')
  await sheet.show('plan')
  const closed = sheet.hide()
  // The page that the sheet lies over, so this link leads nowhere.
  await router.push(router.currentRoute.value.fullPath)
  await new Promise(setImmediate)
  await Promise.all([closed, sheet.hide()])
  await late()
  expect(router.currentRoute.value.fullPath).toBe('/workshop')
})

it('closes the sheet even if the browser drops the step back', async () => {
  vi.useFakeTimers()
  const { sheet, entries, router, history } = await setup(true)
  await sheet.show('plan')
  const { go } = history
  history.go = () => {}
  const closed = sheet.hide()
  await vi.advanceTimersByTimeAsync(1000)
  await closed
  expect(router.currentRoute.value.fullPath).toBe('/')
  // A step that comes late lands on the same screen, not outside the game.
  history.go = go
  router.back()
  await vi.advanceTimersByTimeAsync(10)
  expect(router.currentRoute.value.fullPath).toBe('/')
  expect(entries()).toEqual(['/'])
})

it('opens the full plan over the simple choice, and closing it leads back to the choice', async () => {
  const { sheet, entries, back, router } = await setup(true)
  await router.push('/workshop')
  await router.push('/')
  await sheet.show('choose')
  expect(sheet.over.value).toBeUndefined()
  await sheet.show('plan')
  expect(sheet.over.value).toBe('choose')
  expect(entries()).toEqual(['/', '/workshop', '/', '/?panel=choose', '/?panel=plan'])
  // The phone's Back, and then the arrow in the sheet.
  await back()
  expect(sheet.panel.value).toBe('choose')
  await sheet.show('plan')
  await Promise.all([sheet.hide(), sheet.hide()])
  await late()
  expect(entries()).toEqual(['/', '/workshop', '/', '/?panel=choose'])
  expect(sheet.over.value).toBeUndefined()
  await sheet.hide()
  expect(entries()).toEqual(['/', '/workshop', '/'])
})

it('goes from the choice to the sheet that a fix needs, and back to the choice', async () => {
  const { sheet, entries } = await setup(true)
  await sheet.show('choose')
  await sheet.show('bot')
  expect(sheet.over.value).toBe('choose')
  // A sheet that this one leads to takes its place, so the choice stays one step away.
  await sheet.show('results')
  expect(entries()).toEqual(['/', '/?panel=choose', '/?panel=results'])
  await sheet.hide()
  expect(entries()).toEqual(['/', '/?panel=choose'])
})

it('returns to the choice even if the browser drops the step back', async () => {
  vi.useFakeTimers()
  const { sheet, router, history } = await setup(true)
  await sheet.show('choose')
  await sheet.show('plan')
  history.go = () => {}
  const closed = sheet.hide()
  await vi.advanceTimersByTimeAsync(1000)
  await closed
  expect(router.currentRoute.value.fullPath).toBe('/?panel=choose')
})

it('closes the choice too when news on the calm screen needs its room', async () => {
  const crashed = ref(false), { sheet, entries } = await setup(true)
  sheet.clearFor(() => crashed.value)
  await sheet.show('choose')
  await sheet.show('plan')
  crashed.value = true
  await vi.waitFor(() => expect(entries()).toEqual(['/']))
})

it('closes every sheet for the logo, whatever lies over what, also while one is on its way', async () => {
  const { sheet, entries, router } = await setup(true)
  await router.push('/workshop')
  await router.push('/')
  for (const others of [[], ['plan'], ['bot', 'results']] as const) {
    await sheet.show('choose')
    for (const name of others) await sheet.show(name)
    await Promise.all([sheet.clear(), sheet.clear()])
    await late()
    expect(entries()).toEqual(['/', '/workshop', '/'])
  }
  await sheet.show('choose')
  await sheet.show('plan')
  // The arrow of the full plan is already leading back to the choice.
  await Promise.all([sheet.hide(), sheet.clear()])
  await late()
  expect(entries()).toEqual(['/', '/workshop', '/'])
})

it('shows the plan beside the cave where a small screen has the simple choice', async () => {
  // A tablet that is turned, or a link from a phone.
  const { sheet } = await setup(false, '/?panel=choose')
  expect(sheet.panel.value).toBe('plan')
  expect(trainingLink.value.query).toEqual({ panel: 'plan' })
  await setup(false)
  expect(trainingLink.value.query).toEqual({})
})

it('knows a step back that the game takes from one that the player takes', async () => {
  const { sheet, back, router } = await setup(true)
  const steps: boolean[] = []
  router.afterEach(() => { steps.push(goingBack()) })
  await sheet.show('plan')
  await sheet.hide()
  await sheet.show('plan')
  await back()
  expect(steps).toEqual([false, true, false, false])
  expect(goingBack()).toBe(false)
})

it.each(['choose', 'plan', 'results', 'bot', 'flight', 'menu'] as const)('makes room for news on the calm screen while %s is open', async name => {
  const crashed = ref(false), small = await setup(true)
  small.sheet.clearFor(() => crashed.value)
  await small.sheet.show(name)
  crashed.value = true
  await vi.waitFor(() => expect(small.router.currentRoute.value.fullPath).toBe('/'))
  expect(small.entries()).toEqual(['/'])
})

it('leaves a panel beside the cave open, and a sheet on another page', async () => {
  for (const [small, path] of [[false, '/?panel=plan'], [true, '/workshop?panel=menu']] as const) {
    const crashed = ref(false), { sheet, router } = await setup(small, path)
    sheet.clearFor(() => crashed.value)
    crashed.value = true
    await nextTick()
    await late()
    expect(router.currentRoute.value.fullPath).toBe(path)
  }
})

it('keeps the menu open when its button is tapped twice, and closes it with a later tap', async () => {
  const { router, entries } = await setup(true)
  let sheet!: ReturnType<typeof usePanel>
  const app = renderer.createApp({ setup() { sheet = usePanel(ref(true)); return () => null } }).use(router), clock = useClock()
  app.mount(new Item())
  // The browser takes a moment for its steps too.
  const toggle = async () => {
    const done = sheet.toggleMenu()
    await vi.advanceTimersByTimeAsync(10)
    await done
  }
  await toggle()
  for (const gap of [120, 180]) {
    clock.pass(gap)
    await toggle()
    expect(entries()).toEqual(['/', '/?panel=menu'])
  }
  clock.pass(201)
  await toggle()
  expect(entries()).toEqual(['/'])
  app.unmount()
  clock.restore()
})

it.each([true, false])('gives a page over the cave its own step, with the explanation of a card over it (small screen: %s)', async small => {
  const { sheet, entries, back, router } = await setup(small, '/?panel=plan')
  await sheet.show('cards')
  expect([sheet.page.value, sheet.panel.value, sheet.open.value, sheet.over.value]).toEqual(['cards', small ? 'cards' : 'plan', true, 'plan'])
  await sheet.show('about', 'up')
  expect(entries()).toEqual(['/?panel=plan', '/?panel=cards', '/?panel=about&card=up'])
  expect([sheet.page.value, sheet.about.value]).toEqual(['cards', 'up'])
  await back()
  expect([sheet.page.value, sheet.about.value]).toEqual(['cards', undefined])
  await sheet.hide()
  expect(entries()).toEqual(['/?panel=plan'])
  expect(sheet.page.value).toBeUndefined()
  // The game leads there again without the page.
  await sheet.show('changed')
  await sheet.show('about', 'calm')
  expect(sheet.page.value).toBe('changed')
  await sheet.clear()
  expect(router.currentRoute.value.fullPath).toBe(small ? '/' : '/?panel=plan')
})

it('closes a page that was opened by its address without leaving the game', async () => {
  await setup(false)
  const { sheet, entries } = await setup(false, '/?panel=about&card=soft')
  expect(sheet.page.value).toBe('cards')
  await sheet.hide()
  expect(entries()).toEqual(['/'])
})

it('leads from the simple choice to the cards and the full plan, and back the same way', async () => {
  const { sheet, entries } = await setup(true)
  for (const name of ['choose', 'cards', 'plan'] as const) await sheet.show(name)
  expect(entries()).toEqual(['/', '/?panel=choose', '/?panel=cards', '/?panel=plan'])
  expect(sheet.over.value).toBe('cards')
  await sheet.hide()
  expect(sheet.over.value).toBe('choose')
  await sheet.clear()
  expect(entries()).toEqual(['/'])
})
