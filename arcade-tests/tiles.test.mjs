// Run with: node --test arcade-tests/tiles.test.mjs
// No packages and no browser. The view runs against the small DOM stand-in below, which covers
// structure and state. Layout, colour and real focus behaviour still need the manual review.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { HUES, MOTIFS } from '../arcade/tiles/art.js';
import { COPY } from '../arcade/tiles/copy.js';
import { COLUMNS, MOSAICS, ROWS } from '../arcade/tiles/mosaics.js';
import { mount } from '../arcade/tiles/view.js';

const source = (name) => readFileSync(new URL(`../arcade/tiles/${name}`, import.meta.url), 'utf8');

class Node {
  constructor(name) { Object.assign(this, { name, attributes: {}, children: [], listeners: {}, style: {}, own: '' }); }
  setAttribute(key, value) { this.attributes[key] = String(value); }
  getAttribute(key) { return this.attributes[key] ?? null; }
  removeAttribute(key) { delete this.attributes[key]; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  addEventListener(type, listener) { this.listeners[type] = listener; }
  get firstChild() { return this.children[0]; }
  get textContent() { return this.own + this.children.map((child) => child.textContent ?? child).join(''); }
  set textContent(value) { this.own = value; this.children = []; }
  get classes() { return (this.attributes.class ?? '').split(' ').filter(Boolean); }
  get classList() {
    return { toggle: (name, on) => this.setAttribute('class', [...this.classes.filter((each) => each !== name), ...(on ? [name] : [])].join(' ')) };
  }
  focus() { focused = this; }
  scrollIntoView(options) { scrolled = options; }
  click() { this.listeners.click(); }
  all(match) { return this.children.flatMap((child) => (child instanceof Node ? [...(match(child) ? [child] : []), ...child.all(match)] : [])); }
  byClass(name) { return this.all((node) => node.classes.includes(name)); }
}
let focused;
let scrolled;
globalThis.document = { createElement: (name) => new Node(name), createElementNS: (_, name) => new Node(name) };
globalThis.matchMedia = () => ({ matches: false });
const observers = new Set();
globalThis.ResizeObserver = class {
  constructor(callback) { this.callback = callback; }
  observe() { observers.add(this); }
  disconnect() { observers.delete(this); }
};

function show(options, root = new Node('main')) {
  mount(root, options);
  const cells = root.byClass('pt-cell');
  return {
    root, cells,
    cards: root.byClass('pt-pick'),
    name: () => root.byClass('pt-title')[0].all((node) => node.name === 'h3')[0].textContent,
    selected: () => cells.findIndex((cell) => cell.getAttribute('aria-selected') === 'true'),
    press(key, from) {
      let prevented = false;
      root.byClass('pt-grid')[0].listeners.keydown({ key, target: cells[from], preventDefault: () => { prevented = true; } });
      return prevented;
    },
    labelled: (label) => root.all((node) => node.getAttribute('aria-label') === label)[0],
  };
}

test('every mosaic is a full board of tiles that exist', () => {
  for (const { id, tiles, focus, key = [] } of MOSAICS) {
    assert.equal(tiles.length, COLUMNS * ROWS, id);
    assert.ok(focus[0] >= 1 && focus[0] <= ROWS && focus[1] >= 1 && focus[1] <= COLUMNS, id);
    for (const named of key) assert.ok(tiles.some((each) => JSON.stringify(each) === JSON.stringify(named)), `${id} key`);
    tiles.forEach(({ motif, hue, ground, turn }, index) => {
      const where = `${id} tile ${index}`;
      assert.ok(turn >= 0 && turn < MOTIFS[motif], where);
      assert.ok(HUES.includes(hue) && HUES.includes(ground), where);
    });
  }
});

test('English and French carry the same words', () => {
  const outline = (value) => (typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, outline(inner)])) : typeof value);
  assert.deepEqual(outline(COPY.fr), outline(COPY.en));
  assert.deepEqual(Object.keys(COPY.en.mosaics), MOSAICS.map(({ id }) => id));
  assert.deepEqual(Object.keys(COPY.en.shapes).sort(), Object.keys(MOTIFS).sort());
  assert.deepEqual(Object.keys(COPY.en.colours).sort(), [...HUES].sort());
const words = (value) => (typeof value === 'function' ? [value(2, 1, 1, 1)] : typeof value === 'object' ? Object.values(value).flatMap(words) : [value]);
  for (const phrase of words(COPY.fr)) assert.doesNotMatch(phrase, /[^\u00a0\u202f][:;!?]/, 'French punctuation needs a no-break space');
});

test('the preview page starts in the English that copy.js holds', () => {
  const page = source('index.html');
  const { title, options, ...labels } = COPY.en.preview;
  assert.ok(page.includes(`<title>${title}</title>`) && page.includes(`<nav aria-label="${options}">`));
  assert.deepEqual(Object.fromEntries([...page.matchAll(/data-text="(\w+)">([^<]+)</g)].map(([, key, words]) => [key, words])), labels);
});

test('mount draws one h1, six cards and 96 tiles in either language', () => {
  for (const [lang, title] of [['en', 'Prism Grotto'], ['fr', 'Grotte des prismes']]) {
    const { root, cards, cells, selected } = show({ lang });
    const headings = root.all((node) => node.name === 'h1');
    assert.deepEqual(headings.map((node) => node.textContent), [title]);
    assert.equal(root.children[0].getAttribute('lang'), lang);
    assert.equal(cards.length, 6);
    assert.equal(cells.length, 96);
    assert.equal(cells.filter((cell) => cell.getAttribute('tabindex') === '0').length, 1);
    assert.ok(selected() >= 0);
    assert.ok(!root.textContent.includes('undefined'));
  }
});

test('every reference points at an id drawn by the same mount', () => {
  const root = new Node('main');
  mount(root);
  mount(root);
  const drawn = root.all((node) => 'innerHTML' in node)[0].innerHTML;
  const ids = [...drawn.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id).concat(root.all((node) => node.getAttribute('id')).map((node) => node.getAttribute('id')));
  assert.equal(new Set(ids).size, ids.length);
  for (const node of root.all(() => true)) {
    for (const key of ['href', 'aria-labelledby', 'aria-describedby']) {
      const target = node.getAttribute(key);
      if (target) assert.ok(ids.includes(target.replace('#', '')), `${key} ${target}`);
    }
  }
});

test('the introduction marks the mosaic as display only before inviting a closer look', () => {
  for (const [lang, badge, action] of [['en', 'Display only', 'View mosaic'], ['fr', 'Affichage seul', 'Voir la mosaïque']]) {
    const page = show({ lang });
    const intro = page.root.byClass('pt-intro')[0];
    assert.equal(intro.byClass('pt-badge')[0].textContent, badge);
    const start = intro.byClass('pt-main')[0];
    assert.equal(start.textContent, action);
    assert.ok(intro.textContent.indexOf(badge) < intro.textContent.indexOf(action));
    page.cards[1].click();
    start.click();
    assert.equal(focused.textContent, COPY[lang].title);
  }
});

test('each Studio heading is described by its own translated display-only badge', () => {
  const ids = new Set();
  for (const lang of ['en', 'fr']) {
    const { root } = show({ lang });
    const [heading] = root.all((node) => node.name === 'h1');
    const [badge] = root.byClass('pt-badge');
    const id = badge.getAttribute('id');
    assert.ok(id && !ids.has(id));
    ids.add(id);
    assert.equal(heading.getAttribute('aria-describedby'), id);
    assert.equal(badge.textContent, COPY[lang].displayOnly);
  }
});

test('choosing a card puts it on the board and moves focus there', () => {
  const page = show({ reduced: true });
  page.cards[2].click();
  assert.equal(page.name(), 'Starlit Foundry');
  assert.equal(focused.textContent, 'Starlit Foundry');
  assert.equal(scrolled.behavior, 'auto');
  assert.deepEqual(page.cards.map((card) => card.getAttribute('aria-current')), [null, null, 'true', null, null, null]);
  page.labelled('Next mosaic').click();
  assert.equal(page.name(), 'Velvet Lagoon');
});

test('arrow keys move between tiles and stop at the edges', () => {
  const page = show();
  page.cells[0].click();
  assert.ok(page.press('ArrowRight', 0));
  assert.equal(page.selected(), 1);
  assert.equal(focused, page.cells[1]);
  page.press('ArrowDown', 1);
  assert.equal(page.selected(), 13);
  page.press('End', 13);
  page.press('ArrowRight', 23);
  assert.equal(page.selected(), 23);
  assert.ok(!page.press('Tab', 23));
});

test('the palette changes the close-up and never the mosaic', () => {
  const page = show();
  const board = () => page.cells.map((cell) => cell.firstChild.firstChild.attributes.href + cell.firstChild.firstChild.attributes.class);
  const before = board();
  page.labelled('Radiant sun').click();
  page.labelled('Jade green').click();
  assert.deepEqual(board(), before);
  assert.equal(page.selected(), -1);
  assert.match(page.root.byClass('pt-close')[0].textContent, /Radiant sun.*Jade green.*From the palette/);
  assert.match(page.root.byClass('pt-count')[0].textContent, /isn’t used/);
});

test('the status message never outlives what it describes', () => {
  const page = show();
  const status = () => page.root.all((node) => node.getAttribute('role') === 'status')[0].textContent;
  const sample = () => {
    page.labelled('Radiant sun').click();
    assert.match(status(), /^Radiant sun, /);
  };
  page.labelled('Previous mosaic').click();
  assert.equal(status(), 'Moonglass Atrium is on the board.');
  page.cards[3].click();
  assert.equal(status(), '');
  page.labelled('Next mosaic').click();
  assert.equal(status(), 'Copper Bloom is on the board.');
  page.root.byClass('pt-main')[0].click();
  assert.equal(page.name(), 'Prism Grotto');
  assert.equal(status(), '');

  sample();
  page.cells[0].click();
  assert.equal(status(), '');
  sample();
  page.press('ArrowRight', 0);
  assert.equal(page.selected(), 1);
  assert.equal(status(), '');
});

test('spotlight dims other shapes, and nothing when the shape is not in the mosaic', () => {
  const page = show();
  const spotlight = page.root.all((node) => node.name === 'button' && node.textContent === 'Spotlight this shape')[0];
  const dimmed = () => (page.root.byClass('pt-grid')[0].classes.includes('is-spotlit') ? page.cells.filter((cell) => !cell.classes.includes('is-match')).length : 0);
  const count = () => page.root.byClass('pt-count')[0].textContent;
  page.cards[3].click();
  assert.equal(page.name(), 'Velvet Lagoon');
  assert.equal(dimmed(), 0);

  spotlight.click();
  const leaves = MOSAICS[3].tiles.filter(({ motif }) => motif === 'L').length;
  assert.equal(dimmed(), 96 - leaves);
  assert.ok(count().startsWith(`${leaves} of this shape`));

  page.labelled('Radiant sun').click();
  assert.equal(dimmed(), 0);
  assert.equal(count(), 'This shape isn’t used in this mosaic.');
  assert.match(page.root.all((node) => node.getAttribute('role') === 'status')[0].textContent, /^Radiant sun, .*isn’t used/);
  assert.equal(spotlight.getAttribute('aria-pressed'), 'true');
  assert.equal(page.labelled('Radiant sun').getAttribute('aria-pressed'), 'true');

  page.labelled('Crescent moon').click();
  assert.equal(dimmed(), 0);
  page.labelled('Rosette').click();
  assert.equal(dimmed(), 96 - 2);
  spotlight.click();
  assert.equal(dimmed(), 0);
});

test('spotlight dims artwork without dimming the focus and selection rings', () => {
  const faded = [...source('style.css').matchAll(/([^{};]+)\{[^{}]*opacity: 0\.2;/g)].map(([, selector]) => selector.replace(/\/\*[\s\S]*?\*\//g, '').trim());
  assert.deepEqual(faded, ['.pt-grid.is-spotlit .pt-cell:not(.is-match) .pt-tile']);
});

test('every palette colour stands out from the ground behind it', () => {
  const styles = source('style.css');
  const tones = (selector) => Object.fromEntries([...styles.split(`  ${selector} {`)[1].split('}')[0].matchAll(/--(\w\d): #(\w{6})/g)]
    .map(([, name, hex]) => [name, [0, 2, 4].map((from) => parseInt(hex.slice(from, from + 2), 16))]));
  const light = (colour) => colour.map((part) => part / 255).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
    .reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (one, other) => {
    const [dark, bright] = [light(one), light(other)].sort((a, b) => a - b);
    return (bright + 0.05) / (dark + 0.05);
  };
  const page = show();
  for (const hue of HUES) {
    page.labelled(COPY.en.colours[hue]).click();
    const samples = [page.root.byClass('pt-close')[0], page.root.byClass('pt-shapes')[0]].flatMap((part) => part.all((node) => node.name === 'use'));
    assert.equal(samples.length, 1 + Object.keys(MOTIFS).length);
    const [worn, ...others] = new Set(samples.map((use) => use.getAttribute('class')));
    assert.deepEqual(others, [], 'palette and close-up match');
    const [shape, ground] = worn.split(' ');
    const pair = `.${shape}.${ground}`;
    const { g2, g3 } = tones(`.${ground}`);
    const marks = { ...tones(`.${shape}`), ...(styles.includes(`${pair} {`) ? tones(pair) : {}) };
    // The upper left of each ground is lit with half of g3. Shading tones m1 and m2 may recede.
    for (const behind of [g2, g2.map((part, index) => (part + g3[index]) / 2)]) {
      for (const tone of ['m3', 'm4', 'm5']) assert.ok(contrast(marks[tone], behind) >= 3, `${COPY.en.colours[hue]} ${tone}`);
    }
  }
});

test('colour buttons can show their names when forced colours hide the swatches', () => {
  for (const lang of ['en', 'fr']) {
    const names = show({ lang }).root.byClass('pt-ink').map((node) => node.getAttribute('aria-label'));
    assert.deepEqual(names, HUES.map((hue) => COPY[lang].colours[hue]));
  }
  const forced = source('style.css').split('@media (forced-colors: active) {')[1];
  assert.match(forced, /\.pt-ink \{[^}]*?&::before \{[^}]*forced-color-adjust: none/);
  assert.match(forced, /&::after \{ content: attr\(aria-label\)/);
});

test('zoom stops at both ends, and a language change keeps the place', () => {
  const page = show();
  page.cards[4].click();
  for (let i = 0; i < 6; i += 1) page.labelled('Zoom in').click();
  assert.equal(page.labelled('Zoom in').getAttribute('aria-disabled'), 'true');
  assert.equal(page.root.byClass('pt-grid')[0].style.width, '300%');
  const french = show({ lang: 'fr' }, page.root);
  assert.equal(french.name(), 'Fleur de cuivre');
  assert.equal(french.root.byClass('pt-grid')[0].style.width, '300%');
  french.labelled('Ajuster pour voir toute la mosaïque').click();
  assert.equal(french.root.byClass('pt-grid')[0].style.width, '100%');
});

// Gives a mounted board real sizes, and scrolling that is cut short at the edges as in a browser.
function layOut(page, width, scrollbar = 0) {
  const view = page.root.byClass('pt-view')[0];
  const fit = (outer) => ({ width: Math.max(outer - scrollbar, 0), height: Math.max((outer * 2) / 3 - scrollbar, 0) });
  const size = fit(width);
  const zoom = () => parseFloat(page.root.byClass('pt-grid')[0].style.width) / 100;
  const whole = { width: () => size.width * zoom(), height: () => (size.width * zoom() * 2) / 3 };
  const pan = { left: 0, top: 0 };
  const cut = (side, value) => Math.min(Math.max(Math.round(value), 0), Math.round(whole[side]() - size[side]));
  const read = (target, name, get, set) => Object.defineProperty(target, name, { get, set, configurable: true });
  read(view, 'clientWidth', () => size.width);
  read(view, 'clientHeight', () => size.height);
  read(view, 'scrollWidth', whole.width);
  read(view, 'scrollHeight', whole.height);
  read(view, 'scrollLeft', () => pan.left, (value) => { pan.left = cut('width', value); });
  read(view, 'scrollTop', () => pan.top, (value) => { pan.top = cut('height', value); });
  const cell = () => (size.width * zoom()) / COLUMNS;
  page.cells.forEach((node, index) => {
    read(node, 'offsetLeft', () => (index % COLUMNS) * cell());
    read(node, 'offsetTop', () => Math.floor(index / COLUMNS) * cell());
    read(node, 'offsetWidth', cell);
    read(node, 'offsetHeight', cell);
  });
  const scrolled = () => view.listeners.scroll();
  return {
    pan,
    panTo(left, top) { view.scrollLeft = left; view.scrollTop = top; scrolled(); },
    resize(next, { scrollFirst = false } = {}) {
      Object.assign(size, fit(next));
      view.scrollLeft = pan.left;
      view.scrollTop = pan.top;
      if (scrollFirst) scrolled();
      for (const { callback } of observers) callback();
      scrolled();
    },
    middle: () => [(pan.left + size.width / 2) / whole.width(), (pan.top + size.height / 2) / whole.height()],
    shows(index) {
      const [left, top] = [(index % COLUMNS) * cell(), Math.floor(index / COLUMNS) * cell()];
      return left >= pan.left - 1 && top >= pan.top - 1 && left + cell() <= pan.left + size.width + 1 && top + cell() <= pan.top + size.height + 1;
    },
  };
}

function zoomedBoard(cell = 95, scrollbar = 0) {
  observers.clear();
  const page = show();
  const board = layOut(page, 855, scrollbar);
  page.cards[3].click();
  page.cells[cell].click();
  for (let i = 0; i < 3; i += 1) page.labelled('Zoom in').click();
  return { page, board };
}

test('a zoomed board keeps the selected tile in view when it is resized', () => {
  for (const scrollFirst of [false, true]) {
    const { page, board } = zoomedBoard();
    assert.deepEqual(board.pan, { left: 1710, top: 1140 });
    for (const width of [686, 320, 32, 0, 855]) {
      board.resize(width, { scrollFirst });
      if (width) assert.ok(board.shows(95), `row 8, column 12 at ${width}px`);
    }
    assert.deepEqual(board.pan, { left: 1710, top: 1140 });
    assert.equal(page.selected(), 95);
  }

  // Scrollbars stay the same width on a smaller board, so they take more from a tile at the edge.
  const { board } = zoomedBoard(40, 15);
  board.panTo(420, 285);
  assert.ok(board.shows(40));
  board.resize(320);
  assert.ok(board.shows(40), 'row 4, column 5 at the bottom edge');
});

test('resizing keeps the place the visitor panned to and leaves focus alone', () => {
  const { page, board } = zoomedBoard();
  board.panTo(500, 300);
  assert.ok(!board.shows(95));
  const before = board.middle();
  focused = page.labelled('Zoom in');
  for (const width of [686, 320, 855]) {
    board.resize(width);
    board.middle().forEach((place, axis) => assert.ok(Math.abs(place - before[axis]) < 0.001, `${width}px`));
  }
  assert.deepEqual(board.pan, { left: 500, top: 300 });
  assert.equal(focused, page.labelled('Zoom in'));
  assert.equal(page.selected(), 95);

  board.resize(686);
  board.panTo(0, 0);
  board.resize(855);
  assert.deepEqual(board.pan, { left: 0, top: 0 });
});

test('only the current view watches for resizing, and its cleanup stops that', () => {
  observers.clear();
  const root = new Node('main');
  mount(root);
  const stop = mount(root);
  assert.equal(observers.size, 1);
  stop();
  assert.equal(observers.size, 0);
});

test('sparkles and motion follow their options', () => {
  assert.ok(show().root.byClass('pt-spark').length > 0);
  const quiet = show({ particles: false, reduced: true, large: true }).root;
  assert.equal(quiet.byClass('pt-spark').length, 0);
  assert.deepEqual(quiet.children[0].classes, ['prism-tiles', 'is-large', 'is-still']);
});

test('the module stays self-contained and its styles stay scoped', () => {
  for (const name of ['view.js', 'art.js', 'mosaics.js', 'copy.js']) {
    assert.doesNotMatch(source(name), /\bfetch\(|XMLHttpRequest|localStorage|sessionStorage|(window|document)\.addEventListener|history\.|location\b|setInterval|setTimeout|Math\.random/, name);
  }
  for (const name of ['view.js', 'art.js', 'mosaics.js', 'copy.js', 'style.css', 'index.html', 'standalone.js']) {
    assert.doesNotMatch(source(name).replaceAll('http://www.w3.org/2000/svg', ''), /https?:|@import/, name);
  }
  // Nothing sits at the top level of the stylesheet except the wrapper and its own keyframes.
  let depth = 0;
  let top = '';
  for (const character of source('style.css').replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (character === '}') depth -= 1;
    if (depth === 0) top += character;
    if (character === '{') depth += 1;
  }
  assert.equal(depth, 0);
  for (const selector of top.split(/[{}]/).map((part) => part.trim()).filter(Boolean)) assert.match(selector, /^(\.prism-tiles|@keyframes pt-[a-z]+)$/);
  const styles = source('style.css');
  for (const hue of HUES) assert.ok(styles.includes(`.pt-h-${hue} {`) && styles.includes(`.pt-g-${hue} {`), hue);
});
