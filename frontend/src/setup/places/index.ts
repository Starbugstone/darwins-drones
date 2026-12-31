import type { CourseName } from '../course'
import chamber from './chamber.webp'
import gentle from './gentle.webp'
import random from './random.webp'
import starter from './starter.webp'
import vertical from './vertical.webp'

export type Place = Extract<CourseName, 'starter' | 'chamber' | 'gentle' | 'random' | 'vertical'>
/** The caves of the simple choice, easiest first, each with a picture that the game drew. The full plan has two more. */
export const places: Record<Place, string> = { starter, chamber, gentle, random, vertical }
