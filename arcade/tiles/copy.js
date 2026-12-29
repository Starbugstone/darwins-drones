// All words on the page. Both languages must keep the same keys; arcade-tests/tiles.test.mjs checks.
// French uses a no-break space before double punctuation.

export const COPY = {
  en: {
    cup: 'Main cup theme',
    title: 'Prism Grotto',
    lead: 'Explore six mosaics of cut crystal, lamplight and brass.',
    start: 'See it on the board',

    gallery: 'Mosaic gallery',
    galleryLead: 'Choose a mosaic to view it on the board.',
    view: 'View on the board',
    viewing: 'On the board now',
    key: 'Tiles to look for',

    board: 'Display board',
    displayOnly: 'Display only',
    boardLead: 'Pick a tile to see it up close.',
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
    paletteLead: 'Pick a shape and a colour to see them in the close-up.',
    shape: 'Shape',
    colour: 'Colour',

    nowShowing: (name) => `${name} is on the board.`,

    mosaics: {
      'prism-grotto': ['Prism Grotto', 'A lantern glows inside a giant cut diamond.'],
      'sunken-sun': ['Sunken Sun', 'The evening sun sinks into scalloped water.'],
      'starlit-foundry': ['Starlit Foundry', 'Cogs and rivets surround a molten star.'],
      'velvet-lagoon': ['Velvet Lagoon', 'Blossoms open at dusk under a full moon.'],
      'copper-bloom': ['Copper Bloom', 'A clockwork flower in amber, rose and jade.'],
      'moonglass-atrium': ['Moonglass Atrium', 'Three tall windows, a full moon and an icy floor.'],
    },
    shapes: {
      G: ['Cut crystal', 'Eight facets around a flat top.'],
      C: ['Crystal spires', 'Three columns, with the tallest in the middle.'],
      P: ['Prism', 'Three sloping faces with a bright centre.'],
      D: ['Diamond', 'A four-sided gem with stepped edges.'],
      S: ['Radiant sun', 'Eight long rays, eight short rays and a round enamel heart.'],
      X: ['Faceted star', 'Five points, each with a crease down the middle.'],
      M: ['Crescent moon', 'A thin moon with a star in its curve.'],
      F: ['Rosette', 'Two layers of eight petals.'],
      L: ['Leaf', 'Four leaves together make a flower.'],
      W: ['Scallop wave', 'Overlapping fans that continue across tiles.'],
      K: ['Clockwork cog', 'Ten teeth and five spokes.'],
      R: ['Riveted plate', 'Four rivets and a jewelled bolt.'],
      N: ['Glazed tile', 'A plain tile with bevelled edges.'],
      Q: ['Quarter ring', 'Four quarters make a full ring.'],
      T: ['Half tile', 'Pairs make peaks and arrowheads.'],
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
    lead: 'Découvrez six mosaïques de cristal taillé, de lumière et de laiton.',
    start: 'La voir sur le tableau',

    gallery: 'Galerie de mosaïques',
    galleryLead: 'Choisissez une mosaïque pour la voir sur le tableau.',
    view: 'Voir sur le tableau',
    viewing: 'Sur le tableau',
    key: 'Carreaux à repérer',

    board: 'Tableau d’exposition',
    displayOnly: 'Exposition seule',
    boardLead: 'Choisissez un carreau pour le voir de près.',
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
    paletteLead: 'Choisissez une forme et une couleur à voir en gros plan.',
    shape: 'Forme',
    colour: 'Couleur',

    nowShowing: (name) => `Sur le tableau\u00a0: ${name}.`,

    mosaics: {
      'prism-grotto': ['Grotte des prismes', 'Une lanterne brille au cœur d’un diamant géant.'],
      'sunken-sun': ['Soleil englouti', 'Le soleil du soir plonge dans une eau en écailles.'],
      'starlit-foundry': ['Fonderie étoilée', 'Rouages et rivets entourent une étoile en fusion.'],
      'velvet-lagoon': ['Lagune de velours', 'Des fleurs s’ouvrent au crépuscule sous la pleine lune.'],
      'copper-bloom': ['Fleur de cuivre', 'Une fleur d’horlogerie en ambre, rose et jade.'],
      'moonglass-atrium': ['Atrium de lune', 'Trois hautes fenêtres, une pleine lune et un sol de glace.'],
    },
    shapes: {
      G: ['Cristal taillé', 'Huit facettes autour d’un sommet plat.'],
      C: ['Flèches de cristal', 'Trois colonnes, la plus haute au milieu.'],
      P: ['Prisme', 'Trois faces en pente et un centre lumineux.'],
      D: ['Losange', 'Une gemme à quatre côtés et aux bords étagés.'],
      S: ['Soleil rayonnant', 'Huit longs rayons, huit courts et un cœur rond en émail.'],
      X: ['Étoile à facettes', 'Cinq pointes, chacune avec une arête au milieu.'],
      M: ['Croissant de lune', 'Une lune fine avec une étoile dans son creux.'],
      F: ['Rosace', 'Deux rangs de huit pétales.'],
      L: ['Feuille', 'Quatre feuilles réunies forment une fleur.'],
      W: ['Vague en écailles', 'Des éventails superposés qui se suivent d’un carreau à l’autre.'],
      K: ['Rouage d’horloge', 'Dix dents et cinq rayons.'],
      R: ['Plaque rivetée', 'Quatre rivets et un boulon serti.'],
      N: ['Carreau émaillé', 'Un carreau uni aux bords biseautés.'],
      Q: ['Quart d’anneau', 'À quatre, ils forment un anneau complet.'],
      T: ['Demi-carreau', 'Par paires, ils forment des pics et des pointes.'],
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
