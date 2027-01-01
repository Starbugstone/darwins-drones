import { courseOf, routeLength, type CourseName } from '../setup/course'
import { labels } from '../setup/labels'
import type { Config, Lang } from '../types'
import { cards, inLang, type Text } from './list'

export function courseLabel(config: Config, lang: Lang) {
  const { styles, plan } = labels[lang], { route } = config
  const name = styles[courseOf(config)].name
  return route ? name + ' · ' + routeLength(route) + ' ' + (route.version === 5 ? plan.rooms : plan).screens : name
}

// Suggestions describe a problem the player can see in a replay. Only a player changes the goals.
const tips = {
  chamber: ['aim', 'Missing high or low gates?', 'Je rate les portes décalées ?'],
  starter: ['flag', 'Nearly there?', 'J’y suis presque ?'],
  breeze: ['quick', 'Finishing with time to spare?', 'Je termine facilement ?'],
  gentle: ['calm', 'Zigzagging through turns?', 'Je zigzague dans les virages ?'],
  random: ['safe', 'Losing HP on hard landings?', 'Je perds des PV en tombant ?'],
  vertical: ['far', 'Stuck in a shaft?', 'Je bloque dans un puits ?'],
  custom: ['distance', 'Skimming the walls?', 'Je frôle les parois ?'],
} satisfies Record<CourseName, [string, ...Text]>

export function courseHint(config: Config, lang: Lang) {
  const course = courseOf(config)
  const [id, en, fr] = course === 'custom' && config.sections?.some(section => section.hazard && section.hazard !== 'none')
    ? tips.random : tips[course]
  const goal = inLang(cards.find(card => card.id === id)!.name, lang)
  return lang === 'fr' ? fr + ' Essayez « ' + goal + ' ».' : en + ' Try “' + goal + '”.'
}
