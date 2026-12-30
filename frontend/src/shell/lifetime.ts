import type { Lang } from '../guest'

/** The words after a bot's lifetime total. French also uses the singular for zero. */
export function lifetimeWords(total: number, lang: Lang, short = false) {
  if (lang === 'fr') return short ? 'gén. au total' : (total < 2 ? 'génération' : 'générations') + ' au total'
  return 'lifetime ' + (short ? 'gen' : 'generation') + (total === 1 ? '' : 's')
}
