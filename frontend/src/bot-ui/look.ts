import type { Lang, Look } from '../guest'
import type { BotMeta } from '../bot-store'
import { shownLook } from '../workshop/entitlements'
import { colours } from './colours'
import { bodyOf, modelLabel } from './chassis'

// Workshop names belong to the guest profile. Only copy the cosmetic choices
// onto a bot, whose name and checkpoint identity are managed independently.
export function namedLook(name: string, look?: Look): Look {
  return {
    name,
    palette: look?.palette ?? 'sunrise',
    expression: look?.expression ?? 'smile',
    accessory: look?.accessory ?? 'none',
    ...(look?.scarf && { scarf: look.scarf }),
    ...(look?.badge && { badge: look.badge }),
    ...(look?.chassis && { chassis: bodyOf(look.chassis) }),
  }
}

// Older games let players pick a different body for the next level. Keep
// their outfit, but show the body that actually trained the saved pilots.
export function trainedLook(bot: BotMeta): Look {
  const look = namedLook(bot.name, bot.look)
  const body = bodyOf(bot.config?.chassis)
  if (bodyOf(look.chassis) !== body) look.chassis = body
  return look
}

/** A stable key for the portrait, including the defaults absent from an old save. */
export function appearanceKey(look?: Look) {
  return [bodyOf(look?.chassis), look?.palette ?? 'sunrise', look?.expression ?? 'smile',
    look?.accessory ?? 'none', look?.scarf ?? 'raspberry', look?.badge ?? 'star'].join('/')
}

export function sameAppearance(a: Look, b: Look) {
  return appearanceKey(a) === appearanceKey(b)
}

// Older browser saves always belong to the guest library.
export function guestLook(name: string, look?: Look) {
  return shownLook(namedLook(name, look), { entitlements: { status: 'guest' } })
}

export function portraitLabel(look: Look, lang: Lang) {
  const words: Record<string, string> = lang === 'fr' ? {
    none: 'sans accessoire', beret: 'béret', bow: 'nœud', crown: 'couronne',
    scarf: 'écharpe bleue rayée', goggles: 'lunettes de vol', laurel: 'couronne de laurier',
    sprout: 'pousse', daisy: 'marguerite', smile: 'sourire', wink: 'clin d’œil', wow: 'surprise', grin: 'rire',
    star: 'étoile', heart: 'cœur', bolt: 'éclair', gem: 'diamant',
  } : {
    none: 'no accessory', beret: 'beret', bow: 'bow', crown: 'crown',
    scarf: 'blue striped scarf', goggles: 'flight goggles', laurel: 'laurel wreath',
    sprout: 'sprout', daisy: 'daisy', smile: 'smile', wink: 'wink', wow: 'surprise', grin: 'grin',
    star: 'star', heart: 'heart', bolt: 'bolt', gem: 'gem',
  }
  const details = [look.name, colours.paint(look.palette)[lang], words[look.expression], words[look.accessory]]
  if (look.chassis && look.chassis !== 'pip') details.push(modelLabel(look.chassis, lang))
  if (look.scarf && look.scarf !== 'raspberry' && look.accessory !== 'scarf') {
    const scarf = colours.cloth(look.scarf)[lang].toLowerCase()
    details.push(lang === 'fr' ? 'écharpe ' + scarf : scarf + ' scarf')
  }
  if (look.badge && look.badge !== 'star') details.push(lang === 'fr' ? 'broche ' + words[look.badge] : words[look.badge] + ' pin')
  return details.join(', ')
}
