import { afterEach, expect, it, vi } from 'vitest'
import { roomCard, validCourse } from './course'
import { checkpointRange, editRooms, roomSummary, savedRooms, saveRooms, startRooms } from './roomBuilder'

afterEach(() => vi.unstubAllGlobals())

it('counts gates between rooms and inside each turn, leaving out the finish', () => {
  const ordinary = Array.from({ length: 6 }, () => roomCard('passage'))
  expect(checkpointRange(ordinary)).toBe('5')
  expect(checkpointRange(ordinary.map(() => roomCard('hook-up')))).toBe('17')
  expect(checkpointRange([roomCard('hook-down'), roomCard('zigzag'), roomCard('random')])).toBe('6–8')
  expect(roomSummary(startRooms(35).plan, 'en')).toBe('2 rooms · 1 checkpoint')
  expect(roomSummary(startRooms(35).plan, 'fr')).toBe('2 salles · 1 point de contrôle')
})

it('preserves the original when editing, and follows a moved room and its settings', () => {
  const start = { route: startRooms(42), index: 0 }
  const original = structuredClone(start)
  expect(editRooms(start, 'remove', 6)).toBeUndefined()
  expect(editRooms(start, 'earlier', 6)).toBeUndefined()
  expect(editRooms(start, 'duplicate', 2)).toBeUndefined()
  expect(editRooms(start, { insert: 'hall' }, 2)).toBeUndefined()
  expect(editRooms(start, { kind: 'shaft-down' }, 3)).toBeUndefined()
  expect(editRooms(start, { difficulty: 'easy' }, 3)).toBeUndefined()
  expect(editRooms(start, { hazard: 'none' }, 3)).toBeUndefined()
  const hard = editRooms(start, { difficulty: 'hard' }, 3)!
  const ice = editRooms(hard, { hazard: 'ice' }, 3)!
  const twin = editRooms(ice, 'duplicate', 3)!
  const [a, b] = twin.route.plan
  expect(a.stamp).not.toBe(b.stamp)
  expect({ ...b, stamp: a.stamp }).toEqual(a)
  const turn = editRooms(twin, { kind: 'hook-up' }, 3)!
  expect(turn.route.plan[1]).toEqual({ ...b, kind: 'hook-up', hazard: 'ice', difficulty: 'hard' })
  const moved = editRooms(turn, 'later', 3)!
  expect(moved.index).toBe(2)
  expect(moved.route.plan[2]).toBe(turn.route.plan[1])
  expect(editRooms(moved, 'earlier', 3)).toEqual(turn)
  const shuffled = editRooms(moved, 'shuffle', 3)!
  expect(shuffled.route.plan[shuffled.index]).toBe(moved.route.plan[2])
  expect(shuffled.route.plan).not.toEqual(moved.route.plan)
  const short = editRooms(moved, 'remove', 3)!
  expect(short.route).toEqual(ice.route)
  const longer = editRooms(short, { insert: 'cavern' }, 3)!
  expect(longer.index).toBe(2)
  expect(validCourse({ style: 'custom', route: longer.route })).toBe(true)
  expect(start).toEqual(original)
})

it('keeps only an editable course and tolerates blocked or damaged browser storage', () => {
  let raw = ''
  vi.stubGlobal('localStorage', { getItem: () => raw, setItem: (_: string, value: string) => { raw = value } })
  const route = startRooms(5)
  expect(saveRooms(route)).toBe(true)
  expect(savedRooms()).toEqual(route)
  expect(savedRooms()?.plan[0]).not.toBe(route.plan[0])
  raw = JSON.stringify({ ...route, rooms: 7 })
  expect(savedRooms()).toBeUndefined()
  raw = 'invalid'
  expect(savedRooms()).toBeUndefined()
  vi.stubGlobal('localStorage', undefined)
  expect(saveRooms(route)).toBe(false)
  expect(savedRooms()).toBeUndefined()
})
