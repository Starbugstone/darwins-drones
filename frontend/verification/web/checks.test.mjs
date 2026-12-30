import { expect, it } from 'vitest'
import { checkAdvanced, checkRefused, checkRestored } from './checks.mjs'

const page = { path: '/index.html', status: 429 }
const orbit = { id: 'a1', name: 'Orbit', total: 3, integrity: 'v2:three' }
const next = { ...orbit, total: 4, integrity: 'v2:four' }

it('accepts a page that the server refused with 429', () => {
  expect(() => checkRefused(429, [page])).not.toThrow()
})

it.each([
  ['the limiter is off', 200, [{ ...page, status: 200 }]],
  ['the page is only rechecked', 200, [{ ...page, status: 304 }]],
  ['the server fails in another way', 503, [{ ...page, status: 503 }]],
  ['the server never saw the request', 429, []],
  ['the server gave another answer', 429, [{ ...page, status: 304 }]],
  ['only the script was refused', 429, [{ ...page, path: '/assets/index-a.js' }]],
  ['another file was asked for too', 429, [page, { ...page, path: '/assets/index-a.js' }]],
])('rejects a reload if %s', (_, status, requests) => {
  expect(() => checkRefused(status, requests)).toThrow()
})

it('accepts the same bot after a reload and one more generation after training', () => {
  expect(() => checkRestored(orbit, { ...orbit })).not.toThrow()
  expect(() => checkAdvanced(orbit, next)).not.toThrow()
})

it.each([
  ['an older save of the same name', { ...orbit, total: 2, integrity: 'v2:two' }],
  ['another bot with the same name and total', { ...orbit, id: 'b2' }],
  ['a different network with the same total', { ...orbit, integrity: 'v2:other' }],
  ['a save that has already moved on', next],
])('rejects %s after a reload', (_, after) => {
  expect(() => checkRestored(orbit, after)).toThrow('The saved bot changed')
})

it('rejects a comparison with no save behind it', () => {
  expect(() => checkRestored({ total: 0 }, { total: 0 })).toThrow('No bot was saved')
})

it.each([
  ['nothing new', orbit, 'exactly one generation'],
  ['two generations', { ...next, total: 5 }, 'exactly one generation'],
  ['a restart from an older save', { ...next, total: 3 }, 'exactly one generation'],
  ['another bot of the same name', { ...next, id: 'b2' }, 'Another bot'],
  ['a count without a new save', { ...next, integrity: orbit.integrity }, 'not saved'],
])('rejects training that gives %s', (_, after, message) => {
  expect(() => checkAdvanced(orbit, after)).toThrow(message)
})
