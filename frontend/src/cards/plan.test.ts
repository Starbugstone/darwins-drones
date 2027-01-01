import { describe, expect, it } from 'vitest'
import { applyPreset, effect, presets, rewards, usual, valueOf, withValues } from '../setup/config'
import { defaultConfig, type Config } from '../types'
import { cards, pulls, sliders } from './list'
import { cardsOf, cardName, costly, deal, giveBack, made, noCards, ownRewards, place, points, pullIn, pullOf, setReward, slotCount } from './plan'

const plan = defaultConfig()
const all = cards.flatMap(card => card.faces.map(face => card.id + face.mark))
const values = (config: Config) => Object.fromEntries(rewards.map(key => [key, valueOf(config, key)]).filter(([key, value]) => value !== usual(key as never)))

describe('cards and sliders are one thing', () => {
  it('starts with three free slots and the usual score', () => {
    expect(cardsOf(plan)).toEqual([null, null, null])
    expect(slotCount).toBe(3)
    expect(values(plan)).toEqual({})
    expect(ownRewards(plan)).toEqual([])
  })

  it.each(all)('%s sets exactly its own rewards, and taking it out leaves the plan as it was', ref => {
    const dealt = deal(plan, [null, ref, null])
    expect(cardsOf(dealt)).toEqual([null, ref, null])
    expect(ownRewards(dealt)).toEqual([])
    expect(Object.keys(values(dealt)).sort()).toEqual(Object.keys(place(ref)!.face.moves).sort())
    const { cards: _, ...back } = deal(dealt, noCards)
    expect(back).toEqual(plan)
  })

  it('adds the steps of all cards, whatever their order', () => {
    const one = deal(plan, ['up+', 'quick', 'rest']), other = deal(deal(deal(plan, ['rest', null, null]), ['rest', 'quick', null]), ['quick', 'rest', 'up+'])
    // One pays for the up jet and the other charges for it.
    expect(values(one)).toEqual({ time: 10, up: .6, down: -.4, left: -.4, right: -.4 })
    expect(values(other)).toEqual(values(one))
  })

  it('stays within what the engine takes', () => {
    for (const a of all) for (const b of all) for (const c of all) {
      if (new Set([a, b, c].map(ref => place(ref)!.card)).size < 3) continue
      for (const key of rewards) {
        const value = made(key, [a, b, c])
        if (value < -3 || value > (key === 'time' ? 10 : 3)) throw new Error([a, b, c, key, value].join(' '))
      }
    }
  })

  it('keeps a value set by hand while cards come and go, until the player gives it back', () => {
    let config = setReward(deal(plan, ['quick', null, null]), 'time', 4)
    expect(ownRewards(config)).toEqual(['time'])
    config = deal(config, ['quick', 'up+', null])
    expect(values(config)).toEqual({ time: 4, up: 1 })
    config = deal(config, noCards)
    expect(values(config)).toEqual({ time: 4 })
    expect(cardsOf(config)).toEqual(noCards)
    config = giveBack(deal(config, ['quick', null, null]), ['time'])
    expect(ownRewards(config)).toEqual([])
    expect(valueOf(config, 'time')).toBe(10)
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
    // They stay when cards come in, and when the slots are empty again.
    const dealt = deal(config, ['calm', null, null])
    expect(values(dealt)).toEqual({ ...values(config), jumpy: 1 })
    expect(values(deal(dealt, noCards))).toEqual(values(config))
  })

  it('writes a preset that is true for the eight values that earlier versions read', () => {
    expect(setReward(deal(plan, [null, 'calm', null]), 'checkpoint', 2).preset).toBe('precision')
    expect(deal(plan, ['calm', null, null]).preset).toBe('balanced')
    expect(deal(plan, ['quick', null, null]).preset).toBe('balanced')
    for (const preset of presets) expect(deal(applyPreset(plan, preset), cardsOf(applyPreset(plan, preset))).preset).toBe(preset)
  })
})

it('ignores cards that it doesn’t know, a second one and too many, and keeps their values', () => {
  const config = { ...deal(plan, ['distance', null, null]), cards: ['gone', 'up+', 'up-', 'rest'] }
  expect(cardsOf(config)).toEqual([null, 'up+', null])
  expect(ownRewards(config)).toEqual(['near', 'up'])
  expect(cardsOf({ ...plan, cards: 'calm' as never })).toEqual(noCards)
  expect(cardsOf({ ...plan, cards: [] })).toEqual(noCards)
})

describe('the list', () => {
  it('has every text in both languages', () => {
    expect(new Set(all).size).toBe(all.length)
    const texts = cards.flatMap(({ name, after, faces }) => [name, after, ...faces.flatMap(f => [f.short, f.say, f.pays, f.learn, f.cheat, f.you, f.trick?.what ?? name])])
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
    expect(pullIn(['quick', null, 'lazy'])?.other.ref).toBe('lazy')
    // Only the side that pays for a jet pulls apart from resting it.
    expect(pullIn(['rest', 'up-', null])).toBeUndefined()
    expect(pullIn(['rest', 'up+', null])).toBeTruthy()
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

  it('hints at costs that outweigh the whole way, and never because of three cards', () => {
    const long = (config: Config): Config[] => [{ ...config, route: { version: 4, seed: 1, screens: 6 } }, { ...config, route: { version: 5, seed: 1, rooms: 6 } }]
    for (const [i, a] of all.entries()) for (const [j, b] of all.entries()) for (const c of all.slice(j + 1)) {
      if (j <= i || new Set([a, b, c].map(ref => place(ref)!.card.id)).size < 3) continue
      for (const config of long(deal(plan, [a, b, c]))) expect(costly(config), [a, b, c].join()).toBe(false)
    }
    expect(long(plan).some(costly)).toBe(false)
    const high = withValues(plan, { ...Object.fromEntries((['near', 'idle', 'detour', 'jumpy'] as const).map(key => [key, 3])), time: 10 })
    expect(long(high).every(costly)).toBe(true)
    // More for the way outweighs them again. No points for it don't make small costs high.
    expect(long(withValues(high, { finish: 3 })).some(costly)).toBe(false)
    expect(long(withValues(plan, { finish: 0, progress: 0 })).some(costly)).toBe(false)
  })

  it('names both sides of a card', () => {
    expect(cardName(place('up+')!, 'en')).toBe('Up jet: more')
    expect(cardName(place('height-')!, 'fr')).toBe('Vole haut ou bas\u00a0: bas')
    expect(cardName(place('calm')!, 'fr')).toBe('Gestes calmes')
  })
})
