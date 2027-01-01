import { readFileSync, statSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { h, nextTick, ref, ssrContextKey } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { deal, setReward } from '../cards/plan'
import { words as cardWords } from '../cards/words'
import Setup from '../components/Setup.vue'
import { useClock } from '../shell/testClock'
import { defaultConfig, type Config, type Lang, type RoutePlan } from '../types'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import { chooseCourse, chooseLength, courses, nextUnlock, validCourse } from './course'
import CoursePlanner from './CoursePlanner.vue'
import { labels } from './labels'
import PlanControls from './PlanControls.vue'
import { places } from './places'
import SimpleChoice from './SimpleChoice.vue'

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

/** What a server renders has no event handlers, so these two mounts use the browser's templates. */
async function both(start: Config, limit?: number) {
  for (const [component, file] of [
    [Setup, '../components/Setup.vue'], [CoursePlanner, './CoursePlanner.vue'], [PlanControls, './PlanControls.vue'], [SimpleChoice, './SimpleChoice.vue'],
  ] as const) useBrowserTemplate(component, new URL(file, import.meta.url))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  for (const name of ['Document', 'ShadowRoot']) vi.stubGlobal(name, class {})
  const config = ref(start), setup = ref<InstanceType<typeof Setup>>(), root = new Item()
  const app = renderer.createApp({ render: () => [
    h('div', { id: 'plan' }, h(Setup, { ref: setup, lang: 'en', disabled: false, modelValue: config.value, maxScreens: limit ?? 2, 'onUpdate:modelValue': (next: Config) => { config.value = next } })),
    // As Training connects them.
    h('div', { id: 'cards' }, setup.value && h(SimpleChoice, {
      config: setup.value.course, lang: 'en', name: 'Pip', limit,
      onPlace: setup.value.selectCourse, onLength: setup.value.selectLength,
    })),
  ] })
  app.provide(ssrContextKey, {})
  app.mount(root)
  await nextTick()
  const radios = (where: string) => {
    const found: Item[] = []
    const box = root.find(item => item.props.id === where)!
    box.find(item => { if (item.tag === 'input' && item.props.type === 'radio') found.push(item); return false })
    return found
  }
  const chosen = (where: string, group: string) => radios(where).filter(item => item.props.name.endsWith(group) && item.props.checked).map(item => item.props.value)
  const by = (name: string, value: string) => root.find(item => item.props[name] === value)
  // The seed has no name of its own on the field.
  const field = (name: string) => name === 'Seed' ? by('name', 'plan-seed')! : root.find(item => item.tag === 'input' && item.props['aria-label'] === name)!
  return {
    config, chosen, root, by, setup: () => setup.value!,
    type(name: string, value: string) {
      const input = field(name), event = { type: 'input', currentTarget: Object.assign(input, { value }), target: Object.assign(input, { value, composing: false }) }
      ;(input.props.onInput ?? input.props['onUpdate:modelValue'])(input.props.onInput ? event : value)
    },
    typed: (name: string) => field(name).props.value ?? (field(name) as Item & { value?: string }).value,
    async press(where: string, group: string, value: string | number) {
      const radio = radios(where).find(item => item.props.name.endsWith(group) && item.props.value === value)
      expect(radio, group + ' ' + value).toBeTruthy()
      radio!.props.onChange({ target: radio })
      await nextTick()
      await nextTick()
    },
    close: () => app.unmount(),
  }
}

it('holds the same plan in the pictures and in the full plan, whichever the player presses', async () => {
  const page = await both({ ...defaultConfig(), population: 64, generations: 7 }, 4)
  const { seed } = page.config.value.route!
  for (const place of Object.keys(places)) {
    await page.press('cards', '-place', place)
    expect(page.chosen('plan', '-style')).toEqual([place])
  }
  await page.press('cards', '-place', 'random')
  await page.press('cards', '-length', 3)
  // A picture sets what it says and nothing else.
  expect(page.config.value).toEqual({ ...defaultConfig(), population: 64, generations: 7, style: 'random', route: { version: 4, seed, screens: 3 } })
  for (const place of Object.keys(places)) {
    await page.press('plan', '-style', place)
    expect(page.chosen('cards', '-place')).toEqual([place])
  }
  // Vertical caves have their own length. The others still have theirs.
  expect(page.chosen('cards', '-length')).toEqual([2])
  await page.press('plan', '-style', 'random')
  expect(page.chosen('cards', '-length')).toEqual([3])
  page.close()
})

it('picks no picture for a cave that only the full plan has', async () => {
  const page = await both(defaultConfig(), 2)
  await page.press('plan', '-style', 'custom')
  expect(page.chosen('cards', '-place')).toEqual([])
  const parts = page.config.value.sections
  expect(parts).toHaveLength(2)
  // Looking at a card and coming back keeps the player's own cave.
  await page.press('cards', '-place', 'gentle')
  expect(page.config.value.sections).toBeUndefined()
  await page.press('plan', '-style', 'custom')
  expect(page.config.value.sections).toEqual(parts)
  page.close()
})

/** Four screens that the player put together in the full plan. */
function handmade(): Config {
  const config = defaultConfig()
  return { ...config, style: 'custom', route: { version: 4, seed: config.route!.seed, screens: 4, picks: [0, 0, 0, 0] }, sections: [
    { shape: 'rise', difficulty: 'hard', hazard: 'magma' }, { shape: 'dip', difficulty: 'easy', hazard: 'none' },
    { shape: 'drop', difficulty: 'medium', hazard: 'ice' }, { shape: 'arch', difficulty: 'hard', hazard: 'thorns' },
  ] }
}

it('never cuts a cave that the player made: it asks for no length, and brings it back whole', async () => {
  const page = await both(handmade(), 6), own = page.config.value
  expect(page.chosen('cards', '-length')).toEqual([])
  await expect(page.press('cards', '-length', 2)).rejects.toThrow('-length 2')
  expect(chooseLength(own, 2)).toBe(own)
  // A card replaces it. Then the length is a question again, and a shorter cave leaves the player's own one alone.
  await page.press('cards', '-place', 'gentle')
  expect(page.chosen('cards', '-length')).toEqual([4])
  await page.press('cards', '-length', 2)
  await page.press('plan', '-style', 'custom')
  expect(page.config.value).toEqual(own)
  // A longer one keeps its length and all of the player's sections.
  await page.press('cards', '-place', 'random')
  await page.press('cards', '-length', 6)
  await page.press('plan', '-style', 'custom')
  expect(page.config.value.sections).toHaveLength(6)
  expect(page.config.value.sections!.slice(0, 4)).toEqual(own.sections)
  page.close()
})

it('counts rooms and screens apart, and starts vertical caves at two rooms', async () => {
  const page = await both({ ...defaultConfig(), style: 'gentle', route: { version: 4, seed: 4242, screens: 5 } }, 6)
  await page.press('cards', '-place', 'vertical')
  expect(page.config.value).toMatchObject({ style: 'random', route: { version: 5, seed: 4242, rooms: 2 } })
  expect(page.config.value.route).not.toHaveProperty('screens')
  expect(page.chosen('cards', '-length')).toEqual([2])
  await page.press('cards', '-length', 3)
  expect(page.config.value.route).toEqual({ version: 5, seed: 4242, rooms: 3 })
  expect(page.chosen('cards', '-place')).toEqual(['vertical'])
  // Each comes back at its own length, whichever of the two the player presses.
  await page.press('plan', '-style', 'chamber')
  expect(page.config.value).toMatchObject({ style: 'chamber', route: { version: 4, seed: 4242, screens: 5 } })
  await page.press('plan', '-style', 'vertical')
  expect(page.config.value.route).toEqual({ version: 5, seed: 4242, rooms: 3 })
  await page.press('plan', '-style', 'custom')
  expect(page.config.value.sections).toHaveLength(5)
  const own = page.config.value
  await page.press('cards', '-place', 'vertical')
  await page.press('plan', '-style', 'custom')
  expect(page.config.value).toEqual(own)
  page.close()
})

it('adds, removes and draws rooms again from the full plan', async () => {
  const page = await both(chooseCourse({ ...defaultConfig(), route: { version: 4, seed: 4242, screens: 2 } }, 'vertical'), 4)
  const click = async (id: string) => { page.by('data-testid', id)!.props.onClick(); await nextTick(); await nextTick() }
  await click('route-add')
  expect(page.config.value.route).toEqual({ version: 5, seed: 4242, rooms: 3 })
  await click('route-reroll')
  expect(page.config.value.route).toMatchObject({ version: 5, rooms: 3 })
  expect(page.config.value.route!.seed).not.toBe(4242)
  await click('route-undo')
  await click('route-remove')
  expect(page.config.value.route).toEqual({ version: 5, seed: 4242, rooms: 2 })
  page.close()
})

it('makes no cave longer than this bot may fly', async () => {
  const page = await both({ ...defaultConfig(), route: { version: 4, seed: 4242, screens: 2 } }, 3), before = page.config.value
  page.setup().selectLength(4)
  await nextTick()
  expect(page.config.value).toBe(before)
  page.setup().selectLength(3)
  await nextTick()
  expect(page.config.value.route).toEqual({ version: 4, seed: 4242, screens: 3 })
  page.close()
})

it('keeps every number that the player typed, also one that isn’t finished', async () => {
  const start = { ...defaultConfig(), population: 48, generations: 7, route: { version: 4 as const, seed: 4242, screens: 3 } }
  const page = await both(start, 4)
  page.type('Pilots per generation', '5')
  page.type('Seed', '77')
  await nextTick()
  for (const [group, value] of [['-place', 'gentle'], ['-length', 2]] as const) await page.press('cards', group, value)
  page.setup().dealCards(['quick', null, null])
  await nextTick()
  expect(page.config.value).toMatchObject({ population: 48, generations: 7, style: 'gentle', route: { seed: 4242, screens: 2 } })
  expect([page.typed('Pilots per generation'), page.typed('Seed')]).toEqual(['5', '77'])
  page.close()
})

it('takes back a new seed only until the length has changed', async () => {
  const page = await both({ ...defaultConfig(), route: { version: 4, seed: 4242, screens: 2 } }, 4)
  const reroll = async () => { page.by('data-testid', 'route-reroll')!.props.onClick(); await nextTick(); await nextTick() }
  await reroll()
  expect(page.by('data-testid', 'route-undo')).toBeTruthy()
  page.setup().dealCards(['quick', null, null])
  await nextTick()
  expect(page.by('data-testid', 'route-undo')).toBeTruthy()
  // Undo would bring the old length back too.
  await page.press('cards', '-length', 4)
  expect(page.by('data-testid', 'route-undo')).toBeUndefined()
  page.close()
})

it('gives a picture or the cards no second tap when they move up under the finger', async () => {
  const clock = useClock(), page = await both(handmade(), 6)
  const card = { animate: vi.fn() }
  const takes = (detail = 1) => {
    const click = { detail, preventDefault: vi.fn(), target: { closest: (selector: string) => selector.split(', ').includes('.card') ? card : null } }
    card.animate.mockClear()
    page.root.find(item => /^choice( |$)/.test(String(item.props.class)))!.props.onClickCapture(click)
    const taken = !click.preventDefault.mock.calls.length
    // A card that takes no tap yet says so, as the buttons do.
    expect(card.animate).toHaveBeenCalledTimes(taken ? 0 : 1)
    return taken
  }
  clock.pass(1000)
  expect(takes()).toBe(true)
  await page.press('cards', '-place', 'gentle')
  clock.pass(300)
  expect(takes()).toBe(false)
  // An arrow key moves to the picture it means.
  expect(takes(0)).toBe(true)
  clock.pass(200)
  expect(takes()).toBe(true)
  // Nothing moved here.
  await page.press('cards', '-place', 'random')
  expect(takes()).toBe(true)
  page.close()
  clock.restore()
})

const render = (lang: Lang, config: Config, limit?: number, name = 'Pip') => renderToString(h(SimpleChoice, { lang, config, name, limit }))
const words = (html: string) => html.replace(/<!--.*?-->/gs, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')

it.each([
  ['en', 'Cave from the full plan: Wide bend . A picture replaces it.'],
  ['fr', 'Grotte choisie dans le plan complet : Virage large . Une image la remplace.'],
] as const)('says what the pictures don’t show in %s', async (lang, elsewhere) => {
  expect(words(await render(lang, defaultConfig()))).not.toContain(elsewhere)
  const html = await render(lang, { ...defaultConfig(), style: 'breeze' })
  expect(words(html)).toContain(elsewhere)
  expect(html).not.toMatch(/<input[^>]*name="[^"]*-place"[^>]* checked/)
})

it.each([
  ['en', 'Pip’s cards', 'No card: she trains with the usual rewards.', 'Choose cards. Usual rewards', 'Choose cards. Aim for the middle, Calm moves'],
  ['fr', 'Les cartes de Pip', 'Sans carte : elle s’entraîne avec les récompenses habituelles.', 'Choisir des cartes. Récompenses habituelles', 'Choisir des cartes. Bien viser, Gestes calmes'],
] as const)('shows her five slots as the way to her cards in %s', async (lang, title, none, empty, two) => {
  const trio = (html: string) => html.match(/<button id="open-cards"[^>]*aria-label="([^"]*)"/)![1].replace(/\s/g, ' ')
  const plain = await render(lang, defaultConfig())
  expect(words(plain)).toContain(title)
  expect(words(plain)).toContain(none)
  expect(trio(plain)).toBe(empty)
  expect(plain.match(/class="mini none"/g)).toHaveLength(5)
  const config = deal(defaultConfig(), ['aim', 'calm']), html = await render(lang, config)
  expect(trio(html)).toBe(two)
  expect(html.match(/class="mini none"/g)).toHaveLength(3)
  expect(words(html)).not.toContain(words(cardWords[lang].byHand(1)))
  expect(words(await render(lang, setReward(config, 'damage', 3)))).toContain(words(cardWords[lang].byHand(1)))
})

it.each([
  ['en', 'Cave from the full plan: Custom . Change its length there too. A picture replaces it.'],
  ['fr', 'Grotte choisie dans le plan complet : Sur mesure . Sa longueur s’y règle aussi. Une image la remplace.'],
] as const)('names what a picture would replace before that picture, also for a screen reader, in %s', async (lang, custom) => {
  const config = handmade(), html = await render(lang, config, 6)
  expect(words(html)).toContain(custom)
  expect(html.match(/<legend/g)).toHaveLength(2)
  const pictures = [...html.matchAll(/<input[^>]*-place"[^>]*>/g)], text = html.match(/<p id="([^"]+)" class="own" data-testid="choice-elsewhere"/)!
  expect(pictures).toHaveLength(5)
  expect(text.index!).toBeLessThan(pictures[0].index!)
  for (const [picture] of pictures) expect(picture.match(/aria-describedby="([^"]+)"/)![1].split(' ')).toContain(text[1])
  // Every description is really there.
  for (const [, ids] of html.matchAll(/aria-describedby="([^"]+)"/g)) for (const id of ids.split(' ')) expect(html).toContain(` id="${id}"`)
  // With nothing made by hand there's nothing to say.
  expect(await render(lang, defaultConfig(), 6)).not.toMatch(/choice-elsewhere|class="own"/)
  // A new bot always flies the shortest cave.
  expect(words(await render(lang, { ...config, route: { ...config.route as RoutePlan, screens: 2 } }))).not.toMatch(/length|longueur/)
})

it('keeps the line about work made by hand in sight while its cards scroll by', () => {
  expect(readFileSync(new URL('./SimpleChoice.vue', import.meta.url), 'utf8')).toMatch(/\.own \{ position: sticky;/)
})

it.each([
  ['en', ['Easy warm-up', 'Start here'], ['Easy warm-up', 'Gates high and low']], ['fr', ['Échauffement facile', 'Débuter ici'], ['Échauffement facile', 'Portes décalées']],
] as const)('tells only a new player where to start, and names the first flight as the full plan does, in %s', async (lang, first, again) => {
  const about = (html: string) => [...html.matchAll(/<small[^>]*>([^<]*)/g)].slice(0, 2).map(match => match[1])
  expect(about(await render(lang, defaultConfig()))).toEqual(first)
  // Nothing is locked, but nobody should start with the hardest one.
  const last = (html: string) => html.match(/<small id="[^"]*-vertical"[^>]*>([^<]*)/)![1]
  expect([last(await render(lang, defaultConfig())), last(await render(lang, defaultConfig(), 2))]).toEqual(lang === 'en' ? ['Hard, for later', 'Shafts and U-turns'] : ['Difficile, pour plus tard', 'Puits et demi-tours'])
  expect(about(await render(lang, defaultConfig(), 2))).toEqual(again)
  expect(await renderToString(h(Setup, { modelValue: defaultConfig(), lang, disabled: false }))).toContain(first[0])
})

it.each([
  ['en', 'Practice gets Pip ready for brand-new caves.', 'Practice gets your bot ready for brand-new caves.', ', locked'],
  ['fr', 'L’entraînement prépare Pip à des grottes inédites.', 'L’entraînement prépare votre bot à des grottes inédites.', ', verrouillés'],
] as const)('asks a new player two questions and a returning one three in %s', async (lang, why, nameless, locked) => {
  const first = await render(lang, defaultConfig())
  expect(first.match(/<legend/g)).toHaveLength(2)
  expect(words(first)).toContain(why)
  expect(words(await render(lang, defaultConfig(), undefined, ''))).toContain(nameless)
  const again = await render(lang, defaultConfig(), 3)
  expect(again.match(/<legend/g)).toHaveLength(3)
  expect(words(again)).not.toContain(why)
  const lengths = again.match(/<input[^>]*-length"[^>]*>/g)!
  expect(lengths.map(tag => [tag.match(/value="(\d)"/)![1], tag.includes(' disabled'), tag.includes(locked)])).toEqual(
    [['2', false, false], ['3', false, false], ['4', true, true], ['5', true, true], ['6', true, true]])
  expect(words(again)).toContain(nextUnlock(3) + (lang === 'fr' ? ' générations.' : ' generations.'))
  // With everything open there is nothing left to unlock.
  expect(words(await render(lang, defaultConfig(), 6))).not.toMatch(/opens at|s’ouvre à/)
  // Vertical caves count rooms, and say what a third one adds.
  const vertical = words(await render(lang, chooseCourse(defaultConfig(), 'vertical'), 3)), classic = words(again)
  for (const text of lang === 'en' ? ['How many rooms?', 'Add one room at a time. From 3 on, the path also turns back. The next length'] : ['Combien de salles\u00a0?', 'Ajoutez une salle à la fois. Dès 3, le chemin revient en arrière. La longueur suivante']) {
    expect(vertical.replaceAll('\u00a0', ' ')).toContain(text.replaceAll('\u00a0', ' '))
    expect(classic).not.toContain(text.split('.')[0])
  }
  expect(await render(lang, chooseCourse(defaultConfig(), 'vertical'), 3)).toContain(lang === 'en' ? 'aria-label="4 rooms, locked"' : 'aria-label="4 salles, verrouillées"')
})

it('switches between independent drafts without reverting the course or restoring a hidden weight', async () => {
  const page = await both(deal(defaultConfig(), ['quick', 'calm']))
  await page.press('plan', '-mode', 'manual')
  expect(page.config.value.weights.time).toBe(1)
  expect(page.config.value.extras).toBeUndefined()
  page.type('Elapsed time', '-2')
  await nextTick()
  await page.press('plan', '-style', 'gentle')
  await page.press('plan', '-mode', 'cards')
  expect(page.config.value).toMatchObject({ style: 'gentle', cards: ['quick', 'calm', null, null, null], weights: { time: 10 }, extras: { jumpy: 1 } })
  await page.press('plan', '-mode', 'manual')
  expect(page.config.value).toMatchObject({ style: 'gentle', cards: [], weights: { time: -2 } })
  expect(page.config.value.extras).toBeUndefined()
  page.type('Elapsed time', 'oops')
  await nextTick()
  expect(page.setup().invalidRewards).toBe(true)
  await page.press('plan', '-mode', 'cards')
  expect(page.setup().invalidRewards).toBe(false)
  page.close()
})

it('keeps the group open where the player takes a change back', async () => {
  const page = await both(setReward(defaultConfig(), 'time', 2))
  const open = () => ['gates', 'speed', 'jets'].map(group => !!page.by('data-group', group)!.props.open)
  expect(open()).toEqual([true, true, false])
  page.by('data-testid', 'reward-undo-time')!.props.onClick()
  await nextTick()
  expect(page.config.value.weights.time).toBe(1)
  expect(open()).toEqual([true, true, false])
  page.config.value = setReward(page.config.value, 'jumpy', 1)
  await nextTick()
  await nextTick()
  expect(open()).toEqual([true, true, true])
  page.close()
})

it('makes every length a valid plan and keeps the rest of it', () => {
  for (const course of courses) for (const length of [2, 4, 6]) {
    // Its length is part of a custom cave.
    if (course === 'custom') continue
    const start = chooseCourse(defaultConfig(), course)
    const { seed } = start.route!
    const next = chooseLength(start, length)
    expect(next).toEqual({ ...start, route: course === 'vertical' ? { version: 5, seed, rooms: length } : { version: 4, seed, screens: length } })
    expect(validCourse(next)).toBe(true)
  }
  // A single-room save from before scrolling caves has no length.
  const { route: _, ...old } = defaultConfig()
  expect(chooseLength(old, 4)).toBe(old)
})

it('ships small pictures, one for each card', () => {
  for (const place of Object.keys(places)) expect(statSync(new URL(`places/${place}.webp`, import.meta.url)).size, place).toBeLessThan(20_000)
})

it('keeps a legacy manual draft through trying and removing a card on a new course', async () => {
  const old = { ...defaultConfig(), cards: ['up+', null, null], extras: { up: 1 } }
  const page = await both(old)
  expect(page.setup().canRestoreTuning).toBe(false)
  page.setup().dealCards(['safe'])
  await nextTick()
  await page.press('cards', '-place', 'gentle')
  page.setup().dealCards([])
  await nextTick()
  expect(page.setup().canRestoreTuning).toBe(true)
  await page.press('plan', '-mode', 'manual')
  expect(page.config.value).toMatchObject({ style: 'gentle', cards: [], extras: { up: 1 }, weights: old.weights })
  expect(page.setup().canRestoreTuning).toBe(false)
  page.close()
})
