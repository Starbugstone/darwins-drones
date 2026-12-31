import type { Lang } from '../types'

// The text follows one style: short full sentences, one idea in each, and one name for each thing.
// **Two stars** mark bold words. Rich.ts draws them.

export const jets = { en: ['up', 'down', 'left', 'right'], fr: ['du haut', 'du bas', 'de gauche', 'de droite'] } as const

/** The powers of the four jets, in a sentence. */
export const jetPowers = {
  en: ([up, down, left, right]: string[]) => `${up} up, ${down} down, ${left} left and ${right} right`,
  fr: ([up, down, left, right]: string[]) => `${up} en haut, ${down} en bas, ${left} à gauche et ${right} à droite`,
} as const

/** Names for a list or a label. The words above fit into a sentence. */
export const jetNames = { en: ['Up', 'Down', 'Left', 'Right'], fr: ['Haut', 'Bas', 'Gauche', 'Droite'] } as const

export type Ending = { finished: boolean, hp: number, seconds: string, share: string }

const en = {
  title: 'How Pip learns',
  hero: 'Pip, a small orange bot with long ears and a red scarf',
  lead: 'Pip flies with a real neural network. People use the same kind of AI to recognise pictures and to chat, but Pip’s network is tiny. This page shows you how it works.',
  own: 'The examples come from your bot,', round: (now: number, all: number) => `Generation ${now} of ${all}`,
  loading: 'The game is opening your bot…',
  sample: {
    new: 'You haven’t trained a bot yet. Sample Pip, a bot that we trained, shows you how it works.',
    choose: 'You haven’t chosen a bot yet. Until then, the examples come from Sample Pip, a bot that we trained.',
    unread: 'The game can’t open your bot right now. The examples come from Sample Pip, a bot that we trained.',
    rooms: 'Your bot last trained in vertical caves, and this page can’t draw those yet. The examples come from Sample Pip, a bot that we trained.',
  },
  start: 'Look inside', contents: 'On this page', numbers: 'Show me the numbers', full: 'Open the full brain', back: 'Back to the full brain',
  names: ['Is it a real brain?', 'One thought, step by step', 'Be a neuron', 'What she keeps and what she forgets', 'How she gets better', 'Her first brain and today’s', 'Two ways an AI can learn', 'True or false?'],

  real: {
    say: 'My brain is real! It’s just very, very small.',
    text: [
      'Pip’s brain is a list of **6,688 numbers**. First, Pip senses the cave. Then her brain multiplies what she senses by those numbers and adds up the results. The answer tells each jet how hard to blow.',
      'Nobody wrote a rule such as “if there is a rock, go up”. Nobody steers her either. Pip has to fly by herself. Everything she can do is in those numbers, and training found them.',
    ],
    soft: 'This kind of program is called a **neural network**, because nerve cells inspired it. It is much simpler than an animal’s brain. It doesn’t feel or want anything.',
    picture: 'Pip’s brain is one sheet of paper. Beside it stands a stack of paper as tall as eight Eiffel Towers.',
    sheet: '1 sheet', stack: '26 million sheets', towers: '8 Eiffel Towers',
    caption: 'Imagine that all of Pip’s numbers fit on one sheet of paper. GPT-3, a language AI from 2020, has 175 billion numbers. Its stack of paper would be about 2.6 km high. That is as tall as eight Eiffel Towers.',
  },

  thought: {
    say: 'I have a new thought 30 times a second. Watch my beams!',
    flight: 'Pip flies through her test cave with her 22 beams of light', network: 'Pip’s network at this moment, in five rows',
    play: 'Play the flight', pause: 'Pause the flight', time: 'Moment in the flight', seconds: (s: string) => `${s} s`,
    mine: 'This is your bot’s own test flight.', theirs: 'This is Sample Pip’s test flight.',
    near: (where: string) => `The nearest rock is **${where}**.`, far: 'No short beam touches rock.',
    strongest: (jet: string, power: string) => `Her strongest jet is **${jet}, at ${power}**.`, drifts: 'All her jets are **off**, so she drifts.',
    where: ['to her right', 'above her, to the right', 'above her', 'above her, to the left', 'to her left', 'below her, to the left', 'below her', 'below her, to the right'],
    gate: 'Checkpoint', finish: 'Finish',
    keys: ['Above zero', 'Below zero', 'A bigger dot is further from zero.'], tap: 'Select a row to read what it does.',
    rows: [['She senses', '31 numbers'], ['She mixes', '24 neurons'], ['She remembers', '32 notes'], ['She decides', '12 neurons'], ['She blows', '4 jets']],
    senses: (near: string) => `22 beams of light measure how far away the rock is. ${near} Pip also senses her speed, the way to the next checkpoint, her last four answers and her health.`,
    mixes: 'Each of these 24 neurons listens to all 31 numbers, and each one combines them in its own way. One neuron may react to the floor and the speed. Another may react to something that we have no word for.',
    remembers: 'Pip keeps 32 notes about this flight. The curved arrow shows that each thought passes its notes to the next thought. That is how Pip uses what happened a moment ago.',
    decides: '12 neurons read the notes and prepare the answer for the jets.',
    blows: (powers: string) => `Pip gives one answer for each jet. Right now she asks for ${powers}. She thinks again a thirtieth of a second later.`,
    details: [
      '31 numbers go in. They are 22 beams, 2 numbers for her speed, 2 for the way to the next checkpoint, her last 4 answers and her health.',
      '24 neurons mix these numbers. Then 32 memory cells change, and 12 neurons read them. Finally, 4 answers come out.',
      'A jet stays off until its answer passes 50%. From there it pushes harder and harder, up to full power at 100%. All four jets work in the same way.',
      'Pip flies as if in space. Nothing pulls her down and nothing slows her down. She drifts in a straight line until a jet pushes her or she touches a wall.',
      'If she hits a wall fast, she loses a lot of HP. A slow touch costs her nothing.',
      'The game tells Pip where the next checkpoint is. She doesn’t have to find it.',
    ],
  },

  neuron: {
    say: 'Oh no, this neuron is all wrong! Can you fix it?',
    text: 'A neuron is a tiny calculator. It has one **knob** for each thing that it listens to. The knob sets how much that thing counts. If the knob is below zero, it turns the effect around. This neuron controls the up jet. Turn its two knobs until Pip does the right thing in all three pictures.',
    scenes: [['The floor is close', 'Push up hard'], ['The roof is close', 'Don’t push up'], ['There is lots of room', 'Let her drift']],
    pushes: (power: string) => `She pushes up ${power}`, right: 'right',
    below: 'Rock close below', above: 'Rock close above',
    sum: (a: string, b: string, total: string, out: string, power: string) => `In the first picture, the neuron adds 0.9 × ${a} and 0.1 × ${b}. That makes **${total}**. It squeezes this total into an answer of **${out}**. A jet starts above 50%, so this one pushes with **${power}**.`,
    hint: 'Hint: which rock should make her push up? Which rock should stop her?',
    win: 'You did it! You trained a neuron by hand. Pip’s brain has 6,688 numbers to get right.',
    details: [
      'You trained a practice neuron with 2 knobs. Pip has 72 neurons, and some of them listen to 56 things at once.',
      'The real name for a knob is **weight**. Each neuron also has a **bias**, which is a number that it always adds. Pip’s weights and biases together make 6,688 numbers.',
      'Pip flies as if in space. If she has enough room, she can rest her jets and drift. This is why the third picture asks for no push at all.',
    ],
  },

  notes: {
    say: 'I keep what I learned. I only forget the details of my last flight.',
    skills: 'Her skills', skillsNote: 'These are the 6,688 numbers. They never change during a flight.',
    skillsList: [['In the next cave', 'Kept'], ['On a harder level', 'Kept, and trained further'], ['When you close the game', 'Kept in your save']],
    memory: 'Her notes', memoryNote: 'These are the 32 numbers of her memory. Pip rewrites them at every thought, so she can use what happened a moment ago.',
    memoryList: [['During a flight', 'Kept, but always changing', true], ['In the next cave', 'Wiped', false], ['When you close the game', 'Wiped', false]] as [string, string, boolean][],
    test: 'Try it: wipe her notes in the middle of a flight', choice: 'Her notes', kept: 'With her notes', wiped: 'Without her notes', other: 'Show another moment',
    result: (s: string, jet: string, a: string, b: string) => `At ${s} seconds, Pip asks the **${jet} jet** for **${a}**. Without her notes, she would ask for **${b}**.`,
    small: 'At this moment, her notes hardly matter.',
    soft: 'The brain, the cave and the moment are the same. Only the notes are different. Nobody knows what each note means, because nobody chose it. Pip’s notes came out of her training.',
    details: [
      'This kind of memory is called a **GRU**, which stands for gated recurrent unit.',
      'Each note has a gate between 0 and 1. If the gate is near 1, Pip keeps the old note. If the gate is near 0, she writes a new one.',
      'For example, the old note is 0.8, the new idea is −0.2 and the gate is 0.9. The new note is 0.9 × 0.8 + 0.1 × −0.2 = 0.70.',
    ],
  },

  evolution: {
    say: (n: string) => `There are ${n} of me! We all try, and the best ones pass on their brain.`,
    text: 'You turned 2 knobs by hand. Nobody can do that for 6,688 numbers, so the game copies an idea from nature. It tries many brains, keeps the best ones, changes their copies a little and tries again. This is called **evolution**. One round is called a **generation**.',
    dots: (n: string) => `${n} dots, one for each Pip`, steps: ['Fly', 'Score', 'Keep', 'Copy', 'Add'], stepsName: 'Steps of a generation',
    fly: ['Everybody flies', (n: string) => `${n} Pips fly the same three new caves. Each Pip has her own numbers.`] as [string, (n: string) => string],
    score: ['Everybody gets points', 'With the balanced rewards, the finish gives the most points. Distance and checkpoints give points too. Bumps and lost time cost points. In the picture, a brighter dot has a better score.'],
    keep: [(k: string) => k === '1' ? 'The best Pip stays' : `The best ${k} stay`, 'The game doesn’t change a brain that stays. The other Pips make room for new ones.'] as [(k: string) => string, string],
    copy: [(k: string) => `The game makes ${k} changed copies`, 'If a Pip has a better score, the game is more likely to copy her. In each copy, about 1 number in 10 changes a little at random. Most changes don’t help, but a few do.'] as [(k: string) => string, string],
    add: [(k: string) => k === '1' ? 'A new Pip joins' : `${k} new Pips join`, 'A new Pip starts with random numbers. Most new Pips don’t get far, but sometimes one brings something new.'] as [(k: string) => string, string],
    state: (now: number, all: number, done: string, total: string) => `Generation ${now} of ${all}. ${done} of ${total} flights reached the finish.`,
    next: 'Next step', nextRound: 'Next generation', again: 'Start again',
    mine: 'Your bot’s training', theirs: 'Sample Pip’s training',
    paths: (g: number) => `The paths of 12 Pips in generation ${g}`,
    random: (n: string) => `**Generation 1.** These are 12 of the ${n} Pips. Their numbers are still random.`,
    ranked: (g: number) => `**Generation ${g}.** These 12 Pips go from the best score to the lowest.`,
    reached: (k: number) => k === 0 ? 'None of the 12 reached the finish here.' : k === 1 ? 'One of the 12 reached the finish here.' : `${k} of the 12 reached the finish here.`,
    borrowed: 'Your save no longer holds your bot’s first generation, so this picture shows Sample Pip’s.',
    bars: (total: string) => `Flights that reached the finish, out of ${total}`, bar: (g: number, done: string) => `Generation ${g}: ${done} ${done === '1' ? 'flight' : 'flights'}`,
    barsNote: 'The number under each bar is the generation. The bars don’t rise every time. Each generation gets three new caves, and some caves are harder.',
    details: (n: string, flights: string, keep: string, copies: string) => [
      `${n} Pips fly 3 caves each. That makes ${flights} flights in each generation.`,
      `Pips that stay: ${keep}. Changed copies: ${copies}. New Pips with random numbers: ${keep}.`,
      'To choose a parent, the game draws 5 Pips at random and takes the best one.',
      'In a copy, each number has a 10% chance of a small random change. That makes about 669 changes.',
      'Your reward settings decide which Pip scores best. They don’t change a brain directly.',
    ],
  },

  brains: {
    titles: { first: 'Her first brain and today’s', previous: 'Her last level and today', only: 'Her first brain' },
    say: {
      first: 'Look, this was my very first brain!', previous: 'Look how my brain from our last level flies!',
      only: 'This is my very first brain. Let’s train it some more!', none: 'My first brain? You haven’t made it yet!',
    },
    before: { first: 'First brain, generation 1', previous: 'Champion of the last level' }, today: (g: number) => `Today, generation ${g}`,
    firstLevel: 'First brain, from the first level', todayLater: (g: number) => `Today, generation ${g} of this level`,
    finish: ({ seconds, hp }: Ending) => `She reached the finish in ${seconds} s with ${hp} HP.`,
    crash: ({ share }: Ending) => `She ran out of HP after ${share} of the way.`,
    late: ({ share }: Ending) => `She ran out of time after ${share} of the way.`,
    missed: (n: number, share: string) => `She flew past checkpoint ${n} without going through it. The game counts ${share} of the way.`,
    missedFinish: 'She flew past the finish without going through it.',
    again: 'Fly both again',
    tests: (a: number, b: number) => `Both Pips fly the same cave, and neither of them trained in it. The game also tests them in eight other new caves. The earlier brain reached the finish in **${a}** of them, and today’s brain in **${b}**.`,
    worse: 'A later brain isn’t always better.',
    map: 'Her whole brain, with one dot for each number', view: 'Brain on the map', short: { first: 'First brain', previous: 'Last level' }, now: 'Today', change: 'What’s different',
    value: ['Above zero', 'Below zero', 'A darker dot is closer to zero.'], moved: ['The number went up.', 'The number went down.', 'A black dot is still the same.'],
    same: (share: string) => `${share} the same`,
    shared: { first: (n: string) => `${n} of her 6,688 numbers are exactly the same as in your first champion.`, previous: (n: string) => `${n} of her 6,688 numbers are exactly the same as in the champion of the last level.` },
    family: {
      first: 'Two random brains would never match like that. Today’s Pip is a descendant of that first champion. The game copied her and changed the copies a little.',
      previous: 'Two random brains would never match like that. Both Pips belong to the same family.',
    },
    gone: 'Each new copy changes a few more numbers, so this share gets smaller. It falls to 0% when another family of Pips takes over.', other: 'Another family of Pips has probably taken over since then.',
    twin: {
      first: 'This is still the same brain. The game never changes the best Pips, and your first champion won again. Train more generations, then come back to see what changed.',
      previous: 'This is still the same brain. The game never changes the best Pips, and the champion of the last level won again. Train more generations, then come back to see what changed.',
    },
    one: 'One number, close up', beam: (where: string) => `This number sets how much one neuron listens to the beam that points ${where}.`,
    beams: ['right', 'up and right', 'up', 'up and left', 'left', 'down and left', 'down', 'down and right'], then: 'Before',
    more: 'Today’s brain listens to that beam more.', less: 'Today’s brain listens to that beam less.', flip: 'The number crossed zero, so the beam now has the opposite effect.',
    careful: 'We can see that this number changed. We can’t say that it made Pip fly better, because all the numbers work together.',
    onlyNote: 'This bot has finished one generation, so there is no other brain to compare yet. Train another generation, then come back to see what changed.',
    none: 'Your own bot will be here', noneNote: 'Train Pip for one generation, then come back to see her own brain. After the second generation, you can compare it with her first one.',
  },

  ways: {
    say: 'I learn by trying. Many other AIs learn from answers.',
    trying: 'By trying, like Pip', tryingLoop: ['Many try', 'Keep the best', 'Copy and change'], tryingPicture: 'Many brains try. The game keeps the best, copies them and changes the copies. Then it starts again.',
    tryingText: 'Many brains try. The game copies the best ones with small random changes. It only needs to know **which Pip did well**.',
    tryingSoft: 'This is called neuroevolution. It suits Pip, because the game can measure how far she got. Nobody can say how hard each jet should have blown at every moment.',
    answers: 'From answers, like most big AIs', answersLoop: ['One guesses', 'Check the answer', 'Change the numbers'], answersPicture: 'One brain guesses. The computer checks the answer and changes the numbers. Then it starts again.',
    answersText: 'One brain makes a guess. The computer compares the guess with the **right answer**. It works out which way to change every number, and then changes each one a tiny bit.',
    answersSoft: 'This is called backpropagation. For example, people show the brain a million photos with the label “cat” or “not a cat”. A language AI practises by guessing the next word.',
    end: 'Both ways give you a network full of numbers that work. Some flying AIs learn with backpropagation too. Pip’s game uses evolution, so you can watch every step.',
  },

  quiz: {
    yes: 'True', no: 'False', answer: 'Your answer', right: 'Right!', wrong: 'Not quite.', isTrue: 'It’s true.', isFalse: 'It’s false.',
    questions: (good: number, best: number, later: number) => [
      { text: 'Pip knows what a wall is.', truth: false, why: 'Pip only gets numbers that say how far her beams reach. She learned what to do when a number gets small.' },
      { text: 'A later generation always flies better.', truth: false, why: `Sample Pip shows why. Her champion of generation ${good} reached the finish in ${best} of 8 test caves. The next champion reached it in ${later} of 8. A champion can also be lucky.` },
      { text: 'If you train two bots in the same way, you get two different Pips.', truth: true, why: 'Each bot starts with its own random numbers. One may fly near the roof, while the other flies in the middle.' },
      { text: 'Somebody can read Pip’s brain and say what every number does.', truth: false, why: 'We can see all 6,688 numbers, but nobody gave them a meaning. Scientists have the same problem with big AIs.' },
      { text: 'Pip should practise in one cave until she knows it by heart.', truth: false, why: 'Then she might only learn that one cave. Pip gets new caves in every generation, so she learns to fly in caves that she has never seen. The monthly challenge isn’t open yet. It will use a secret cave where nobody can practise.' },
      { text: 'Pip learns while she flies.', truth: false, why: 'During a flight, only her notes change. Her 6,688 numbers change between generations, in the copies.' },
    ],
  },

  end: { title: 'Now you know how Pip thinks', say: 'You know my brain better than I do! Shall we practise?', train: 'Train Pip', teach: 'Teach Pip to fly', words: 'All the words in one place' },
  words: [
    ['Neural network', 'Many small calculators that pass numbers to each other. Each calculator is a neuron.'],
    ['Neuron', 'It multiplies what it hears by its weights and adds a bias. Then it squeezes the total into a small range.'],
    ['Weight', 'It sets how much one thing counts for one neuron. On this page, we also call it a knob.'],
    ['Bias', 'A neuron always adds this number, whatever it hears.'],
    ['GRU', 'This is the kind of memory that holds Pip’s 32 notes.'],
    ['Generation', 'In one generation, all the Pips fly and the game makes the next ones.'],
    ['Mutation', 'This is a small random change in a copy.'],
    ['Champion', 'This is the Pip with the most points in a generation. She is the one that you see on this page.'],
  ],
}

const fr: typeof en = {
  title: 'Comment Pip apprend',
  hero: 'Pip, un petit robot orange avec de longues oreilles et une écharpe rouge',
  lead: 'Pip vole avec un vrai réseau de neurones. On utilise le même type d’IA pour reconnaître des images ou pour discuter, mais le réseau de Pip est minuscule. Cette page vous montre comment il fonctionne.',
  own: 'Les exemples viennent de votre bot,', round: (now, all) => `Génération ${now} sur ${all}`,
  loading: 'Le jeu ouvre votre bot…',
  sample: {
    new: 'Vous n’avez pas encore entraîné de bot. Pip témoin, un bot que nous avons entraîné, vous montre comment ça marche.',
    choose: 'Vous n’avez pas encore choisi de bot. En attendant, les exemples viennent de Pip témoin, un bot que nous avons entraîné.',
    unread: 'Le jeu ne peut pas ouvrir votre bot pour l’instant. Les exemples viennent de Pip témoin, un bot que nous avons entraîné.',
    rooms: 'Votre bot s’est entraîné en dernier dans des grottes verticales, que cette page ne sait pas encore dessiner. Les exemples viennent de Pip témoin, un bot que nous avons entraîné.',
  },
  start: 'Regarder à l’intérieur', contents: 'Sur cette page', numbers: 'Montrez-moi les chiffres', full: 'Ouvrir le cerveau complet', back: 'Retour au cerveau complet',
  names: ['Est-ce un vrai cerveau ?', 'Une pensée, étape par étape', 'Devenez un neurone', 'Ce qu’elle garde et ce qu’elle oublie', 'Comment elle progresse', 'Son premier cerveau et celui d’aujourd’hui', 'Deux façons d’apprendre pour une IA', 'Vrai ou faux ?'],

  real: {
    say: 'Mon cerveau est réel ! Il est juste très, très petit.',
    text: [
      'Le cerveau de Pip est une liste de **6 688 nombres**. D’abord, Pip perçoit la grotte. Ensuite, son cerveau multiplie ce qu’elle perçoit par ces nombres et additionne les résultats. La réponse dit à chaque propulseur avec quelle force souffler.',
      'Personne n’a écrit de règle comme « s’il y a un rocher, monte ». Personne ne la pilote non plus. Pip doit voler toute seule. Tout ce qu’elle sait faire se trouve dans ces nombres, et l’entraînement les a trouvés.',
    ],
    soft: 'Ce type de programme s’appelle un **réseau de neurones**, car les cellules nerveuses l’ont inspiré. Il est beaucoup plus simple que le cerveau d’un animal. Il ne ressent rien et ne veut rien.',
    picture: 'Le cerveau de Pip tient sur une feuille de papier. À côté se dresse une pile de papier aussi haute que huit tours Eiffel.',
    sheet: '1 feuille', stack: '26 millions', towers: '8 tours Eiffel',
    caption: 'Imaginez que tous les nombres de Pip tiennent sur une feuille de papier. GPT-3, une IA de langage de 2020, a 175 milliards de nombres. Sa pile de papier mesurerait environ 2,6 km. C’est la hauteur de huit tours Eiffel.',
  },

  thought: {
    say: 'J’ai une nouvelle pensée 30 fois par seconde. Regardez mes rayons !',
    flight: 'Pip traverse sa grotte de test avec ses 22 rayons de lumière', network: 'Le réseau de Pip à ce moment, sur cinq rangées',
    play: 'Lire le vol', pause: 'Mettre le vol en pause', time: 'Moment du vol', seconds: s => `${s} s`,
    mine: 'C’est un vol de test de votre propre bot.', theirs: 'C’est un vol de test de Pip témoin.',
    near: where => `La roche la plus proche est **${where}**.`, far: 'Aucun rayon court ne touche la roche.',
    strongest: (jet, power) => `Son propulseur le plus fort est **celui ${jet}, à ${power}**.`, drifts: 'Tous ses propulseurs sont **éteints**, donc elle dérive.',
    where: ['à sa droite', 'au-dessus d’elle, à droite', 'au-dessus d’elle', 'au-dessus d’elle, à gauche', 'à sa gauche', 'sous elle, à gauche', 'sous elle', 'sous elle, à droite'],
    gate: 'Point de contrôle', finish: 'Arrivée',
    keys: ['Au-dessus de zéro', 'En dessous de zéro', 'Un point plus gros est plus loin de zéro.'], tap: 'Choisissez une rangée pour lire ce qu’elle fait.',
    rows: [['Elle perçoit', '31 nombres'], ['Elle mélange', '24 neurones'], ['Elle se souvient', '32 notes'], ['Elle décide', '12 neurones'], ['Elle souffle', '4 propulseurs']],
    senses: near => `22 rayons de lumière mesurent la distance de la roche. ${near} Pip perçoit aussi sa vitesse, la direction du prochain point de contrôle, ses quatre dernières réponses et sa santé.`,
    mixes: 'Chacun de ces 24 neurones écoute les 31 nombres et les combine à sa façon. Un neurone peut réagir au sol et à la vitesse. Un autre peut réagir à quelque chose que nous ne savons pas nommer.',
    remembers: 'Pip garde 32 notes sur ce vol. La flèche courbe montre que chaque pensée transmet ses notes à la pensée suivante. C’est ainsi que Pip utilise ce qui vient de se passer.',
    decides: '12 neurones lisent les notes et préparent la réponse pour les propulseurs.',
    blows: powers => `Pip donne une réponse pour chaque propulseur. En ce moment, elle demande ${powers}. Elle pense à nouveau un trentième de seconde plus tard.`,
    details: [
      '31 nombres entrent. Ce sont 22 rayons, 2 nombres pour sa vitesse, 2 pour la direction du prochain point de contrôle, ses 4 dernières réponses et sa santé.',
      '24 neurones mélangent ces nombres. Ensuite, 32 cellules de mémoire changent, et 12 neurones les lisent. Enfin, 4 réponses sortent.',
      'Un propulseur reste éteint tant que sa réponse ne dépasse pas 50 %. Ensuite, il pousse de plus en plus fort, jusqu’à sa pleine puissance à 100 %. Les quatre propulseurs fonctionnent de la même façon.',
      'Pip vole comme dans l’espace. Rien ne la tire vers le bas et rien ne la ralentit. Elle dérive en ligne droite jusqu’à ce qu’un propulseur la pousse ou qu’elle touche une paroi.',
      'Si elle heurte une paroi à grande vitesse, elle perd beaucoup de PV. Un contact lent ne lui coûte rien.',
      'Le jeu indique à Pip où se trouve le prochain point de contrôle. Elle n’a pas à le chercher.',
    ],
  },

  neuron: {
    say: 'Oh non, ce neurone est tout déréglé ! Pouvez-vous le réparer ?',
    text: 'Un neurone est une minuscule calculatrice. Il a un **bouton** pour chaque chose qu’il écoute. Le bouton règle l’importance de cette chose. Si le bouton est en dessous de zéro, il inverse l’effet. Ce neurone commande le propulseur du haut. Tournez ses deux boutons jusqu’à ce que Pip réagisse bien dans les trois images.',
    scenes: [['Le sol est proche', 'Pousser fort vers le haut'], ['Le plafond est proche', 'Ne pas pousser'], ['Il y a de la place', 'La laisser dériver']],
    pushes: power => `Elle pousse vers le haut à ${power}`, right: 'correct',
    below: 'Roche proche en dessous', above: 'Roche proche au-dessus',
    sum: (a, b, total, out, power) => `Dans la première image, le neurone additionne 0,9 × ${a} et 0,1 × ${b}. Cela donne **${total}**. Il ramène ce total à une réponse de **${out}**. Un propulseur démarre au-dessus de 50 %, donc celui-ci pousse à **${power}**.`,
    hint: 'Indice : quelle roche doit la faire pousser vers le haut ? Quelle roche doit la retenir ?',
    win: 'Bravo ! Vous avez entraîné un neurone à la main. Dans le cerveau de Pip, il faut régler 6 688 nombres.',
    details: [
      'Vous avez entraîné un neurone d’exercice avec 2 boutons. Pip a 72 neurones, et certains écoutent 56 choses à la fois.',
      'Le vrai nom d’un bouton est **poids**. Chaque neurone a aussi un **biais**, un nombre qu’il ajoute toujours. Ensemble, les poids et les biais de Pip font 6 688 nombres.',
      'Pip vole comme dans l’espace. Si elle a assez de place, elle peut éteindre ses propulseurs et dériver. C’est pourquoi la troisième image ne demande aucune poussée.',
    ],
  },

  notes: {
    say: 'Je garde ce que j’ai appris. J’oublie seulement les détails de mon dernier vol.',
    skills: 'Ses compétences', skillsNote: 'Ce sont les 6 688 nombres. Ils ne changent jamais pendant un vol.',
    skillsList: [['Dans la grotte suivante', 'Gardées'], ['À un niveau plus difficile', 'Gardées et entraînées encore'], ['Quand vous fermez le jeu', 'Gardées dans votre sauvegarde']],
    memory: 'Ses notes', memoryNote: 'Ce sont les 32 nombres de sa mémoire. Pip les réécrit à chaque pensée. Elle peut ainsi utiliser ce qui vient de se passer.',
    memoryList: [['Pendant un vol', 'Gardées, mais toujours en mouvement', true], ['Dans la grotte suivante', 'Effacées', false], ['Quand vous fermez le jeu', 'Effacées', false]],
    test: 'Essayez : effacez ses notes en plein vol', choice: 'Ses notes', kept: 'Avec ses notes', wiped: 'Sans ses notes', other: 'Montrer un autre moment',
    result: (s, jet, a, b) => `À ${s} secondes, Pip demande **${a}** au **propulseur ${jet}**. Sans ses notes, elle demanderait **${b}**.`,
    small: 'À ce moment, ses notes ne changent presque rien.',
    soft: 'Le cerveau, la grotte et le moment sont les mêmes. Seules les notes changent. Personne ne sait ce que chaque note veut dire, car personne ne l’a choisie. Les notes de Pip sont nées de son entraînement.',
    details: [
      'Ce type de mémoire s’appelle un **GRU**, de l’anglais gated recurrent unit.',
      'Chaque note a une porte entre 0 et 1. Si la porte est proche de 1, Pip garde l’ancienne note. Si la porte est proche de 0, elle en écrit une nouvelle.',
      'Par exemple, l’ancienne note vaut 0,8, la nouvelle idée vaut −0,2 et la porte vaut 0,9. La nouvelle note vaut 0,9 × 0,8 + 0,1 × −0,2 = 0,70.',
    ],
  },

  evolution: {
    say: n => `Nous sommes ${n} Pip ! Nous essayons toutes, et les meilleures transmettent leur cerveau.`,
    text: 'Vous avez tourné 2 boutons à la main. Personne ne peut le faire pour 6 688 nombres, alors le jeu copie une idée de la nature. Il essaie beaucoup de cerveaux, garde les meilleurs, change un peu leurs copies et recommence. C’est l’**évolution**. Chaque tour s’appelle une **génération**.',
    dots: n => `${n} points, un pour chaque Pip`, steps: ['Voler', 'Noter', 'Garder', 'Copier', 'Ajouter'], stepsName: 'Étapes d’une génération',
    fly: ['Tout le monde vole', n => `${n} Pip volent dans les trois mêmes grottes inédites. Chaque Pip a ses propres nombres.`],
    score: ['Tout le monde reçoit des points', 'Avec les récompenses équilibrées, l’arrivée rapporte le plus de points. La distance et les points de contrôle rapportent aussi des points. Les chocs et le temps perdu en coûtent. Dans l’image, un point plus clair a un meilleur score.'],
    keep: [k => k === '1' ? 'La meilleure reste' : `Les ${k} meilleures restent`, 'Le jeu ne change pas un cerveau qui reste. Les autres Pip laissent la place à de nouvelles.'],
    copy: [k => `Le jeu crée ${k} copies modifiées`, 'Si une Pip a un meilleur score, le jeu a plus de chances de la copier. Dans chaque copie, environ 1 nombre sur 10 change un peu au hasard. La plupart des changements n’aident pas, mais quelques-uns aident.'],
    add: [k => k === '1' ? 'Une nouvelle Pip arrive' : `${k} nouvelles Pip arrivent`, 'Une nouvelle Pip commence avec des nombres aléatoires. La plupart des nouvelles Pip ne vont pas loin, mais l’une d’elles apporte parfois quelque chose de nouveau.'],
    state: (now, all, done, total) => `Génération ${now} sur ${all}. Vols arrivés au bout : ${done} sur ${total}.`,
    next: 'Étape suivante', nextRound: 'Génération suivante', again: 'Recommencer',
    mine: 'L’entraînement de votre bot', theirs: 'L’entraînement de Pip témoin',
    paths: g => `Les trajets de 12 Pip à la génération ${g}`,
    random: n => `**Génération 1.** Voici 12 Pip sur ${n}. Leurs nombres sont encore aléatoires.`,
    ranked: g => `**Génération ${g}.** Ces 12 Pip vont du meilleur score au plus bas.`,
    reached: k => k === 0 ? 'Aucune des 12 n’atteint l’arrivée ici.' : k === 1 ? 'Une des 12 atteint l’arrivée ici.' : `${k} des 12 atteignent l’arrivée ici.`,
    borrowed: 'Votre sauvegarde ne contient plus la première génération de votre bot. Cette image montre donc celle de Pip témoin.',
    bars: total => `Vols qui ont atteint l’arrivée, sur ${total}`, bar: (g, done) => `Génération ${g} : ${done} ${['0', '1'].includes(done) ? 'vol' : 'vols'}`,
    barsNote: 'Le nombre sous chaque barre est la génération. Les barres ne montent pas à chaque fois. Chaque génération reçoit trois nouvelles grottes, et certaines sont plus difficiles.',
    details: (n, flights, keep, copies) => [
      `${n} Pip volent dans 3 grottes chacune. Cela fait ${flights} vols par génération.`,
      `Pip gardées sans changement : ${keep}. Copies modifiées : ${copies}. Nouvelles Pip avec des nombres aléatoires : ${keep}.`,
      'Pour choisir un parent, le jeu tire 5 Pip au hasard et prend la meilleure.',
      'Dans une copie, chaque nombre a 10 % de chances de changer un peu au hasard. Cela fait environ 669 changements.',
      'Vos réglages de récompenses décident quelle Pip a le meilleur score. Ils ne changent pas directement un cerveau.',
    ],
  },

  brains: {
    titles: { first: 'Son premier cerveau et celui d’aujourd’hui', previous: 'Son dernier niveau et aujourd’hui', only: 'Son premier cerveau' },
    say: {
      first: 'Regardez, c’était mon tout premier cerveau !', previous: 'Regardez comment vole mon cerveau du dernier niveau !',
      only: 'Voici mon tout premier cerveau. Continuons à l’entraîner !', none: 'Mon premier cerveau ? Vous ne l’avez pas encore créé !',
    },
    before: { first: 'Premier cerveau, génération 1', previous: 'Championne du dernier niveau' }, today: g => `Aujourd’hui, génération ${g}`,
    firstLevel: 'Premier cerveau, du premier niveau', todayLater: g => `Aujourd’hui, génération ${g} de ce niveau`,
    finish: ({ seconds, hp }) => `Elle a atteint l’arrivée en ${seconds} s avec ${hp} PV.`,
    crash: ({ share }) => `Elle n’avait plus de PV après ${share} du trajet.`,
    late: ({ share }) => `Elle n’avait plus de temps après ${share} du trajet.`,
    missed: (n, share) => `Elle a dépassé le point de contrôle ${n} sans le traverser. Le jeu compte ${share} du trajet.`,
    missedFinish: 'Elle a dépassé l’arrivée sans la traverser.',
    again: 'Relancer les deux vols',
    tests: (a, b) => `Les deux Pip volent dans la même grotte, et aucune ne s’y est entraînée. Le jeu les teste aussi dans huit autres grottes inédites. L’ancien cerveau a atteint l’arrivée dans **${a}** de ces grottes, et celui d’aujourd’hui dans **${b}**.`,
    worse: 'Un cerveau plus récent n’est pas toujours meilleur.',
    map: 'Son cerveau entier, avec un point pour chaque nombre', view: 'Cerveau sur la carte', short: { first: 'Premier', previous: 'Dernier niveau' }, now: 'Aujourd’hui', change: 'Ce qui change',
    value: ['Au-dessus de zéro', 'En dessous de zéro', 'Un point plus sombre est plus proche de zéro.'], moved: ['Le nombre a augmenté.', 'Le nombre a diminué.', 'Un point noir n’a pas changé.'],
    same: share => `${share} identiques`,
    shared: { first: n => `${n} de ses 6 688 nombres sont exactement les mêmes que chez votre première championne.`, previous: n => `${n} de ses 6 688 nombres sont exactement les mêmes que chez la championne du dernier niveau.` },
    family: {
      first: 'Deux cerveaux aléatoires ne se ressembleraient jamais autant. La Pip d’aujourd’hui descend de cette première championne. Le jeu l’a copiée et a un peu changé les copies.',
      previous: 'Deux cerveaux aléatoires ne se ressembleraient jamais autant. Les deux Pip sont de la même famille.',
    },
    gone: 'Chaque nouvelle copie change encore quelques nombres, donc cette part diminue. Elle tombe à 0 % quand une autre famille de Pip prend la place.', other: 'Une autre famille de Pip a probablement pris la place depuis.',
    twin: {
      first: 'C’est encore le même cerveau. Le jeu ne change jamais les meilleures Pip, et votre première championne a encore gagné. Entraînez d’autres générations, puis revenez voir ce qui a changé.',
      previous: 'C’est encore le même cerveau. Le jeu ne change jamais les meilleures Pip, et la championne du dernier niveau a encore gagné. Entraînez d’autres générations, puis revenez voir ce qui a changé.',
    },
    one: 'Un nombre, vu de près', beam: where => `Ce nombre règle à quel point un neurone écoute le rayon qui pointe ${where}.`,
    beams: ['vers la droite', 'en haut à droite', 'vers le haut', 'en haut à gauche', 'vers la gauche', 'en bas à gauche', 'vers le bas', 'en bas à droite'], then: 'Avant',
    more: 'Le cerveau d’aujourd’hui écoute davantage ce rayon.', less: 'Le cerveau d’aujourd’hui écoute moins ce rayon.', flip: 'Le nombre a franchi zéro, donc le rayon a maintenant l’effet inverse.',
    careful: 'Nous voyons que ce nombre a changé. Nous ne pouvons pas dire qu’il aide Pip à mieux voler, car tous les nombres travaillent ensemble.',
    onlyNote: 'Ce bot a terminé une seule génération, donc il n’y a pas encore d’autre cerveau à comparer. Entraînez une génération de plus, puis revenez voir ce qui a changé.',
    none: 'Votre propre bot sera ici', noneNote: 'Entraînez Pip pendant une génération, puis revenez voir son propre cerveau. Après la deuxième génération, vous pourrez le comparer avec son premier cerveau.',
  },

  ways: {
    say: 'J’apprends en essayant. Beaucoup d’autres IA apprennent avec des réponses.',
    trying: 'En essayant, comme Pip', tryingLoop: ['Essayer', 'Garder', 'Copier, changer'], tryingPicture: 'Beaucoup de cerveaux essaient. Le jeu garde les meilleurs, les copie et change les copies. Puis il recommence.',
    tryingText: 'Beaucoup de cerveaux essaient. Le jeu copie les meilleurs avec de petits changements au hasard. Il lui suffit de savoir **quelle Pip a bien volé**.',
    tryingSoft: 'C’est la neuroévolution. Elle convient à Pip, car le jeu peut mesurer la distance qu’elle a parcourue. Personne ne peut dire avec quelle force chaque propulseur aurait dû souffler à chaque instant.',
    answers: 'Avec des réponses, comme la plupart des grandes IA', answersLoop: ['Deviner', 'Vérifier', 'Corriger'], answersPicture: 'Un cerveau devine. L’ordinateur vérifie la réponse et corrige les nombres. Puis il recommence.',
    answersText: 'Un cerveau devine. L’ordinateur compare sa réponse avec la **bonne réponse**. Il calcule dans quel sens changer chaque nombre, puis il les change tous un tout petit peu.',
    answersSoft: 'C’est la rétropropagation. Par exemple, on montre au cerveau un million de photos avec l’étiquette « chat » ou « pas un chat ». Une IA de langage s’exerce à deviner le mot suivant.',
    end: 'Les deux façons donnent un réseau plein de nombres qui fonctionnent. Certaines IA volantes apprennent aussi par rétropropagation. Le jeu de Pip utilise l’évolution, donc vous pouvez suivre chaque étape.',
  },

  quiz: {
    yes: 'Vrai', no: 'Faux', answer: 'Votre réponse', right: 'Exact !', wrong: 'Pas tout à fait.', isTrue: 'C’est vrai.', isFalse: 'C’est faux.',
    questions: (good, best, later) => [
      { text: 'Pip sait ce qu’est un mur.', truth: false, why: 'Pip reçoit seulement des nombres qui disent jusqu’où vont ses rayons. Elle a appris quoi faire quand un nombre devient petit.' },
      { text: 'Une génération plus récente vole toujours mieux.', truth: false, why: `Pip témoin montre pourquoi. Sa championne de la génération ${good} a atteint l’arrivée dans ${best} grottes de test sur 8. La championne suivante l’a atteinte dans ${later} sur 8. Une championne peut aussi avoir de la chance.` },
      { text: 'Si vous entraînez deux bots de la même façon, vous obtenez deux Pip différentes.', truth: true, why: 'Chaque bot commence avec ses propres nombres aléatoires. L’une peut voler près du plafond, et l’autre au milieu.' },
      { text: 'Quelqu’un peut lire le cerveau de Pip et dire ce que fait chaque nombre.', truth: false, why: 'Nous voyons les 6 688 nombres, mais personne ne leur a donné de sens. Les scientifiques ont le même problème avec les grandes IA.' },
      { text: 'Pip devrait s’entraîner dans une seule grotte jusqu’à la connaître par cœur.', truth: false, why: 'Elle risquerait alors d’apprendre seulement cette grotte. Pip reçoit de nouvelles grottes à chaque génération, donc elle apprend à voler dans des grottes qu’elle n’a jamais vues. Le défi mensuel n’est pas encore ouvert. Il utilisera une grotte secrète où personne ne peut s’entraîner.' },
      { text: 'Pip apprend pendant qu’elle vole.', truth: false, why: 'Pendant un vol, seules ses notes changent. Ses 6 688 nombres changent entre les générations, dans les copies.' },
    ],
  },

  end: { title: 'Vous savez maintenant comment Pip pense', say: 'Vous connaissez mon cerveau mieux que moi ! On s’entraîne ?', train: 'Entraîner Pip', teach: 'Apprendre à voler à Pip', words: 'Tous les mots au même endroit' },
  words: [
    ['Réseau de neurones', 'De nombreuses petites calculatrices qui se transmettent des nombres. Chaque calculatrice est un neurone.'],
    ['Neurone', 'Il multiplie ce qu’il entend par ses poids et ajoute un biais. Puis il ramène le total dans un petit intervalle.'],
    ['Poids', 'Il règle l’importance d’une chose pour un neurone. Sur cette page, nous l’appelons aussi un bouton.'],
    ['Biais', 'Un neurone ajoute toujours ce nombre, quoi qu’il entende.'],
    ['GRU', 'C’est le type de mémoire qui contient les 32 notes de Pip.'],
    ['Génération', 'Pendant une génération, toutes les Pip volent et le jeu crée les suivantes.'],
    ['Mutation', 'C’est un petit changement au hasard dans une copie.'],
    ['Championne', 'C’est la Pip qui a le plus de points dans une génération. C’est elle que vous voyez sur cette page.'],
  ],
}

export const copy: Record<Lang, typeof en> = { en, fr }
