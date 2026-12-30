import type { Lang, Look } from '../guest'
import { shownLook } from '../workshop/entitlements'

// Workshop names belong to the guest profile. Only copy the cosmetic choices
// onto a bot, whose name and checkpoint identity are managed independently.
export function namedLook(name: string, look?: Look): Look {
  return {
    name,
    palette: look?.palette ?? 'sunrise',
    expression: look?.expression ?? 'smile',
    accessory: look?.accessory ?? 'none',
  }
}

export function sameAppearance(a: Look, b: Look) {
  return a.palette === b.palette && a.expression === b.expression && a.accessory === b.accessory
}

// Older browser saves always belong to the guest library.
export function guestLook(name: string, look?: Look) {
  return shownLook(namedLook(name, look), { entitlements: { status: 'guest' } })
}

export function portraitLabel(look: Look, lang: Lang) {
  const words: Record<string, string> = lang === 'fr' ? {
    sunrise: 'Aurore', lagoon: 'Lagon', orchid: 'Orchidée', mint: 'Menthe',
    none: 'sans accessoire', beret: 'béret', bow: 'nœud', crown: 'couronne',
    scarf: 'écharpe bleue rayée', goggles: 'lunettes de vol', laurel: 'couronne de laurier',
    smile: 'sourire', wink: 'clin d’œil', wow: 'surprise',
  } : {
    sunrise: 'Sunrise', lagoon: 'Lagoon', orchid: 'Orchid', mint: 'Mint',
    none: 'no accessory', beret: 'beret', bow: 'bow', crown: 'crown',
    scarf: 'blue striped scarf', goggles: 'flight goggles', laurel: 'laurel wreath',
    smile: 'smile', wink: 'wink', wow: 'surprise',
  }
  return [look.name, words[look.palette], words[look.expression], words[look.accessory]].join(', ')
}
