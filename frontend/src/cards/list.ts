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

/** The cards lie in fewer parts than the sliders, because most groups have only one card. */
export const parts = {
  flight: { name: ['Flight', 'Vol'], long: ['How she flies', 'Sa façon de voler'], groups: ['gates', 'safety', 'speed'] },
  jets: { ...groups.jets, groups: ['jets'] },
  fun: { ...groups.fun, groups: ['fun'] },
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

export type Measure = 'far' | 'middle' | 'lost' | 'near' | 'time' | 'still' | 'jets' | 'up' | 'down' | 'right' | 'jumpy' | 'high' | 'low' | 'bobs'
type Sign = readonly [Measure, 1 | -1]

/** One side of a card, or the whole card if it has only one. */
export interface Face {
  mark: '' | '-' | '+'
  side?: Text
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
  react: 'cheer' | 'admire' | 'boop' | 'twirl' | 'wish' | 'wave' | 'stretch'
  silly?: true
  name: Text
  /** Pip after a training that did what the card asks for. */
  after: Text
  faces: readonly [Face] | readonly [Face, Face]
}

const waits: readonly Sign[] = [['still', 1], ['far', -1]]
/** For the jets that pay. */
const leans = (jet: Measure): Face['trick'] => ({
  signs: [[jet, 1], ['near', 1]],
  what: ['Pushing against a wall earns points too. She uses this jet more now, and spends more time near a wall.', 'Pousser contre une paroi rapporte aussi des points. Elle utilise plus ce propulseur, et reste plus longtemps près d’une paroi.'],
})

/** Only cards that did what they say when trained bots tried them. docs/training/evolution.md has the results. The other
 * rewards are sliders in the full plan. */
export const cards: readonly Card[] = [
  {
    id: 'middle', group: 'gates', react: 'admire',
    name: ['Through the middle', 'Bien au milieu'],
    after: ['Bullseye! Well, nearly.', 'En plein dans le mille ! Enfin, presque.'],
    faces: [{
      mark: '', moves: { centre: 1 },
      short: ['The middle of a gate pays', 'Le milieu des portes rapporte'],
      say: ['Right in the middle, like a dart!', 'Bien au milieu, comme une fléchette !'],
      pays: ['The closer she passes to the middle of a gate, the more she earns.', 'Plus elle passe près du milieu d’une porte, plus elle gagne.'],
      learn: ['To line up early. That leaves room on both sides.', 'À s’aligner tôt. Il reste alors de la place des deux côtés.'],
      cheat: ['She may crawl towards each gate to aim.', 'Elle peut avancer à tout petits pas vers chaque porte pour viser.'],
      you: ['You paid for the middle of the gates.', 'Vous avez récompensé le milieu des portes.'],
      measure: 'middle', want: -1, known: true, gate: true,
      trick: { signs: [['time', 1], ['far', -1]], what: ['Aiming pays, and arriving can wait. She flies longer now, and gets less far.', 'Viser rapporte, et l’arrivée peut attendre. Elle vole plus longtemps, et va moins loin.'] },
    }],
  },
  {
    id: 'distance', group: 'safety', react: 'boop',
    name: ['Keep your distance', 'Garde ses distances'],
    after: ['The walls keep coming closer. Or is that me?', 'Les parois se rapprochent. Ou alors, c’est moi ?'],
    faces: [{
      mark: '', moves: { near: 1 },
      short: ['Being near a wall costs', 'Frôler une paroi coûte'],
      say: ['Hello, rock. You stay over there.', 'Bonjour, la roche. Restez là-bas.'],
      pays: ['Every second near a wall costs points.', 'Chaque seconde près d’une paroi coûte des points.'],
      learn: ['To trust her sensors early and fly in the open.', 'À écouter ses capteurs tôt et à voler au large.'],
      cheat: ['She may hurry past the walls, so the bill stays small. Then she bumps harder.', 'Elle peut passer vite près des parois pour payer moins. Et là, elle tape plus fort.'],
      you: ['You charged for flying near walls.', 'Vous avez fait payer le vol près des parois.'],
      measure: 'near', want: -1,
      trick: { signs: [['near', -1], ['lost', 1]], what: ['Hurrying past a wall keeps the bill small. She spends less time near walls now, but loses more health.', 'Passer vite près d’une paroi coûte moins. Elle reste moins longtemps près des parois, mais elle perd plus de PV.'] },
    }],
  },
  {
    id: 'quick', group: 'speed', react: 'twirl',
    name: ['Be quick', 'File à l’arrivée'],
    after: ['Whoosh! Was that my best time?', 'Zoum ! C’était mon meilleur temps ?'],
    faces: [{
      mark: '', moves: { time: 9 },
      short: ['Every second costs 10 times more', 'Chaque seconde coûte 10 fois plus'],
      say: ['Hold on to your ears!', 'Accrochez-vous à vos oreilles !'],
      pays: ['Every second in the air costs ten times as much.', 'Chaque seconde de vol coûte dix fois plus.'],
      learn: ['To push early, let herself glide and brake late.', 'À pousser tôt, à se laisser glisser et à freiner tard.'],
      cheat: ['She may fly too fast. The clock also stops when she crashes.', 'Elle peut voler trop vite. Le temps s’arrête aussi quand elle s’écrase.'],
      you: ['You charged more for time.', 'Vous avez fait payer le temps plus cher.'],
      measure: 'time', want: -1, known: true,
      trick: { signs: [['time', -1], ['far', -1]], what: ['The clock also stops when she crashes. Her flights are shorter now, and she gets less far.', 'Le temps s’arrête aussi quand elle s’écrase. Ses vols sont plus courts, et elle va moins loin.'] },
    }],
  },
  {
    id: 'up', group: 'jets', react: 'wish',
    name: ['Up jet', 'Propulseur haut'],
    after: ['I thought about every push!', 'J’ai réfléchi à chaque poussée !'],
    faces: [{
      mark: '-', side: ['Less', 'Moins'], moves: { up: -1 },
      short: ['Using it costs', 'L’utiliser coûte'],
      say: ['Up? Only if I must.', 'Vers le haut ? Seulement s’il le faut.'],
      pays: ['Using the jet that pushes her up costs points.', 'Utiliser le propulseur qui la pousse vers le haut coûte des points.'],
      learn: ['To climb with one short push and then glide.', 'À monter d’une petite poussée, puis à glisser.'],
      cheat: ['She may let the floor bounce her up instead.', 'Elle peut compter sur le sol pour rebondir.'],
      you: ['You charged for her up jet.', 'Vous avez fait payer son propulseur haut.'],
      measure: 'up', want: -1,
    }, {
      mark: '+', side: ['More', 'Plus'], moves: { up: 1 },
      short: ['Using it pays', 'L’utiliser rapporte'],
      say: ['Up, up and up!', 'Plus haut, plus haut !'],
      pays: ['Using the jet that pushes her up earns points.', 'Utiliser le propulseur qui la pousse vers le haut rapporte des points.'],
      learn: ['To climb early, well before a slope.', 'À monter tôt, bien avant une pente.'],
      cheat: ['She may push against the roof and still earn points.', 'Elle peut pousser contre le plafond et gagner quand même des points.'],
      you: ['You paid for her up jet.', 'Vous avez récompensé son propulseur haut.'],
      measure: 'up', want: 1, trick: leans('up'),
    }],
  },
  {
    id: 'down', group: 'jets', react: 'wish',
    name: ['Down jet', 'Propulseur bas'],
    after: ['Down is a direction too!', 'Le bas, c’est aussi une direction !'],
    faces: [{
      mark: '-', side: ['Less', 'Moins'], moves: { down: -1 },
      short: ['Using it costs', 'L’utiliser coûte'],
      say: ['Down? I’ll just float.', 'Vers le bas ? Je vais flotter.'],
      pays: ['Using the jet that pushes her down costs points.', 'Utiliser le propulseur qui la pousse vers le bas coûte des points.'],
      learn: ['To climb only as much as she needs. Nothing pulls her down here, so every climb must be stopped.', 'À ne monter que ce qu’il faut. Ici, rien ne la tire vers le bas, donc toute montée doit être arrêtée.'],
      cheat: ['She may let the roof stop her.', 'Elle peut laisser le plafond l’arrêter.'],
      you: ['You charged for her down jet.', 'Vous avez fait payer son propulseur bas.'],
      measure: 'down', want: -1,
    }, {
      mark: '+', side: ['More', 'Plus'], moves: { down: 1 },
      short: ['Using it pays', 'L’utiliser rapporte'],
      say: ['Diving!', 'Je plonge !'],
      pays: ['Using the jet that pushes her down earns points.', 'Utiliser le propulseur qui la pousse vers le bas rapporte des points.'],
      learn: ['To stop a climb early.', 'À arrêter une montée tôt.'],
      cheat: ['She may press herself to the floor and still earn points.', 'Elle peut se coller au sol et gagner quand même des points.'],
      you: ['You paid for her down jet.', 'Vous avez récompensé son propulseur bas.'],
      measure: 'down', want: 1, known: true, trick: leans('down'),
    }],
  },
  {
    id: 'right', group: 'jets', react: 'wish',
    name: ['Right jet', 'Propulseur droit'],
    after: ['One push, and off I go!', 'Une poussée, et c’est parti !'],
    faces: [{
      mark: '-', side: ['Less', 'Moins'], moves: { right: -1 },
      short: ['Using it costs', 'L’utiliser coûte'],
      say: ['A little push, then I glide.', 'Une petite poussée, et je glisse.'],
      pays: ['Using the jet that pushes her to the right costs points.', 'Utiliser le propulseur qui la pousse vers la droite coûte des points.'],
      learn: ['That one push is enough, because nothing slows her down.', 'Qu’une seule poussée suffit, car rien ne la ralentit.'],
      cheat: ['She may hardly start at all.', 'Elle peut à peine démarrer.'],
      you: ['You charged for her right jet.', 'Vous avez fait payer son propulseur droit.'],
      measure: 'right', want: -1,
    }, {
      mark: '+', side: ['More', 'Plus'], moves: { right: 2 },
      short: ['Using it pays', 'L’utiliser rapporte'],
      say: ['Onwards!', 'En avant !'],
      pays: ['Using the jet that pushes her to the right earns points.', 'Utiliser le propulseur qui la pousse vers la droite rapporte des points.'],
      learn: ['To keep up her speed.', 'À garder de la vitesse.'],
      cheat: ['She may push against a wall and still earn points.', 'Elle peut pousser contre une paroi et gagner quand même des points.'],
      you: ['You paid for her right jet.', 'Vous avez récompensé son propulseur droit.'],
      measure: 'right', want: 1, known: true, trick: leans('right'),
    }],
  },
  {
    id: 'rest', group: 'jets', react: 'wave',
    name: ['Rests her jets', 'Repose ses propulseurs'],
    after: ['One push, and I float!', 'Une poussée, et je flotte !'],
    faces: [{
      mark: '', moves: { up: -.4, down: -.4, left: -.4, right: -.4 },
      short: ['Every push costs', 'Chaque poussée coûte'],
      say: ['Wheee! Look, no jets!', 'Youhou ! Regardez, sans propulseurs !'],
      pays: ['Using any of her four jets costs points.', 'Utiliser un de ses quatre propulseurs coûte des points.'],
      learn: ['To push once and glide on, as in space.', 'À pousser une fois, puis à glisser, comme dans l’espace.'],
      cheat: ['She may wait at the start. Waiting costs almost nothing.', 'Elle peut attendre au départ. Attendre ne coûte presque rien.'],
      you: ['You charged for her jets.', 'Vous avez fait payer ses propulseurs.'],
      measure: 'jets', want: -1,
      trick: { signs: waits, what: ['Waiting costs almost nothing. She stands still longer now, and gets less far.', 'Attendre ne coûte presque rien. Elle reste plus longtemps sur place, et va moins loin.'] },
    }],
  },
  {
    id: 'calm', group: 'jets', react: 'admire',
    name: ['Calm moves', 'Gestes calmes'],
    after: ['Did you feel that? Me neither!', 'Vous avez senti quelque chose ? Moi non plus !'],
    faces: [{
      mark: '', moves: { jumpy: 1 },
      short: ['Each change of power costs', 'Chaque changement de puissance coûte'],
      say: ['Smooth as moss!', 'Doux comme de la mousse !'],
      pays: ['Each time a jet changes its power, it costs a little.', 'Chaque fois qu’un propulseur change de puissance, cela coûte un peu.'],
      learn: ['To plan ahead, instead of correcting herself all the time.', 'À prévoir, au lieu de se corriger tout le temps.'],
      cheat: ['She may leave one jet on all the time. No change, no cost!', 'Elle peut laisser un propulseur toujours allumé. Pas de changement, rien à payer !'],
      you: ['You charged for changes of power.', 'Vous avez fait payer les changements de puissance.'],
      measure: 'jumpy', want: -1,
      trick: { signs: [['jumpy', -1], ['jets', 1]], what: ['A jet that stays on never changes, so there is nothing to pay. Her jets work more now, and change less.', 'Un propulseur toujours allumé ne change jamais, donc il n’y a rien à payer. Ses propulseurs travaillent plus, et changent moins.'] },
    }],
  },
  {
    id: 'height', group: 'fun', react: 'wish',
    name: ['Flies high or low', 'Vole haut ou bas'],
    after: ['What a view!', 'Quelle vue !'],
    faces: [{
      mark: '+', side: ['High', 'Haut'], moves: { height: 1 },
      short: ['The upper half pays', 'Le haut rapporte'],
      say: ['Up to the bats!', 'Tout là-haut, avec les chauves-souris !'],
      pays: ['Flying through the upper half of the cave earns points. Waiting there doesn’t.', 'Voler dans la moitié haute de la grotte rapporte des points. Y attendre ne rapporte rien.'],
      learn: ['A habit you can often see. Watch her climb!', 'Une habitude qui se voit souvent. Regardez-la monter !'],
      cheat: ['She may scrape along the roof.', 'Elle peut racler le plafond.'],
      you: ['You paid for flying high.', 'Vous avez récompensé le vol en hauteur.'],
      measure: 'high', want: 1,
    }, {
      mark: '-', side: ['Low', 'Bas'], moves: { height: -1 },
      short: ['The lower half pays', 'Le bas rapporte'],
      say: ['Down to the mushrooms!', 'Tout en bas, avec les champignons !'],
      pays: ['Flying through the lower half of the cave earns points. Waiting there doesn’t.', 'Voler dans la moitié basse de la grotte rapporte des points. Y attendre ne rapporte rien.'],
      learn: ['A habit you can often see. Watch her dive!', 'Une habitude qui se voit souvent. Regardez-la descendre !'],
      cheat: ['She may scrape along the floor.', 'Elle peut racler le sol.'],
      you: ['You paid for flying low.', 'Vous avez récompensé le vol en bas.'],
      measure: 'low', want: 1,
    }],
  },
  {
    id: 'lazy', group: 'fun', react: 'stretch', silly: true,
    name: ['Lazy day', 'Jour de paresse'],
    after: ['Best. Training. Ever.', 'Le meilleur entraînement de ma vie.'],
    faces: [{
      mark: '', moves: { idle: -3 },
      short: ['Standing still pays', 'Rester sur place rapporte'],
      say: ['Points for doing nothing? Deal!', 'Des points pour ne rien faire ? D’accord !'],
      pays: ['Every second in one place earns points.', 'Chaque seconde sur place rapporte des points.'],
      learn: ['Exactly what you pay for. Try it once: it shows why the points matter so much.', 'Exactement ce que vous récompensez. Essayez une fois : vous verrez pourquoi les points comptent autant.'],
      cheat: ['It isn’t even cheating. This card asks her to stay where she is.', 'Ce n’est même pas tricher. La carte lui demande de rester où elle est.'],
      you: ['You paid for standing still.', 'Vous avez récompensé le sur-place.'],
      measure: 'still', want: 1, known: true,
      trick: { signs: waits, what: ['Standing still pays, and she does exactly that. She gets less far now.', 'Rester sur place rapporte, et c’est exactement ce qu’elle fait. Elle va moins loin.'] },
    }],
  },
  {
    id: 'dance', group: 'fun', react: 'cheer', silly: true,
    name: ['Little dance', 'Petite danse'],
    after: ['Flag? What flag? La la laaa!', 'Un drapeau ? Quel drapeau ? La la laaa !'],
    faces: [{
      mark: '', moves: { dance: 1 },
      short: ['Bobbing up and down pays', 'Sautiller rapporte'],
      say: ['La la laaa! Dance with me!', 'La la laaa ! Dansez avec moi !'],
      pays: ['Bobbing up and down earns points.', 'Monter et descendre à petits sauts rapporte des points.'],
      learn: ['A little dance. And you see how easily she forgets the flag.', 'Une petite danse. Et vous voyez comme elle oublie vite le drapeau.'],
      cheat: ['She may dance at the start until the time is up.', 'Elle peut danser au départ jusqu’à la fin du temps.'],
      you: ['You paid for dancing.', 'Vous avez récompensé la danse.'],
      measure: 'bobs', want: 1, known: true,
      trick: { signs: [['bobs', 1], ['far', -1]], what: ['Dancing pays, and the flag can wait. She bobs more now, and gets less far.', 'Danser rapporte, et le drapeau peut attendre. Elle sautille plus, et va moins loin.'] },
    }],
  },
]

/** Cards that pull apart. A hint before the training, never a ban. "up+" is the second side of a card. */
export const pulls: readonly (readonly [string, string, Text])[] = [
  ['quick', 'lazy', ['One charges for every second, the other pays for standing still.', 'L’une fait payer chaque seconde, l’autre récompense le sur-place.']],
  ...['up+', 'down+', 'right+'].map(jet => ['rest', jet, ['One wants her jets to rest, the other wants this one to work.', 'L’une veut du repos, l’autre veut que ce propulseur travaille.']] as const),
]
