import { describe, expect, it } from 'vitest'
import type { Snapshot } from '../types'
import { copy, planOrigin } from './copy'
import {
  completedScores, formats, frameAt, latestValidation, replayInfo, replayReadings, results, scoreChart, startingFlights,
} from './measurements'

const stats = { trials: 7, completion: 4 / 7, progress: .8, meanHp: 52.3, medianMs: 3500 }

function sample(generation: number, best: number, median: number): Snapshot {
  return {
    generation, population: 16, evaluated: 16, done: false,
    summary: { best, median, completion: 0, progress: .5, meanHp: 40, terms: {} },
  }
}

describe('starting population and validation', () => {
  it.each(['en', 'fr'] as const)('uses the plan’s original inheritance flag in %s, including on resume', lang => {
    const fresh = planOrigin(lang, false)
    expect(fresh?.title).toContain('0 ')
    expect(fresh?.detail).toContain(lang === 'en' ? 'random weights' : 'poids aléatoires')
    const continued = planOrigin(lang, true)
    expect(continued?.detail).toContain(lang === 'en' ? 'previous level' : 'déjà entraînés')
    expect(copy[lang].resume).toContain(lang === 'en' ? 'same plan' : 'même plan')
    expect(planOrigin(lang)).toBeUndefined()
  })

  it('recovers the generation 1 finish count from attempts, never from a rounded percentage of pilots', () => {
    const first = sample(1, 10, 4)
    first.population = 256
    first.summary!.completion = 361 / 768
    expect(startingFlights([first], sample(2, 6, 3))).toEqual({ population: 256, finished: 361, trials: 768 })
    expect(startingFlights([], sample(1, 0, 0))?.finished).toBe(0)
    expect(startingFlights([sample(2, 6, 3)])).toBeUndefined()
  })

  it('restores the latest shared test and preserves a decline on that batch of caves', () => {
    const ten = sample(10, 8, 3)
    const twenty = sample(20, 12, 4)
    const champion = { ...stats, trials: 3, completion: 2 / 3 }
    ten.validation = {
      seeds: [1, 2, 3],
      initial: { ...stats, trials: 48, completion: 12 / 48 },
      champions: [{ generation: 1, stats: champion }, { generation: 10, stats: champion }],
    }
    twenty.validation = {
      seeds: [4, 5, 6],
      initial: { ...stats, trials: 48, completion: 21 / 48 },
      champions: [
        { generation: 1, stats: { ...champion, completion: 1, progress: 1 } },
        { generation: 10, stats: champion },
        { generation: 20, stats: { ...champion, completion: 0, progress: .4, medianMs: null } },
      ],
    }
    const restored = latestValidation([ten, twenty, sample(21, 14, 3)], sample(22, 14, 5))
    expect(restored).toMatchObject({
      generation: 20,
      initial: { finished: 21, failed: 27, trials: 48 },
      early: { finished: 3, trials: 3, medianMs: 3500 },
      latest: { finished: 0, failed: 3, trials: 3, progress: .4, medianMs: null },
    })
    expect(latestValidation([ten], twenty)).toEqual(restored)
    expect(latestValidation([sample(1, 3, 2)])).toBeUndefined()
  })

  it('never promotes an older or undated recording to the latest generation', () => {
    expect(replayInfo(14, 7)).toEqual({ generation: 7, earlier: true, current: false })
    expect(replayInfo(14, undefined, true)).toEqual({ generation: undefined, earlier: true, current: false })
    expect(replayInfo(14).current).toBe(false)
    expect(replayInfo(14, 14).current).toBe(true)
  })
})

describe('held-out comparison', () => {
  it('distinguishes the measured test count from the single replay and keeps longer finish times', () => {
    const test = results({ ...stats, trials: 8, completion: 3 / 8, medianMs: 32500 })!
    expect(copy.en.heldOut(test.trials)).toMatch(/8 test caves.*one separate cave/)
    expect(copy.fr.heldOut(test.trials)).toMatch(/8 grottes de test.*une autre grotte/)
    expect(formats('en').time(test.medianMs)).toMatch(/^32\.50\ss$/)
    expect(formats('fr').time(test.medianMs)).toMatch(/^32,50\ss$/)
  })

  it('counts failures from the unrounded fraction and keeps the finishers’ median', () => {
    expect(results({ ...stats, completion: Math.fround(stats.completion) }))
      .toMatchObject({ failed: 3, trials: 7, medianMs: 3500 })
  })

  it('distinguishes no tests from no finishes and still shows progress and HP', () => {
    expect(results({ ...stats, trials: 0 })).toBeUndefined()
    expect(results({ ...stats, completion: 0, medianMs: null }))
      .toMatchObject({ failed: 7, progress: .8, meanHp: 52.3, medianMs: null })
    expect(formats('en').time(null)).toBe('—')
  })

  it('formats percentages, seconds and signed points in both languages', () => {
    expect(formats('en').percent(.125)).toBe('12.5%')
    expect(formats('fr').percent(.125)).toMatch(/^12,5\s%$/)
    expect(formats('fr').time(3500)).toMatch(/^3,50\ss$/)
    expect(formats('en').signed(1.25)).toBe('+1.25')
    expect(formats('fr').signed(-1.25)).toBe('-1,25')
    expect(formats('fr').signed(0)).toBe('0')
  })
})

describe('training history', () => {
  it('excludes incomplete generations and replaces duplicate reports without mutating history', () => {
    const partial = { generation: 4, evaluated: 2, population: 16, done: false }
    const history: Snapshot[] = [sample(3, 5, 1), sample(0, 0, 0), sample(1, 2, 1), partial]
    const scores = completedScores(history, sample(3, 7, 2))
    expect(scores.map(point => [point.generation, point.summary.best])).toEqual([[1, 2], [3, 7]])
    expect(history[0]?.summary?.best).toBe(5)
  })

  it('shows no invented baseline for absent or flat scores', () => {
    expect(scoreChart([])).toBeUndefined()
    const chart = scoreChart(completedScores([sample(1, -3, -3)]))
    expect(chart?.best).toEqual([{ x: 50, y: 50 }])
    expect(chart?.ticks).toEqual([-2.5, -3, -3.5])
  })

  it('places negative and decreasing scores at their actual generation spacing', () => {
    const chart = scoreChart(completedScores([sample(1, 5, 1), sample(2, 0, -4), sample(5, -1, -5)]))
    expect(chart?.best).toEqual([{ x: 0, y: 0 }, { x: 25, y: 50 }, { x: 100, y: 60 }])
    expect(chart?.median.at(-1)).toEqual({ x: 100, y: 100 })
  })
})

it('uses only recorded memory at or before replay time and holds the last sample', () => {
  const frames = [{ t: 10, memory: [-.5] }, { t: 45, memory: [.5] }, { t: 70, memory: [0] }]
  expect(frameAt([], 0)).toBeUndefined()
  expect(frameAt(frames, 9)).toBeUndefined()
  expect(frameAt(frames, 44)).toBe(frames[0])
  expect(frameAt(frames, 45)).toBe(frames[1])
  expect(frameAt(frames, 200)).toBe(frames[2])
})

describe('recorded jets and HP', () => {
  const en = formats('en')
  const frames = [
    { t: 0, choices: [0, 0, 0, 0], jets: [0, 0, 0, 0], hp: 100 },
    // The answers differ from the power. Only the power counts here.
    { t: 67, choices: [.6, .48, .9, 1], jets: [.6, 0, .125, .8], hp: 72 },
    { t: 92, choices: [1, .2, 0, .5], jets: [1, 0, 0, .3], hp: 0 },
  ]

  it('reads the same frame as memory when scrubbing, including idle and terminal zero HP', () => {
    const at = (ms: number) => replayReadings(frameAt(frames, ms), en)
    expect(at(0).left?.display).toBe('0%')
    expect(at(66).right?.display).toBe('0%')
    expect(at(200).health?.display).toBe('0')
    expect(at(67)).toEqual({
      up: { display: '60%', ratio: .6 },
      down: { display: '0%', ratio: 0 },
      left: { display: '12.5%', ratio: .125 },
      right: { display: '80%', ratio: .8 },
      health: { display: '72', ratio: .72 },
    })
    expect(replayReadings(frameAt(frames, 91), formats('fr')).left?.display).toMatch(/^12,5\s%$/)
  })

  it('keeps missing readings distinct from zero, including older tapes at time zero', () => {
    const legacy = { t: 0, x: 5, y: 1, hp: 100 }
    const readings = replayReadings(legacy, en)
    for (const jet of ['up', 'down', 'left', 'right'] as const) expect(readings[jet]).toBeUndefined()
    expect(readings.health?.display).toBe('100')
    expect(replayReadings(undefined, en).health).toBeUndefined()
    expect(replayReadings({ jets: [.4, .6] }, en)).toStrictEqual(replayReadings(undefined, en))
    expect(replayReadings({ jets: [NaN, 1.1, -.1, 2] }, en)).toStrictEqual(replayReadings(undefined, en))
  })
})
