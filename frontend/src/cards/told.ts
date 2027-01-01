import type { Config, Lang } from '../types'
import { steady, sure, type Change } from './changes'
import { inLang, type Face, type Text } from './list'
import { measures, words } from './words'

const number = (value: number, lang: Lang, digits: number) => value.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
export const share = (value: number, lang: Lang) => Math.round(value * 100) + (lang === 'fr' ? '\u202f%' : '%')

export interface Line { name: string; before: string; after: string; /** From 0 to 1, for the bars. */ bars: readonly [number, number]; said: string; clear: boolean }

/** Why a card has no numbers. The middle counts only where she passed a gate in both flights, and never on First flight. */
export const missing = ({ measure, gate }: Pick<Face, 'measure' | 'gate'>, style: Config['style'], lang: Lang) =>
  gate && style === 'starter' ? words[lang].open : measure === 'middle' ? words[lang].gateless : words[lang].unmeasured

/** One measured change in the player's words. */
export function line(change: Change, lang: Lang): Line {
  const { measure, before, after, way, agree, clear } = change, w = words[lang], m = measures[measure], text = (one: Text) => inLang(one, lang)
  // One digit is enough, unless it would hide a clear change.
  const digits = Math.max(before, after) >= 20 ? 0 : clear && number(before, 'en', 1) === number(after, 'en', 1) ? 2 : 1, unit = m.unit ? '\u00a0' + text(m.unit) : ''
  const show = (value: number) => m.share ? share(value, lang) : number(value, lang, digits) + unit
  // Two tiny values get short bars, however much they differ.
  const most = Math.max(1, before, after), bar = (value: number) => Math.max(.015, value / most)
  // Percent only if the mean moves the way that the caves do, and starts from something.
  const percent = Math.round(100 * Math.abs(after - before) / before)
  const plain = m.share || !(before > .05) || (after - before) * way <= 0 || percent < 1 || percent > 100
  const what = plain ? text(way > 0 ? m.more ?? [words.en.more, words.fr.more] : m.less ?? [words.en.less, words.fr.less]) : w.percent(number(percent, lang, 0), way > 0)
  let said: string
  if (change.switched) {
    const { gained, lost } = change.switched
    said = (clear ? '' : gained || lost ? w.vague + ' ' : '') + w.switches(gained, lost, change.caves - gained - lost)
  } else if (steady(change)) {
    said = before === after ? w.equal : w.small
  } else if (change.atLimit) {
    const remaining = change.caves - change.atLimit
    said = w.atLimit(change.atLimit) + (remaining ? ' ' + (clear ? w.remaining(what, agree, remaining) : w.vague) : '')
  } else {
    said = clear ? w.clear(what, agree) : agree && agree < sure ? w.unclear(agree) : w.vague
  }
  return {
    name: text(m.name), before: show(before), after: show(after), bars: [bar(before), bar(after)], clear,
    said,
  }
}

/** Green looks like a success. A clear change the other way is none, so it stays plain. */
export const tone = (clear: boolean, wanted: boolean) => !clear ? 'unsure' : wanted ? 'sure good' : 'sure'
