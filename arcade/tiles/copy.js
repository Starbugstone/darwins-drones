// All words on the page. Both languages must keep the same keys; arcade-tests/tiles.test.mjs checks.
// French uses a no-break space before double punctuation.

export const COPY = {
  en: {
    cup: 'Main cup theme',
    title: 'Prism Grotto',
    lead: 'Cut crystal, lamplight and brass, set tile by tile. Browse six mosaics, then put one on the board and look closely.',
    start: 'See it on the board',

    gallery: 'Mosaic gallery',
    galleryLead: 'Six finished pieces from places that don’t exist. They’re artwork, not maps of the arcade’s levels.',
    view: 'View on the board',
    viewing: 'On the board now',

    board: 'Display board',
    displayOnly: 'Display only',
    boardLead: 'Pick any tile to see it up close. Nothing here can be moved or changed.',
    previous: 'Previous mosaic',
    next: 'Next mosaic',
    zoom: 'Zoom',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    fit: 'Fit',
    fitLabel: 'Fit the whole mosaic',
    spotlight: 'Spotlight this shape',
    keys: 'Arrow keys move between tiles.',
    tileLabel: (shape, colour, row, column) => `${shape}, ${colour}, row ${row}, column ${column}`,

    closeUp: 'Close-up',
    place: (row, column) => `Row ${row}, column ${column}`,
    fromPalette: 'From the palette',
    count: (shape, exact) => {
      if (!shape) return 'This shape isn’t used in this mosaic.';
      return `${shape} of this shape on the board, ${exact || 'none'} in this colour.`;
    },

    palette: 'Tile palette',
    paletteLead: 'Mix a shape and a colour. The result shows in the close-up.',
    shape: 'Shape',
    colour: 'Colour',

    nowShowing: (name) => `${name} is on the board.`,

    mosaics: {
      'prism-grotto': ['Prism Grotto', 'A lantern burns behind one great cut diamond, and every spire below catches a little of it.'],
      'sunken-sun': ['Sunken Sun', 'The last warm hour, with the sun settling into scalloped water.'],
      'starlit-foundry': ['Starlit Foundry', 'Cogs and rivets keep the night shift under a molten star.'],
      'velvet-lagoon': ['Velvet Lagoon', 'Leaf-cut blossoms open at dusk while the moon trails across the water.'],
      'copper-bloom': ['Copper Bloom', 'One clockwork flower, unfolded in amber, rose and jade.'],
      'moonglass-atrium': ['Moonglass Atrium', 'Three tall windows, a full moon and a floor polished to ice.'],
    },
    shapes: {
      G: ['Cut crystal', 'Eight facets around a flat table. The side nearest the lamp is always the brightest.'],
      C: ['Crystal spires', 'Three columns from one root, with the tallest in the middle.'],
      P: ['Prism', 'Three sloping faces and a small bright window at the centre.'],
      D: ['Diamond', 'A stepped lozenge that just touches all four sides of its tile.'],
      S: ['Radiant sun', 'Eight long rays, eight short ones and a round enamel heart.'],
      X: ['Faceted star', 'Five folded points. Look for the crease that runs down each one.'],
      M: ['Crescent moon', 'A thin moon with one star resting in its curve.'],
      F: ['Rosette', 'Two layers of eight petals around a single button.'],
      L: ['Leaf', 'Split along its spine, light on one side and shade on the other. Four together make a flower.'],
      W: ['Scallop wave', 'Overlapping fans that carry on from one tile to the next.'],
      K: ['Clockwork cog', 'Ten teeth and five spokes. It’s purely ornamental and has never turned.'],
      R: ['Riveted plate', 'Four rivets and a jewelled bolt, for places that need some weight.'],
      N: ['Glazed tile', 'A plain bevelled tile. It gives the others room to shine.'],
      Q: ['Quarter ring', 'One corner of a circle. It takes four to close the ring.'],
      T: ['Half tile', 'A single diagonal cut. Pairs make peaks, points and arrowheads.'],
    },
    // Only the standalone preview page uses these.
    preview: {
      title: 'Prism Grotto tile gallery',
      options: 'Preview options',
      lang: 'Language',
      large: 'Large text',
      reduced: 'Reduced motion',
      particles: 'Sparkles',
    },
    colours: {
      c: 'Lagoon cyan', a: 'Lantern amber', i: 'Deep indigo', v: 'Amethyst violet',
      r: 'Rose quartz', j: 'Jade green', f: 'Frost white', n: 'Midnight blue',
    },
  },

  fr: {
    cup: 'Thème de la coupe principale',
    title: 'Grotte des prismes',
    lead: 'Du cristal taillé, des lanternes et du laiton, posés carreau par carreau. Parcourez six mosaïques, puis placez-en une sur le tableau pour l’observer de près.',
    start: 'La voir sur le tableau',

    gallery: 'Galerie de mosaïques',
    galleryLead: 'Six œuvres achevées, venues de lieux qui n’existent pas. Ce sont des illustrations, pas les plans des niveaux.',
    view: 'Voir sur le tableau',
    viewing: 'Sur le tableau',

    board: 'Tableau d’exposition',
    displayOnly: 'Exposition seule',
    boardLead: 'Choisissez un carreau pour le voir de près. Rien ici ne peut être déplacé ni modifié.',
    previous: 'Mosaïque précédente',
    next: 'Mosaïque suivante',
    zoom: 'Zoom',
    zoomIn: 'Zoom avant',
    zoomOut: 'Zoom arrière',
    fit: 'Ajuster',
    fitLabel: 'Ajuster pour voir toute la mosaïque',
    spotlight: 'Éclairer cette forme',
    keys: 'Les flèches du clavier passent d’un carreau à l’autre.',
    tileLabel: (shape, colour, row, column) => `${shape}, ${colour}, rangée ${row}, colonne ${column}`,

    closeUp: 'Gros plan',
    place: (row, column) => `Rangée ${row}, colonne ${column}`,
    fromPalette: 'Depuis la palette',
    count: (shape, exact) => {
      if (!shape) return 'Cette forme n’apparaît pas dans cette mosaïque.';
      return `${shape} ${shape > 1 ? 'carreaux' : 'carreau'} de cette forme sur le tableau, dont ${exact || 'aucun'} dans cette couleur.`;
    },

    palette: 'Palette de carreaux',
    paletteLead: 'Associez une forme et une couleur. Le résultat s’affiche en gros plan.',
    shape: 'Forme',
    colour: 'Couleur',

    nowShowing: (name) => `Sur le tableau\u00a0: ${name}.`,

    mosaics: {
      'prism-grotto': ['Grotte des prismes', 'Une lanterne brûle derrière un grand diamant taillé, et chaque flèche en capte un éclat.'],
      'sunken-sun': ['Soleil englouti', 'La dernière heure chaude, quand le soleil s’enfonce dans une eau en écailles.'],
      'starlit-foundry': ['Fonderie étoilée', 'Rouages et rivets veillent la nuit sous une étoile en fusion.'],
      'velvet-lagoon': ['Lagune de velours', 'Des fleurs en feuilles taillées s’ouvrent au crépuscule, et la lune s’étire sur l’eau.'],
      'copper-bloom': ['Fleur de cuivre', 'Une fleur d’horlogerie, dépliée en ambre, rose et jade.'],
      'moonglass-atrium': ['Atrium de lune', 'Trois hautes fenêtres, une pleine lune et un sol poli comme la glace.'],
    },
    shapes: {
      G: ['Cristal taillé', 'Huit facettes autour d’une table plate. Le côté le plus proche de la lampe est toujours le plus clair.'],
      C: ['Flèches de cristal', 'Trois colonnes issues d’une même racine, la plus haute au milieu.'],
      P: ['Prisme', 'Trois faces en pente et une petite fenêtre claire au centre.'],
      D: ['Losange', 'Un losange à degrés qui effleure les quatre côtés de son carreau.'],
      S: ['Soleil rayonnant', 'Huit longs rayons, huit courts et un cœur rond en émail.'],
      X: ['Étoile à facettes', 'Cinq pointes pliées. Cherchez l’arête qui parcourt chacune d’elles.'],
      M: ['Croissant de lune', 'Une lune fine, avec une étoile posée dans son creux.'],
      F: ['Rosace', 'Deux rangs de huit pétales autour d’un seul bouton.'],
      L: ['Feuille', 'Fendue le long de sa nervure, claire d’un côté et sombre de l’autre. À quatre, elles forment une fleur.'],
      W: ['Vague en écailles', 'Des éventails superposés qui se prolongent d’un carreau à l’autre.'],
      K: ['Rouage d’horloge', 'Dix dents et cinq rayons. Purement décoratif, il n’a jamais tourné.'],
      R: ['Plaque rivetée', 'Quatre rivets et un boulon serti, là où il faut un peu de poids.'],
      N: ['Carreau émaillé', 'Un carreau biseauté tout simple. Il laisse briller les autres.'],
      Q: ['Quart d’anneau', 'Un coin de cercle. Il en faut quatre pour fermer l’anneau.'],
      T: ['Demi-carreau', 'Une seule coupe en diagonale. Par paires, elles forment des pics et des pointes.'],
    },
    preview: {
      title: 'Galerie de carreaux de la Grotte des prismes',
      options: 'Options de l’aperçu',
      lang: 'Langue',
      large: 'Grand texte',
      reduced: 'Animations réduites',
      particles: 'Étincelles',
    },
    colours: {
      c: 'Cyan lagon', a: 'Ambre lanterne', i: 'Indigo profond', v: 'Violet améthyste',
      r: 'Quartz rose', j: 'Vert jade', f: 'Blanc givre', n: 'Bleu nuit',
    },
  },
};
