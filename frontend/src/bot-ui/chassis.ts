import type { Lang } from '../types'

export const chassis = ['pip', 'scout', 'racer', 'acrobat'] as const
export type Chassis = typeof chassis[number]

export const robots = {
  pip: {
    name: 'Pip', push: .004, response: .10, harm: 450,
    en: ['Trainer', 'A steady all-rounder. Pip loves a good bounce.'],
    fr: ['Polyvalent', 'Un vol équilibré. Pip adore faire des bonds.'],
  },
  scout: {
    name: 'Miso', push: .0032, response: .11, harm: 360,
    en: ['Scout', 'Miso lands gently. A padded rover body softens hits, but the jets are weaker.'],
    fr: ['Éclaireur', 'Miso se pose en douceur. Sa suspension amortit les chocs, mais ses jets poussent moins fort.'],
  },
  racer: {
    name: 'Zip', push: .005, response: .07, harm: 450,
    en: ['Racer', 'Zip loves long straights. Big jets push harder but take longer to change power.'],
    fr: ['Sprinteur', 'Zip adore les lignes droites. Ses gros jets poussent fort, mais la puissance change lentement.'],
  },
  acrobat: {
    name: 'Luma', push: .0038, response: .18, harm: 540,
    en: ['Acrobat', 'Luma dances through turns. Four light wings react fast but take more damage.'],
    fr: ['Acrobate', 'Luma danse dans les virages. Ses quatre ailes réagissent vite, mais supportent moins bien les chocs.'],
  },
} as const

export function bodyOf(id: unknown): Chassis {
  return typeof id === 'string' && Object.hasOwn(robots, id) ? id as Chassis : 'pip'
}

export function modelLabel(id: Chassis | undefined, lang: Lang) {
  const robot = robots[bodyOf(id)]
  return robot.name + ' · ' + robot[lang][0]
}
