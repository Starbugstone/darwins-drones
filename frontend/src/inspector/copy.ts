import type { Lang } from '../types'
import { share } from '../activity/measurements'
import { exact } from './network'
import { layout, memoryCells, parameterCount } from '../brain-data/shape'
import { gateRay, travelRay } from '../sensors'
import { inputAt, inputGroup, lookAngle, lookCount, lookRange, type Gate, type InputGroup, type Layer, type Unit } from './layout'
import type { Moment } from './recording'

const count = (lang: Lang, n: number) => new Intl.NumberFormat(lang).format(n)
const weightCount = (lang: Lang) => count(lang, parameterCount)

const en = {
  title: 'Neural network',
  champion: 'Saved champion', generation: (n: number, of: number) => `Generation ${n} of ${of}`,
  lifetime: (n: number) => `${n} lifetime generation${n === 1 ? '' : 's'}`, rank: (n: number) => `First of ${n} pilots`,
  winner: 'This pilot had the best training score once the whole generation had flown, or won the level’s final exam. The pilots in Group view can be different ones.',

  empty: 'No champion saved yet', emptyIdle: 'Start training. The first complete generation keeps its best pilot, and you can explore its network here.',
  emptyTraining: 'The first one appears here once this generation finishes.',
  unchosen: 'No bot selected', choose: 'Choose one of your saved bots in Training to explore its network here.',
  loading: 'Reading the champion…',
  failed: 'This network can’t be shown',
  incompatible: 'The save is damaged or comes from an incompatible version. It hasn’t been changed.',
  unreadable: 'The champion couldn’t be read. The save hasn’t been changed.',
  unopened: 'This bot’s save couldn’t be opened. Go back to Training to try again.',
  unopenedLibrary: 'This bot’s save couldn’t be opened. Go back to Training to try again or choose another bot.',
  retry: 'Try again',
  moved: 'The save changed while this champion was being read', movedNote: 'A newer generation is ready.', read: 'Read the newer champion',
  newer: (next: string, now: string) => `A newer champion is ready, from lifetime generation ${next}. You’re still viewing the one from ${now}.`,
  examined: 'The final exam picked another champion. You’re still viewing the one from before it.',
  newerFailed: 'The newer champion couldn’t be read. You can try again.',
  refresh: 'View the newer champion', refreshing: 'Reading…',

  sections: 'On this page', section: (name: string) => `Section: ${name}`,
  groups: { network: 'Network', champion: 'Champion' },
  sectionNames: { map: 'Map', matrix: 'Matrix', spread: 'Distributions', results: 'Results', source: 'Source', glossary: 'Glossary' },
  modes: 'What to show',
  learned: 'Learned weights', learnedCount: `${weightCount('en')} numbers`,
  learnedNote: 'Fixed during every flight. Only a mutated copy in a later generation gets different ones. The save keeps them.',
  change: 'Compare winners', changeCount: { first: 'with this level’s first champion', previous: 'with the previous level’s champion' },
  changeNote: 'The difference between two winners, current minus earlier. It doesn’t show which mutations happened or prove better flying.',
  noChange: 'This is the level’s first champion, so there is no earlier winner to compare.',
  recorded: 'Short-term memory', recordedCount: `${memoryCells} values`,
  recordedNote: 'Changes at every decision. It restarts at zero on each flight, and the save leaves it out.',
  noRecording: 'No flight recorded for this champion. A recording lasts until you reload the page, or start or resume a level. With group graphics off, only a level’s last generation gets one.',
  noRecordingLibrary: 'No flight recorded for this champion. A recording lasts until you reload the page, start or resume a level, or change bots. With group graphics off, only a level’s last generation gets one.',
  missing: (n: string, of: string) => `${n} of ${of} recorded samples lack a reading and are left out.`,

  layers: { input: 'Inputs', encoder: 'Encoder', memory: 'Memory', decoder: 'Decoder', output: 'Axes' },
  units: (n: number) => `${n} units`, readings: (n: number) => `${n} readings`,
  mapLabel: 'Network map', mapHelp: 'Arrow keys move between units and layers. Enter opens a unit and Escape goes back.',
  whole: 'Whole network', previousLayer: 'Previous layer', nextLayer: 'Next layer', opened: (name: string) => `${name} opened`,
  overview: 'One decision', overviewNote: 'Pip repeats these five steps 30 times per game second. Choose one to look inside.',
  steps: {
    input: 'Pip reads her sensors, her movement and the next marker.',
    encoder: '24 units each mix all 29 readings in their own way.',
    memory: `${memoryCells} values carry what Pip has met so far in the flight.`,
    decoder: '12 units read the updated memory.',
    output: 'Two answers control horizontal and vertical thrust.',
  },
  learnedHere: (n: string) => `${n} learned`, nothingLearned: 'none learned',
  back: 'Back to:', previous: 'Previous unit', next: 'Next unit',
  about: {
    input: 'The game works out 27 of these numbers. The other two repeat Pip’s last answer for each axis. None are learned. The bars compare the typical size (RMS) of the weights that read each group.',
    encoder: 'Each unit multiplies all 29 readings by its own weights, adds them up with a bias, then squeezes the total between −1 and +1.',
    memory: `Two gates and a candidate update the ${memoryCells} memory values at every decision. Each of the three has its own weights.`,
    decoder: `Each unit weighs all ${memoryCells} memory values just after they update, adds a bias, then squeezes the total between −1 and +1.`,
    output: 'Each axis reads the 12 decoder units. A positive answer pushes right or up. A negative answer pushes left or down. From −0.05 to +0.05 Pip asks to coast. Power changes smoothly through zero when she reverses, so opposite jets never fire together.',
  },
  gateLabel: 'Weights of the memory', gateMap: 'Old memory and the candidate are blended into the new memory. The update gate sets the share of each. The reset gate limits the old memory the candidate reads.',
  gateNames: { old: 'Old memory', encoder: 'Encoder', next: 'New memory' },
  gates: { update: 'Update', reset: 'Reset', candidate: 'Candidate' },
  gateNotes: {
    update: 'Sets how much old memory to keep. Near 1, a unit keeps its value. Near 0, the candidate replaces it.',
    reset: 'Sets how much of each old memory value the candidate can use.',
    candidate: 'Proposes the new value, from the encoder and the old memory the reset gate lets through.',
  },
  every: 'Every weight', everyNote: 'Each square is one learned number. The further the number is from zero, the bigger its square, so −0.50 and +0.50 look the same size. Choose one to read it.',
  everyChange: 'Each square is one difference, current minus earlier. The further it is from zero, the bigger the square. A blank space means no difference. Choose one to read it.',
  squares: ['Positive, solid', 'Negative, hollow or a tiny dash'], squaresChange: ['Increase, solid', 'Decrease, hollow or a tiny dash'],
  block: 'Block', sources: 'Weights to show', fromEncoder: 'From the encoder', fromMemory: 'From old memory', largestHere: 'Largest weights in this layer',
  inputGroups: {
    short: '16 short sensors', long: '6 long sensors', motion: 'Movement', marker: 'Next marker', jets: 'Last answers', health: 'Health',
  },
  inputNotes: {
    short: 'How much of a 64-unit line is clear before the rock. 1 means fully clear. In new Great cavern flights, approaching rock lowers the reading.',
    long: 'Four lines look ahead. The dashed lines follow travel and the next gate. Each reads the clear share of 96 units. 1 means fully clear. In new Great cavern flights, approaching rock lowers the reading.',
    motion: 'Scaled between −1 and +1. Up and right are positive.',
    marker: 'Signed distance to the next checkpoint or the finish, kept between −1 and +1. The game supplies it even when no sensor reaches it.',
    jets: 'Pip’s last answer for this axis, from −1 to +1.',
    health: 'Remaining HP divided by 100.',
  },
  inputs: [
    'Horizontal speed', 'Vertical speed', 'Marker, across', 'Marker, up or down',
    'Last horizontal answer', 'Last vertical answer', 'Health',
  ],
  short: 'Short sensor', long: 'Long sensor',
  directions: { right: 'right', left: 'left', above: 'above', below: 'below' },
  outputs: ['Horizontal thrust', 'Vertical thrust'], jets: ['Up', 'Down', 'Left', 'Right'],
  unitTitles: {
    input: 'Input', encoder: 'Encoder unit', memory: 'Memory unit', decoder: 'Decoder unit', output: 'Jet',
  },
  unitOf: (n: number, of: number) => `${n} of ${of}`,

  bias: 'Bias', biasNote: 'Added to the total whatever Pip reads.',
  incoming: 'Largest incoming weights', outgoing: 'Largest outgoing weights',
  allIncoming: (n: number) => `All ${n} incoming weights and the bias`, allOutgoing: (n: number) => `All ${n} outgoing weights`,
  source: 'From', target: 'To', weight: 'Weight', index: 'Index', indexNote: `Index is the position in the saved list, from 0 to ${count('en', parameterCount - 1)}.`,
  deltaNote: 'Difference is current minus earlier, rounded to 7 significant digits. + is an increase and − a decrease.',
  matrix: (to: string, from: string) => `${to}: weights from ${from}`,
  matrixHelp: 'Arrow keys move between weights. Enter opens the unit in that row.',
  peak: 'Largest weight here', peakChange: 'Largest weight difference here',
  axes: {
    column: { name: 'Column', previous: 'Previous column', next: 'Next column' },
    row: { name: 'Row', previous: 'Previous row', next: 'Next row' },
  },
  biasColumn: 'b: each unit’s bias', open: (unit: string) => `Open ${unit}`,
  chosen: 'Chosen value', chosenChange: 'Chosen difference', numbered: (n: number) => `Input ${n}`,
  sized: (value: string) => `Full size at ±${value} or more`,
  linkPositive: 'Positive, solid line', linkNegative: 'Negative, dashed line',
  linesNone: 'Lines show the 10 largest weights in each block. Dots show each unit’s bias.',
  linesUnit: 'Dots show the weights between this unit and the layers beside it. Lines pick out the largest 8 each way.',
  dotsFlight: 'Dots show what was recorded at this moment.', linesFlight: 'Lines show weight × memory value, on its way to the decoder.',
  linesGate: (gate: string) => `Memory uses the weights shown under “${gate}”.`,
  sizedFlight: (line: string) => `Full dot at ±1, full line at ±${line} or more`,
  increase: 'Increase, filled and solid', decrease: 'Decrease, hollow and dashed',
  linesChange: 'Dots and lines show how much each number differs from the earlier winner’s. The largest differences get a line.',
  differ: (n: string, of: string) => `${n} of ${of} values differ.`, none: 'No differences here.', same: 'These two winners have exactly the same values, so there is nothing to draw.',
  current: 'Current', difference: 'Difference',
  changedLabel: 'Different values', meanChange: 'Mean absolute difference',
  incomingChange: 'Largest incoming differences', outgoingChange: 'Largest outgoing differences', largestChange: 'Largest differences in this layer',
  caveat: 'A large weight doesn’t prove that a reading matters. Its effect also depends on the reading and on the other weights.',

  now: 'Value now', notRecorded: 'Not recorded',
  answerNow: 'Answer now', answer: (value: string) => `Answer ${value}`, jetPower: 'Jet power', ownAnswer: 'Pip’s own answer',
  play: 'Play the recording', pause: 'Pause the recording', restart: 'Play again', time: 'Time in the flight', seconds: 's',
  traces: 'The flight over time',
  tracesNote: 'Sampled every other decision and at the end. Each sample holds the sensors and the jet power at that instant, with the memory and Pip’s answers from the decision just before.',
  looksKey: 'Brighter lines mean more clearance. Arrows mark fixed directions. Pink follows travel and green points to the next gate.',
  barsKey: 'Memory: bars above a line are positive and bars below it are negative. Jets: the taller the bar, the more power, as in the puffs of the replay.',
  noLooks: 'This recording holds no sensor lines.',
  missingLooks: (n: string, of: string) => `Samples lacking a sensor line: ${n} of ${of}. Missing lines stay blank.`,
  sampleAt: 'Sample taken at', nearest: { short: 'Closest obstacle to Pip’s centre, short sensors', long: 'Closest obstacle to Pip’s centre, long sensors' },
  distance: (value: string) => `${value} units`, clearTo: (range: string) => `Clear for ${range} units`,
  lineOf: (value: string, range: string) => `${value} of ${range} units clear`,
  allReadings: 'All 29 inputs in this sample', input: 'Input', value: 'Value', measured: 'Measured',
  readingsNote: '“Value” is the number the network reads. “Measured” shows the actual distance even when the network gets an earlier warning. Distances are in cave units from Pip’s centre, and she is 2.5 units wide.',
  timingNote: 'Pip senses this just before her next decision. Her memory and last answers come from the decision before, up to 1/30 s earlier, and start at zero.',
  lastSample: 'The flight ends here, so no decision follows. Her memory and last answers come from the last one, up to 1/30 s earlier.',
  outcome: {
    finished: (s: string, hp: string) => `This flight finished in ${s} s with ${hp} HP.`,
    lost: (s: string) => `This flight ran out of HP after ${s} s.`,
    timeout: (s: string) => `This flight ran out of time after ${s} s.`,
  },
  cave: (seed: string) => `Practice cave ${seed}, kept out of training.`,
  blank: 'Speed, the next marker and the activity of the encoder, gates and decoder aren’t recorded, so they stay blank.',
  hp: 'HP',

  spread: 'Where the weights sit now',
  spreadNote: 'A brand-new pilot draws each weight and bias evenly between −0.35 and +0.35. Only a mutation, in this pilot or an ancestor, can put one outside that range.',
  spreadCount: (n: string, share: string) => `${n} of this champion’s ${weightCount('en')} weights and biases (${share}) are outside it.`,
  spreadInside: 'Those still inside may have changed too.',
  blocks: {
    encoder: 'Encoder', update: 'Memory · update gate', reset: 'Memory · reset gate', candidate: 'Memory · candidate', decoder: 'Decoder', output: 'Axes',
  },
  showFacts: 'Show the save’s details', showTerms: 'Show the glossary',
  values: (n: string) => `${n} values`, mean: 'Mean', deviation: 'Spread (SD)', range: 'Range', outside: 'Outside start range',
  bar: (low: string, high: string, n: string, share: string) => `${low} to ${high}: ${n} (${share})`, startRange: 'Start range', chart: 'Distribution',

  results: 'How this champion flew', resultsNote: 'The weights show how Pip decides. Only flights show how well she does.', scoreCaveat: 'Each generation flies three new training caves, so scores from two generations don’t measure improvement.', testCaveat: (n: string) => `Both champions fly the same test caves, which stay out of training. ${n} caves are still a small sample.`,
  best: 'Best score in this generation', median: 'Median score in this generation', scoreNote: (n: string) => `Three training caves, ${n} pilots`,
  tests: (n: number) => `Finishes on ${n} test caves`, validation: (n: number) => `Finishes on ${n} validation caves`,
  pilots: { here: 'This champion', first: 'This level’s first champion', previous: 'Previous level’s champion', starting: 'Starting population' },
  finishedOf: { tests: 'test caves finished', validation: 'validation caves finished' }, versus: (who: string, n: string, of: string) => `${who}: ${n} / ${of} on the same caves`,
  noResults: 'No test flights are held for this champion.',

  provenance: 'Where these numbers come from',
  provenanceNote: 'The engine checked this save’s rules, sizes and checksum before reading the pilot. This page only reads it. It can’t change, export or upload weights.',
  facts: {
    bot: 'Bot', level: 'This level', total: 'Lifetime generations', rank: 'Rank', save: 'Save', seed: 'Training seed',
    course: 'Course', network: 'Network', sigma: 'Mutation strength',
  },
  rankFact: (n: number) => `1 of ${n}, by training score over three caves`, rankNote: 'If scores tie, the engine keeps the pilot that comes first in its order.',
  examFact: (n: number) => `1 of ${n}, winner of the final exam`, examNote: (pilots: number, caves: number) => `The top ${pilots} pilots flew ${caves} more caves using only this course and its cards. Training scores break ties.`,
  saveFact: (revision: number, date: string) => `Revision ${revision}, ${date}`,
  storage: { garage: 'Saved in your private garage', browser: 'Saved in this browser', unverified: 'Check this save in the Bot panel', saving: 'Being saved now', tab: 'In this tab only, not saved', replaced: 'Replaced by a newer champion, still shown here' },
  scrolling: (n: number) => `Scrolling cave, ${n} screens`, rooms: (n: number) => `Vertical cave, ${n} rooms`, room: 'Single room',
  networkFact: `Layout ${layout}, ${weightCount('en')} Float32 values`, sigmaNote: 'About the standard deviation of each change in a mutated copy of this pilot',

  glossary: 'Words used here',
  terms: [
    ['Weight', 'A learned number that multiplies one value on its way to one unit. A negative weight reverses the sign of that value.'],
    ['Bias', 'A learned number added to a unit’s total, whatever the inputs.'],
    ['Unit', 'It adds up its weighted inputs and a bias, then turns the total into one value.'],
    ['tanh and sigmoid', 'Curves that squeeze any total into a fixed range. tanh gives −1 to +1. Sigmoid gives 0 to 1.'],
    ['Gate', 'A value from 0 to 1 that decides how much of something passes.'],
    ['GRU', `Gated recurrent unit. It updates Pip’s ${memoryCells} short-term memory values during a flight. They start at zero on every flight.`],
    ['Training memory', 'An earlier course and its cards. Choose up to two for Pip to revisit on the third flight of each generation.'],
    ['Generation', 'One round of flights for the whole population. In the next one, a few top pilots return unchanged, a few are brand new and the rest are mutated copies.'],
    ['Mutation', 'Random changes made to one copy of a pilot. In a mutated copy, each weight and bias has a 10% chance of changing.'],
    ['Spread (SD)', 'Standard deviation. How far values typically sit from their mean.'],
  ] as [string, string][],
}

const fr: typeof en = {
  title: 'Réseau de neurones',
  champion: 'Champion enregistré', generation: (n, of) => `Génération ${n} sur ${of}`,
  lifetime: n => `${n} génération${n === 1 ? '' : 's'} au total`, rank: n => `Premier sur ${n} pilotes`,
  winner: 'Ce pilote a obtenu le meilleur score d’entraînement une fois tous les vols de la génération terminés, ou a remporté l’examen final du niveau. La vue Groupe peut montrer d’autres pilotes.',

  empty: 'Aucun champion enregistré', emptyIdle: 'Lancez l’entraînement. La première génération complète garde son meilleur pilote, dont vous pourrez explorer le réseau ici.',
  emptyTraining: 'Le premier apparaîtra ici à la fin de cette génération.',
  unchosen: 'Aucun bot sélectionné', choose: 'Choisissez l’un de vos bots enregistrés dans Entraînement pour explorer son réseau ici.',
  loading: 'Lecture du champion…',
  failed: 'Impossible d’afficher ce réseau',
  incompatible: 'La sauvegarde est endommagée ou provient d’une version incompatible. Elle n’a pas été modifiée.',
  unreadable: 'Le champion n’a pas pu être lu. La sauvegarde n’a pas été modifiée.',
  unopened: 'La sauvegarde de ce bot n’a pas pu être ouverte. Retournez à l’entraînement pour réessayer.',
  unopenedLibrary: 'La sauvegarde de ce bot n’a pas pu être ouverte. Retournez à l’entraînement pour réessayer ou choisir un autre bot.',
  retry: 'Réessayer',
  moved: 'La sauvegarde a changé pendant la lecture de ce champion', movedNote: 'Une génération plus récente est prête.', read: 'Lire le nouveau champion',
  newer: (next, now) => `Un champion plus récent est prêt, issu de la génération ${next} au total. Vous consultez toujours celui de la génération ${now}.`,
  examined: 'L’examen final a désigné un autre champion. Vous consultez toujours celui d’avant l’examen.',
  newerFailed: 'Le nouveau champion n’a pas pu être lu. Vous pouvez réessayer.',
  refresh: 'Voir le nouveau champion', refreshing: 'Lecture…',

  sections: 'Sur cette page', section: name => `Section : ${name}`,
  groups: { network: 'Réseau', champion: 'Champion' },
  sectionNames: { map: 'Carte', matrix: 'Matrice', spread: 'Répartitions', results: 'Résultats', source: 'Origine', glossary: 'Vocabulaire' },
  modes: 'Affichage',
  learned: 'Poids appris', learnedCount: `${weightCount('fr')} nombres`,
  learnedNote: 'Fixes pendant tout le vol. Seule une copie mutée, dans une génération suivante, en reçoit d’autres. La sauvegarde les conserve.',
  change: 'Comparer les vainqueurs', changeCount: { first: 'avec le premier champion du niveau', previous: 'avec le champion du niveau précédent' },
  changeNote: 'L’écart entre deux vainqueurs, valeur actuelle moins ancienne. Il ne montre pas quelles mutations ont eu lieu et ne prouve pas un meilleur vol.',
  noChange: 'C’est le premier champion du niveau. Il n’y a pas encore de vainqueur précédent à comparer.',
  recorded: 'Mémoire à court terme', recordedCount: `${memoryCells} valeurs`,
  recordedNote: 'Change à chaque décision. Elle repart de zéro à chaque vol et n’est pas sauvegardée.',
  noRecording: 'Aucun vol enregistré pour ce champion. Un enregistrement disparaît quand vous rechargez la page ou que vous commencez ou reprenez un niveau. Sans affichage du groupe, seule la dernière génération d’un niveau en produit un.',
  noRecordingLibrary: 'Aucun vol enregistré pour ce champion. Un enregistrement disparaît quand vous rechargez la page, commencez ou reprenez un niveau, ou changez de bot. Sans affichage du groupe, seule la dernière génération d’un niveau en produit un.',
  missing: (n, of) => `${n} instants enregistrés sur ${of} sont incomplets et ne sont pas affichés.`,

  layers: { input: 'Entrées', encoder: 'Encodeur', memory: 'Mémoire', decoder: 'Décodeur', output: 'Axes' },
  units: n => `${n} unités`, readings: n => `${n} mesures`,
  mapLabel: 'Carte du réseau', mapHelp: 'Les flèches passent d’une unité ou d’une couche à l’autre. Entrée ouvre une unité et Échap revient en arrière.',
  whole: 'Réseau entier', previousLayer: 'Couche précédente', nextLayer: 'Couche suivante', opened: name => `${name} : ouvert`,
  overview: 'Une décision', overviewNote: 'Pip répète ces cinq étapes 30 fois par seconde de jeu. Choisissez-en une pour l’explorer.',
  steps: {
    input: 'Pip lit ses capteurs, son mouvement et le prochain repère.',
    encoder: '24 unités combinent les 29 mesures, chacune à sa façon.',
    memory: `${memoryCells} valeurs gardent la trace de ce que Pip a rencontré pendant le vol.`,
    decoder: '12 unités lisent la mémoire mise à jour.',
    output: 'Deux réponses règlent la poussée horizontale et verticale.',
  },
  learnedHere: n => `${n} appris`, nothingLearned: 'aucun appris',
  back: 'Retour à :', previous: 'Unité précédente', next: 'Unité suivante',
  about: {
    input: 'Le jeu calcule 27 de ces nombres. Les deux autres reprennent la dernière réponse de Pip pour chaque axe. Aucun n’est appris. Les barres comparent la taille typique (RMS) des poids qui lisent chaque groupe.',
    encoder: 'Chaque unité multiplie les 29 mesures par ses propres poids, les additionne avec un biais, puis ramène le total entre −1 et +1.',
    memory: `Deux portes et un candidat mettent à jour les ${memoryCells} valeurs de mémoire à chaque décision. Chacun des trois a ses propres poids.`,
    decoder: `Chaque unité pondère les ${memoryCells} valeurs de mémoire juste après leur mise à jour, ajoute un biais, puis ramène le total entre −1 et +1.`,
    output: 'Chaque axe lit les 12 unités du décodeur. Une réponse positive pousse vers la droite ou le haut. Une réponse négative pousse vers la gauche ou le bas. Entre −0,05 et +0,05, Pip demande la roue libre. La poussée passe doucement par zéro quand elle change de sens. Deux propulseurs opposés ne fonctionnent jamais ensemble.',
  },
  gateLabel: 'Poids de la mémoire', gateMap: 'L’ancienne mémoire et le candidat se mélangent pour former la nouvelle mémoire. La porte de mise à jour règle la part de chacun. La porte de réinitialisation limite l’ancienne mémoire que lit le candidat.',
  gateNames: { old: 'Ancienne mémoire', encoder: 'Encodeur', next: 'Nouvelle mémoire' },
  gates: { update: 'Mise à jour', reset: 'Réinitialisation', candidate: 'Candidat' },
  gateNotes: {
    update: 'Règle la part d’ancienne mémoire à garder. Près de 1, l’unité garde sa valeur. Près de 0, le candidat la remplace.',
    reset: 'Règle la part de chaque ancienne valeur que le candidat peut utiliser.',
    candidate: 'Propose la nouvelle valeur, à partir de l’encodeur et de l’ancienne mémoire que la porte de réinitialisation laisse passer.',
  },
  every: 'Tous les poids', everyNote: 'Chaque carré est un nombre appris. Plus ce nombre est loin de zéro, plus son carré est grand. −0,50 et +0,50 ont donc des carrés de même taille. Choisissez un carré pour lire sa valeur.',
  everyChange: 'Chaque carré est un écart, valeur actuelle moins ancienne. Plus il est loin de zéro, plus le carré est grand. Un espace vide indique une valeur identique. Choisissez un carré pour lire l’écart.',
  squares: ['Positif, plein', 'Négatif, creux ou petit tiret'], squaresChange: ['Hausse, plein', 'Baisse, creux ou petit tiret'],
  block: 'Bloc', sources: 'Poids à afficher', fromEncoder: 'Depuis l’encodeur', fromMemory: 'Depuis l’ancienne mémoire', largestHere: 'Plus grands poids de cette couche',
  inputGroups: {
    short: '16 capteurs courts', long: '6 capteurs longs', motion: 'Mouvement', marker: 'Prochain repère', jets: 'Dernières réponses', health: 'Santé',
  },
  inputNotes: {
    short: 'Part dégagée d’une ligne de 64 unités avant la roche. 1 signifie entièrement dégagée. Dans les nouveaux vols en grande caverne, la valeur baisse à l’approche de la roche.',
    long: 'Quatre lignes visent devant. Les pointillés suivent le déplacement et la prochaine porte. Chaque ligne mesure la part dégagée sur 96 unités. 1 signifie entièrement dégagée. Dans les nouveaux vols en grande caverne, la valeur baisse à l’approche de la roche.',
    motion: 'Ramené entre −1 et +1. Le haut et la droite sont positifs.',
    marker: 'Distance signée au prochain point de contrôle ou à l’arrivée, limitée entre −1 et +1. Le jeu la fournit même si aucun capteur ne l’atteint.',
    jets: 'La dernière réponse de Pip pour cet axe, de −1 à +1.',
    health: 'PV restants divisés par 100.',
  },
  inputs: [
    'Vitesse horizontale', 'Vitesse verticale', 'Repère, écart horizontal', 'Repère, écart vertical',
    'Dernière réponse horizontale', 'Dernière réponse verticale', 'Santé',
  ],
  short: 'Capteur court', long: 'Capteur long',
  directions: { right: 'à droite', left: 'à gauche', above: 'au-dessus', below: 'en dessous' },
  outputs: ['Poussée horizontale', 'Poussée verticale'], jets: ['Haut', 'Bas', 'Gauche', 'Droite'],
  unitTitles: {
    input: 'Entrée', encoder: 'Unité de l’encodeur', memory: 'Unité de mémoire', decoder: 'Unité du décodeur', output: 'Propulseur',
  },
  unitOf: (n, of) => `${n} sur ${of}`,

  bias: 'Biais', biasNote: 'Ajouté au total, quelles que soient les mesures.',
  incoming: 'Plus grands poids entrants', outgoing: 'Plus grands poids sortants',
  allIncoming: n => `Les ${n} poids entrants et le biais`, allOutgoing: n => `Les ${n} poids sortants`,
  source: 'Depuis', target: 'Vers', weight: 'Poids', index: 'Indice', indexNote: `L’indice est la position dans la liste enregistrée, de 0 à ${count('fr', parameterCount - 1)}.`,
  deltaNote: 'L’écart est la valeur actuelle moins l’ancienne, arrondi à 7 chiffres significatifs. + indique une hausse et − une baisse.',
  matrix: (to, from) => `${to} : poids depuis ${from}`,
  matrixHelp: 'Les flèches passent d’un poids à l’autre. Entrée ouvre l’unité de cette ligne.',
  peak: 'Plus grand poids ici', peakChange: 'Plus grand écart de poids ici',
  axes: {
    column: { name: 'Colonne', previous: 'Colonne précédente', next: 'Colonne suivante' },
    row: { name: 'Ligne', previous: 'Ligne précédente', next: 'Ligne suivante' },
  },
  biasColumn: 'b : biais de chaque unité', open: unit => `Ouvrir ${unit}`,
  chosen: 'Valeur choisie', chosenChange: 'Écart choisi', numbered: n => `Entrée ${n}`,
  sized: value => `Taille maximale dès ±${value}`,
  linkPositive: 'Positif, trait plein', linkNegative: 'Négatif, tirets',
  linesNone: 'Les traits montrent les 10 plus grands poids de chaque bloc. Les points montrent le biais de chaque unité.',
  linesUnit: 'Les points montrent les poids entre cette unité et les couches voisines. Les traits relient les 8 plus grands dans chaque sens.',
  dotsFlight: 'Les points montrent ce qui est enregistré à cet instant.', linesFlight: 'Les traits montrent poids × valeur de mémoire, vers le décodeur.',
  linesGate: gate => `La mémoire utilise les poids affichés sous « ${gate} ».`,
  sizedFlight: line => `Point maximal à ±1, trait maximal dès ±${line}`,
  increase: 'Hausse, plein et trait continu', decrease: 'Baisse, creux et tirets',
  linesChange: 'Les points et les traits montrent l’écart de chaque nombre avec celui du vainqueur précédent. Les plus grands écarts ont un trait.',
  differ: (n, of) => `${n} valeurs sur ${of} sont différentes.`, none: 'Aucun écart ici.', same: 'Ces deux vainqueurs ont exactement les mêmes valeurs. Il n’y a donc rien à tracer.',
  current: 'Actuel', difference: 'Écart',
  changedLabel: 'Valeurs différentes', meanChange: 'Écart absolu moyen',
  incomingChange: 'Plus grands écarts entrants', outgoingChange: 'Plus grands écarts sortants', largestChange: 'Plus grands écarts de cette couche',
  caveat: 'Un grand poids ne prouve pas qu’une mesure compte. Son effet dépend aussi de la mesure et des autres poids.',

  now: 'Valeur actuelle', notRecorded: 'Non enregistré',
  answerNow: 'Réponse actuelle', answer: value => `Réponse ${value}`, jetPower: 'Puissance des propulseurs', ownAnswer: 'Réponse de Pip',
  play: 'Lire l’enregistrement', pause: 'Suspendre l’enregistrement', restart: 'Revoir', time: 'Temps de vol', seconds: 's',
  traces: 'Le vol dans le temps',
  tracesNote: 'Un relevé toutes les deux décisions, puis un dernier à la fin. Chacun contient les capteurs et la puissance des propulseurs à cet instant, avec la mémoire et les réponses de Pip de la décision juste avant.',
  looksKey: 'Plus la ligne est claire, plus la voie est libre. Les flèches indiquent les directions fixes. Le rose suit le déplacement et le vert vise la prochaine porte.',
  barsKey: 'Mémoire : au-dessus de la ligne, la valeur est positive. En dessous, elle est négative. Propulseurs : plus la barre est haute, plus la puissance est forte, comme pour les bouffées de la rediffusion.',
  noLooks: 'Cet enregistrement ne contient pas les lignes des capteurs.',
  missingLooks: (n, of) => `Relevés sans toutes les lignes des capteurs : ${n} sur ${of}. Les lignes manquantes restent vides.`,
  sampleAt: 'Relevé pris à', nearest: { short: 'Obstacle le plus proche du centre de Pip, capteurs courts', long: 'Obstacle le plus proche du centre de Pip, capteurs longs' },
  distance: value => `${value} unités`, clearTo: range => `Dégagé sur ${range} unités`,
  lineOf: (value, range) => `${value} unités dégagées sur ${range}`,
  allReadings: 'Les 29 entrées de ce relevé', input: 'Entrée', value: 'Valeur', measured: 'Mesure',
  readingsNote: '« Valeur » est le nombre lu par le réseau. « Mesure » donne la distance réelle, même si le réseau reçoit une alerte anticipée. Les distances sont en unités de grotte depuis le centre de Pip, qui mesure 2,5 unités de large.',
  timingNote: 'Pip perçoit ceci juste avant sa prochaine décision. Sa mémoire et ses dernières réponses viennent de la décision précédente, au plus 1/30 s avant, et partent de zéro.',
  lastSample: 'Le vol s’arrête ici, donc aucune décision ne suit. Sa mémoire et ses dernières réponses viennent de la dernière, au plus 1/30 s avant.',
  outcome: {
    finished: (s, hp) => `Ce vol a atteint l’arrivée en ${s} s avec ${hp} PV.`,
    lost: s => `Ce vol s’est terminé sans PV au bout de ${s} s.`,
    timeout: s => `Ce vol a manqué de temps au bout de ${s} s.`,
  },
  cave: seed => `Grotte d’essai ${seed}, exclue de l’entraînement.`,
  blank: 'La vitesse, le prochain repère et l’activité de l’encodeur, des portes et du décodeur ne sont pas enregistrés. Ils restent vides.',
  hp: 'PV',

  spread: 'Où se situent les poids',
  spreadNote: 'Un tout nouveau pilote tire chaque poids et chaque biais uniformément entre −0,35 et +0,35. Seule une mutation, chez ce pilote ou un ancêtre, peut en placer un hors de cet intervalle.',
  spreadCount: (n, share) => `${n} des ${weightCount('fr')} poids et biais de ce champion (${share}) se trouvent en dehors.`,
  spreadInside: 'Ceux qui y restent ont pu changer aussi.',
  blocks: {
    encoder: 'Encodeur', update: 'Mémoire · mise à jour', reset: 'Mémoire · réinitialisation', candidate: 'Mémoire · candidat', decoder: 'Décodeur', output: 'Axes',
  },
  showFacts: 'Afficher les détails de la sauvegarde', showTerms: 'Afficher le vocabulaire',
  values: n => `${n} valeurs`, mean: 'Moyenne', deviation: 'Dispersion (écart type)', range: 'Étendue', outside: 'Hors intervalle de départ',
  bar: (low, high, n, share) => `De ${low} à ${high} : ${n} (${share})`, startRange: 'Intervalle de départ', chart: 'Répartition',

  results: 'Les vols de ce champion', resultsNote: 'Les poids montrent comment Pip décide. Seuls les vols montrent ses résultats.', scoreCaveat: 'Chaque génération vole dans trois nouvelles grottes d’entraînement. Les scores de deux générations ne mesurent donc pas un progrès.', testCaveat: n => `Les deux champions volent dans les mêmes grottes de test, exclues de l’entraînement. ${n} grottes restent un petit échantillon.`,
  best: 'Meilleur score de cette génération', median: 'Score médian de cette génération', scoreNote: n => `Trois grottes d’entraînement, ${n} pilotes`,
  tests: n => `Arrivées sur ${n} grottes de test`, validation: n => `Arrivées sur ${n} grottes de validation`,
  pilots: { here: 'Ce champion', first: 'Premier champion du niveau', previous: 'Champion du niveau précédent', starting: 'Population de départ' },
  finishedOf: { tests: 'grottes de test terminées', validation: 'grottes de validation terminées' }, versus: (who, n, of) => `${who} : ${n} / ${of} dans les mêmes grottes`,
  noResults: 'Aucun vol de test n’est conservé pour ce champion.',

  provenance: 'D’où viennent ces nombres',
  provenanceNote: 'Le moteur a vérifié les règles, les tailles et la somme de contrôle de cette sauvegarde avant de lire le pilote. Cette page se contente de la lire. Elle ne peut ni modifier, ni exporter, ni envoyer les poids.',
  facts: {
    bot: 'Bot', level: 'Ce niveau', total: 'Générations au total', rank: 'Rang', save: 'Sauvegarde', seed: 'Graine d’entraînement',
    course: 'Parcours', network: 'Réseau', sigma: 'Force de mutation',
  },
  rankFact: n => `1er sur ${n}, selon le score d’entraînement sur trois grottes`, rankNote: 'En cas d’égalité, le moteur garde le pilote qui vient en premier dans son ordre.',
  examFact: n => `1er sur ${n}, vainqueur de l’examen final`, examNote: (pilots, caves) => `Les ${pilots} meilleurs pilotes ont volé dans ${caves} grottes de plus avec ce parcours et ses cartes uniquement. Les scores d’entraînement départagent les ex æquo.`,
  saveFact: (revision, date) => `Révision ${revision}, ${date}`,
  storage: { garage: 'Dans votre garage privé', browser: 'Enregistrée dans ce navigateur', unverified: 'À vérifier dans le panneau Bot', saving: 'Enregistrement en cours', tab: 'Dans cet onglet uniquement, non enregistrée', replaced: 'Remplacée par celle d’un champion plus récent, toujours affichée ici' },
  scrolling: n => `Grotte défilante, ${n} écrans`, rooms: n => `Grotte verticale, ${n} salles`, room: 'Salle unique',
  networkFact: `Disposition ${layout}, ${weightCount('fr')} valeurs Float32`, sigmaNote: 'Environ l’écart type de chaque changement dans une copie mutée de ce pilote',

  glossary: 'Vocabulaire',
  terms: [
    ['Poids', 'Un nombre appris qui multiplie une valeur en route vers une unité. Un poids négatif inverse le signe de cette valeur.'],
    ['Biais', 'Un nombre appris ajouté au total d’une unité, quelles que soient les entrées.'],
    ['Unité', 'Elle additionne ses entrées pondérées et un biais, puis transforme le total en une valeur.'],
    ['tanh et sigmoïde', 'Des courbes qui ramènent n’importe quel total dans un intervalle fixe. tanh donne de −1 à +1. La sigmoïde donne de 0 à 1.'],
    ['Porte', 'Une valeur de 0 à 1 qui décide de la part qui passe.'],
    ['GRU', `Unité récurrente à portes. Elle met à jour les ${memoryCells} valeurs de la mémoire à court terme de Pip. Elles repartent de zéro à chaque vol.`],
    ['Souvenir d’entraînement', 'Un ancien parcours et ses cartes. Choisissez jusqu’à deux souvenirs pour le troisième vol de chaque génération.'],
    ['Génération', 'Une série de vols pour toute la population. Dans la suivante, quelques-uns des meilleurs pilotes reviennent inchangés, quelques pilotes sont nouveaux et les autres sont des copies mutées.'],
    ['Mutation', 'Des changements aléatoires dans une copie d’un pilote. Dans une copie mutée, chaque poids et chaque biais a 10 % de chances de changer.'],
    ['Dispersion (écart type)', 'L’écart typique entre les valeurs et leur moyenne.'],
  ],
}

export const copy = { en, fr }
export type Copy = typeof en

export const formulas: Record<Exclude<Layer, 'input' | 'memory'> | Gate, string> = {
  encoder: 'e = tanh(W·x + b)',
  update: 'z = sigmoid(W·e + U·h + b)',
  reset: 'r = sigmoid(W·e + U·h + b)',
  candidate: 'c = tanh(W·e + U·(r ⊙ h) + b)',
  decoder: 'd = tanh(W·h′ + b)',
  output: 'answer = tanh((W·d + b) / 2)',
}
export const memoryFormula = 'h′ = z ⊙ h + (1 − z) ⊙ c'

export function formats(lang: Lang) {
  const number = (options: Intl.NumberFormatOptions) => {
    const format = new Intl.NumberFormat(lang, options)
    // Intl writes a hyphen in English. Use the minus sign everywhere.
    return (value: number) => format.format(value).replace('-', '−')
  }
  const tenths = number({ minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' })
  return {
    whole: number({ maximumFractionDigits: 0 }),
    weight: number({ signDisplay: 'exceptZero', minimumFractionDigits: 3, maximumFractionDigits: 3 }),
    precise: number({ signDisplay: 'exceptZero', maximumSignificantDigits: 7 }),
    thousandths: number({ minimumFractionDigits: 3, maximumFractionDigits: 3 }),
    plain: number({ minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    signed: number({ signDisplay: 'exceptZero', minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    points: number({ maximumFractionDigits: 2 }),
    tenths,
    percent: number({ style: 'percent', maximumFractionDigits: 1 }),
    share: share(lang),
    seconds: (ms: number) => tenths(ms / 1000),
    /** The saved Float32, in full. */
    exact: (value: number) => exact(value).replace('.', lang === 'fr' ? ',' : '.').replace(/-/g, '−'),
    date: (ms: number) => date.format(ms),
  }
}

export type Formats = ReturnType<typeof formats>

function direction(angle: number, words: Copy['directions']) {
  const degrees = (angle + 360) % 360
  const across = degrees < 90 || degrees > 270 ? words.right : degrees > 90 && degrees < 270 ? words.left : ''
  const upright = degrees > 0 && degrees < 180 ? words.above : degrees > 180 ? words.below : ''
  return [across, upright].filter(Boolean).join(', ')
}

/** Short code for encoder, memory and decoder units. Outputs show both directions of each axis. Inputs always use their name. */
export function unitCode({ layer, index }: Unit, text: Copy) {
  if (layer === 'input') return String(index)
  if (layer === 'output') return '↔↕'[index]!
  return { encoder: 'E', memory: 'M', decoder: 'D' }[layer] + (index + 1)
}

export function unitName(unit: Unit, lang: Lang) {
  const text = copy[lang]
  if (unit.layer === 'output') return text.outputs[unit.index]!
  if (unit.layer !== 'input') return unitCode(unit, text)
  if (unit.index >= lookCount) return text.inputs[unit.index - lookCount]!
  if (unit.index === travelRay || unit.index === gateRay) return `${text.long} · ${lookName(unit.index, lang)}`
  return `${unit.index < 16 ? text.short : text.long} ${lookName(unit.index, lang)}`
}

/** Where a look line points on screen. */
export function lookName(index: number, lang: Lang) {
  if (index === travelRay) return lang === 'fr' ? 'Sens du déplacement' : 'Direction of travel'
  if (index === gateRay) return lang === 'fr' ? 'Centre de la prochaine porte' : 'Next gate centre'
  const angle = lookAngle(index)!
  const degrees = new Intl.NumberFormat(lang, { signDisplay: index < 16 ? 'auto' : 'exceptZero' }).format(angle).replace('-', '−')
  return `${degrees}°, ${direction(angle, copy[lang].directions)}`
}

/** One recorded input: the number the network reads and what it measures in the game. */
export function inputReading(inputs: Moment['inputs'], index: number, text: Copy, fmt: Formats, distances?: Moment['distances']) {
  const value = inputs[index]
  if (value === undefined) return { value, text: text.notRecorded, measured: '' }
  const range = lookRange(index)
  if (range) return { value, text: fmt.plain(value), measured: text.lineOf(fmt.tenths((distances?.[index] ?? value) * range), String(range)) }
  // Speed and the next marker aren't recorded. That leaves health and Pip's own answers.
  return { value, text: fmt.plain(value), measured: index === inputAt.health ? `${fmt.points(value * 100)} ${text.hp}` : text.ownAnswer }
}

export function inputNote(index: number, text: Copy) {
  return text.inputNotes[inputGroup(index)]
}

export const inputGroupList: { group: InputGroup, start: number, end: number }[] = [
  { group: 'short', start: 0, end: 16 }, { group: 'long', start: 16, end: 22 }, { group: 'motion', start: 22, end: 24 },
  { group: 'marker', start: 24, end: 26 }, { group: 'jets', start: 26, end: 28 }, { group: 'health', start: 28, end: 29 },
]
