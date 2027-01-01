import type { Lang } from '../types'
import type { Measure, Text } from './list'

const plural = (n: number) => n > 1 ? 's' : ''

const en = {
  title: (name: string): string => name === 'Pip' ? 'Pip’s cards' : 'Your cards', back: 'Back', plan: 'Full plan', cancel: 'Cancel', close: 'Close',
  gatesOnly: 'Double the gate bonus', mode: 'Training rewards', cards: 'Cards', manual: 'Fine-tuning',
  guide: 'Choose up to five goals. Start with one thing you want Pip to do better.',
  switchHint: 'Placing a card switches off fine-tuning.', tuneHint: 'Only your weights count. Cards are off.',
  choose: 'Choose cards', optional: 'if you like',
  none: 'No card: she trains with the usual rewards.', plus: (n: number) => `Usual rewards + ${n} card${plural(n)}`, normal: 'Usual rewards',
  byHand: (n: number) => `${n} reward${plural(n)} of your own`,
  slot: (i: number) => `Slot ${i + 1}`, free: 'free', put: 'Put it here', swap: 'Swap',
  now: 'Now choose a slot.', other: 'Choose another slot, or', take: 'Take it out', out: (name: string) => `Take ${name} out`, tapOut: 'Take out', inSlot: 'in a slot',
  ask: (name: string) => `What does “${name}” do?`,
  how: 'Press Enter to pick this card up, then choose a slot.', keys: 'Choose a slot with the arrow keys and press Enter. Escape cancels.',
  picked: (name: string, next: string) => `${name} picked up. ${next}`,
  laid: (name: string, i: number) => `${name} is in slot ${i + 1}.`, replaced: (name: string) => `${name} is back in your hand.`,
  moved: 'Swapped.', dropped: 'Nothing changed.', first: 'Choose a card for this slot.',
  pull: (a: string, b: string) => `${a} and ${b} pull apart.`, both: 'You can try both.', pullShort: (name: string) => `Pulls apart from ${name}`,
  self: 'set by you', changed: 'changed',
  stage: 'She hovers in her cave. Tap her!', sound: 'Sound',
  // Pip herself.
  drag: 'Drag me a card, or tap one!', dragWide: 'Drag me a card, or click one!', empty: 'Just the usual rewards? Fine with me!', two: 'Both? I’ll do my best!',
  without: (name: string) => `Okay, without “${name}”.`, better: 'I’m getting better at this!', same: 'That was fun! Once more?', clever: 'Hee hee! Aren’t I clever?',
  flying: 'Wait, I’ll show you!', sorry: 'Hm, that didn’t work.',
  // The "?" of a card.
  counts: 'What counts', learn: 'What she could learn', cheat: 'How she could cheat', nerds: 'For nerds: the exact points', apart: 'Pulls apart from', give: 'Give it to her', known: 'Works best on a course she already knows.',
  open: 'On First flight only the gate bonus counts. The gates have no middle.',
  length: (long: number, rooms: boolean) => `Points for a cave of ${long} ${rooms ? 'rooms' : 'screens'}. In a longer one, each second, change or hop counts for less.${rooms ? ' Each cave of rooms has its own time limit, so they vary a little.' : ''}`,
  longer: (long: number, rooms: boolean) => `Points for a cave of ${long} ${rooms ? 'rooms' : 'screens'}. A longer one takes more time, so it can cost more.`,
  slider: 'Slider', usual: 'Usual', withCard: 'With this card', ranking: 'Cards shape training only. The monthly ranking never sees them.',
  // The sliders.
  undo: (value: string) => `Back to ${value}`, undoAll: 'Undo all my changes', hands: (n: number) => `This plan had ${n} reward${plural(n)} with ${n > 1 ? 'their own values' : 'its own value'}.`,
  // After a training.
  result: 'What changed', same16: 'The same 16 new caves, before and after this training.', firstOne: 'The same 16 new caves. Before: her first champion. After: her champion now.', measuring: 'She flies 16 new caves, as she was before and as she is now…',
  failed: 'She couldn’t fly the caves for this comparison. Her training is safe.', ready: 'The comparison is ready.', retry: 'Try again', once: 'There is nothing to compare yet. She has flown only one generation.',
  before: 'Before', after: 'After', finished: 'Caves finished', of16: (n: number) => `${n} of 16`, far: 'How far she gets',
  clear: (what: string, n: number) => `${what}, in ${n} of 16 caves`, unclear: (n: number) => `No clear change. Only ${n} of 16 caves agree.`,
  vague: 'No clear change.', equal: 'No change.', unmeasured: 'She did nothing here that can be measured.',
  gateless: 'Nothing to compare yet. In none of these caves did she pass a gate both before and after.',
  more: 'More', less: 'Less', percent: (n: string, more: boolean) => `${n}% ${more ? 'more' : 'less'}`,
  rule: 'How can we tell?', ruleText: 'A change counts only if it points the same way in at least 12 of the 16 caves. Luck alone manages that about 8 times in 100. Training without the card can do it far more often.', alone: 'Training changes her even without cards. So these numbers don’t prove what a card did.',
  normalRun: 'You trained with the usual rewards.', trick: 'Maybe she found a trick!', trickEnd: 'If so, it’s clever: it earns points, but it isn’t what you had in mind.',
  toCards: 'Change cards',
}
type Words = typeof en

export const words: Record<Lang, Words> = {
  en,
  fr: {
    title: name => name === 'Pip' ? 'Les cartes de Pip' : 'Vos cartes', back: 'Retour', plan: 'Plan complet', cancel: 'Annuler', close: 'Fermer',
    gatesOnly: 'Doubler les points des portes', mode: 'Récompenses d’entraînement', cards: 'Cartes', manual: 'Réglage fin',
    guide: 'Choisissez jusqu’à cinq objectifs. Commencez par une chose à améliorer.',
    switchHint: 'Poser une carte désactive le réglage fin.', tuneHint: 'Seuls vos réglages comptent. Les cartes sont désactivées.',
    choose: 'Choisir des cartes', optional: 'si vous voulez',
    none: 'Sans carte : elle s’entraîne avec les récompenses habituelles.', plus: n => `Récompenses habituelles + ${n} carte${plural(n)}`, normal: 'Récompenses habituelles',
    byHand: n => `${n} récompense${plural(n)} à vous`,
    slot: i => `Emplacement ${i + 1}`, free: 'libre', put: 'La poser ici', swap: 'Échanger',
    now: 'Choisissez maintenant un emplacement.', other: 'Choisissez un autre emplacement, ou', take: 'Retirez-la', out: name => `Retirer : ${name}`, tapOut: 'Retirer', inSlot: 'dans un emplacement',
    ask: name => `Que fait « ${name} » ?`,
    how: 'Appuyez sur Entrée pour prendre cette carte, puis choisissez un emplacement.', keys: 'Choisissez un emplacement avec les flèches, puis appuyez sur Entrée. Échap annule.',
    picked: (name, next) => `${name} : carte prise. ${next}`,
    laid: (name, i) => `${name} est dans l’emplacement ${i + 1}.`, replaced: name => `${name} revient dans votre main.`,
    moved: 'Échangées.', dropped: 'Rien n’a changé.', first: 'Choisissez une carte pour cet emplacement.',
    pull: (a, b) => `${a} et ${b} s’opposent.`, both: 'Vous pouvez essayer les deux.', pullShort: name => `S’oppose à ${name}`,
    self: 'réglé par vous', changed: 'modifiée',
    stage: 'Elle flotte dans sa grotte. Touchez-la !', sound: 'Son',
    drag: 'Glissez-moi une carte, ou touchez-la !', dragWide: 'Glissez-moi une carte, ou cliquez dessus !', empty: 'Juste les récompenses habituelles ? Ça me va !', two: 'Les deux ? Je ferai de mon mieux !',
    without: name => `D’accord, sans « ${name} ».`, better: 'Je progresse !', same: 'C’était amusant ! On recommence ?', clever: 'Hi hi ! Je suis maligne, non ?',
    flying: 'Attendez, je vous montre !', sorry: 'Hum, ça n’a pas marché.',
    counts: 'Ce qui compte', learn: 'Ce qu’elle pourrait apprendre', cheat: 'Comment elle pourrait tricher', nerds: 'Pour les curieux : les points exacts', apart: 'S’oppose à', give: 'La lui donner', known: 'Fonctionne mieux sur un parcours qu’elle connaît déjà.',
    open: 'Sur Premier vol, seul le bonus de passage compte. Les portes n’ont pas de milieu.',
    length: (long, rooms) => `Points pour une grotte de ${long} ${rooms ? 'salles' : 'écrans'}. Dans une plus longue, chaque seconde, changement ou saut compte moins.${rooms ? ' Chaque grotte à salles a sa propre limite de temps, donc ils varient un peu.' : ''}`,
    longer: (long, rooms) => `Points pour une grotte de ${long} ${rooms ? 'salles' : 'écrans'}. Une plus longue prend plus de temps et peut donc coûter plus.`,
    slider: 'Curseur', usual: 'D’habitude', withCard: 'Avec cette carte', ranking: 'Les cartes ne servent qu’à l’entraînement. Le classement du mois n’en tient jamais compte.',
    undo: value => `Revenir à ${value}`, undoAll: 'Annuler mes modifications', hands: n => `Ce plan avait ${n} récompense${plural(n)} avec ${n > 1 ? 'leurs propres valeurs' : 'sa propre valeur'}.`,
    result: 'Ce qui a changé', same16: 'Les mêmes 16 grottes inédites, avant et après cet entraînement.', firstOne: 'Les mêmes 16 grottes inédites. Avant : sa première championne. Après : sa championne actuelle.', measuring: 'Elle traverse 16 grottes inédites, comme avant et comme maintenant…',
    failed: 'Elle n’a pas pu voler dans les grottes de cette comparaison. Son entraînement est intact.', ready: 'La comparaison est prête.', retry: 'Réessayer', once: 'Il n’y a encore rien à comparer. Elle n’a volé que pendant une génération.',
    before: 'Avant', after: 'Après', finished: 'Grottes terminées', of16: n => `${n} sur 16`, far: 'Jusqu’où elle va',
    clear: (what, n) => `${what}, dans ${n} grottes sur 16`, unclear: n => `Pas de changement net. Seulement ${n} grotte${plural(n)} sur 16 ${n > 1 ? 'vont' : 'va'} dans ce sens.`,
    vague: 'Pas de changement net.', equal: 'Aucun changement.', unmeasured: 'Rien à mesurer ici dans ses vols.',
    gateless: 'Rien à comparer pour l’instant. Dans aucune de ces grottes, elle n’a passé une porte à la fois avant et après.',
    more: 'Plus', less: 'Moins', percent: (n, more) => `${n} % de ${more ? 'plus' : 'moins'}`,
    rule: 'Comment le savoir ?', ruleText: 'Un changement compte seulement s’il va dans le même sens dans au moins 12 grottes sur 16. Le hasard seul y arrive environ 8 fois sur 100. Un entraînement sans la carte peut y arriver bien plus souvent.', alone: 'L’entraînement la change aussi sans carte. Ces chiffres ne prouvent donc pas ce qu’a fait une carte.',
    normalRun: 'Vous avez utilisé les récompenses habituelles.', trick: 'Elle a peut-être trouvé une astuce !', trickEnd: 'Si oui, c’est malin : cela rapporte des points, mais ce n’est pas ce que vous aviez en tête.',
    toCards: 'Changer de cartes',
  },
}

interface Said { name: Text; unit?: Text; /** A share, shown in percent. */ share?: true; more?: Text; less?: Text }
export const measures: Record<Measure, Said> = {
  finished: { name: ['Flights that reached the flag', 'Vols terminés'], share: true },
  gates: { name: ['Gates passed in order', 'Portes passées dans l’ordre'], share: true },
  far: { name: ['How far she gets', 'Jusqu’où elle va'], share: true, more: ['Further', 'Plus loin'], less: ['Less far', 'Moins loin'] },
  middle: { name: ['Distance from the middle', 'Écart avec le milieu'], unit: ['body widths', 'fois sa largeur'], more: ['Further from the middle', 'Plus loin du milieu'], less: ['Closer to the middle', 'Plus près du milieu'] },
  lost: { name: ['Health lost per flight', 'PV perdus par vol'], unit: ['of 100', 'sur 100'] },
  near: { name: ['Time near a wall', 'Temps près d’une paroi'], unit: ['s', 's'] },
  time: { name: ['Time per flight', 'Durée du vol'], unit: ['s', 's'] },
  jets: { name: ['Jets at full power', 'Propulseurs à pleine puissance'], unit: ['s', 's'] },
  jumpy: { name: ['Changes of power per flight', 'Changements de puissance par vol'] },
}
