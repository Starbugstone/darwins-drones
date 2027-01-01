import type { Lang } from '../types'
import { rewards, type Reward } from '../setup/config'

/** [English, French]. The French ones already hold the spaces that never break. */
export type Text = readonly [en: string, fr: string]
export const inLang = (text: Text, lang: Lang) => text[lang === 'fr' ? 1 : 0]

export const groups = {
  gates: { name: ['Gates', 'Portes'], long: ['Gates', 'Portes'], color: '#6de8ff', sky: '#2a74a6' },
  safety: { name: ['Safety', 'Prudence'], long: ['Safety', 'Prudence'], color: '#ff9db4', sky: '#8b4c8c' },
  speed: { name: ['Speed', 'Vitesse'], long: ['Speed and distance', 'Vitesse et distance'], color: '#ffc95c', sky: '#b0663f' },
  jets: { name: ['Jets', 'Propulseurs'], long: ['Jets', 'Propulseurs'], color: '#b9a4ff', sky: '#5a4cb0' },
  fun: { name: ['Fun', 'Pour rire'], long: ['Just for fun', 'Juste pour rire'], color: '#7affcf', sky: '#23808a' },
} as const satisfies Record<string, { name: Text; long: Text; color: string; sky: string }>
export type Group = keyof typeof groups
export const groupNames = Object.keys(groups) as Group[]

export const parts = {
  flight: { name: ['Race', 'Course'], long: ['How far and how fast?', 'Jusqu’où et à quelle vitesse ?'], groups: ['speed'] },
  safety: { ...groups.safety, groups: ['safety'] },
  control: { name: ['Control', 'Pilotage'], long: ['Precision and control', 'Précision et pilotage'], groups: ['gates', 'jets'] },
} as const satisfies Record<string, { name: Text; long: Text; groups: readonly Group[] }>
export type Part = keyof typeof parts
export const partNames = Object.keys(parts) as Part[]

interface Slider {
  group: Group
  /** What the engine gives or takes at ×1. The points for how she flies are in setup/extras.ts.
   * verification/correct compares both with score.rs. */
  points?: number
  per: Text
  /** Other words below zero. */
  minus?: Text
  /** Below zero it pays for the opposite instead of charging. */
  both?: true
}
export const sliders: Record<Reward, Slider> = {
  checkpoint: { group: 'gates', points: 200, per: ['shared between all gates', 'à partager entre toutes les portes'] },
  centre: { group: 'gates', per: ['at most, the closer to the middle the more', 'au maximum, selon sa précision'] },
  damage: { group: 'safety', points: -.5, per: ['per health point lost', 'par PV perdu'] },
  health: { group: 'safety', points: .5, per: ['per health point left at the flag', 'par PV restant au drapeau'] },
  loss: { group: 'safety', points: -60, per: ['if her health runs out', 'si elle n’a plus de PV'] },
  near: { group: 'safety', per: ['per second near a wall', 'par seconde près d’une paroi'] },
  finish: { group: 'speed', points: 1000, per: ['for reaching the flag', 'pour le drapeau atteint'] },
  progress: { group: 'speed', points: 500, per: ['for the whole way, a part for a part', 'pour tout le trajet, une part pour une partie'] },
  time: { group: 'speed', points: -.5, per: ['per second', 'par seconde'] },
  idle: { group: 'speed', per: ['per second standing still', 'par seconde sur place'] },
  detour: { group: 'speed', per: ['at most, for the way she flew too far', 'au maximum, selon le chemin fait en trop'] },
  up: { group: 'jets', per: ['per second at full power', 'par seconde à pleine puissance'] },
  down: { group: 'jets', per: ['per second at full power', 'par seconde à pleine puissance'] },
  left: { group: 'jets', per: ['per second at full power', 'par seconde à pleine puissance'] },
  right: { group: 'jets', per: ['per second at full power', 'par seconde à pleine puissance'] },
  jumpy: { group: 'jets', per: ['per change from off to full power', 'par passage de l’arrêt à la pleine puissance'] },
  height: { group: 'fun', both: true, per: ['at most, for flying in the upper half', 'au maximum, pour voler dans la moitié haute'], minus: ['at most, for flying in the lower half', 'au maximum, pour voler dans la moitié basse'] },
  dance: { group: 'fun', per: ['per little hop', 'par petit saut'] },
}
export const cardsIn = (part: Part) => cards.filter(card => (parts[part].groups as readonly Group[]).includes(card.group))
export const slidersOf = (group: Group) => rewards.filter(key => sliders[key].group === group)

export type Measure = 'far' | 'finished' | 'gates' | 'middle' | 'lost' | 'near' | 'time' | 'jets' | 'jumpy'
type Sign = readonly [Measure, 1 | -1]

export interface Face {
  /** Steps from the usual value. The steps of all cards add up. */
  moves: Partial<Record<Reward, number>>
  short: Text
  say: Text
  pays: Text
  learn: Text
  cheat: Text
  you: Text
  /** What shows after a training whether she does what the card asks for, and which way that goes. */
  measure: Measure
  want: 1 | -1
  /** Trained bots followed it on courses they had mastered, and not on a fully random one. */
  known?: true
  /** The gates of First flight are as high as the cave, so they have no middle. */
  gate?: true
  /** Another way to earn its points, or not to lose any. Only reported when every sign of it was measured. */
  trick?: { signs: readonly Sign[]; what: Text }
}
export interface Card {
  id: string
  group: Group
  /** What Pip does when she gets it. */
  react: 'cheer' | 'admire' | 'boop' | 'twirl' | 'wave' | 'stretch'
  name: Text
  compact: Text
  /** Pip after a training that did what the card asks for. */
  after: Text
  face: Face
}

export const cards: readonly Card[] = [
  {
    id: 'far', group: 'speed', react: 'stretch',
    name: ['Go further', 'Aller plus loin'],
    compact: ['Further', 'Trajet'],
    after: ['Look how far I got!', 'Vous avez vu jusqu’où je suis allée ?'],
    face: {
      moves: { progress: 2, idle: .5 },
      short: ['Reward progress even on a failed run', 'Chaque mètre compte, même en cas d’échec'],
      say: ['A little further each time!', 'Un peu plus loin à chaque fois !'],
      pays: ['Triples the points for progress and charges for standing still.', 'Triple les points de progression et fait payer le sur-place.'],
      learn: ['Try this when she gets stuck early. Even a small gain helps a pilot become a parent.', 'À essayer si elle bloque au début. Même un petit progrès aide un pilote à être choisi.'],
      cheat: ['She can race ahead and crash. She keeps the points for the ground she covered.', 'Elle peut foncer puis s’écraser. Elle garde les points du trajet parcouru.'],
      you: ['You rewarded progress and charged for standing still.', 'Vous avez récompensé la progression et fait payer le sur-place.'],
      measure: 'far', want: 1,
      trick: { signs: [['far', 1], ['lost', 1]], what: ['She gets further but loses more health.', 'Elle va plus loin mais perd plus de PV.'] },
    },
  },
  {
    id: 'flag', group: 'speed', react: 'cheer',
    name: ['Reach the flag', 'Viser le drapeau'],
    compact: ['Flag', 'But'],
    after: ['More flags!', 'Encore des drapeaux !'],
    face: {
      moves: { finish: 2 },
      short: ['Triple the finish bonus', 'Tripler le bonus d’arrivée'],
      say: ['One gate at a time, all the way!', 'Porte après porte, jusqu’au bout !'],
      pays: ['A flight that passes every gate in order and reaches the flag earns three times the usual finish bonus.', 'Un vol qui passe toutes les portes dans l’ordre et atteint le drapeau gagne trois fois le bonus d’arrivée habituel.'],
      learn: ['Try this when she gets close but misses the flag. A pilot who finishes can beat one who nearly makes it every time.', 'À essayer si elle rate le drapeau de peu. Un pilote qui termine peut battre celui qui y arrive presque à chaque fois.'],
      cheat: ['A slow finish with one health point still earns the whole bonus.', 'Même en finissant lentement avec un seul PV, elle gagne tout le bonus.'],
      you: ['You tripled the finish bonus.', 'Vous avez triplé le bonus d’arrivée.'],
      measure: 'finished', want: 1,
    },
  },
  {
    id: 'quick', group: 'speed', react: 'twirl',
    name: ['Be quick', 'Gagner du temps'],
    compact: ['Time', 'Temps'],
    after: ['Whoosh! Was that my best time?', 'Zoum ! C’était mon meilleur temps ?'],
    face: {
      moves: { time: 9 },
      short: ['Cut time on familiar caves', 'Chaque seconde coûte plus cher'],
      say: ['Hold on to your ears!', 'Accrochez-vous à vos oreilles !'],
      pays: ['Every second in the air costs ten times as much.', 'Chaque seconde de vol coûte dix fois plus.'],
      learn: ['To push early, let herself glide and brake late.', 'À pousser tôt, à se laisser glisser et à freiner tard.'],
      cheat: ['She may fly too fast. The clock also stops when she crashes.', 'Elle peut voler trop vite. Le temps s’arrête aussi quand elle s’écrase.'],
      you: ['You charged more for time.', 'Vous avez fait payer le temps plus cher.'],
      measure: 'time', want: -1, known: true,
      trick: { signs: [['time', -1], ['far', -1]], what: ['The clock also stops when she crashes. Her flights are shorter now, and she gets less far.', 'Le temps s’arrête aussi quand elle s’écrase. Ses vols sont plus courts, et elle va moins loin.'] },
    },
  },
  {
    id: 'safe', group: 'safety', react: 'wave',
    name: ['Protect HP', 'Garder ses PV'],
    compact: ['HP', 'PV'],
    after: ['Fewer scratches!', 'Moins de bosses !'],
    face: {
      moves: { damage: 2, loss: 2, health: 2 },
      short: ['Make hard hits cost more', 'Les gros chocs coûtent plus cher'],
      say: ['Easy does it!', 'Tout en douceur !'],
      pays: ['Triples the cost of damage and running out of health, and the bonus for health left at the flag.', 'Triple le coût des dégâts et de la perte du dernier PV, ainsi que le bonus de PV à l’arrivée.'],
      learn: ['Try this after a hard crash. Braking before a bend can save health.', 'À essayer après un gros choc. Freiner avant un virage peut sauver des PV.'],
      cheat: ['She can avoid damage by barely moving. Check how far she got, too.', 'Elle peut éviter les dégâts en bougeant à peine. Vérifiez aussi sa progression.'],
      you: ['You rewarded keeping health and charged more for damage.', 'Vous avez récompensé les PV restants et fait payer les dégâts plus cher.'],
      measure: 'lost', want: -1,
      trick: { signs: [['lost', -1], ['far', -1]], what: ['She loses less health but covers less ground.', 'Elle perd moins de PV mais va moins loin.'] },
    },
  },
  {
    id: 'distance', group: 'safety', react: 'boop',
    name: ['Keep your distance', 'Éviter les parois'],
    compact: ['Walls', 'Parois'],
    after: ['The walls keep coming closer. Or is that me?', 'Les parois se rapprochent. Ou alors, c’est moi ?'],
    face: {
      moves: { near: 1 },
      short: ['Spend less time near rock', 'Moins de temps près des parois'],
      say: ['Hello, rock. You stay over there.', 'Bonjour, la roche. Restez là-bas.'],
      pays: ['Every second near a wall costs points.', 'Chaque seconde près d’une paroi coûte des points.'],
      learn: ['To trust her sensors early and fly in the open.', 'À écouter ses capteurs tôt et à voler au large.'],
      cheat: ['She may hurry past the walls, so the bill stays small. Then she bumps harder.', 'Elle peut passer vite près des parois pour payer moins. Et là, elle tape plus fort.'],
      you: ['You charged for flying near walls.', 'Vous avez fait payer le vol près des parois.'],
      measure: 'near', want: -1,
      trick: { signs: [['near', -1], ['lost', 1]], what: ['Hurrying past a wall keeps the bill small. She spends less time near walls now, but loses more health.', 'Passer vite près d’une paroi coûte moins. Elle reste moins longtemps près des parois, mais elle perd plus de PV.'] },
    },
  },
  {
    id: 'aim', group: 'gates', react: 'admire',
    name: ['Aim for the middle', 'Bien viser'],
    compact: ['Aim', 'Visée'],
    after: ['Bullseye! Well, nearly.', 'En plein dans le mille ! Enfin, presque.'],
    face: {
      moves: { checkpoint: 1, centre: 1 },
      short: ['Reward gates and accurate crossings', 'Plus de points au centre des portes'],
      say: ['Right in the middle, like a dart!', 'Bien viser, comme une fléchette !'],
      pays: ['Gates pay twice as much. Passing near the middle earns extra points.', 'Les portes rapportent le double. Passer près du milieu donne un bonus.'],
      learn: ['To line up early. That leaves room on both sides.', 'À s’aligner tôt. Il reste alors de la place des deux côtés.'],
      cheat: ['She may crawl towards each gate to aim.', 'Elle peut avancer à tout petits pas vers chaque porte pour viser.'],
      you: ['You rewarded gates and accurate crossings.', 'Vous avez récompensé les portes et la précision.'],
      measure: 'middle', want: -1, known: true, gate: true,
      trick: { signs: [['time', 1], ['far', -1]], what: ['Aiming pays, and arriving can wait. She flies longer now, and gets less far.', 'Viser rapporte, et l’arrivée peut attendre. Elle vole plus longtemps, et va moins loin.'] },
    },
  },
  {
    id: 'calm', group: 'jets', react: 'admire',
    name: ['Calm moves', 'Gestes calmes'],
    compact: ['Calm', 'Calme'],
    after: ['Did you feel that? Me neither!', 'Vous avez senti quelque chose ? Moi non plus !'],
    face: {
      moves: { jumpy: 1 },
      short: ['Make fewer jet adjustments', 'Moins de coups de propulseur'],
      say: ['Smooth as moss!', 'Doux comme de la mousse !'],
      pays: ['Each time a jet changes its power, it costs a little.', 'Chaque fois qu’un propulseur change de puissance, cela coûte un peu.'],
      learn: ['To plan ahead, instead of correcting herself all the time.', 'À prévoir, au lieu de se corriger tout le temps.'],
      cheat: ['She may leave one jet on all the time. No change, no cost!', 'Elle peut laisser un propulseur toujours allumé. Pas de changement, rien à payer !'],
      you: ['You charged for changes of power.', 'Vous avez fait payer les changements de puissance.'],
      measure: 'jumpy', want: -1,
      trick: { signs: [['jumpy', -1], ['jets', 1]], what: ['A jet that stays on never changes, so there is nothing to pay. Her jets work more now, and change less.', 'Un propulseur toujours allumé ne change jamais, donc il n’y a rien à payer. Ses propulseurs travaillent plus, et changent moins.'] },
    },
  },
]

/** Trade-offs to flag before training. Neither goal cancels the other. */
export const pulls: readonly (readonly [string, string, Text])[] = [
  ['quick', 'safe', ['Braking can save health but costs time.', 'Freiner préserve les PV mais prend du temps.']],
]
