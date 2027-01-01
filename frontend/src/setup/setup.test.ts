import { h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { expect, it } from 'vitest'
import Setup from '../components/Setup.vue'
import PlanControls from './PlanControls.vue'
import { deal, giveBack, setReward } from '../cards/plan'
import { defaultConfig, type Config, type Lang, type RoutePlan } from '../types'
import { multiplier, rewards } from './config'
import { arrange, chooseCourse, courses, initialSections, sectionChoices, shapes } from './course'
import { labels } from './labels'

const render = (lang: Lang, modelValue: Config, maxScreens?: number, disabled = false) =>
  renderToString(h(Setup, { modelValue, lang, disabled, maxScreens }))

const courseRadios = (html: string) => html.match(/<input\b[^>]*name="[^"]*-style"[^>]*>/g) ?? []
const offers = (html: string) => html.match(/<button[^>]*data-testid="route-choice"[^>]*>/g) ?? []
const current = (html: string) => html.match(/data-testid="route-current"[^>]*>(.*?)<\/output>/s)?.[1]
  .replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()

for (const lang of ['en', 'fr'] as const) {
  it(`starts in the open chamber and keeps the warm-up and other choices in ${lang}`, async () => {
    const initial = defaultConfig()
    const html = await render(lang, initial)
    const radios = courseRadios(html)
    const names = lang === 'en'
      ? ['Open chamber', 'First flight', 'Wide bend', 'Gentle turns', 'Fully random', 'Vertical caves', 'Custom']
      : ['Salle ouverte', 'Premier vol', 'Virage large', 'Virages doux', 'Tout aléatoire', 'Grottes verticales', 'Sur mesure']
    expect(radios.map(tag => tag.match(/aria-label="([^"]+)"/)?.[1])).toEqual(names)
    expect(radios.filter(tag => tag.includes(' checked'))).toEqual([radios[0]])
    expect(radios[0]).toContain('value="chamber"')
    expect(html).toContain(labels[lang].intro.chamber)
    expect(html).toContain(labels[lang].intro.starter)
    expect(html).toContain('2 ' + labels[lang].plan.screens)
    expect(html).toContain('2/6 ' + labels[lang].plan.unlocked)
    expect(html).toContain(labels[lang].plan.nextUnlock + ' 5 ' + labels[lang].plan.total)
    expect(html).toMatch(/<button[^>]*data-testid="route-add"[^>]* disabled/)
    expect(html).toMatch(/<button[^>]*data-testid="route-remove"[^>]* disabled/)
    for (const name of [labels[lang].population, labels[lang].generations]) {
      const field = html.match(/<input\b[^>]*>/g)?.find(tag => tag.includes('aria-label="' + name + '"'))
      expect(field).toContain('role="spinbutton"')
      expect(field).toContain('inputmode="numeric"')
    }
  })

  it(`explains pending seeds and offers a keyboard-accessible way back in ${lang}`, async () => {
    const copy = labels[lang].plan
    const route = { ...defaultConfig().route!, seed: 138 }
    const renderSeed = (seedText: string) => renderToString(h(PlanControls, {
      lang, route, seedText, limit: 2, canUndo: true,
    }))
    for (const raw of ['0', '4294967296', '42']) {
      const html = await renderSeed(raw)
      const valid = raw === '42'
      expect(html).toContain(valid ? copy.pending : copy.invalid)
      expect(html).toContain(copy.applied + ' 138')
      expect(html).toContain('aria-invalid="' + !valid + '"')
      expect(html.includes('data-testid="route-reroll"')).toBe(false)
      expect(html.includes('data-testid="route-undo"')).toBe(false)
      expect(html).toMatch(/<button[^>]*data-testid="route-revert"[^>]*>/)
      expect(html).toContain(copy.revert)
      expect(/<button[^>]*data-testid="route-apply"[^>]* disabled/.test(html)).toBe(!valid)
    }
    const applied = await renderSeed('138')
    expect(applied).toContain('data-testid="route-reroll"')
    expect(applied).toContain('data-testid="route-undo"')
    expect(applied).not.toContain('data-testid="route-revert"')
  })

  it(`explains the correct gate openings for each course in ${lang}`, async () => {
    const { gates, styles } = labels[lang]
    for (const style of courses) {
      const config = chooseCourse(defaultConfig(), style, initialSections())
      const html = await render(lang, config)
      const checked = courseRadios(html).filter(tag => tag.includes(' checked'))
      expect(checked).toHaveLength(1)
      expect(checked[0]).toContain(`value="${style}"`)
      expect(html).toContain(styles[style].hint)
      expect(html.includes(gates.fullHeight)).toBe(style === 'starter')
      expect(html.includes(gates.arrows)).toBe(style === 'vertical')
      expect(html.includes(gates.bands)).toBe(style !== 'starter' && style !== 'vertical')
      expect(html).toContain('2 ' + (style === 'vertical' ? labels[lang].plan.rooms : labels[lang].plan).screens)
      expect(html.includes('class="planner"')).toBe(style === 'custom')
      expect(html).toContain('data-testid="route-seed"')
      expect(html).toContain(lang === 'en'
        ? 'the five Custom suggestions. Each recorded cave has its own seed.'
        : 'les cinq suggestions du mode Sur mesure. Chaque grotte enregistrée a sa propre graine.')
      expect(html).toContain('data-testid="route-length"')
      expect(html).toContain('data-testid="route-reroll"')
    }
    expect(styles.starter.hint).toContain(styles.chamber.name)
    expect(styles.starter.hint).toContain(lang === 'en'
      ? 'Some untrained pilots finish here.'
      : 'Certains pilotes terminent ce parcours sans entraînement.')
  })

  it(`keeps both elapsed-time controls and their effect in sync in ${lang}`, async () => {
    const copy = labels[lang]
    const signed = setReward(defaultConfig(), 'time', -.5)
    for (const config of [signed, giveBack(signed, ['time'])]) {
      const html = await render(lang, config)
      const row = html.split('<div class="term"').find(part => part.includes('>' + copy.terms.time + '</label>'))!
      const inputs = row.match(/<input\b[^>]*>/g) ?? []
      expect(inputs).toHaveLength(2)
      expect(inputs[0]).toContain(`aria-label="${copy.terms.time}"`)
      expect(inputs[0]).toContain('type="range"')
      expect(inputs[1]).toContain('type="text"')
      expect(inputs[1]).toContain('inputmode="decimal"')
      expect(inputs[1]).toContain('role="spinbutton"')
      expect(inputs[1]).toContain('aria-valuemin="-3"')
      expect(inputs[1]).toContain('aria-valuemax="10"')
      expect(inputs[1]).toContain(`aria-valuenow="${config.weights.time}"`)
      expect(row).toContain(`aria-label="${copy.decrease} ${copy.terms.time}"`)
      expect(row).toContain(`aria-label="${copy.increase} ${copy.terms.time}"`)
      expect(row).toContain('data-testid="reward-sign-time"')
      expect(row).toContain(`aria-label="${copy.sign} ${copy.terms.time}"`)
      expect(inputs[0]).toContain(`value="${config.weights.time}"`)
      const text = lang === 'fr' && config === signed ? '-0,5' : String(config.weights.time)
      expect(inputs[1]).toContain(`value="${text}"`)
      expect(row).toContain(config === signed ? copy.reward : copy.penalty)
      expect(html.includes(copy.delay)).toBe(config === signed)
    }
  })

  it(`explains conflicting progress and checkpoint rewards with finishing off in ${lang}`, async () => {
    const config = defaultConfig()
    config.weights.finish = 0
    config.weights.checkpoint = -1
    const html = await render(lang, config)
    expect(html).toContain(lang === 'en'
      ? 'Check the signs for progress, checkpoints and the finish.'
      : 'Vérifiez les signes pour la progression, les points de contrôle et l’arrivée.')
    expect(config.weights).toMatchObject({ finish: 0, progress: 1, checkpoint: -1 })
  })

  // Each first pass earns an equal share, even if the flight fails later.
  it(`explains how checkpoints share their reward in ${lang}`, async () => {
    const [name, share, points, by] = lang === 'en'
      ? ['First pass of each checkpoint', 'the checkpoints in each cave share 200 points equally', '+400 shared between all gates', 'set by you']
      : ['Premier passage à chaque point de contrôle', 'les points de contrôle de chaque grotte se partagent 200 points à parts égales', '+400 à partager entre toutes les portes', 'réglé par vous']
    const html = await render(lang, setReward(defaultConfig(), 'checkpoint', 2))
    expect(html.match(/<label for="[^"]*checkpoint"[^>]*>([^<]+)/)?.[1]).toBe(name)
    expect(html).toContain(`aria-label="${name}"`)
    expect(html).toContain(share)
    expect(html).toContain(points)
    expect(html).toContain(by)
  })

  it(`offers every reward once, with its own limits, and opens the parts that count in ${lang}`, async () => {
    const parts = (html: string) => [...html.matchAll(/<details class="part" data-group="(\w+)"( open)?/g)].filter(part => part[2]).map(part => part[1])
    const html = await render(lang, { ...defaultConfig(), cards: [] })
    expect(parts(html)).toEqual(['gates'])
    for (const key of rewards) {
      const name = labels[lang].terms[key], ranges = html.match(new RegExp(`<input type="range"[^>]*aria-label="${name}"[^>]*>`, 'g'))
      expect(ranges, key).toHaveLength(1)
      expect(ranges![0]).toContain(`min="-3" max="${multiplier(key).max}" step="0.1"`)
    }
    expect(parts(await render(lang, setReward(defaultConfig(), 'jumpy', 1)))).toEqual(['gates', 'jets'])
    expect(await render(lang, deal(defaultConfig(), ['calm']))).not.toContain('type="range"')
  })

  it(`renders five labelled offers at the first screen and honours the saved pick in ${lang}`, async () => {
    const { plan } = labels[lang]
    const config = chooseCourse(defaultConfig(), 'custom', undefined, [2, 4])
    const html = await render(lang, config, 3)
    const cards = offers(html)
    expect(cards).toHaveLength(5)
    expect(cards.filter(tag => tag.includes('aria-pressed="true"'))).toEqual([cards[2]])
    expect(current(html)).toContain(plan.selected + ' ' + plan.option + ' 3')
    sectionChoices(config.route!.seed, 0).forEach(({ shape, difficulty, hazard }, i) => {
      expect(cards[i]).toContain([plan.option + ' ' + (i + 1), plan.shapes[shape], plan.levels[difficulty],
        plan.hazard + ' · ' + plan.hazards[hazard!]].join(', '))
    })
    expect(html.match(/data-testid="route-section"/g)).toHaveLength(2)
    expect(html).toContain(plan.nextUnlock + ' 10 ' + plan.total)
    expect(html).not.toMatch(/<button[^>]*data-testid="route-add"[^>]* disabled/)
    expect(html).toMatch(/<button[^>]*data-testid="route-previous"[^>]* disabled/)
    expect(html).not.toMatch(/<button[^>]*data-testid="route-next"[^>]* disabled/)
    expect(html).toContain(plan.seedHint)
    expect(html).toContain(plan.replace)
  })

  it(`keeps an edited shape outside the five offers visible with its original pick in ${lang}`, async () => {
    const { plan } = labels[lang]
    const config = chooseCourse(defaultConfig(), 'custom', undefined, [1, 4])
    const cards = sectionChoices(config.route!.seed, 0)
    const missing = shapes.find(shape => shape !== 'random' && !cards.some(card => card.shape === shape))!
    config.sections![0] = { shape: missing, difficulty: 'hard', hazard: 'magma' }
    const html = await render(lang, config)
    expect(current(html)).toBe([plan.edited, plan.original, 2, plan.shapes[missing], plan.levels.hard, plan.hazards.magma].join(' '))
    expect(offers(html)).toHaveLength(5)
    expect(offers(html).every(tag => tag.includes('aria-pressed="false"'))).toBe(true)
    expect(html).toContain('>' + plan.reorder + '<')
    expect(html).toContain(`aria-label="${plan.left}"`)
    expect(html).toContain(`aria-label="${plan.right}"`)
    const sketch = html.split('data-testid="route-current"')[0]
    expect(sketch).toContain(lang === 'en' ? '>Hard<' : '>Difficile<')
  })

  it(`follows the stored pick across a move, even if the form matches a different offer in ${lang}`, async () => {
    const { plan } = labels[lang]
    const config = chooseCourse(defaultConfig(), 'custom', undefined, [0, 4])
    const target = sectionChoices(config.route!.seed, 0)[1]
    config.sections![1] = target
    const result = arrange(config.sections!, 1, 'left', config.route as RoutePlan)!
    const moved = chooseCourse(config, 'custom', result.sections, result.picks)
    const html = await render(lang, moved)
    expect(current(html)).toContain(plan.edited + ' ' + plan.original + ' 5 ' + plan.shapes[target.shape])
    expect(offers(html).some(tag => tag.includes('aria-pressed="true"'))).toBe(false)
  })

  it(`limits the preview without rewriting a longer saved plan or an active session in ${lang}`, async () => {
    const config = chooseCourse({ ...defaultConfig(), route: { version: 4, seed: 98, screens: 6 } }, 'custom')
    const saved = structuredClone(config)
    const limited = await render(lang, config)
    expect(limited.match(/data-testid="route-section"/g)).toHaveLength(2)
    const unlocked = await render(lang, config, 6)
    expect(unlocked.match(/data-testid="route-section"/g)).toHaveLength(6)
    expect(unlocked).not.toContain(labels[lang].plan.nextUnlock)
    const running = await render(lang, config, 2, true)
    expect(running).toMatch(/<fieldset[^>]*class="setup"[^>]* disabled/)
    expect(running.match(/data-testid="route-section"/g)).toHaveLength(6)
    expect(config).toEqual(saved)
  })
}
