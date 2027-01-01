import { turnCheckpoints } from '../rooms'
import type { Lang, RoomCard, RoomPlan } from '../types'
import { maxScreens, minScreens, newSeed, roomCard, validCourse } from './course'
import { labels } from './labels'

export type Blueprint = RoomPlan & { plan: RoomCard[] }
export type Draft = { route: Blueprint; index: number }

export function blueprint(route?: RoomPlan | { version: 4 }): route is Blueprint {
  return route?.version === 5 && !!route.plan
}

export function startRooms(seed: number): Blueprint {
  return { version: 5, seed, rooms: 2, plan: [roomCard('shaft-down'), roomCard('passage')] }
}

export function checkpointRange(plan: RoomCard[]) {
  let min = plan.length - 1, extra = 0
  for (const { kind } of plan) {
    if (kind === 'random') extra += 2
    else min += turnCheckpoints(kind)
  }
  return extra ? min + '–' + (min + extra) : String(min)
}

export function roomSummary(plan: RoomCard[], lang: Lang) {
  const count = checkpointRange(plan)
  return lang === 'fr'
    ? plan.length + ' salles · ' + count + (count === '1' ? ' point de contrôle' : ' points de contrôle')
    : plan.length + ' rooms · ' + count + (count === '1' ? ' checkpoint' : ' checkpoints')
}

export const names = {
  en: {
    passage: 'Passage', hall: 'Hall', 'shaft-up': 'Shaft up', 'shaft-down': 'Shaft down',
    'hook-up': 'Hairpin up', 'hook-down': 'Hairpin down', zigzag: 'Zigzag', cavern: 'Great cavern', random: 'Mystery room',
  },
  fr: {
    passage: 'Passage', hall: 'Galerie', 'shaft-up': 'Montée', 'shaft-down': 'Descente',
    'hook-up': 'Lacet montant', 'hook-down': 'Lacet descendant', zigzag: 'Zigzag', cavern: 'Grande caverne', random: 'Salle mystère',
  },
}

export function describeRoom(room: RoomCard, lang: Lang) {
  const { levels, hazards } = labels[lang].plan
  return [names[lang][room.kind], levels[room.difficulty], hazards[room.hazard]].join(' · ')
}

export type Edit = 'earlier' | 'later' | 'duplicate' | 'remove' | 'shuffle' |
  { insert: RoomCard['kind'] } | { kind: RoomCard['kind'] } |
  { difficulty: RoomCard['difficulty'] } | { hazard: RoomCard['hazard'] }

/** Keep stamps with their rooms across edits. A duplicate varies independently. */
export function editRooms({ route, index }: Draft, action: Edit, limit: number): Draft | undefined {
  const plan = route.plan.slice(), current = plan[index]
  if (!current) return
  if (action === 'earlier' || action === 'later') {
    const target = index + (action === 'earlier' ? -1 : 1)
    if (!plan[target]) return
    plan.splice(index, 1)
    plan.splice(target, 0, current)
    index = target
  } else if (action === 'remove') {
    if (plan.length <= minScreens) return
    plan.splice(index, 1)
    index = Math.min(index, plan.length - 1)
  } else if (action === 'shuffle') {
    for (let i = plan.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[plan[i], plan[j]] = [plan[j], plan[i]]
    }
    if (plan.every((card, i) => card === route.plan[i])) plan.push(plan.shift()!)
    index = plan.indexOf(current)
  } else if (action === 'duplicate' || 'insert' in action) {
    if (plan.length >= Math.min(maxScreens, limit)) return
    const next = action === 'duplicate' ? { ...current, stamp: newSeed(current.stamp) } : roomCard(action.insert)
    plan.splice(++index, 0, next)
  } else {
    if ('kind' in action && action.kind === current.kind ||
        'difficulty' in action && action.difficulty === current.difficulty ||
        'hazard' in action && action.hazard === current.hazard) return
    plan[index] = { ...current, ...action }
  }
  return { route: { ...route, plan, rooms: plan.length }, index }
}

// Just the course. No pilot, account, session seed, rewards or memory slots.
const key = 'dd.training.rooms.v1'
export function savedRooms(): Blueprint | undefined {
  try {
    const route = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (blueprint(route) && validCourse({ style: 'custom', route })) return route
  } catch {
    // The builder still works in browsers that block local storage.
  }
}

export function saveRooms(route: Blueprint) {
  try {
    localStorage.setItem(key, JSON.stringify(route))
    return true
  } catch {
    return false
  }
}
