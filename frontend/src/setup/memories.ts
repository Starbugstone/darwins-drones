import type { BotMeta } from '../bot-store'
import { bodyOf } from '../bot-ui/chassis'
import { cardsOf, deal, playable } from '../cards/plan'
import type { Config } from '../types'
import { validCourse } from './course'

export type MemorySlots = [number | null, number | null]
export type EarlierPlan = { total: number; config: Config }
export type PracticeHistory = { recent: EarlierPlan[]; slots: MemorySlots }

export function chosen({ recent, slots }: PracticeHistory) {
  return slots.flatMap(total => recent.find(item => item.total === total) ?? [])
}

const recentLimit = 12

function eligible(plan: Config, current: Config) {
  return plan?.weights && bodyOf(plan.chassis) === bodyOf(current.chassis) &&
    plan.route && validCourse(plan) && playable(plan)
}

// Check both private archives and local metadata before restoring a schedule.
export function validPractice({ practice, config, total, generation }: BotMeta) {
  if (practice === undefined) return true
  if (!Array.isArray(practice?.slots) || practice.slots.length !== 2 ||
      !Array.isArray(practice.recent) || practice.recent.length > recentLimit + 2) return false
  const ids = new Set<number>()
  for (const item of practice.recent) {
    if (!item || !Number.isSafeInteger(item.total) || item.total < 1 || item.total > total - generation ||
        ids.has(item.total) || !eligible(item.config, config)) return false
    ids.add(item.total)
  }
  return practice.slots.every(id => id === null || ids.delete(id))
}

// Keep a small menu of earlier levels. An active memory stays available even
// after it falls outside the recent list. Never include a plan inside itself.
export function earlierPlans(bot?: BotMeta): EarlierPlan[] {
  if (!bot) return []
  const { config, total, practice } = bot
  const recent = [{ config, total }, ...(practice?.recent ?? [])]
  return recent.filter(({ config: plan, total }, i) =>
    (i < recentLimit || practice?.slots.includes(total)) && eligible(plan, config))
}

export function remember(bot: BotMeta | undefined, slots: MemorySlots): PracticeHistory | undefined {
  const recent = earlierPlans(bot)
  if (!recent.length) return
  const keep = (id: number | null) => recent.some(item => item.total === id) ? id : null
  return { recent, slots: [keep(slots[0]), slots[0] === slots[1] ? null : keep(slots[1])] }
}

// Only a card plan can be rehearsed. Rebuild all weights, including zeroes,
// just as for the main course. No history or card references enter the engine.
export function memoryPlans(practice?: PracticeHistory) {
  if (!practice) return []
  return chosen(practice).map(({ config }) => {
    const { cards: _, ...plan } = deal(config, cardsOf(config))
    return JSON.stringify(plan)
  })
}
