import { memoryCells } from '../brain-data/shape'
import { extras } from '../setup/config'
import { labels } from '../setup/labels'
import type { Lang } from '../types'

export const copy = {
  en: {
    start: 'Generation 1 training',
    finishes: 'Finishes / attempts',
    starting: (population: number) => `Starting population for this run · ${population} pilots × 3 training caves.`,
    selection: 'After all attempts were scored, the first champion was the pilot with the highest training score.',
    examined: 'The first champion won the final exam among the 16 pilots with the highest training score.',
    fresh: {
      title: 'Fresh start · 0 prior generations',
      detail: 'Every pilot started with random weights. No pretrained model was loaded.',
    },
    continued: {
      title: 'Continued from this bot’s trained population',
      detail: 'Generation 1 of this level included pilots from the previous level, their variants and new random pilots.',
    },
    attempts: 'Each generation shares 3 new caves. Every pilot gets one attempt per cave. Short-term memory resets before every flight.',
    resume: 'Resuming keeps the same plan and picks up after the last saved generation.',
    validation: 'Latest validation',
    shared: 'Every 10 generations, the starting population and champions fly the same 3 new caves outside training.',
    initial: 'Starting population', failures: 'Failures',
    firstChampion: 'First champion', champion: 'Champion',
    comparison: 'Champion comparison',
    heldOut: (n: number) => `The same ${n} test caves are kept out of training and validation. The replay shows one separate cave.`,
    inherited: 'The previous champion comes from the last run.',
    previous: 'Previous', recorded: 'Recorded', earlier: 'Earlier recording',
    same: 'Both columns show the first champion.',
    pilot: 'Champion', early: 'First', latest: 'Latest', gen: 'Gen',
    completion: 'Finish rate', failed: 'Failures / trials', progress: 'Mean progress',
    medianTime: 'Median finish time', hp: 'Mean HP left',
    timeNote: 'Only finishes count toward the median. A dash means no finishes.',
    noTests: 'No champion comparison recorded here.',
    training: 'Training scores',
    trainingNote: 'Each generation flies fresh caves. Higher scores may not carry over to the test caves.',
    noScores: 'Scores appear after the first complete generation.',
    best: 'Best', median: 'Median', generation: 'Generation', scores: 'Results by generation',
    rewards: 'Score breakdown', rewardNote: 'Points behind the best training score',
    total: 'Total score',
    terms: {
      finish: 'Finish', progress: 'Furthest progress', checkpoint: 'Checkpoints', health: 'HP at finish',
      time: 'Flight time', damage: 'Damage', loss: 'Destruction',
    },
    otherTerms: 'Other rewards',
    memory: 'Replay memory',
    jetNote: 'Each jet shows its power at this moment, as its puff does in the replay. It’s named after the way it pushes Pip, so the puff leaves on the other side. All four start at zero.',
    memoryNote: `The ${memoryCells} memory values range from −1 to +1. Each row keeps its last readings after the flight ends. A dash means no reading.`,
    readings: 'Jets and health', up: 'Up', down: 'Down', left: 'Left', right: 'Right', health: 'HP', missing: 'Not recorded',
    unit: 'Unit', noSample: 'No sample at this time.',
  },
  fr: {
    start: 'Entraînement de la génération 1',
    finishes: 'Arrivées / essais',
    starting: (population: number) => `Population de départ de cette session · ${population} pilotes × 3 grottes d’entraînement.`,
    selection: 'Une fois tous les essais terminés, le premier champion a été désigné d’après le meilleur score d’entraînement.',
    examined: 'Le premier champion a remporté l’examen final parmi les 16 pilotes au meilleur score d’entraînement.',
    fresh: {
      title: 'Premier niveau · 0 génération héritée',
      detail: 'Chaque pilote a démarré avec des poids aléatoires. Aucun modèle préentraîné n’a été chargé.',
    },
    continued: {
      title: 'Population héritée du niveau précédent',
      detail: 'La génération 1 réunissait des pilotes déjà entraînés de ce bot, leurs variantes et de nouveaux pilotes créés au hasard.',
    },
    attempts: 'À chaque génération, les pilotes partagent 3 nouvelles grottes. Chacun fait un essai par grotte. La mémoire à court terme est remise à zéro avant chaque vol.',
    resume: 'La reprise conserve le même plan et repart de la dernière génération sauvegardée.',
    validation: 'Dernière validation',
    shared: 'Toutes les 10 générations, la population de départ et les champions sont testés sur les trois mêmes nouvelles grottes hors entraînement.',
    initial: 'Population de départ', failures: 'Échecs',
    firstChampion: 'Premier champion', champion: 'Champion',
    comparison: 'Comparatif des champions',
    heldOut: (n: number) => `Les mêmes ${n} grottes de test sont réservées à ce comparatif, hors entraînement et validation. La rediffusion montre une autre grotte.`,
    inherited: 'Le champion précédent vient de la dernière session.',
    previous: 'Précédent', recorded: 'Archivé', earlier: 'Enregistrement antérieur',
    same: 'Les deux colonnes présentent le premier champion.',
    pilot: 'Champion', early: 'Premier', latest: 'Dernier', gen: 'Gén.',
    completion: 'Taux de réussite', failed: 'Échecs / essais', progress: 'Progression moyenne',
    medianTime: 'Temps médian', hp: 'PV restants en moyenne',
    timeNote: 'Seules les arrivées comptent pour la médiane. Un tiret indique qu’aucun vol n’a abouti.',
    noTests: 'Aucun comparatif des champions enregistré ici.',
    training: 'Scores d’entraînement',
    trainingNote: 'Les grottes changent à chaque génération. Un meilleur score ne garantit pas de meilleurs résultats en test.',
    noScores: 'Les scores s’afficheront après la première génération complète.',
    best: 'Meilleur', median: 'Médiane', generation: 'Génération', scores: 'Résultats par génération',
    rewards: 'Détail du score', rewardNote: 'Points du meilleur score d’entraînement',
    total: 'Score total',
    terms: {
      finish: 'Arrivée', progress: 'Progression maximale', checkpoint: 'Points de contrôle', health: 'PV à l’arrivée',
      time: 'Durée du vol', damage: 'Dégâts', loss: 'Destruction',
    },
    otherTerms: 'Autres récompenses',
    memory: 'Mémoire en rediffusion',
    jetNote: 'Chaque propulseur indique sa puissance à cet instant, comme sa bouffée dans la rediffusion. Il porte le nom du sens dans lequel il pousse Pip, donc la bouffée sort du côté opposé. Les quatre partent de zéro.',
    memoryNote: `Les ${memoryCells} valeurs de mémoire vont de −1 à +1. Les dernières mesures restent affichées en fin de vol. Un tiret indique une mesure absente.`,
    readings: 'Propulseurs et santé', up: 'Haut', down: 'Bas', left: 'Gauche', right: 'Droite', health: 'PV', missing: 'Non enregistré',
    unit: 'Unité', noSample: 'Aucune mesure à cet instant.',
  },
}

/** The parts of a score with their names, in the order of the page. Rewards without a name here share
 * one last line, so the lines always add up to the score. A part that is missing has no value. */
export function scoreTerms(terms: Record<string, number>, lang: Lang): { key: string, label: string, value?: number }[] {
  // The rewards for how she flies appear only if they counted.
  const flown = extras.filter(key => key in terms).map(key => [key, labels[lang].terms[key]])
  const names: Record<string, string> = { ...copy[lang].terms, ...Object.fromEntries(flown) }
  if ('backtrack' in terms) names.backtrack = lang === 'fr' ? 'Retour par une porte franchie' : 'Back through a checkpoint'
  if ('memory' in terms) names.memory = lang === 'fr' ? 'Vol souvenir' : 'Memory flight'
  const named = Object.entries(names).map(([key, label]) => ({ key, label, value: terms[key] }))
  const other = Object.entries(terms).reduce((sum, [key, value]) => key in names ? sum : sum + value, 0)
  return other ? [...named, { key: 'other', label: copy[lang].otherTerms, value: other }] : named
}

// A resume preserves the origin of the plan, even if it now has many saved generations.
export function planOrigin(lang: 'en' | 'fr', inherited?: boolean) {
  if (inherited === undefined) return
  return inherited ? copy[lang].continued : copy[lang].fresh
}
