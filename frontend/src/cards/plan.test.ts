import { describe, expect, it } from 'vitest'
import { roomCard } from '../setup/course'
import { effect, rewards, valueOf } from '../setup/config'
import { defaultConfig, type Config } from '../types'
import { hasPicture } from './art'
import { cards, pulls, sliders } from './list'
import { cardRef, cardsOf, manual, playable, deal, noCards, place, points, pullIn, pullOf, slotCount } from './plan'

const plan = defaultConfig()
const all = cards.map(card => card.id)
const nonzero = (config: Config) => rewards.filter(key => valueOf(config, key) !== 0)

describe('two independent cards', () => {
  it('starts on a visible Explorer card, with no background score', () => {
    expect(slotCount).toBe(2)
    expect(plan).toEqual(deal(plan, ['far']))
    const empty = deal(plan, [])
    expect(playable(empty)).toBe(false)
    expect(nonzero(empty)).toEqual([])
    expect(empty.weights.spin).toBe(0)
    expect(playable(deal({ ...plan, style: 'starter' }, ['aim']))).toBe(false)
  })

  it('reverses exactly one term per card and never stacks two faces of one card', () => {
    for (const id of all) {
      const positive = deal(plan, [id, cardRef(id, true)])
      const negative = deal(plan, [cardRef(id, true)])
      const [key] = nonzero(positive)
      expect(nonzero(positive)).toHaveLength(1)
      expect(nonzero(negative)).toEqual([key])
      expect(valueOf(positive, key)).toBe(-valueOf(negative, key))
      expect(cardsOf(positive)).toEqual([id, null])
      const front = place(id)!.face, back = place(cardRef(id, true))!.face
      expect(back.want).toBe(-front.want)
      for (const language of [0, 1]) expect(back.learn[language]).not.toBe(front.learn[language])
    }
  })

  it('checks both directions of every pair against hidden weights', () => {
    for (const a of all) for (const b of all) if (a !== b) {
      const config = deal(plan, [a, cardRef(b, true, 3), 'quick'])
      expect(nonzero(config)).toHaveLength(2)
      expect(manual(config)).toBe(false)
      expect(cardsOf(config)).toEqual([a, cardRef(b, true, 3)])
      expect(manual({ ...config, extras: { ...config.extras, miss: 1 } })).toBe(true)
    }
  })

  it('does not silently mix legacy, malformed or overridden plans with cards', () => {
    for (const old of [{ ...plan, cards: [], weights: { ...plan.weights, time: -1 } }, { ...plan, cards: ['far', 'quick', 'safe'] },
      { ...plan, cards: 'far' as never }, { ...plan, weights: { ...plan.weights, time: 10 } }]) {
      const original = structuredClone(old)
      expect(manual(old)).toBe(true)
      expect(cardsOf(old)).toEqual(noCards)
      expect(nonzero(deal(old, ['calm']))).toEqual(['jumpy'])
      expect(old).toEqual(original)
    }
  })
})

describe('the list', () => {
  it('has every text in both languages', () => {
    expect(new Set(all).size).toBe(all.length)
    expect(all.every(hasPicture)).toBe(true)
    const texts = cards.flatMap(({ name, after, flippedAfter, reverse, flippedGoal, face: f }) => [name, after, flippedAfter, f.short, reverse, f.learn, flippedGoal, f.cheat, f.trick?.what ?? name])
    for (const [en, fr] of [...texts, ...Object.values(sliders).flatMap(({ per, minus }) => [per, minus ?? per])]) {
      expect(en && fr).toBeTruthy()
      // French never breaks a line before these.
      expect(fr).not.toMatch(/ [!?;:»%]|« /)
    }
  })

  it('names pairs that exist, and finds them both ways', () => {
    for (const [a, b] of pulls) {
      expect([place(a), place(b)].every(Boolean), a + ' ' + b).toBe(true)
      expect(pullOf(a, [null, b, null])?.other.ref).toBe(b)
      expect(pullOf(b, [a, null, null])?.other.ref).toBe(a)
    }
    expect(pullIn(['quick', null, 'safe'])?.other.ref).toBe('safe')
    expect(pullIn(['calm', 'aim', null])).toBeUndefined()
  })

  it('says what a reward gives or takes', () => {
    const cave = (screens: number) => ({ version: 4, seed: 1, screens } as const), short = cave(2)
    expect(points('checkpoint', 2, 'en', short)).toBe('+400 shared between all gates')
    expect(points('damage', 1.5, 'fr', short)).toBe('−0,75 par PV perdu')
    expect(points('damage', -1, 'en', short)).toBe('+0.5 per health point lost')
    expect(points('height', -1, 'en', short)).toBe('+150 at most, for flying in the lower half')
    expect(points('up', 0, 'fr', short)).toBe('Aucun point')
    // A longer cave takes longer, so each second counts for less there. The limit of a flight stays.
    expect(points('down', -1, 'en', short)).toBe('−100 per second at full power, at most 150 per flight')
    expect(points('down', -2, 'fr', cave(3))).toBe('−133,33 par seconde à pleine puissance, 300 au plus par vol')
    expect([points('idle', -3, 'en', cave(6)), points('dance', 1, 'en', cave(4))]).toEqual(['+30 per second standing still, at most 450 per flight', '+50 per little hop, at most 600 per flight'])
    // The time costs more in a longer cave, because it's the only one that isn't spread.
    expect([points('time', 10, 'en', short), points('time', 10, 'en', cave(6))]).toEqual(['−5 per second, at most 150 per flight', '−5 per second, at most 450 per flight'])
    // Every cave of rooms has its own time limit.
    const rooms = { version: 5, seed: 1, rooms: 3 } as const
    expect(points('up', -1, 'en', rooms)).toBe('About −55 per second at full power, at most 150 per flight')
    expect(points('up', 1, 'fr', rooms)).toBe('Environ +55 par seconde à pleine puissance, 150 au plus par vol')
    expect([points('time', 1, 'en', rooms), points('height', 1, 'en', rooms)]).toEqual(['−0.5 per second, at most 27 per flight', '+150 at most, for flying in the upper half'])
    const custom = { ...rooms, plan: [roomCard('zigzag'), roomCard('random'), roomCard('hall')] }
    expect(points('up', 1, 'en', custom)).toBe('About +33–67 per second at full power, at most 150 per flight')
    expect(points('time', 1, 'fr', custom)).toBe('−0,5 par seconde, 31,5 au plus par vol')
    expect(points('time', 10, 'fr', rooms)).toBe('−5 par seconde, 270 au plus par vol')
    const practice = { ...rooms, plan: [roomCard('shaft-down'), { ...roomCard('cavern'), difficulty: 'medium' as const }, roomCard('passage')] }
    expect(points('time', 1, 'en', practice)).toBe('−0.5 per second, at most 30 per flight')
    // What the tag says and what the points say agree.
    for (const key of rewards) for (const value of [-2, .5, 3]) expect(points(key, value, 'en', short).startsWith('+'), key + value).toBe(effect(key, value) === 'reward')
  })
})
