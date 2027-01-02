import { describe, expect, it } from 'vitest'
import { roomKinds, turnCheckpoints } from '../rooms'
import { defaultConfig, type Config, type CourseSection, type RoomPlan, type RoutePlan } from '../types'
import {
  arrange, chooseCourse, difficulties, hazardFor, hazards, initialSections, normalizePlan, parseSeed,
  courseOf, roomCard, roomCourse, routeLength, sectionChoices, shapes, styles, validCourse, validSections,
} from './course'
import { labels } from './labels'

describe('one-cave planner', () => {
  it('sends sections only for legacy custom caves and restores the draft without changing other settings', () => {
    const config = { ...defaultConfig(), population: 32, generations: 3, visible: 7 }
    delete config.route
    config.weights.damage = -0.5
    const draft: CourseSection[] = [
      { shape: 'dip', difficulty: 'hard' },
      { shape: 'random', difficulty: 'easy', hazard: 'thorns' },
    ]
    const custom = chooseCourse(config, 'custom', draft)
    expect(custom).toEqual({ ...config, style: 'custom', sections: draft })
    expect(custom.sections?.[0]).not.toBe(draft[0])
    expect(validCourse(custom)).toBe(true)
    for (const style of ['starter', 'breeze', 'chamber', 'gentle', 'random'] as const) {
      expect(validCourse({ ...custom, style })).toBe(false)
      const next = chooseCourse(custom, style, draft)
      expect(next).toEqual({ ...config, style })
      expect(next).not.toHaveProperty('sections')
      expect(validCourse(next)).toBe(true)
      expect(chooseCourse(next, 'custom', draft)).toEqual(custom)
    }
  })

  it('keeps the original three distinct profiles and obstacles for legacy plans', () => {
    expect(initialSections()).toEqual([
      { shape: 'chimney', difficulty: 'easy', hazard: 'ice' },
      { shape: 'slalom', difficulty: 'medium', hazard: 'thorns' },
      { shape: 'drop', difficulty: 'medium', hazard: 'magma' },
    ])
    expect(validSections(initialSections())).toBe(true)
  })

  it('shows no obstacle for older sections without adding a field to the plan', () => {
    const old: CourseSection = { shape: 'straight', difficulty: 'easy' }
    expect(hazardFor(old)).toBe('none')
    expect(hazardFor({ ...old, hazard: 'none' })).toBe('none')
    expect(chooseCourse(defaultConfig(), 'custom', [old]).sections?.[0]).not.toHaveProperty('hazard')
  })

  it('supports independent shape, difficulty and hazard choices, including random draws', () => {
    for (const shape of shapes) {
      for (const difficulty of difficulties) {
        expect(validSections([{ shape, difficulty }])).toBe(true)
        for (const hazard of hazards) {
          expect(validSections([{ shape, difficulty, hazard }])).toBe(true)
          expect(hazardFor({ shape, difficulty, hazard })).toBe(hazard)
        }
        for (const { plan } of Object.values(labels)) {
          expect(plan.shapes[shape]).toBeTruthy()
          expect(plan.levels[difficulty]).toBeTruthy()
          expect(plan.short[difficulty]).toBeTruthy()
          for (const hazard of hazards) expect(plan.hazards[hazard]).toBeTruthy()
        }
      }
    }
  })

  it('rejects missing, empty, oversized and malformed plans', () => {
    expect(validCourse({ ...defaultConfig(), style: 'custom' })).toBe(false)
    const section = { shape: 'arch', difficulty: 'easy' }
    for (const plan of [
      null, [], Array(6).fill(section), [null], [section, {}], [{ ...section, shape: 'unknown' }],
      [{ ...section, difficulty: 'extreme' }], [{ ...section, extra: true }],
      [{ ...section, hazard: 'unknown' }], [{ ...section, hazard: null }],
      [{ ...section, hazard: 'none', extra: true }],
    ]) expect(validSections(plan)).toBe(false)
  })

  it('moves whole sections and follows the selection without mutating the old plan', () => {
    const plan = initialSections()
    const [a, b, c] = plan
    expect(arrange(plan, 1, 'left')).toEqual({ sections: [b, a, c], index: 0 })
    expect(arrange(plan, 1, 'right')).toEqual({ sections: [a, c, b], index: 2 })
    expect(arrange(plan, 0, 'left')).toBeUndefined()
    expect(arrange(plan, 2, 'right')).toBeUndefined()
    expect(arrange(plan, 1, 'remove')).toEqual({ sections: [a, c], index: 1 })
    expect(arrange(plan, 2, 'remove')).toEqual({ sections: [a, b], index: 1 })
    expect(plan).toEqual(initialSections())
  })

  it('keeps one to five legacy sections and selects each new section', () => {
    const single = initialSections().slice(0, 1)
    expect(arrange(single, 0, 'remove')).toBeUndefined()
    let plan = single
    for (let index = 1; index < 5; index++) {
      const result = arrange(plan, 0, 'add')!
      expect(result.index).toBe(index)
      expect(result.sections).toEqual([...plan, { shape: 'random', difficulty: 'random' }])
      plan = result.sections
    }
    expect(validSections(plan)).toBe(true)
    expect(arrange(plan, 0, 'add')).toBeUndefined()
  })
})

describe('room cards', () => {
  it('accepts each fixed clearance and obstacle on every kind, including a fresh draw each flight', () => {
    const config = defaultConfig()
    for (const kind of [...roomKinds, 'random'] as const) {
      const card = roomCard(kind)
      expect(card).toMatchObject({ kind, difficulty: 'easy', hazard: 'none', mover: 'none' })
      for (const difficulty of ['easy', 'medium', 'hard'] as const) {
        for (const hazard of ['ice', 'magma', 'thorns', 'none'] as const) {
          expect(validCourse(roomCourse(config, [card, { ...card, difficulty, hazard }]))).toBe(true)
        }
      }
    }
    expect(roomKinds.filter(turnCheckpoints)).toEqual(['hook-up', 'hook-down', 'zigzag'])
    expect(turnCheckpoints('hook-up')).toBe(2)
  })

  it('keeps the room order and stamps when copying a level, even with 17 checkpoints', () => {
    const old = chooseCourse(defaultConfig(), 'custom')
    const plan = Array.from({ length: 6 }, (_, i) => ({ ...roomCard('hook-up'), stamp: i + 1 }))
    const custom = roomCourse(old, plan)
    const saved = structuredClone(custom)
    expect(courseOf(custom)).toBe('custom')
    expect(custom).not.toHaveProperty('sections')
    expect(custom.route).toStrictEqual({ version: 5, seed: old.route!.seed, rooms: 6, plan })
    expect(chooseCourse(custom, 'vertical').route).toStrictEqual({ version: 5, seed: old.route!.seed, rooms: 6 })
    expect(chooseCourse(custom, 'chamber')).toEqual({ ...defaultConfig(), route: { version: 4, seed: old.route!.seed, screens: 2 } })
    plan[0].stamp = 123
    for (let limit = 2; limit <= 6; limit++) {
      const next = normalizePlan(custom, limit)
      expect(validCourse(next)).toBe(true)
      const route = next.route as RoomPlan
      expect(route).toStrictEqual({ ...saved.route, rooms: limit, plan: (saved.route as RoomPlan).plan!.slice(0, limit) })
      route.plan![0].hazard = 'ice'
      expect(custom).toStrictEqual(saved)
    }
  })

  it('enables fading guidance only on new plans that can draw a cavern', () => {
    const plan = [roomCard('shaft-down'), roomCard('cavern'), roomCard('passage')]
    const enabled = roomCourse(defaultConfig(), plan)
    expect(enabled.waypoints).toBe(true)
    const off = { ...enabled, waypoints: false }
    expect(normalizePlan(off, 3).waypoints).toBe(false)
    expect(validCourse(off)).toBe(true)
    expect(chooseCourse(off, 'gentle')).not.toHaveProperty('waypoints')
    expect(roomCourse(off, [roomCard('hall'), roomCard('passage')])).not.toHaveProperty('waypoints')
    expect(roomCourse(defaultConfig(), [roomCard('random'), roomCard('hall')]).waypoints).toBe(true)
    expect(validCourse({ ...defaultConfig(), waypoints: true })).toBe(false)
    const { waypoints: _, ...legacy } = enabled
    expect(validCourse(legacy)).toBe(true)
    expect(normalizePlan(legacy, 3).waypoints).toBe(true)
  })

  it('rejects mixed generators, malformed records and obstacles the player cannot see', () => {
    const card = roomCard('passage')
    const base = roomCourse(defaultConfig(), [card, roomCard('random')])
    expect(validCourse({ ...base, style: 'random' })).toBe(false)
    expect(validCourse({ ...base, sections: initialSections() })).toBe(false)
    const route = base.route as RoomPlan
    const check = (fields: object) => validCourse({ ...base, route: { ...route, ...fields } as RoomPlan })
    for (const fields of [
      { plan: undefined }, { plan: null }, { plan: [card] }, { plan: Array(2) }, { screens: 2 }, { picks: [] },
      { rooms: 1, plan: [card] }, { rooms: 7, plan: Array(7).fill(card) },
    ]) expect(check(fields)).toBe(false)
    for (const invalid of [
      null, [], {}, { ...card, kind: 'spiral' }, { ...card, extra: true }, { ...card, difficulty: 'random' },
      { ...card, hazard: 'random' }, { ...card, mover: 'shutter' }, { ...card, mover: undefined },
      ...[0, -1, 1.5, '1', 0x1_0000_0000].map(stamp => ({ ...card, stamp })),
    ]) expect(check({ plan: [card, invalid] })).toBe(false)
  })
})

describe('scrolling plans', () => {
  it('starts all styles with two screens and only attaches picks and sections to Custom', () => {
    const config = defaultConfig()
    expect(config.route).toMatchObject({ version: 4, screens: 2 })
    expect(validCourse(config)).toBe(true)
    const seed = config.route!.seed
    expect(chooseCourse(config, 'custom')).toEqual({
      ...config, style: 'custom', route: { ...config.route, picks: [0, 0] },
      sections: [sectionChoices(seed, 0)[0], sectionChoices(seed, 1)[0]],
    })
    const draft = [sectionChoices(seed, 0)[3], sectionChoices(seed, 1)[4]]
    const custom = chooseCourse(config, 'custom', draft, [3, 4])
    expect(custom).toEqual({ ...config, style: 'custom', sections: draft, route: { ...config.route, picks: [3, 4] } })
    expect(custom.sections![0]).not.toBe(draft[0])
    for (const style of styles) {
      const next = chooseCourse(custom, style, draft, [3, 4])
      expect(validCourse(next)).toBe(true)
      if (style === 'custom') expect(next).toEqual(custom)
      else {
        expect(next).toEqual({ ...config, style })
        expect(next).not.toHaveProperty('sections')
        expect(next.route).not.toHaveProperty('picks')
        expect(chooseCourse(next, 'custom', draft, [3, 4])).toEqual(custom)
      }
    }
  })

  it('makes vertical caves from rooms, in the random style and with the same seed, budget and rewards', () => {
    const config: Config = { ...defaultConfig(), population: 32, visible: 7, route: { version: 4, seed: 39, screens: 6 } }
    const vertical = chooseCourse(config, 'vertical')
    expect(vertical).toEqual({ ...config, style: 'random', route: { version: 5, seed: 39, rooms: 2 } })
    expect(validCourse(vertical)).toBe(true)
    expect([courseOf(vertical), courseOf(config)]).toEqual(['vertical', 'chamber'])
    const long = chooseCourse(config, 'vertical', undefined, undefined, 5)
    for (let cap = 2; cap <= 6; cap++) {
      const next = normalizePlan(long, cap)
      expect(next).toEqual({ ...long, route: { version: 5, seed: 39, rooms: Math.min(cap, 5) } })
      expect(routeLength(next.route!)).toBe(Math.min(cap, 5))
    }
    // Screens never come from a number of rooms.
    expect(chooseCourse(long, 'random').route).toEqual({ version: 4, seed: 39, screens: 2 })
    // A save from before scrolling caves can go there too.
    const { route: _, ...old } = config
    expect(validCourse(chooseCourse(old, 'vertical'))).toBe(true)
    for (const route of [{ version: 5, seed: 39 }, { version: 5, seed: 39, rooms: 7 }, { version: 5, seed: 0, rooms: 2 }, { version: 5, seed: 39, rooms: 2, screens: 2 }]) {
      expect(validCourse({ ...vertical, route: route as unknown as RoutePlan })).toBe(false)
    }
    expect(validCourse({ ...vertical, style: 'chamber' })).toBe(false)
  })

  it('repeats five different concrete profiles per position and covers every obstacle and difficulty', () => {
    for (const seed of [1, 2026, 0x8000_0000, 0xffff_ffff]) {
      for (let i = 0; i < 6; i++) {
        const cards = sectionChoices(seed, i)
        expect(cards).toHaveLength(5)
        expect(validSections(cards)).toBe(true)
        expect(new Set(cards.map(s => s.shape)).size).toBe(5)
        expect(cards.every(s => s.shape !== 'random')).toBe(true)
        expect(new Set(cards.map(s => s.difficulty))).toEqual(new Set(['easy', 'medium', 'hard']))
        expect(new Set(cards.map(s => s.hazard))).toEqual(new Set(['none', 'ice', 'magma', 'thorns']))
        expect(sectionChoices(seed, i)).toEqual(cards)
        expect(sectionChoices(seed, i)[0]).not.toBe(cards[0])
      }
    }
    expect(sectionChoices(1, 0)).not.toEqual(sectionChoices(2, 0))
    expect(sectionChoices(1, 0)).not.toEqual(sectionChoices(1, 1))
  })

  it('accepts pasted nonzero decimal uint32 seeds and rejects partial or malformed input', () => {
    expect(parseSeed('  0001\n')).toBe(1)
    expect(parseSeed('4294967295')).toBe(0xffff_ffff)
    for (const text of ['', ' ', '-1', '0', '4294967296', '1e2', '1.5', '12 34', 'NaN']) {
      expect(parseSeed(text)).toBeUndefined()
    }
  })

  it('upgrades a copy only, preserving old fields and adding a suggestion for a single-section save', () => {
    const config = defaultConfig()
    delete config.route
    const single = chooseCourse(config, 'custom', [{ shape: 'drop', difficulty: 'random' }])
    const saved = structuredClone(single)
    const next = normalizePlan(single, 6)
    expect(validCourse(single)).toBe(true)
    expect(validCourse(next)).toBe(true)
    expect(next.route).toMatchObject({ version: 4, screens: 2, picks: [0, 0] })
    expect(next.sections).toEqual([saved.sections![0], sectionChoices(next.route!.seed, 1)[0]])
    expect(next.sections![0]).not.toBe(single.sections![0])
    expect(single).toEqual(saved)
    const legacy = chooseCourse(config, 'custom', initialSections())
    expect(normalizePlan(legacy, 6).sections).toEqual(legacy.sections)
    expect(normalizePlan(legacy, 2).sections).toEqual(legacy.sections!.slice(0, 2))
    expect(normalizePlan(config, 6).route).toMatchObject({ version: 4, screens: 2 })
    expect(config).not.toHaveProperty('route')
  })

  it('clamps a new plan to the bot cap while preserving saved picks, overrides and unrelated settings', () => {
    const config: Config = { ...defaultConfig(), population: 32, visible: 7, route: { version: 4, seed: 39, screens: 6 } }
    const picks = [4, 3, 2, 1, 0, 4]
    const custom = chooseCourse(config, 'custom', undefined, picks)
    expect(custom.sections).toEqual(picks.map((pick, i) => sectionChoices(39, i)[pick]))
    custom.sections![1] = { shape: 'random', difficulty: 'easy', hazard: 'random' }
    const saved = structuredClone(custom)
    for (let cap = 2; cap <= 6; cap++) {
      const next = normalizePlan(custom, cap)
      expect(validCourse(next)).toBe(true)
      expect(next).toEqual({
        ...saved, route: { version: 4, seed: 39, screens: cap, picks: picks.slice(0, cap) },
        sections: saved.sections!.slice(0, cap),
      })
      expect(next.route!.picks).not.toBe(custom.route!.picks)
      expect(next.weights).not.toBe(custom.weights)
      expect(normalizePlan(config, cap)).toEqual({ ...config, route: { version: 4, seed: 39, screens: cap } })
    }
    expect(custom).toEqual(saved)
  })

  it('moves picks with their edited sections and extends from the same seed between two and six screens', () => {
    const sections = initialSections()
    const route: RoutePlan = { version: 4, seed: 123, screens: 3, picks: [3, 1, 4] }
    expect(arrange(sections, 1, 'right', route)).toEqual({
      sections: [sections[0], sections[2], sections[1]], index: 2, picks: [3, 4, 1],
    })
    let result = arrange(sections, 1, 'remove', route)!
    expect(result).toEqual({ sections: [sections[0], sections[2]], index: 1, picks: [3, 4] })
    let next = { ...route, screens: 2, picks: result.picks }
    expect(arrange(result.sections, 0, 'remove', next)).toBeUndefined()
    for (let i = 2; i < 6; i++) {
      const previous = result
      result = arrange(previous.sections, 0, 'add', next)!
      expect(result.index).toBe(i)
      expect(result.sections).toEqual([...previous.sections, sectionChoices(123, i)[0]])
      expect(result.picks).toEqual([...previous.picks!, 0])
      next = { ...route, screens: i + 1, picks: result.picks }
    }
    expect(arrange(result.sections, 0, 'add', next)).toBeUndefined()
    expect(route.picks).toEqual([3, 1, 4])
    expect(sections).toEqual(initialSections())
  })

  it('rejects invalid versions, lengths, seeds, pick indices and extraneous fields', () => {
    const base = defaultConfig()
    const route = base.route as RoutePlan
    const custom = chooseCourse(base, 'custom')
    for (const bad of [null, [], {}, { ...route, version: 3 }, { ...route, extra: true },
      ...[0, -1, 1.5, '1', NaN, 0x1_0000_0000].map(seed => ({ ...route, seed })),
      ...[1, 2.5, 7, '2', NaN].map(screens => ({ ...route, screens })),
    ]) expect(validCourse({ ...base, route: bad as RoutePlan })).toBe(false)
    for (const picks of [undefined, [], [0], [1, 2, 3], [0, 5], [-1, 1], [1, 2.5], Array(2)]) {
      expect(validCourse({ ...custom, route: { ...route, picks } })).toBe(false)
    }
    expect(validCourse({ ...base, route: custom.route })).toBe(false)
    expect(validCourse({ ...base, sections: custom.sections })).toBe(false)
    expect(validCourse({ ...custom, sections: initialSections() })).toBe(false)
    expect(validCourse({ ...custom, sections: undefined })).toBe(false)
    expect(validCourse({ ...custom, route: undefined, sections: Array(6).fill(custom.sections![0]) })).toBe(false)
  })
})
