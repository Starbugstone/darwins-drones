import type { Config, CourseSection, RoutePlan } from '../types'

export const styles = ['chamber', 'starter', 'breeze', 'gentle', 'random', 'custom'] as const
export const shapes = ['straight', 'rise', 'dip', 'arch', 'slalom', 'chimney', 'drop', 'random'] as const
export const difficulties = ['easy', 'medium', 'hard', 'random'] as const
export const hazards = ['none', 'ice', 'magma', 'thorns', 'random'] as const
export const maxSections = 5 // Legacy single-screen plans.
export const minScreens = 2
export const maxScreens = 6
const cardCount = 5

export function screenLimit(limit: number) {
  return Number.isInteger(limit) ? Math.min(maxScreens, Math.max(minScreens, limit)) : minScreens
}

/** Every five lifetime generations unlock one more screen. */
export function nextUnlock(limit: number) {
  return (limit - minScreens + 1) * 5
}

function validSeed(seed: number) {
  return Number.isInteger(seed) && seed >= 1 && seed <= 0xffff_ffff
}

export function parseSeed(text: string) {
  const value = text.trim()
  return /^\d+$/.test(value) && validSeed(Number(value)) ? Number(value) : undefined
}

export function newSeed(previous?: number) {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0] || 1
  if (seed !== previous) return seed
  return seed === 0xffff_ffff ? 1 : seed + 1
}

// Each position has its own Mulberry32 stream. Editing a neighbour or
// extending the route never changes the five cards for this position.
export function sectionChoices(seed: number, position: number): CourseSection[] {
  let state = seed + Math.imul(position, 0x9e3779b9)
  function draw<T>(pool: T[], count = pool.length): T {
    state = (state + 0x6d2b79f5) | 0
    let word = Math.imul(state ^ state >>> 15, 1 | state)
    word ^= word + Math.imul(word ^ word >>> 7, 61 | word)
    const fraction = ((word ^ word >>> 14) >>> 0) / 0x1_0000_0000
    return pool.splice(Math.floor(fraction * count), 1)[0]
  }

  // Offer a forgiving opening, five different silhouettes, all three
  // difficulties and every obstacle. Random fields are manual overrides.
  const profiles = shapes.filter(shape => shape !== 'random')
  const first = draw(profiles, 4)
  const remaining: CourseSection['difficulty'][] = ['easy', 'medium', 'medium', 'hard']
  const obstacles = hazards.filter(hazard => hazard !== 'random')
  const cards: CourseSection[] = [{ shape: first, difficulty: 'easy', hazard: 'none' }]
  while (cards.length < cardCount) {
    cards.push({ shape: draw(profiles), difficulty: draw(remaining), hazard: draw(obstacles) })
  }
  return cards
}

export function hazardFor(section: CourseSection) {
  return section.hazard ?? 'none'
}

export function initialSections(): CourseSection[] {
  return [
    { shape: 'chimney', difficulty: 'easy', hazard: 'ice' },
    { shape: 'slalom', difficulty: 'medium', hazard: 'thorns' },
    { shape: 'drop', difficulty: 'medium', hazard: 'magma' },
  ]
}

export function validSections(sections: unknown, limit = maxSections): sections is CourseSection[] {
  if (!Array.isArray(sections) || sections.length < 1 || sections.length > limit) return false
  for (const section of sections) {
    if (!section || typeof section !== 'object' || Array.isArray(section)) return false
    if (Object.keys(section).some(key => key !== 'shape' && key !== 'difficulty' && key !== 'hazard')) return false
    if (!shapes.includes(section.shape) || !difficulties.includes(section.difficulty)) return false
    if (section.hazard !== undefined && !hazards.includes(section.hazard)) return false
  }
  return true
}

export function validCourse({ style, sections, route }: Config): boolean {
  if (!styles.includes(style)) return false
  if (route === undefined) return style === 'custom' ? validSections(sections) : sections === undefined
  if (!route || typeof route !== 'object' || Array.isArray(route) || route.version !== 4) return false
  if (Object.keys(route).some(key => !['version', 'seed', 'screens', 'picks'].includes(key))) return false
  const { seed, screens, picks } = route
  if (!validSeed(seed) || screens !== screenLimit(screens)) return false
  if (style !== 'custom') return sections === undefined && picks === undefined
  if (!validSections(sections, maxScreens) || sections.length !== screens) return false
  if (!Array.isArray(picks) || picks.length !== screens) return false
  for (const pick of picks) {
    if (!Number.isInteger(pick) || pick < 0 || pick >= cardCount) return false
  }
  return true
}

export function chooseCourse(config: Config, style: Config['style'], draft?: CourseSection[], picks?: number[]): Config {
  const next = { ...config, style }
  delete next.sections
  if (!config.route) {
    if (style === 'custom') next.sections = (draft ?? initialSections()).map(section => ({ ...section }))
    return next
  }
  const { seed, screens } = config.route
  next.route = { version: 4, seed, screens }
  if (style === 'custom') {
    const choices = Array.from({ length: screens }, (_, i) => picks?.[i] ?? 0)
    next.route.picks = choices
    next.sections = choices.map((pick, i) => draft?.[i] ? { ...draft[i] } : sectionChoices(seed, i)[pick])
  }
  return next
}

/** The same plan over another number of screens. A custom one keeps its first sections and starts each new one with the seed's first suggestion. */
export function chooseLength(config: Config, screens: number): Config {
  if (!config.route) return config
  return chooseCourse({ ...config, route: { ...config.route, screens } }, config.style, config.sections, config.route.picks)
}

// Only for new training plans. Saved levels, including legacy checkpoints,
// keep their exact configuration on resume.
export function normalizePlan(config: Config, maxScreens: number): Config {
  const seed = config.route?.seed ?? newSeed()
  const requested = config.route?.screens ?? config.sections?.length ?? minScreens
  const screens = Math.min(screenLimit(maxScreens), screenLimit(requested))
  const route: RoutePlan = { version: 4, seed, screens }
  const next = { ...config, weights: { ...config.weights }, route }
  return chooseCourse(next, config.style, config.sections, config.route?.picks)
}

export type Action = 'left' | 'right' | 'add' | 'remove'

export function arrange(sections: CourseSection[], index: number, action: Action, route?: RoutePlan) {
  if (!sections[index]) return
  const next = sections.slice()
  const picks = route?.picks?.slice()
  if (action === 'add') {
    if (next.length >= (route ? maxScreens : maxSections)) return
    next.push(route ? sectionChoices(route.seed, next.length)[0] : { shape: 'random', difficulty: 'random' })
    picks?.push(0)
    index = next.length - 1
  } else if (action === 'remove') {
    if (next.length <= (route ? minScreens : 1)) return
    next.splice(index, 1)
    picks?.splice(index, 1)
    index = Math.min(index, next.length - 1)
  } else {
    const target = index + (action === 'left' ? -1 : 1)
    if (!next[target]) return
    next.splice(index, 1)
    next.splice(target, 0, sections[index])
    if (picks) [picks[index], picks[target]] = [picks[target], picks[index]]
    index = target
  }
  return { sections: next, index, picks }
}
