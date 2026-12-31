import { readFileSync, statSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { h, nextTick, ref, ssrContextKey } from 'vue'
import { renderToString } from 'vue/server-renderer'
import Setup from '../components/Setup.vue'
import { useClock } from '../shell/testClock'
import { defaultConfig, type Config, type Lang, type RoutePlan } from '../types'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import { applyPreset, changedBy, isEdited, presets, terms } from './config'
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
      onPlace: setup.value.selectCourse, onGoal: setup.value.selectPreset, onLength: setup.value.selectLength,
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

it('holds the same plan in the cards and in the full plan, whichever the player presses', async () => {
  const page = await both({ ...defaultConfig(), population: 64, generations: 7 }, 4)
  const { seed } = page.config.value.route!
  for (const place of Object.keys(places)) {
    await page.press('cards', '-place', place)
    expect(page.chosen('plan', '-style')).toEqual([place])
  }
  for (const preset of presets) {
    await page.press('cards', '-goal', preset)
    expect(page.chosen('plan', '-preset')).toEqual([preset])
    expect(page.config.value.weights).toEqual(applyPreset(defaultConfig(), preset).weights)
  }
  await page.press('cards', '-place', 'random')
  await page.press('cards', '-length', 3)
  // A card sets what it says and nothing else.
  expect(page.config.value).toEqual({ ...applyPreset(defaultConfig(), 'precision'), population: 64, generations: 7, style: 'random', route: { version: 4, seed, screens: 3 } })
  for (const place of Object.keys(places)) {
    await page.press('plan', '-style', place)
    expect(page.chosen('cards', '-place')).toEqual([place])
  }
  // Vertical caves have their own length. The others still have theirs.
  expect(page.chosen('cards', '-length')).toEqual([2])
  await page.press('plan', '-style', 'random')
  await page.press('plan', '-preset', 'safety')
  expect(page.chosen('cards', '-goal')).toEqual(['safety'])
  expect(page.chosen('cards', '-length')).toEqual([3])
  page.close()
})

it('picks no card for a cave or rewards that only the full plan has, and says so', async () => {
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
  for (const [group, value] of [['-place', 'gentle'], ['-length', 2], ['-goal', 'speed']] as const) await page.press('cards', group, value)
  expect(page.config.value).toMatchObject({ population: 48, generations: 7, style: 'gentle', route: { seed: 4242, screens: 2 } })
  expect([page.typed('Pilots per generation'), page.typed('Seed')]).toEqual(['5', '77'])
  page.close()
})

it('takes back a new seed only until the length has changed', async () => {
  const page = await both({ ...defaultConfig(), route: { version: 4, seed: 4242, screens: 2 } }, 4)
  const reroll = async () => { page.by('data-testid', 'route-reroll')!.props.onClick(); await nextTick(); await nextTick() }
  await reroll()
  expect(page.by('data-testid', 'route-undo')).toBeTruthy()
  await page.press('cards', '-goal', 'speed')
  expect(page.by('data-testid', 'route-undo')).toBeTruthy()
  // Undo would bring the old length back too.
  await page.press('cards', '-length', 4)
  expect(page.by('data-testid', 'route-undo')).toBeUndefined()
  page.close()
})

it('gives a card that moves up under the finger no second tap', async () => {
  const clock = useClock(), config = handmade()
  config.weights.time = 1.7
  const page = await both(config, 6)
  const card = { animate: vi.fn() }
  const takes = (detail = 1) => {
    const click = { detail, preventDefault: vi.fn(), target: { closest: (selector: string) => selector === '.card' ? card : null } }
    card.animate.mockClear()
    page.root.find(item => /^choice( |$)/.test(String(item.props.class)))!.props.onClickCapture(click)
    const taken = !click.preventDefault.mock.calls.length
    // A card that takes no tap yet says so, as the buttons do.
    expect(card.animate).toHaveBeenCalledTimes(taken ? 0 : 1)
    return taken
  }
  for (const [group, value] of [['-goal', 'speed'], ['-place', 'gentle']] as const) {
    clock.pass(1000)
    expect(takes()).toBe(true)
    await page.press('cards', group, value)
    clock.pass(300)
    expect(takes()).toBe(false)
    // An arrow key moves to the card it means.
    expect(takes(0)).toBe(true)
    clock.pass(200)
    expect(takes()).toBe(true)
  }
  // Nothing moved here.
  await page.press('cards', '-place', 'random')
  expect(takes()).toBe(true)
  page.close()
  clock.restore()
})

const render = (lang: Lang, config: Config, limit?: number, name = 'Pip', unfinished = false) => renderToString(h(SimpleChoice, { lang, config, name, limit, unfinished }))
const words = (html: string) => html.replace(/<!--.*?-->/gs, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')

it.each([
  ['en', 'Cave from the full plan: Wide bend . A card replaces it.', 'You set your own rewards. A card replaces them.'],
  ['fr', 'Grotte choisie dans le plan complet : Virage large . Une carte la remplace.', 'Vous avez réglé vos propres récompenses. Une carte les remplace.'],
] as const)('says what the cards don’t show in %s', async (lang, elsewhere, own) => {
  const plain = words(await render(lang, defaultConfig()))
  expect(plain).not.toContain(elsewhere)
  expect(plain).not.toContain(own)
  const config = { ...defaultConfig(), style: 'breeze' as const }
  config.weights.time = 1.7
  const html = await render(lang, config)
  expect(words(html)).toContain(elsewhere)
  expect(words(html)).toContain(own)
  expect(html).not.toMatch(/<input[^>]*name="[^"]*-(place|goal)"[^>]* checked/)
})

it.each([
  ['en', 'Cave from the full plan: Custom . Change its length there too. A card replaces it.'],
  ['fr', 'Grotte choisie dans le plan complet : Sur mesure . Sa longueur s’y règle aussi. Une carte la remplace.'],
] as const)('names what a card would replace before that card, also for a screen reader, in %s', async (lang, custom) => {
  const config = handmade()
  config.weights.time = 1.7
  const html = await render(lang, config, 6)
  expect(words(html)).toContain(custom)
  expect(html.match(/<legend/g)).toHaveLength(2)
  for (const [group, line] of [['place', 'choice-elsewhere'], ['goal', 'choice-own']] as const) {
    const cards = [...html.matchAll(new RegExp(`<input[^>]*-${group}"[^>]*>`, 'g'))], text = html.match(new RegExp(`<p id="([^"]+)" class="own" data-testid="${line}"`))!
    expect(cards).toHaveLength(group === 'place' ? 5 : 4)
    expect(text.index!).toBeLessThan(cards[0].index!)
    for (const [card] of cards) expect(card.match(/aria-describedby="([^"]+)"/)![1].split(' ')).toContain(text[1])
  }
  // Every description is really there.
  for (const [, ids] of html.matchAll(/aria-describedby="([^"]+)"/g)) for (const id of ids.split(' ')) expect(html).toContain(` id="${id}"`)
  // With nothing made by hand there's nothing to say, and only the picked goal says what it sets.
  const plain = await render(lang, defaultConfig(), 6)
  expect(plain).not.toMatch(/choice-elsewhere|choice-own|class="own"/)
  expect(plain.match(/<input[^>]*-goal"[^>]*aria-describedby/g)).toHaveLength(1)
  // A new bot always flies the shortest cave.
  expect(words(await render(lang, { ...config, route: { ...config.route as RoutePlan, screens: 2 } }))).not.toMatch(/length|longueur/)
})

it('says that a goal also replaces a reward that the player hasn’t finished', async () => {
  const html = await render('en', defaultConfig(), 2, 'Pip', true)
  expect(html).toContain('data-testid="choice-own"')
  // Any goal is a way out, also the one from before.
  expect(html).not.toMatch(/<input[^>]*-goal"[^>]* checked/)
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
  const last = (html: string) => [...html.matchAll(/<small[^>]*>([^<]*)/g)].at(-1)![1]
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

it('says exactly which rewards each goal changes', () => {
  // The words of labels.ts, checked against the values that a card sets.
  const claims = {
    balanced: {}, speed: { time: 2, progress: 1.5 }, safety: { health: 2, damage: 2, loss: 1.5 }, precision: { checkpoint: 2 },
  }
  const said = {
    en: { time: 'time costs double', progress: 'progress earns more', health: 'health left earns double', damage: 'damage costs double', loss: 'destruction costs more', checkpoint: 'every gate passed in order earns double' },
    fr: { time: 'le temps coûte le double', progress: 'la progression rapporte plus', health: 'les PV restants rapportent le double', damage: 'les dégâts coûtent le double', loss: 'la destruction coûte plus', checkpoint: 'chaque porte passée dans l’ordre rapporte le double' },
  }
  for (const preset of presets) {
    const config = applyPreset(defaultConfig(), preset)
    const changed = Object.fromEntries(terms.filter(key => config.weights[key] !== 1).map(key => [key, config.weights[key]]))
    expect(changed).toEqual(claims[preset])
    for (const lang of ['en', 'fr'] as const) {
      const text = labels[lang].choice.sets[preset]
      expect(text).toContain(labels[lang].presets[preset].name)
      for (const [key, words] of Object.entries(said[lang])) expect(text.includes(words), preset + ' ' + key).toBe(key in changed)
    }
  }
})

it('knows whether a goal or the player changed a reward', () => {
  const config = applyPreset(defaultConfig(), 'speed')
  expect(terms.map(key => changedBy(config, key))).toEqual(terms.map(key => key === 'time' || key === 'progress' ? 'goal' : undefined))
  // Also when the player puts a goal's reward back to the usual value.
  Object.assign(config.weights, { time: 1, damage: 0 })
  expect(isEdited(config)).toBe(true)
  expect([changedBy(config, 'time'), changedBy(config, 'progress'), changedBy(config, 'damage')]).toEqual(['player', 'goal', 'player'])
})

it('names the source of each reward in the full plan in both languages', async () => {
  for (const [lang, goal, player] of [['en', 'set by “Be fast”', 'changed by you'], ['fr', 'réglé par «\u00a0Aller vite\u00a0»', 'modifié par vous']] as const) {
    const config = applyPreset(defaultConfig(), 'speed')
    config.weights.damage = 3
    const html = await renderToString(h(Setup, { modelValue: config, lang, disabled: false }))
    expect(html.match(/<small class="origin"[^>]*>([^<]*)/g)!.map(tag => tag.split('>')[1])).toEqual([goal, goal, player])
  }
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
