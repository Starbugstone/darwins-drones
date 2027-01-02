import { validRoomCard } from '../rooms'
import type { Config, CourseSection, RoomCard, RoomPlan, RoutePlan } from '../types'

export const styles = ['chamber', 'starter', 'breeze', 'gentle', 'random', 'custom'] as const
/** The courses as the player chooses them. Vertical caves fly in the random style, on a route made of rooms. */
export const courses = ['chamber', 'starter', 'breeze', 'gentle', 'random', 'vertical', 'custom'] as const
export type CourseName = typeof courses[number]
export const shapes = ['straight', 'rise', 'dip', 'arch', 'slalom', 'chimney', 'drop', 'random'] as const
export const difficulties = ['easy', 'medium', 'hard', 'random'] as const
export const hazards = ['none', 'ice', 'magma', 'thorns', 'random'] as const
export const maxSections = 5 // Legacy single-screen plans.
export const minScreens = 2
export const maxScreens = 6
const cardCount = 5

export function courseOf({ style, route }: Pick<Config, 'style' | 'route'>): CourseName {
  return route?.version === 5 && style === 'random' ? 'vertical' : style
}

/** How many screens or rooms long. */
export function routeLength(route: RoutePlan | RoomPlan) {
  return route.version === 5 ? route.rooms : route.screens
}

export function makeRoute(version: 4 | 5, seed: number, length: number): RoutePlan | RoomPlan {
  return version === 5 ? { version, seed, rooms: length } : { version, seed, screens: length }
}

export function screenLimit(limit: number) {
  return Number.isInteger(limit) ? Math.min(maxScreens, Math.max(minScreens, limit)) : minScreens
}

/** Every five lifetime generations unlock one more screen or room. */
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

export function roomCard(kind: RoomCard['kind']): RoomCard {
  return { kind, difficulty: 'easy', hazard: 'none', mover: 'none', stamp: newSeed() }
}

export function hasCavern(plan: RoomCard[]) {
  return plan.some(card => card.kind === 'cavern' || card.kind === 'random')
}

/** Copy the cards so editing a new course cannot change the remembered one. */
export function roomCourse(config: Config, plan: RoomCard[]): Config {
  const { sections: _, waypoints, ...next } = config
  const seed = config.route?.seed ?? newSeed()
  return {
    ...next, style: 'custom',
    ...(hasCavern(plan) && { waypoints: waypoints ?? true }),
    route: { version: 5, seed, rooms: plan.length, plan: plan.map(card => ({ ...card })) },
  }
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

export function validCourse({ style, sections, route, waypoints }: Pick<Config, 'style' | 'route' | 'sections' | 'waypoints'>): boolean {
  if (waypoints !== undefined && (typeof waypoints !== 'boolean' || route?.version !== 5 || style !== 'custom')) return false
  if (!styles.includes(style)) return false
  if (route === undefined) return style === 'custom' ? validSections(sections) : sections === undefined
  if (!route || typeof route !== 'object' || Array.isArray(route)) return false
  if (route.version === 5) {
    const { seed, rooms, plan } = route
    if (sections !== undefined || !validSeed(seed) || rooms !== screenLimit(rooms) ||
        Object.keys(route).some(key => !['version', 'seed', 'rooms', 'plan'].includes(key))) return false
    if (style === 'random') return !('plan' in route)
    if (style !== 'custom' || !Array.isArray(plan) || rooms !== plan.length) return false
    for (const card of plan) if (!validRoomCard(card)) return false
    return waypoints === undefined || hasCavern(plan)
  }
  if (route.version !== 4) return false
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

/** Another course with the same seed, budget and rewards. Rooms and screens each have their own length, so `length`
 * says how long the new course is when the plan can't. */
export function chooseCourse(config: Config, course: CourseName, draft?: CourseSection[], picks?: number[], length = minScreens): Config {
  const vertical = course === 'vertical'
  const next = { ...config, style: vertical ? 'random' as const : course }
  delete next.sections
  delete next.waypoints
  if (!config.route && !vertical) {
    if (course === 'custom') next.sections = (draft ?? initialSections()).map(section => ({ ...section }))
    return next
  }
  const version = vertical ? 5 : 4
  const seed = config.route?.seed ?? newSeed()
  const long = config.route?.version === version ? routeLength(config.route) : length
  const route = makeRoute(version, seed, long)
  next.route = route
  if (course === 'custom' && route.version === 4) {
    const choices = Array.from({ length: long }, (_, i) => picks?.[i] ?? 0)
    route.picks = choices
    next.sections = choices.map((pick, i) => draft?.[i] ? { ...draft[i] } : sectionChoices(seed, i)[pick])
  }
  return next
}

/** The same plan over another number of screens or rooms. The length of a custom one is part of its sections, so only the planner changes it. */
export function chooseLength(config: Config, length: number): Config {
  const { route } = config
  if (!route || courseOf(config) === 'custom') return config
  return { ...config, route: makeRoute(route.version, route.seed, length) }
}

// Only for new training plans. Saved levels, including legacy checkpoints,
// keep their exact configuration on resume.
export function normalizePlan(config: Config, maxScreens: number): Config {
  const course = courseOf(config), { route } = config
  const requested = route ? routeLength(route) : config.sections?.length ?? minScreens
  const length = Math.min(screenLimit(maxScreens), screenLimit(requested))
  const next = { ...config, weights: { ...config.weights } }
  if (route?.version === 5 && route.plan) return roomCourse(next, route.plan.slice(0, length))
  next.route = makeRoute(course === 'vertical' ? 5 : 4, route?.seed ?? newSeed(), length)
  return chooseCourse(next, course, config.sections, route?.picks)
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
