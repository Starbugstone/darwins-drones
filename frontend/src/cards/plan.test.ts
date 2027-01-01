import { describe, expect, it } from 'vitest'
import { applyPreset, effect, rewards, usual, valueOf, withValues } from '../setup/config'
import { defaultConfig, type Config } from '../types'
import { hasPicture } from './art'
import { cards, pulls, sliders } from './list'
import { cardRef, cardsOf, manual, costly, deal, giveBack, noCards, ownRewards, place, points, pullIn, pullOf, setReward, slotCount } from './plan'

const plan = defaultConfig()
const all = cards.map(card => card.id)
const values = (config: Config) => Object.fromEntries(rewards.map(key => [key, valueOf(config, key)]).filter(([key, value]) => value !== usual(key as never)))

describe('cards and manual weights are separate', () => {
  it('starts with five free slots and the usual score', () => {
    expect(cardsOf(plan)).toEqual([null, null, null, null, null])
    expect(slotCount).toBe(5)
    expect(values(plan)).toEqual({})
    expect(ownRewards(plan)).toEqual([])
  })

  it.each(all)('%s sets exactly its own rewards, and taking it out leaves the plan as it was', ref => {
    const dealt = deal(plan, [null, ref, null])
    expect(cardsOf(dealt)).toEqual([null, ref, null, null, null])
    expect(ownRewards(dealt)).toEqual([])
    expect(Object.keys(values(dealt)).sort()).toEqual(Object.keys(place(ref)!.face.moves).sort())
    const { cards: _, ...back } = deal(dealt, noCards)
    expect(back).toEqual(plan)
  })

  it('combines five goals independent of their order and never stacks duplicates', () => {
    const ids = ['flag', 'aim', 'far', 'quick', 'safe']
    const config = deal(plan, ids)
    expect(values(config)).toEqual({ finish: 3, progress: 3, checkpoint: 2, centre: 1, idle: .5, time: 10, health: 3, damage: 3, loss: 3 })
    expect(values(deal(plan, [...ids].reverse()))).toEqual(values(config))
    expect(cardsOf(deal(plan, ['aim', 'aim', 'missing', null, 'flag', 'safe']))).toEqual(['aim', null, null, null, 'flag'])
    expect(values(deal(plan, ['aim', 'aim']))).toEqual({ checkpoint: 2, centre: 1 })
  })

  it('lightens the change from the usual score, keeps conflicts visible and excludes a stronger duplicate', () => {
    const light = deal(plan, ['safe:light', 'quick:light', 'safe', 'far:light', 'aim:light'])
    expect(values(light)).toEqual({ damage: 2, health: 2, loss: 2, time: 5.5, progress: 2, idle: .3, checkpoint: 1.5, centre: .5 })
    expect(pullIn(cardsOf(light))?.other.ref).toBe('quick:light')
    expect(cardsOf(light)[2]).toBeNull()
  })

  it('never applies an inactive weight, even after clearing all cards or resetting a slider', () => {
    const tuning = setReward(deal(plan, ['calm', 'quick']), 'time', 4)
    expect(manual(tuning)).toBe(true)
    expect(cardsOf(tuning)).toEqual(noCards)
    expect(values(tuning)).toEqual({ time: 4 })
    expect(values(deal(tuning, ['quick']))).toEqual({ time: 10 })
    expect(values(deal(tuning, noCards))).toEqual({})
    const reset = giveBack(tuning, ['time'])
    expect(manual(reset)).toBe(true)
    expect(values(reset)).toEqual({})
  })

  it('leaves no trace of a reward that is off', () => {
    const config = deal(plan, ['calm', null, null])
    expect(config.extras).toEqual({ jumpy: 1 })
    expect('extras' in setReward(config, 'jumpy', 0)).toBe(false)
    expect('extras' in withValues(plan, { idle: 0 })).toBe(false)
  })

  it('never changes the plan it was given', () => {
    const config = deal(plan, ['calm', null, null]), before = structuredClone(config)
    deal(config, ['quick', null, null]); setReward(config, 'time', 4); giveBack(config, rewards)
    expect(config).toEqual(before)
  })
})

describe('plans from before the cards', () => {
  it.each([
    ['balanced', []], ['precision', ['checkpoint']], ['safety', ['health', 'damage', 'loss']], ['speed', ['progress', 'time']],
  ] as const)('shows the rewards of the goal %s as the player’s own, and changes none', (preset, own) => {
    const config = applyPreset(plan, preset)
    expect(cardsOf(config)).toEqual(noCards)
    expect(ownRewards(config)).toEqual(own)
    expect(config).toEqual(applyPreset(plan, preset))
    expect(values(deal(config, ['calm']))).toEqual({ jumpy: 1 })
  })

  it('writes a preset that is true for the eight values that earlier versions read', () => {
    expect(setReward(deal(plan, [null, 'calm', null]), 'checkpoint', 2).preset).toBe('precision')
    expect(deal(plan, ['calm', null, null]).preset).toBe('balanced')
    expect(deal(plan, ['quick', null, null]).preset).toBe('balanced')
  })
})

it('reads old slots and treats retired or overridden plans as manual without rewriting them', () => {
  const pure = { ...plan, cards: ['quick', null, null], weights: { ...plan.weights, time: 10 } }
  expect(cardsOf(pure)).toEqual(['quick', null, null, null, null])
  for (const old of [{ ...pure, extras: { idle: -3 }, cards: ['quick', 'lazy', null] },
    { ...pure, weights: { ...pure.weights, time: 2 } }, { ...plan, extras: { up: 1 }, cards: ['up+', null, null] }]) {
    const original = structuredClone(old)
    expect(manual(old)).toBe(true)
    expect(cardsOf(old)).toEqual(noCards)
    expect(values(deal(old, ['calm']))).toEqual({ jumpy: 1 })
    expect(old).toEqual(original)
  }
  expect(cardsOf({ ...plan, cards: 'calm' as never })).toEqual(noCards)
})

describe('the list', () => {
  it('has every text in both languages', () => {
    expect(new Set(all).size).toBe(all.length)
    expect(all.every(hasPicture)).toBe(true)
    const texts = cards.flatMap(({ name, compact, after, face: f }) => [name, compact, after, f.short, f.say, f.pays, f.learn, f.cheat, f.you, f.trick?.what ?? name])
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
    expect([points('time', 10, 'en', short), points('time', 10, 'en', cave(6))]).toEqual(['−5 per second, at most 90 per flight', '−5 per second, at most 270 per flight'])
    // Every cave of rooms has its own time limit.
    const rooms = { version: 5, seed: 1, rooms: 3 } as const
    expect(points('up', -1, 'en', rooms)).toBe('About −55 per second at full power, at most 150 per flight')
    expect(points('up', 1, 'fr', rooms)).toBe('Environ +55 par seconde à pleine puissance, 150 au plus par vol')
    expect([points('time', 1, 'en', rooms), points('height', 1, 'en', rooms)]).toEqual(['−0.5 per second, at most about 17 per flight', '+150 at most, for flying in the upper half'])
    expect(points('time', 10, 'fr', rooms)).toBe('−5 par seconde, environ 165 au plus par vol')
    // What the tag says and what the points say agree.
    for (const key of rewards) for (const value of [-2, .5, 3]) expect(points(key, value, 'en', short).startsWith('+'), key + value).toBe(effect(key, value) === 'reward')
  })

  it('hints at costs that outweigh the whole way, and checks every legal hand', () => {
    const long = (config: Config): Config[] => [{ ...config, route: { version: 4, seed: 1, screens: 6 } }, { ...config, route: { version: 5, seed: 1, rooms: 6 } }]
    // A goal is absent, strong or light. Reordering the same goals preserves the score.
    for (let mask = 0; mask < 3 ** all.length; mask++) {
      const ids = all.flatMap((id, i) => {
        const strength = Math.floor(mask / 3 ** i) % 3
        return strength ? [cardRef(id, strength === 2)] : []
      })
      if (ids.length > slotCount) continue
      const config = deal(plan, ids)
      expect(cardsOf(config).filter(Boolean)).toEqual(ids)
      for (const key of rewards) {
        const expected = ids.reduce((n, id) => n + (place(id)!.face.moves[key] ?? 0), usual(key))
        expect(valueOf(config, key), ids.join() + ' ' + key).toBe(expected)
      }
      expect(long(config).some(costly), ids.join()).toBe(false)
    }
    expect(long(plan).some(costly)).toBe(false)
    const high = withValues(plan, { ...Object.fromEntries((['near', 'idle', 'detour', 'jumpy'] as const).map(key => [key, 3])), time: 10 })
    expect(long(high).every(costly)).toBe(true)
    // More for the way outweighs them again. No points for it don't make small costs high.
    expect(long(withValues(high, { finish: 3 })).some(costly)).toBe(false)
    expect(long(withValues(plan, { finish: 0, progress: 0 })).some(costly)).toBe(false)
  })
})

it('counts damage and loss once in the maximum cost of a failed flight', () => {
  // Three penalties of 450 plus nine for time. Usual damage and loss add 110.
  const close = withValues(plan, { near: 3, idle: 3, detour: 3 })
  expect(costly(close)).toBe(false)
  expect(costly(withValues(close, { damage: 2 }))).toBe(true)
  expect(costly(withValues(close, { loss: 2 }))).toBe(true)
})
