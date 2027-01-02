import { HUES, MOTIFS, symbols } from './art.js';
import { COLUMNS, MOSAICS, ROWS, tile } from './mosaics.js';
import { COPY } from './copy.js';

const SVG = 'http://www.w3.org/2000/svg';
const ZOOMS = [1, 1.5, 2, 3];

// The two directions a zoomed board pans in, with the tile index and tile count along each.
const AXES = [
  { start: 'scrollLeft', shown: 'clientWidth', total: 'scrollWidth', count: COLUMNS, at: (cell) => cell % COLUMNS },
  { start: 'scrollTop', shown: 'clientHeight', total: 'scrollHeight', count: ROWS, at: (cell) => Math.floor(cell / COLUMNS) },
];

const ICONS = {
  arrow: 'M4 10H15M10.5 5L15.5 10L10.5 15',
  back: 'M12.5 4.5L7 10L12.5 15.5',
  forward: 'M7.5 4.5L13 10L7.5 15.5',
  minus: 'M4.5 10H15.5',
  plus: 'M4.5 10H15.5M10 4.5V15.5',
  eye: 'M2 10C5 4.5 15 4.5 18 10C15 15.5 5 15.5 2 10ZM10 7.5A2.5 2.5 0 1 0 10 12.5A2.5 2.5 0 1 0 10 7.5Z',
};

// Tile and CSS grid-area for the loose tiles beside the page title.
const CLUSTER = [
  ['Cvn', '1 / 1'], ['Gci', '1 / 2 / 3 / 4'], ['Sav', '1 / 4'], ['Lji1', '1 / 5'],
  ['Kan', '2 / 1'], ['Xfn', '2 / 4'], ['Prn', '2 / 5'],
  ['Qai3', '3 / 1'], ['Frn', '3 / 2'], ['Wci', '3 / 3'], ['Mfv', '3 / 4'], ['Djn', '3 / 5'],
];

// Left %, top %, size in rem and delay in seconds for the sparkles behind the title.
const SPARKS = [
  [3, 14, 0.7, 0], [17, 88, 0.5, 1.4], [31, 6, 0.55, 2.6], [44, 78, 0.8, 0.7], [49, 22, 0.5, 3.1],
  [57, 93, 0.6, 1.9], [66, 4, 0.8, 2.2], [78, 97, 0.5, 0.3], [90, 2, 0.6, 1.1], [97, 60, 0.75, 2.9],
];

// What each root was last showing, so a language or text-size change keeps the visitor's place.
const lastShown = new WeakMap();
const running = new WeakMap();
let mounts = 0;

// Palette samples need a ground their shape stands out from. Only midnight is dark enough to need a pale one.
const sampleGround = (hue) => (hue === 'n' ? 'f' : 'n');

function el(name, attributes = {}, ...children) {
  const node = document.createElement(name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

function svg(name, attributes = {}, ...children) {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

const icon = (name) => svg('svg', { class: 'pt-icon', viewBox: '0 0 20 20', 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] }));

function button(attributes, onClick, ...children) {
  const node = el('button', { type: 'button', ...attributes }, ...children);
  node.addEventListener('click', onClick);
  return node;
}

/**
 * Draws the tile gallery and display board inside `root`, replacing whatever is there.
 * `large` raises text to at least 19px, `reduced` stops all motion, `particles` adds the sparkles.
 * Calling it again on the same `root` keeps the chosen mosaic, tile, zoom and spotlight.
 * It adds no timers and no listeners outside `root`. Returns a function that stops watching the
 * board's size. Call it before clearing `root`; mounting again on the same `root` does it for you.
 */
export function mount(root, { lang = 'en', large = false, reduced = false, particles = true } = {}) {
  const language = Object.hasOwn(COPY, lang) ? lang : 'en';
  const text = COPY[language];
  const id = `pt${++mounts}-`;
  const state = lastShown.get(root) ?? { mosaic: 0, cell: focusCell(0), sample: null, zoom: 0, spotlight: false };
  lastShown.set(root, state);
  running.get(root)?.();

  function focusCell(index) {
    const [row, column] = MOSAICS[index].focus;
    return (row - 1) * COLUMNS + column - 1;
  }

  // Tiles

  function dress(use, { motif, hue, ground, turn }) {
    use.setAttribute('href', `#${id}${motif}${turn}`);
    use.setAttribute('class', `pt-h-${hue} pt-g-${ground}`);
  }

  function picture(tiles, columns = 1, className = 'pt-tile') {
    const rows = tiles.length / columns;
    return svg('svg', { class: className, viewBox: `0 0 ${columns * 100} ${rows * 100}`, 'aria-hidden': 'true' },
      ...tiles.map((each, index) => {
        const use = svg('use', { x: (index % columns) * 100, y: Math.floor(index / columns) * 100, width: 100, height: 100 });
        dress(use, each);
        return use;
      }));
  }

  // Title

  function hero() {
    const cluster = el('div', { class: 'pt-cluster', 'aria-hidden': 'true' }, ...CLUSTER.map(([code, area]) => {
      const node = picture([tile(code)]);
      node.style.gridArea = area;
      return node;
    }));
    const sparks = particles ? SPARKS.map(([left, top, size, delay]) => {
      const node = el('span', { class: 'pt-spark', 'aria-hidden': 'true' });
      Object.assign(node.style, { left: `${left}%`, top: `${top}%`, width: `${size}rem`, animationDelay: `${delay}s` });
      return node;
    }) : [];
    return el('header', { class: 'pt-hero' }, ...sparks,
      el('div', { class: 'pt-intro' },
        el('p', { class: 'pt-cup' }, text.cup, ' ',
          el('span', { class: 'pt-badge', id: `${id}display-only` }, icon('eye'), text.displayOnly)),
        el('h1', { 'aria-describedby': `${id}display-only` }, text.title),
        el('p', { class: 'pt-lead' }, text.lead),
        button({ class: 'pt-button pt-main' }, () => { showMosaic(0); goToBoard(); }, text.start, icon('arrow'))),
      cluster);
  }

  // Gallery

  function tileKey(tiles) {
    return el('ul', { class: 'pt-key', role: 'list', 'aria-label': text.key },
      ...tiles.map((each) => el('li', {}, picture([each]), text.shapes[each.motif][0])));
  }

  const cards = MOSAICS.map((mosaic, index) => {
    const [name, note] = text.mosaics[mosaic.id];
    const pick = button({ class: 'pt-pick', 'aria-describedby': `${id}note-${index}` }, () => { showMosaic(index); goToBoard(); }, name);
    const cue = el('span');
    const node = el('li', { class: 'pt-card' },
      picture(mosaic.tiles, COLUMNS, 'pt-picture'),
      el('div', { class: 'pt-caption' },
        el('h3', {}, pick),
        el('p', { id: `${id}note-${index}` }, note),
        ...(mosaic.key ? [tileKey(mosaic.key)] : []),
        el('p', { class: 'pt-cue', 'aria-hidden': 'true' }, cue, icon('arrow'))));
    return { node, pick, cue };
  });

  // Display board

  // Speaks only for changes that leave focus where it was. When focus lands on the new mosaic's name
  // or tile, that is announced already, so the last message is cleared instead of going stale.
  const status = el('p', { class: 'pt-hidden', role: 'status' });
  const boardName = el('h3', { tabindex: '-1' });
  const boardNote = el('p');
  const zoomLevel = el('output');
  const zoomOut = button({ class: 'pt-button pt-square', 'aria-label': text.zoomOut }, () => setZoom(state.zoom - 1), icon('minus'));
  const zoomIn = button({ class: 'pt-button pt-square', 'aria-label': text.zoomIn }, () => setZoom(state.zoom + 1), icon('plus'));
  const fit = button({ class: 'pt-button', 'aria-label': text.fitLabel }, () => setZoom(0), text.fit);
  const spotlight = button({ class: 'pt-button' }, () => { state.spotlight = !state.spotlight; drawSpotlight(); }, icon('eye'), text.spotlight);

  const cells = MOSAICS[0].tiles.map((each, index) => {
    const art = picture([each]);
    const node = button({ class: 'pt-cell', role: 'gridcell', tabindex: '-1' }, () => pickCell(index), art);
    return { node, use: art.firstChild };
  });
  const grid = el('div', { class: 'pt-grid', role: 'grid', 'aria-describedby': `${id}keys` },
    ...Array.from({ length: ROWS }, (_, row) => el('div', { class: 'pt-row', role: 'row' },
      ...cells.slice(row * COLUMNS, (row + 1) * COLUMNS).map(({ node }) => node))));
  grid.addEventListener('keydown', moveBetweenTiles);
  const view = el('div', { class: 'pt-view' }, grid);
  view.addEventListener('scroll', notePan);

  const step = (by) => {
    showMosaic((state.mosaic + by + MOSAICS.length) % MOSAICS.length);
    status.textContent = text.nowShowing(text.mosaics[MOSAICS[state.mosaic].id][0]);
  };

  const frame = el('div', { class: 'pt-frame' },
    el('div', { class: 'pt-bar' },
      el('div', { class: 'pt-title' },
        button({ class: 'pt-button pt-square', 'aria-label': text.previous }, () => step(-1), icon('back')),
        button({ class: 'pt-button pt-square', 'aria-label': text.next }, () => step(1), icon('forward')),
        boardName),
      el('div', { class: 'pt-tools' },
        el('div', { class: 'pt-zoom', role: 'group', 'aria-label': text.zoom }, zoomOut, zoomLevel, zoomIn, fit),
        spotlight)),
    view,
    el('div', { class: 'pt-foot' }, boardNote, el('p', { class: 'pt-keys', id: `${id}keys` }, text.keys)));

  // Close-up and palette

  const closeArt = picture([MOSAICS[0].tiles[0]]);
  const closeName = el('p', { class: 'pt-name' });
  const closeColour = el('p');
  const closePlace = el('p');
  const closeNote = el('p');
  const closeCount = el('p', { class: 'pt-count' });
  const closeUp = el('section', { class: 'pt-panel', 'aria-labelledby': `${id}close` },
    el('h3', { id: `${id}close` }, text.closeUp),
    el('div', { class: 'pt-close' }, closeArt, el('div', {}, closeName, closeColour, closePlace)),
    closeNote, closeCount);

  const shapeName = el('span');
  const colourName = el('span');
  const shapes = Object.keys(MOTIFS).map((motif) => {
    const art = picture([{ ...tile('Ncn'), motif }]);
    const node = button({ class: 'pt-swatch', 'aria-label': text.shapes[motif][0], title: text.shapes[motif][0] }, () => pickSample({ motif, turn: 0 }), art);
    return { motif, node, use: art.firstChild };
  });
  const colours = HUES.map((hue) => ({
    hue,
    node: button({ class: `pt-swatch pt-ink pt-h-${hue}`, 'aria-label': text.colours[hue], title: text.colours[hue] }, () => pickSample({ hue })),
  }));
  const palette = el('section', { class: 'pt-panel', 'aria-labelledby': `${id}palette` },
    el('h3', { id: `${id}palette` }, text.palette),
    el('p', {}, text.paletteLead),
    el('p', { class: 'pt-legend' }, el('b', { id: `${id}shape` }, text.shape), shapeName),
    el('div', { class: 'pt-shapes', role: 'group', 'aria-labelledby': `${id}shape` }, ...shapes.map(({ node }) => node)),
    el('p', { class: 'pt-legend' }, el('b', { id: `${id}colour` }, text.colour), colourName),
    el('div', { class: 'pt-colours', role: 'group', 'aria-labelledby': `${id}colour` }, ...colours.map(({ node }) => node)));

  const board = el('section', { class: 'pt-board', 'aria-labelledby': `${id}board` },
    el('div', { class: 'pt-heading' },
      el('h2', { id: `${id}board` }, text.board),
      el('p', {}, text.boardLead)),
    el('div', { class: 'pt-desk' }, frame, el('div', { class: 'pt-side' }, closeUp, palette)),
    status);

  // Showing things

  let chosen;
  let placed;
  const tiles = () => MOSAICS[state.mosaic].tiles;
  const isStill = () => reduced || matchMedia('(prefers-reduced-motion: reduce)').matches;

  function goToBoard() {
    board.scrollIntoView({ behavior: isStill() ? 'auto' : 'smooth', block: 'start' });
    boardName.focus({ preventScroll: true });
  }

  function showMosaic(index) {
    state.mosaic = index;
    state.cell = focusCell(index);
    state.sample = null;
    status.textContent = '';
    drawMosaic();
  }

  function drawMosaic() {
    const [name, note] = text.mosaics[MOSAICS[state.mosaic].id];
    boardName.textContent = name;
    boardNote.textContent = note;
    grid.setAttribute('aria-label', name);
    cards.forEach(({ node, pick, cue }, index) => {
      const current = index === state.mosaic;
      node.classList.toggle('is-current', current);
      cue.textContent = current ? text.viewing : text.view;
      if (current) pick.setAttribute('aria-current', 'true');
      else pick.removeAttribute('aria-current');
    });
    cells.forEach(({ node, use }, index) => {
      const each = tiles()[index];
      dress(use, each);
      node.setAttribute('aria-label', text.tileLabel(text.shapes[each.motif][0], text.colours[each.hue], Math.floor(index / COLUMNS) + 1, (index % COLUMNS) + 1));
      node.setAttribute('tabindex', index === (state.cell ?? 0) ? '0' : '-1');
    });
    drawCloseUp();
    centreView();
  }

  function pickCell(index, focus = false) {
    const before = cells.find(({ node }) => node.getAttribute('tabindex') === '0');
    before.node.setAttribute('tabindex', '-1');
    cells[index].node.setAttribute('tabindex', '0');
    state.cell = index;
    state.sample = null;
    status.textContent = '';
    drawCloseUp();
    if (focus) cells[index].node.focus();
  }

  function pickSample(change) {
    const next = { ...shown(), ...change };
    next.ground = sampleGround(next.hue);
    state.sample = next;
    state.cell = null;
    drawCloseUp();
    status.textContent = `${text.shapes[next.motif][0]}, ${text.colours[next.hue]}. ${closeCount.textContent}`;
  }

  const shown = () => state.sample ?? tiles()[state.cell];

  function drawCloseUp() {
    const current = shown();
    const [name, note] = text.shapes[current.motif];
    const colour = text.colours[current.hue];
    const sameShape = tiles().filter(({ motif }) => motif === current.motif);
    dress(closeArt.firstChild, current);
    closeName.textContent = name;
    closeColour.textContent = colour;
    closePlace.textContent = state.cell === null ? text.fromPalette : text.place(Math.floor(state.cell / COLUMNS) + 1, (state.cell % COLUMNS) + 1);
    closeNote.textContent = note;
    closeCount.textContent = text.count(sameShape.length, sameShape.filter(({ hue }) => hue === current.hue).length);

    shapeName.textContent = name;
    colourName.textContent = colour;
    for (const { motif, node, use } of shapes) {
      dress(use, { motif, hue: current.hue, ground: sampleGround(current.hue), turn: 0 });
      node.setAttribute('aria-pressed', String(motif === current.motif));
    }
    for (const { hue, node } of colours) node.setAttribute('aria-pressed', String(hue === current.hue));
    cells.forEach(({ node }, index) => {
      node.setAttribute('aria-selected', String(index === state.cell));
      node.classList.toggle('is-match', tiles()[index].motif === current.motif);
    });
    drawSpotlight();
  }

  function drawSpotlight() {
    spotlight.setAttribute('aria-pressed', String(state.spotlight));
    // With nothing to light up, the whole board stays bright and the close-up says why.
    grid.classList.toggle('is-spotlit', state.spotlight && tiles().some(({ motif }) => motif === shown().motif));
  }

  function setZoom(level) {
    state.zoom = Math.min(Math.max(level, 0), ZOOMS.length - 1);
    drawZoom();
  }

  function drawZoom() {
    zoomLevel.textContent = new Intl.NumberFormat(language, { style: 'percent' }).format(ZOOMS[state.zoom]);
    // aria-disabled rather than disabled, so reaching the end does not drop keyboard focus.
    zoomOut.setAttribute('aria-disabled', String(state.zoom === 0));
    fit.setAttribute('aria-disabled', String(state.zoom === 0));
    zoomIn.setAttribute('aria-disabled', String(state.zoom === ZOOMS.length - 1));
    view.classList.toggle('is-zoomed', state.zoom > 0);
    grid.style.width = `${ZOOMS[state.zoom] * 100}%`;
    centreView();
  }

  function centreView() {
    const target = cells[state.cell ?? focusCell(state.mosaic)].node;
    view.scrollLeft = state.zoom && target.offsetLeft + (target.offsetWidth - view.clientWidth) / 2;
    view.scrollTop = state.zoom && target.offsetTop + (target.offsetHeight - view.clientHeight) / 2;
    chosen = placed = measure();
  }

  // Resizing. The browser cuts a pan short when the board shrinks and leaves it there when the board
  // grows back. `chosen` is where the visitor last panned to; `placed` is where the board is now.

  function measure() {
    return AXES.map(({ start, shown, total }) => ({ start: view[start], shown: view[shown], total: view[total] }));
  }

  function notePan() {
    const now = measure();
    // Scrolling that comes from a resize, or from keepPan itself, is not the visitor's choice.
    const resized = now.some(({ shown }, i) => shown !== placed[i].shown);
    if (resized || now.every(({ start }, i) => start === placed[i].start)) return;
    chosen = placed = now;
  }

  function keepPan() {
    const now = measure();
    if (state.zoom === 0 || !now[0].shown) return;
    AXES.forEach(({ start, count, at }, i) => {
      const was = chosen[i];
      const { shown, total } = now[i];
      let next = ((was.start + was.shown / 2) / was.total) * total - shown / 2;
      if (state.cell !== null) {
        // The same middle can still trim a tile at the edge, as scrollbars do not scale with the board.
        const from = at(state.cell) / count;
        const to = (at(state.cell) + 1) / count;
        const wasWhole = from * was.total >= was.start - 1 && to * was.total <= was.start + was.shown + 1;
        if (wasWhole) next = Math.min(Math.max(next, to * total - shown), from * total);
      }
      view[start] = next;
    });
    placed = measure();
  }

  function moveBetweenTiles(event) {
    const from = cells.findIndex(({ node }) => node === event.target);
    if (from < 0 || event.altKey || event.metaKey) return;
    const row = Math.floor(from / COLUMNS);
    const column = from % COLUMNS;
    const goTo = {
      ArrowLeft: [row, column - 1],
      ArrowRight: [row, column + 1],
      ArrowUp: [row - 1, column],
      ArrowDown: [row + 1, column],
      Home: [event.ctrlKey ? 0 : row, 0],
      End: [event.ctrlKey ? ROWS - 1 : row, COLUMNS - 1],
    }[event.key];
    if (!goTo) return;
    event.preventDefault();
    const [toRow, toColumn] = goTo;
    if (toRow < 0 || toRow >= ROWS || toColumn < 0 || toColumn >= COLUMNS) return;
    pickCell(toRow * COLUMNS + toColumn, true);
  }

  // Page

  const defs = svg('svg', { class: 'pt-hidden', width: 0, height: 0, 'aria-hidden': 'true' });
  defs.innerHTML = symbols(id);
  const classes = ['prism-tiles', large && 'is-large', reduced && 'is-still'].filter(Boolean).join(' ');
  root.replaceChildren(el('div', { class: classes, lang: language }, defs,
    el('div', { class: 'pt-page' },
      hero(),
      el('section', { 'aria-labelledby': `${id}gallery` },
        el('div', { class: 'pt-heading' }, el('h2', { id: `${id}gallery` }, text.gallery), el('p', {}, text.galleryLead)),
        el('ul', { class: 'pt-cards', role: 'list' }, ...cards.map(({ node }) => node))),
      board)));

  drawMosaic();
  drawZoom();

  const observer = new ResizeObserver(keepPan);
  observer.observe(view);
  const stop = () => observer.disconnect();
  running.set(root, stop);
  return stop;
}
