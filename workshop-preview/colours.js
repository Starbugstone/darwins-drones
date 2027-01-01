// One set of starter colours for the file-open editors and the game.
(() => {
  'use strict';

  // The flight mesh reads from shadow to light. SVG gradients run the other
  // way. Keep the original illustrations where their colours differ slightly.
  function colour(en, fr, flight, portrait = flight.slice().reverse().map(hex)) {
    return { en, fr, flight, portrait };
  }
  function hex(value) {
    return value.toString(16).padStart(6, '0');
  }

  const paints = {
    sunrise: colour('Sunrise', 'Aurore', [0x982134, 0xe5500b, 0xff921f, 0xffc545, 0xffed96],
      ['fff3af', 'ffcb5b', 'ff9331', 'e2540d', '942129']),
    lagoon: colour('Lagoon', 'Lagon', [0x2b166e, 0x1952d9, 0x0eaeff, 0x45ebff, 0xcaffff]),
    orchid: colour('Orchid', 'Orchidée', [0x481679, 0x842cce, 0xc65af7, 0xee96ff, 0xffe2ff]),
    mint: colour('Mint', 'Menthe', [0x114375, 0x009491, 0x25deae, 0x78ffbd, 0xe2ffbc]),

    cherry: colour('Cherry', 'Cerise', [0x6a0935, 0xc00d39, 0xf62a39, 0xff6457, 0xffc490]),
    peach: colour('Peach', 'Pêche', [0x9c3546, 0xf16553, 0xff9876, 0xffc295, 0xfff1ce]),
    lemon: colour('Lemon', 'Citron', [0xa2570b, 0xe6a611, 0xffe21c, 0xfff670, 0xffffce]),
    lime: colour('Lime', 'Anis', [0x256328, 0x63ad0a, 0xa2e50b, 0xccfc4a, 0xf5ffb2]),

    petal: colour('Petal', 'Pétale', [0x973769, 0xe5759d, 0xffabc8, 0xffd0db, 0xfff1ea]),
    candy: colour('Candy', 'Bonbon', [0x70095e, 0xcb087a, 0xfa2e9c, 0xff75ca, 0xffc8ed]),
    iris: colour('Iris', 'Iris', [0x211064, 0x4325ad, 0x6a49fa, 0xa48bff, 0xe2cfff]),
    cobalt: colour('Cobalt', 'Cobalt', [0x131b60, 0x1237aa, 0x225efa, 0x649bff, 0xafe5ff]),

    pearl: colour('Pearl', 'Perle', [0x534a83, 0x9dadd5, 0xdce9ff, 0xfffffa, 0xffffff]),
    cocoa: colour('Cocoa', 'Cacao', [0x35162c, 0x693029, 0xa65a38, 0xd89465, 0xffdb9b]),
    pine: colour('Pine', 'Sapin', [0x053537, 0x056143, 0x079558, 0x44d475, 0xbdff9b]),
    onyx: colour('Onyx', 'Onyx', [0x090b22, 0x192138, 0x303b56, 0x596a89, 0xb9d8ee]),
  };
  const scarves = {
    raspberry: colour('Berry', 'Framboise', [0x590740, 0xb00043, 0xee144e, 0xff4868, 0xffad98],
      ['ffb49a', 'ff476b', 'ee084b', 'a60049', '570747']),
    clover: colour('Clover', 'Trèfle', [0x054254, 0x007e69, 0x1ecc91, 0x7dffb4, 0xe2ffbc],
      ['d5ffb3', '30e59f', '00a786', '074267']),
    violet: colour('Violet', 'Violette', [0x461878, 0x7935b5, 0x9953f7, 0xcd93ff, 0xfad7ff],
      ['ffe1ff', 'c48bff', '834aea', '3b197c']),
    honey: colour('Honey', 'Miel', [0x982713, 0xe47100, 0xffaa0c, 0xffdb2f, 0xffffac],
      ['ffffab', 'ffcc30', 'eb7309', '982947']),
    sky: colour('Sky', 'Ciel', [0x184885, 0x008cc4, 0x24cff2, 0x80f6ff, 0xd2ffff]),
    bubble: colour('Bubble', 'Bulle', [0x992876, 0xe454a5, 0xff93cc, 0xffbede, 0xffe6f4]),
    snow: colour('Snow', 'Neige', [0x696080, 0xb8acbe, 0xfff1df, 0xfffced, 0xffffff]),
    ink: colour('Ink', 'Encre', [0x090620, 0x161636, 0x323056, 0x545586, 0x9f9eca]),
  };

  const labels = lang => Object.fromEntries(
    Object.entries({ ...paints, ...scarves }).map(([id, colour]) => [id, colour[lang]]));
  const pick = (items, id, fallback) => typeof id === 'string' && Object.hasOwn(items, id) ? items[id] : fallback;
  globalThis.DDColours = {
    palette: Object.freeze(Object.keys(paints)),
    scarf: Object.freeze(Object.keys(scarves)),
    en: labels('en'), fr: labels('fr'),
    paint: id => pick(paints, id, paints.sunrise),
    cloth: id => pick(scarves, id, scarves.raspberry),
  };
})();
