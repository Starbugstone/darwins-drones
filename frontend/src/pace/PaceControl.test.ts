import { expect, test } from 'vitest'
import { h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import PaceControl from '../components/PaceControl.vue'

test.each([
  ['en', 'Training pace', 'Eco', 'Balanced', 'pilot count', 'Maximum turns off live graphics'],
  ['fr', 'Rythme d’entraînement', 'Éco', 'Équilibré', 'nombre de pilotes', 'Maximum coupe l’affichage en direct'],
] as const)('shows the pace and its effects in %s', async (lang, label, eco, balanced, pilots, graphics) => {
  const html = await renderToString(h(PaceControl, { lang, pace: 'balanced' }))
  expect(html).toContain(label)
  const options = [...html.matchAll(/<option value="([^"]+)"([^>]*)>([^<]+)/g)]
  expect(options.map(([, value, , name]) => [value, name])).toEqual([
    ['eco', eco], ['balanced', balanced], ['performance', 'Performance'], ['maximum', 'Maximum'],
  ])
  expect(options.filter(([, , attrs]) => attrs.includes('selected')).map(([, value]) => value))
    .toEqual(['balanced'])
  expect(html).toContain(pilots)
  expect(html).toContain(graphics)
  const hint = html.match(/aria-describedby="([^"]+)"/)?.[1]
  expect(html).toContain(`<p id="${hint}"`)
})
