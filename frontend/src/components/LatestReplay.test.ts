import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { groupNote } from '../bot-ui/group'
import LatestReplay from './LatestReplay.vue'

const room = (html: string) => html.match(/<span class="room" aria-hidden="true"[^>]*>([^<]*)<\/span>/)?.[1]

it.each([
  ['en', true, 'Show latest group · Gen'], ['fr', true, 'Voir le dernier groupe · Gén.'],
  ['en', false, 'Load latest replay · Gen'], ['fr', false, 'Charger la dernière rediffusion · Gén.'],
] as const)('offers a newer recording in the place its note held (%s, group %s)', async (lang, group, label) => {
  const note = groupNote(lang, 12, 12, true, true)!
  const show = (generation?: number) => renderToString(h(LatestReplay, { lang, group, generation, last: 100 }, () => h('span', note)))
  const before = await show()
  expect(before).toContain(note)
  expect(before).not.toContain('<button')
  const after = await show(13)
  expect(after).not.toContain(note)
  expect(after).toMatch(new RegExp(`<button[^>]* data-generation="13" aria-disabled="false"[^>]*>\\s*${label} 13\\s*</button>`))
  // The row already has room for the longest label of the level, hidden from screen readers too.
  expect(room(before)).toBe(label + ' 100')
  expect(room(after)).toBe(label + ' 100')
})

it('says why the group on screen is not the newest or the size the player asked for', () => {
  expect(groupNote('en', 12, 12, true, false)).toBeUndefined()
  expect(groupNote('en', 12, 12, true, true)).toBe('Flight from an earlier generation')
  expect(groupNote('fr', 12, 12, true, true)).toBe('Vol d’une génération précédente')
  // The player's own request comes first.
  expect(groupNote('en', 12, 24, true, true)).toBe('Requested for next group · 24')
  expect(groupNote('fr', 12, 24, true, true)).toBe('Demandé pour le prochain groupe · 24')
  expect(groupNote('en', 12, 24, false, true)).toBe('Next run · 24')
  expect(groupNote('fr', 12, 24, false, true)).toBe('Au prochain essai · 24')
})

// Only a browser can measure the row. This stops one half of the layout from being dropped or moved to another screen size.
it('reserves the row and the button in the same wide layout', () => {
  const wide = (path: string) =>
    readFileSync(new URL(path, import.meta.url), 'utf8').split('@media (min-width: 60.01rem) and (min-height: 33.01rem) {')[1]
  expect(wide('../Training.vue')).toContain('grid-template: repeat(2, minmax(1.05rem, auto)) / minmax(0, 1fr) auto;')
  expect(wide('../Training.vue')).toContain('.newest { grid-area: 1 / 2 / span 2; }')
  expect(wide('./LatestReplay.vue')).toContain('.room { display: block; visibility: hidden; white-space: nowrap; }')
})

it('keeps the replay button at least 44 px tall on phones and touch screens, with room for it in the row', () => {
  const touch = (path: string) =>
    readFileSync(new URL(path, import.meta.url), 'utf8').split('and (any-pointer: coarse) {')[1]
  expect(readFileSync(new URL('./LatestReplay.vue', import.meta.url), 'utf8')).toContain('\nbutton { min-height: 2.75rem;')
  expect(touch('./LatestReplay.vue')).toContain('button { min-height: 2.75rem; }')
  // Two lines of 1.375rem hold the 2.75rem button.
  expect(touch('../Training.vue')).toContain('grid-template-rows: repeat(2, minmax(1.375rem, auto));')
})
