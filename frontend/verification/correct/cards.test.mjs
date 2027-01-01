import { expect, it } from 'vitest'
import { cards, groups, sliders } from '../../src/cards/list.ts'
import { extraPoints } from '../../src/setup/extras.ts'
import { read } from './sources.mjs'

const guide = 'docs/training/evolution.md'
const steps = moves => Object.entries(moves).map(([key, step]) => `\`${key}\` ${step > 0 ? '+' : '−'}${Math.abs(step)}`).join(', ')
const rows = cards.map(({ name, group, faces }) =>
  `| **${name[0]}** | ${groups[group].long[0]} | ${faces.map(({ side, moves }) => (side ? side[0] + ': ' : '') + steps(moves)).join('. ')} |`)

it(guide + ' lists every card with the steps that the game gives it', () => {
  const text = read(guide)
  const table = text.slice(text.indexOf('| Card | Group | Steps |')).split('\n\n')[0].split('\n').slice(2)
  expect(table, 'Copy these rows into ' + guide).toEqual(rows)
})

it('the sliders give the points of the usual rewards', () => {
  const path = 'engine/experiment/src/score.rs', score = read(path)
  const shown = Object.entries(sliders).filter(([key]) => !(key in extraPoints)).map(([key, { points }]) => [key, points])
  // The engine counts the time in milliseconds and the players in seconds.
  const paid = shown.map(([key]) => [key, Number(score.match(new RegExp(`\\bweights\\.${key} \\* (-?[\\d.]+)`))?.[1]) * (key === 'time' ? 1000 : 1)])
  expect(shown, `Give the points from ${path} in frontend/src/cards/list.ts.`).toEqual(paid)
  expect(shown).toHaveLength(7)
})
