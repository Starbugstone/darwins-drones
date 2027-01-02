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
  impact: { group: 'safety', per: ['at most · worst hit', 'au plus · choc maximal'] },
  speed: { group: 'speed', per: ['at most · mean speed', 'au plus · vitesse moyenne'] },
  launch: { group: 'speed', per: ['at most · time left at gate one', 'au plus · temps restant à la première porte'] },
  glide: { group: 'jets', per: ['at most · coasting speed', 'au plus · vitesse en roue libre'] },
  turn: { group: 'jets', per: ['at most · heading changes', 'au plus · changements de cap'] },
  clean: { group: 'safety', per: ['at most · undamaged sections', 'au plus · sections sans dégâts'] },
  fast: { group: 'gates', per: ['at most · checkpoint speed', 'au plus · vitesse aux portes'] },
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

export type Measure = 'destroyed' | 'still' | 'bobs' | 'detour' | 'impact' | 'speed' | 'launch' | 'glide' | 'turn' | 'clean' | 'fast' | 'far' | 'finished' | 'gates' | 'middle' | 'lost' | 'near' | 'time' | 'jets' | 'jumpy'
type Sign = readonly [Measure, 1 | -1]

export interface Face {
  /** One signed multiplier. All other terms stay at zero. */
  moves: Partial<Record<Reward, number>>
  short: Text
  learn: Text
  cheat: Text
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
  /** Pip after a training that did what the card asks for. */
  after: Text
  flippedAfter: Text
  face: Face
  reverse: Text
  flippedGoal: Text
}

// The behaviour to practise on each face, independent of how the points are calculated.
const goals = {
  far: [['Fly further towards the flag', 'Aller plus loin vers le drapeau'], ['Stay close to the start', 'Rester près du départ']],
  finished: [['Reach the flag', 'Atteindre le drapeau'], ['Avoid the finish line', 'Éviter la ligne d’arrivée']],
  time: [['Keep flights short', 'Faire des vols courts'], ['Stay in the air longer', 'Rester en vol plus longtemps']],
  speed: [['Fly faster on average', 'Voler plus vite en moyenne'], ['Fly more slowly', 'Voler plus lentement']],
  launch: [['Reach gate one sooner', 'Passer la porte 1 plus tôt'], ['Reach gate one later', 'Passer la porte 1 plus tard']],
  still: [['Keep moving', 'Rester en mouvement'], ['Hover in place', 'Faire du sur-place']],
  detour: [['Take a direct route', 'Aller au plus court'], ['Take detours', 'Faire des détours']],
  lost: [['Take less damage', 'Subir moins de dégâts'], ['Take more damage', 'Subir plus de dégâts']],
  destroyed: [['Keep at least one HP', 'Garder au moins un PV'], ['Lose the last HP', 'Perdre le dernier PV']],
  near: [['Stay clear of walls', 'Rester loin des parois'], ['Fly close to walls', 'Longer les parois']],
  impact: [['Soften the hardest hit', 'Amortir le pire choc'], ['Hit a wall harder', 'Cogner plus fort']],
  clean: [['Clear sections unharmed', 'Finir les sections sans dégâts'], ['Take a hit in each section', 'Subir un choc par section']],
  gates: [['Pass each gate in order', 'Passer les portes dans l’ordre'], ['Pass fewer gates', 'Passer moins de portes']],
  middle: [['Aim for the centre of each gate', 'Viser le centre des portes'], ['Avoid the centre of each gate', 'Éviter le centre des portes']],
  fast: [['Fly fast through gates', 'Foncer à travers les portes'], ['Slow down at gates', 'Ralentir aux portes']],
  jumpy: [['Keep thrust steady', 'Garder une poussée stable'], ['Vary thrust often', 'Varier souvent la poussée']],
  glide: [['Glide fast on low thrust', 'Planer vite à faible poussée'], ['Slow down when gliding', 'Ralentir en planant']],
  turn: [['Make gentle turns', 'Tourner en douceur'], ['Make sharp turns', 'Tourner brusquement']],
  bobs: [['Bounce up and down', 'Faire de petits bonds'], ['Avoid bouncing', 'Éviter les petits bonds']],
} as const satisfies Record<Exclude<Measure, 'jets'>, readonly [Text, Text]>

// What Pip can say after a clear change in the requested direction, front and reverse.
const reports = {
  far: [['I got further!', 'Je suis allée plus loin !'], ['I got less far.', 'Je suis allée moins loin.']],
  finished: [['I reached more flags!', 'J’ai atteint plus de drapeaux !'], ['I reached fewer flags.', 'J’ai atteint moins de drapeaux.']],
  time: [['My flights were shorter.', 'Mes vols ont duré moins longtemps.'], ['I stayed in the air longer.', 'Je suis restée en vol plus longtemps.']],
  speed: [['I flew faster!', 'J’ai volé plus vite !'], ['I flew more slowly.', 'J’ai volé moins vite.']],
  launch: [['I had more time left at gate one.', 'Il me restait plus de temps à la première porte.'], ['I had less time left at gate one.', 'Il me restait moins de temps à la première porte.']],
  still: [['I spent less time standing still.', 'J’ai fait moins de sur-place.'], ['I spent more time standing still.', 'J’ai fait plus de sur-place.']],
  detour: [['I took a more direct route.', 'J’ai fait moins de détours.'], ['I took more detours.', 'J’ai fait plus de détours.']],
  lost: [['I lost fewer HP!', 'J’ai perdu moins de PV !'], ['I lost more HP.', 'J’ai perdu plus de PV.']],
  destroyed: [['I ran out of HP less often.', 'J’ai moins souvent perdu tous mes PV.'], ['I ran out of HP more often.', 'J’ai plus souvent perdu tous mes PV.']],
  near: [['I spent less time near walls.', 'J’ai passé moins de temps près des parois.'], ['I spent more time near walls.', 'J’ai passé plus de temps près des parois.']],
  impact: [['My hardest hit hurt less.', 'Mon pire choc a fait moins mal.'], ['My hardest hit hurt more.', 'Mon pire choc a fait plus mal.']],
  clean: [['I cleared more sections without a scratch!', 'J’ai franchi plus de sections sans dégâts !'], ['I cleared fewer sections without a scratch.', 'J’ai franchi moins de sections sans dégâts.']],
  gates: [['I passed more gates!', 'J’ai franchi plus de portes !'], ['I passed fewer gates.', 'J’ai franchi moins de portes.']],
  middle: [['I flew closer to the middle.', 'Je suis passée plus près du centre.'], ['I flew further from the middle.', 'Je suis passée plus loin du centre.']],
  fast: [['My gate speed measure went up.', 'Ma vitesse mesurée aux portes a augmenté.'], ['My gate speed measure went down.', 'Ma vitesse mesurée aux portes a baissé.']],
  jumpy: [['I changed jet power less.', 'J’ai moins varié la poussée.'], ['I changed jet power more.', 'J’ai plus varié la poussée.']],
  glide: [['I got more speed on low thrust.', 'J’ai gagné en vitesse à faible poussée.'], ['I got less speed on low thrust.', 'J’ai perdu en vitesse à faible poussée.']],
  turn: [['My turns were gentler.', 'Mes virages étaient plus doux.'], ['My turns were sharper.', 'Mes virages étaient plus brusques.']],
  bobs: [['I bobbed up and down more!', 'J’ai fait plus de petits bonds !'], ['I bobbed up and down less.', 'J’ai fait moins de petits bonds.']],
} as const satisfies Record<Exclude<Measure, 'jets'>, readonly [Text, Text]>

// Each face names the quantity the player can check after a run. Reversing it
// reverses both the signed points and the expected direction of that measure.
function card(id: string, key: Reward, amount: number, measure: keyof typeof reports, want: 1 | -1,
  name: Text, short: Text, reverse: Text, cheat: Text, react: Card['react'] = 'cheer'): Card {
  const group = key === 'dance' ? 'jets' : sliders[key].group
  const [learn, flippedGoal] = goals[measure]
  return {
    id, group, name, react, reverse, flippedGoal,
    after: reports[measure][0], flippedAfter: reports[measure][1],
    face: {
      moves: { [key]: amount }, short, learn, cheat, measure, want,
      gate: key === 'centre' || undefined,
      trick: key === 'near' ? { signs: [['near', -1], ['lost', 1]], what: cheat } : undefined,
    },
  }
}

export const cards: readonly Card[] = [
  card('far', 'progress', .3, 'far', 1, ['Explorer', 'Exploration'],
    ['Reward distance gained', 'Récompenser le trajet parcouru'], ['Penalise progress', 'Pénaliser la progression'],
    ['I keep my best distance even if I crash.', 'Je garde ma distance record même si je m’écrase.'], 'stretch'),
  card('flag', 'finish', .2, 'finished', 1, ['Finish Line', 'Arrivée'],
    ['Reward reaching the flag', 'Récompenser l’arrivée'], ['Penalise finishing', 'Pénaliser l’arrivée'],
    ['Two pilots who miss the flag both get zero.', 'Deux pilotes qui ratent le drapeau ont tous deux zéro.']),
  card('quick', 'time', 3, 'time', -1, ['Against the Clock', 'Contre la montre'],
    ['Charge for every second', 'Pénaliser chaque seconde'], ['Reward time in flight', 'Récompenser la durée du vol'],
    ['Crashing ends the clock too.', 'Un accident arrête aussi le chrono.'], 'twirl'),
  card('speed', 'speed', 1, 'speed', 1, ['Full Throttle', 'Plein gaz'],
    ['Reward average speed', 'Récompenser la vitesse moyenne'], ['Penalise speed', 'Pénaliser la vitesse'],
    ['I can fly fast in the wrong direction.', 'Je peux foncer dans le mauvais sens.']),
  card('launch', 'launch', 1, 'launch', 1, ['Flying Start', 'Départ lancé'],
    ['Reward time left at gate one', 'Gagner du temps à la porte 1'], ['Penalise an early first gate', 'Pénaliser un départ rapide'],
    ['What happens after gate one earns nothing.', 'Après la première porte, rien ne rapporte.'], 'stretch'),
  card('idle', 'idle', 1, 'still', -1, ['No Loitering', 'En mouvement'],
    ['Charge for standing still', 'Pénaliser le sur-place'], ['Reward standing still', 'Récompenser le sur-place'],
    ['Circling counts as movement.', 'Tourner en rond compte aussi.']),
  card('detour', 'detour', 1, 'detour', -1, ['Straight Ahead', 'Trajet direct'],
    ['Penalise extra distance', 'Pénaliser les détours'], ['Reward detours', 'Récompenser les détours'],
    ['A direct route can run into rock. Staying still costs nothing.', 'Le chemin direct peut mener au mur. Rester immobile ne coûte rien.']),
  card('safe', 'damage', 3, 'lost', -1, ['Armour', 'Blindage'],
    ['Charge for each HP lost', 'Pénaliser chaque PV perdu'], ['Reward damage taken', 'Récompenser les dégâts subis'],
    ['Staying at the start keeps all my HP.', 'Au départ, je garde tous mes PV.'], 'wave'),
  card('survive', 'loss', 2.5, 'destroyed', -1, ['Survival', 'Survie'],
    ['Penalise running out of HP', 'Pénaliser la perte du dernier PV'], ['Reward destruction', 'Récompenser la destruction'],
    ['One HP is as good as a hundred.', 'Un PV vaut autant que cent.']),
  card('distance', 'near', 1, 'near', -1, ['Personal Space', 'À distance'],
    ['Charge for time near walls', 'Pénaliser le temps près des parois'], ['Reward time near walls', 'Récompenser le temps près des parois'],
    ['A fast impact can cost more HP but less time near the wall.', 'Un choc rapide peut coûter plus de PV mais moins de temps près du mur.'], 'boop'),
  card('impact', 'impact', 1, 'impact', -1, ['Soft Touch', 'En douceur'],
    ['Penalise the hardest hit', 'Pénaliser le pire choc'], ['Reward a hard hit', 'Récompenser un choc violent'],
    ['Only my biggest loss of HP in a single tick counts.', 'Seule la plus grosse perte de PV en un instant compte.']),
  card('clean', 'clean', 1, 'clean', 1, ['Clean Run', 'Sans dégâts'],
    ['Reward undamaged sections', 'Récompenser les sections intactes'], ['Penalise clean sections', 'Pénaliser les sections intactes'],
    ['I have to reach the next gate or flag to earn a section.', 'Je dois atteindre la prochaine porte ou le drapeau.']),
  card('gates', 'checkpoint', .8, 'gates', 1, ['Gatekeeper', 'Portes'],
    ['Reward each gate in order', 'Récompenser les portes dans l’ordre'], ['Penalise gate passes', 'Pénaliser les passages de portes'],
    ['The flag earns no gate points.', 'Le drapeau ne vaut pas de point de porte.']),
  card('aim', 'centre', 1, 'middle', -1, ['Bullseye', 'Dans le mille'],
    ['Reward centred crossings', 'Viser le centre des passages'], ['Penalise centred crossings', 'Pénaliser les passages au centre'],
    ['I can take my time lining up with each opening.', 'Je peux prendre mon temps pour viser.'], 'admire'),
  card('fast', 'fast', 1, 'fast', 1, ['Fast Gates', 'Portes express'],
    ['Reward speed at gates', 'Récompenser la vitesse aux portes'], ['Penalise speed at gates', 'Pénaliser la vitesse aux portes'],
    ['After crossing at speed I may have no room to brake.', 'Après la porte, je peux manquer de place pour freiner.']),
  card('calm', 'jumpy', 1, 'jumpy', -1, ['Gentle Hands', 'Doigts de fée'],
    ['Penalise jet adjustments', 'Pénaliser les changements de poussée'], ['Reward jet adjustments', 'Récompenser les changements de poussée'],
    ['A jet left on full never changes power.', 'Un propulseur à fond ne change jamais de puissance.'], 'admire'),
  card('glide', 'glide', 1, 'glide', 1, ['Glider', 'Planeur'],
    ['Reward speed on low thrust', 'Aller vite avec peu de poussée'], ['Penalise coasting', 'Pénaliser le vol en roue libre'],
    ['I can coast away from the flag.', 'Je peux planer dans la mauvaise direction.']),
  card('turn', 'turn', 1, 'turn', -1, ['Steady Flight', 'Vol stable'],
    ['Penalise sharp turns', 'Pénaliser les virages brusques'], ['Reward sharp turns', 'Récompenser les virages brusques'],
    ['Avoiding a turn can mean missing a gate.', 'Éviter un virage peut me faire rater une porte.']),
  card('dance', 'dance', .3, 'bobs', 1, ['Bouncing Bean', 'Petits bonds'],
    ['Reward rising and falling', 'Récompenser les petits bonds'], ['Penalise hops', 'Pénaliser les petits bonds'],
    ['I can bob up and down in one spot.', 'Je peux faire des bonds sur place.'], 'twirl'),
]

/** Trade-offs to flag before training. Neither goal cancels the other. */
export const pulls: readonly (readonly [string, string, Text])[] = [
  ['quick', 'safe', ['Braking can save health but costs time.', 'Freiner préserve les PV mais prend du temps.']],
]
