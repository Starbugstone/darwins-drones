import type { Config } from '../../types'
import chamber from './chamber.webp'
import gentle from './gentle.webp'
import random from './random.webp'
import starter from './starter.webp'

export type Place = Extract<Config['style'], 'starter' | 'chamber' | 'gentle' | 'random'>
/** The caves of the simple choice, easiest first, each with a picture that the game drew. The full plan has two more. */
export const places: Record<Place, string> = { starter, chamber, gentle, random }
