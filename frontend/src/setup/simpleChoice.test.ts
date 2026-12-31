import { statSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { h, nextTick, ref, ssrContextKey } from 'vue'
import { renderToString } from 'vue/server-renderer'
import Setup from '../components/Setup.vue'
import { defaultConfig, type Config, type Lang } from '../types'
import { useBrowserTemplate } from '../workshop/browserTemplate'
import { Item, renderer } from '../workshop/testPage'
import { applyPreset, changedBy, isEdited, presets, terms } from './config'
import { chooseLength, nextUnlock, styles, validCourse } from './course'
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
      onPlace: setup.value.selectStyle, onGoal: setup.value.selectPreset, onLength: setup.value.selectLength,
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
  return {
    config, chosen,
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
  await page.press('cards', '-length', 3)
  // A card sets what it says and nothing else.
  expect(page.config.value).toEqual({ ...applyPreset(defaultConfig(), 'precision'), population: 64, generations: 7, style: 'random', route: { version: 4, seed, screens: 3 } })
  for (const place of Object.keys(places)) {
    await page.press('plan', '-style', place)
    expect(page.chosen('cards', '-place')).toEqual([place])
  }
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

const render = (lang: Lang, config: Config, limit?: number, name = 'Pip') => renderToString(h(SimpleChoice, { lang, config, name, limit }))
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
  ['en', 'Practice gets Pip ready for caves she’s never seen.', 'Practice gets your bot ready', ', locked'],
  ['fr', 'L’entraînement prépare Pip à des grottes qu’elle n’a jamais vues.', 'L’entraînement prépare votre bot', ', verrouillé'],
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
  for (const style of styles) for (const screens of [2, 4, 6]) {
    const start = { ...defaultConfig(), style, ...style === 'custom' ? { sections: undefined } : {} }
    const next = chooseLength(start, screens)
    expect(next.route!.screens).toBe(screens)
    expect(next.route!.seed).toBe(start.route!.seed)
    if (style !== 'custom') expect(validCourse(next)).toBe(true)
  }
  // A single-room save from before scrolling caves has no length.
  const { route: _, ...old } = defaultConfig()
  expect(chooseLength(old, 4)).toBe(old)
})

it('ships small pictures, one for each card', () => {
  for (const place of Object.keys(places)) expect(statSync(new URL(`places/${place}.webp`, import.meta.url)).size, place).toBeLessThan(20_000)
})
