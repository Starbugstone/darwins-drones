import { afterEach, expect, it, vi } from 'vitest'
import { h, nextTick, ref, ssrContextKey } from 'vue'
import type { FlightEvent } from '../types'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import ReplayTimeline from './ReplayTimeline.vue'

useBrowserTemplate(ReplayTimeline, new URL('./ReplayTimeline.vue', import.meta.url))
afterEach(() => vi.restoreAllMocks())

// The slider is 400 px wide on the test page, so 10 ms take one pixel.
const events = [{ t: 1000, kind: 'checkpoint', number: 1 }, { t: 1950, kind: 'impact', hp: 60 }, { t: 3500, kind: 'finish' }] as unknown as FlightEvent[]

function setup(compact = false) {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const time = ref(0), seeks: number[] = []
  const root = new Item()
  const app = renderer.createApp({ render: () => h(ReplayTimeline, {
    time: time.value, duration: 4000, playing: false, frozen: false, lang: 'en', format: (ms: number) => (ms / 1000).toFixed(2), events, compact, speed: 1,
    look: { name: 'Pip' } as never, onSeek: (ms: number) => { seeks.push(ms); time.value = ms },
  }, { default: () => h('i', { class: 'options' }) }) })
  app.provide(ssrContextKey, {})
  app.mount(root)
  const range = root.find(item => item.tag === 'input')!
  return {
    root, time, seeks, range,
    press(from: number, to = from) {
      range.props.onPointerdown({ clientX: from })
      range.props.onPointerup({ clientX: to })
    },
    words: () => root.find(item => item.props['data-testid'] === 'flight-key')!.children.filter(item => item.tag === 'li' && /\bnow\b/.test(item.props.class)).map(item => item.content),
  }
}

it('goes to the exact time of a mark that is tapped, and nowhere else', async () => {
  const { press, seeks, range, words } = setup()
  expect(words()).toEqual([])
  press(108)
  await nextTick()
  expect(seeks).toEqual([1000])
  // The word beside the mark says what it was, on screen and to a screen reader.
  expect(words()).toEqual(['Checkpoint: 1 at 1.00 s'])
  expect(range.props['aria-valuetext']).toBe('1.00 s, Checkpoint 1')
  press(350)
  expect(seeks.at(-1)).toBe(3500)
  // Between marks the slider itself decides. So does a drag that happens to end on one.
  press(150)
  press(20, 100)
  expect(seeks).toHaveLength(2)
  // A touch on a slider sends no click, so waiting for one would leave phones out.
  expect(range.props.onClick).toBeUndefined()
})

it('stops at each mark on the way with the arrow keys', async () => {
  const { range, seeks, time } = setup()
  time.value = 1900
  await nextTick()
  const key = async (name: 'onKeydown') => { for (const handler of [range.props[name]].flat()) handler(event); await nextTick() }
  const event = { key: 'ArrowRight', preventDefault: vi.fn(), stopPropagation: vi.fn() }
  await key('onKeydown')
  await key('onKeydown')
  expect(seeks).toEqual([1950, 2050])
  event.key = 'ArrowLeft'
  await key('onKeydown')
  await key('onKeydown')
  expect(seeks).toEqual([1950, 2050, 1950, 1850])
})

it('keeps only Play, the slider and the options on a phone', () => {
  const wide = setup().root, phone = setup(true).root
  const has = (root: Item, test: (item: Item) => boolean) => !!root.find(test)
  expect(has(wide, item => item.tag === 'select')).toBe(true)
  expect(has(wide, item => item.props.class === 'clock')).toBe(true)
  expect(has(wide, item => item.props.class === 'options')).toBe(false)
  expect(has(phone, item => item.tag === 'select')).toBe(false)
  expect(has(phone, item => item.props.class === 'clock')).toBe(false)
  expect(has(phone, item => item.props.class === 'options')).toBe(true)
  for (const root of [wide, phone]) {
    // The words stay in sight on both.
    expect(root.find(item => item.props['data-testid'] === 'flight-key')!.content).toMatch(/Checkpoint.*Finish.*Impact/)
    expect(has(root, item => item.props.class === 'face')).toBe(true)
  }
})
