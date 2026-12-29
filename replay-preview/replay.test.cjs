const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
const script = new vm.Script(read('replay.js'));
const entry = new vm.Script(read('index.html').match(/<script>([\s\S]+?)<\/script>/)[1]);

// Only the event, style and selector hooks the viewer uses. No DOM package,
// wall-clock sleeps or browser. Layout and native focus need a separate UI pass.
function fixture(ctx = { lang: 'en', reduced: false, large: false }) {
  let now = 0;
  let frame;
  const document = new EventTarget();
  const window = new EventTarget();
  const sandbox = {
    document, performance: { now: () => now },
    addEventListener: window.addEventListener.bind(window),
    removeEventListener: window.removeEventListener.bind(window),
    requestAnimationFrame(fn) { assert.equal(frame, undefined); frame = fn; return 1; },
    cancelAnimationFrame() { frame = undefined; },
  };
  script.runInNewContext(sandbox);
  function node() {
    const attrs = new Map();
    const classes = new Set();
    return Object.assign(new EventTarget(), {
      dataset: {}, attrs, classes, style: { setProperty(k, v) { this[k] = v; } },
      setAttribute: attrs.set.bind(attrs), getAttribute: attrs.get.bind(attrs),
      classList: { toggle: (k, on) => on ? classes.add(k) : classes.delete(k) },
    });
  }
  const elements = new Map();
  const get = selector => {
    if (!elements.has(selector)) {
      const el = node();
      const action = selector.match(/data-action="(\w+)"/)?.[1];
      if (action) el.dataset.action = action;
      elements.set(selector, el);
    }
    return elements.get(selector);
  };
  const labels = {};
  const root = {};
  const view = root.firstElementChild = Object.assign(node(), {
    isConnected: true, getClientRects: () => [{}], remove() { this.isConnected = false; },
    querySelector: get,
    querySelectorAll: () => Array.from(root.innerHTML.matchAll(/data-label="(\w+)"/g), ([, label]) => {
      labels[label] ??= { dataset: { label } };
      return labels[label];
    }),
  });
  const api = sandbox.DDReplay.mount(root, ctx);
  const primary = get('.dd-primary');
  const slider = get('input');
  return {
    api, get, primary, slider, root, view, ctx, labels, document, window,
    status: () => get('.dd-status').innerHTML,
    active: () => Boolean(frame),
    click(action) {
      const button = primary.dataset.action === action ? primary : get(`[data-action="${action}"]`);
      if (button !== primary) assert.ok(root.innerHTML.includes(`data-action="${action}"`));
      view.closest = () => button;
      view.dispatchEvent(new Event('click'));
    },
    scrub(ms) { slider.value = ms; slider.dispatchEvent(new Event('input')); },
    advance(dt) { now += dt; const fn = frame; frame = undefined; fn(now); },
  };
}

test('standalone classic scripts compile and reference only local assets', () => {
  const page = read('index.html');
  assert.match(page, /<script src="\.\/replay\.js"><\/script>/);
  const source = page + read('replay.js') + read('replay.css');
  assert.doesNotMatch(source, /https?:|\b(fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage)\b/);
  const assets = [...source.matchAll(/"(\.\.\/arcade\/[^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(assets).size, 5);
  for (const asset of assets) assert.ok(fs.existsSync(path.join(__dirname, asset)), asset);
});

function standalone(language, matches = false) {
  function control() {
    return {
      checked: false, nextElementSibling: {}, classList: { toggle() {} },
      setAttribute(name, value) { this[name] = value; },
      addEventListener(type, handler) { this[type] = handler; },
    };
  }
  const header = control(), reduced = control(), large = control(), lang = control();
  const elements = { header, '#reduced': reduced, '#large': large, '#lang': lang, main: {} };
  const motion = Object.assign(control(), { matches });
  let viewer;
  entry.runInNewContext({
    navigator: { language },
    document: { documentElement: {}, querySelector: key => elements[key] },
    matchMedia: () => motion,
    DDReplay: { mount(root, ctx) { viewer = fixture(ctx); return viewer.api; } },
  });
  return { viewer, header, reduced, large, lang, motion };
}

test('standalone recognizes French tags and uses the shared larger text labels', () => {
  for (const [tag, expected] of [['fr', 'fr'], ['FR-ca', 'fr'], ['frr', 'en'], ['frr-DE', 'en'], ['en', 'en']]) {
    const { viewer, large } = standalone(tag);
    assert.equal(viewer.view.lang, expected, tag);
    assert.equal(large.nextElementSibling.textContent, expected === 'fr' ? 'Texte agrandi' : 'Larger text');
  }
});

test('device reduction locks motion, permits stepping and preserves the manual choice', () => {
  const { viewer, header, reduced, lang, motion } = standalone('en', true);
  assert.equal(reduced.checked, true);
  assert.equal(reduced['aria-disabled'], 'true');
  assert.equal(reduced.nextElementSibling.textContent, 'Motion reduced by device');
  const click = new Event('click', { cancelable: true });
  reduced.click(click);
  assert.equal(click.defaultPrevented, true);
  lang.value = 'fr';
  header.change({ target: lang });
  assert.equal(reduced.nextElementSibling.textContent, 'Animations réduites par l’appareil');
  viewer.click('next');
  assert.equal(viewer.slider.value, 17840);
  assert.equal(viewer.primary.dataset.action, 'reset');
  motion.matches = false;
  motion.change();
  assert.equal(reduced['aria-disabled'], 'false');
  assert.equal(viewer.primary.dataset.action, 'resume');
  reduced.checked = true;
  header.change({ target: reduced });
  motion.matches = true;
  motion.change();
  motion.matches = false;
  motion.change();
  assert.equal(reduced.checked, true);
  assert.equal(viewer.primary.dataset.action, 'reset');
  assert.equal(viewer.active(), false);
});

test('same four comparisons and eight historical examples for any profile', () => {
  const f = fixture({ lang: 'en', playerName: 'Ignored' });
  assert.equal(f.root.innerHTML.match(/<h1\b/g).length, 1);
  assert.equal(f.labels.mock.textContent, 'Scripted replay · Mock data');
  const [splits, ranks] = [...f.get('.dd-tables').innerHTML.matchAll(/<tbody>([\s\S]+?)<\/tbody>/g)]
    .map(([, body]) => [...body.matchAll(/<tr[^>]*>([\s\S]+?)<\/tr>/g)]
      .map(([, row]) => row.replace(/<small[^>]*>.*?<\/small>|<[^>]+>/g, ' ').trim().replace(/\s+/g, ' ')));
  assert.deepEqual(splits, [
    'Split 1 00:17.840 00:17.600 — +0.240 s Behind',
    'Split 2 00:34.620 00:34.770 — −0.150 s Ahead',
    'Split 3 00:50.950 00:51.830 — −0.880 s Ahead',
    'Finish 01:08.420 01:09.670 90 −1.250 s Ahead',
  ]);
  assert.deepEqual(ranks, [
    '1 Brio 01:05.310 96', '2 Quill 01:06.180 88', '3 Saffron 01:07.940 100',
    '4 Pip 01:08.420 90', '5 Marble 01:09.050 72', '6 Ziggy 01:10.760 84',
    '7 Onyx 01:12.230 61', '8 Wick 01:14.900 78',
  ]);
});

test('only the finish has recorded HP, including narrow-screen labels in both languages', () => {
  const f = fixture();
  for (const [lang, legend, missing, unit] of [
    ['en', '90 HP at finish', 'HP not recorded', 'HP'],
    ['fr', '90 PV à l’arrivée', 'PV non enregistrés', 'PV'],
  ]) {
    f.ctx.lang = lang;
    f.api.refresh();
    assert.equal(f.labels.finishHP.textContent, legend);
    const rows = [...f.get('.dd-tables').innerHTML.matchAll(/<tr data-row="\d">([\s\S]+?)<\/tr>/g)];
    const cells = rows.map(([, row]) => row.match(/<td\b[^>]*>.*?<\/td>/g)[2]);
    const label = `<small aria-hidden="true">${unit}</small>`;
    assert.deepEqual(cells.map(cell => cell.replace(label, '').replace(/<[^>]+>/g, '')), ['—', '—', '—', '90']);
    for (const cell of cells.slice(0, 3)) assert.ok(cell.includes(`aria-label="${missing}"`));
    f.click('skip');
    assert.ok(f.status().includes(`4 / 8 · 90 ${unit}`));
  }
});

test('the slider advances every frame but writes spoken progress only at interval changes', () => {
  const f = fixture();
  const writes = [];
  const set = f.slider.setAttribute;
  f.slider.setAttribute = (name, value) => {
    if (name === 'aria-valuetext') writes.push(value);
    set(name, value);
  };
  f.click('play');
  for (let frame = 1; frame <= 1892; frame++) {
    f.advance(10);
    assert.equal(f.slider.value, Math.min(69670, Math.max(0, frame * 40 - 6000)));
  }
  assert.deepEqual(writes, [
    'Countdown', 'Next · Split 1', 'Next · Split 2', 'Next · Split 3', 'Next · Finish',
    'Pip has finished. The ghost is still moving.', '01:09.670 of 01:09.670',
  ]);
});

for (const [lang, label] of [['en', 'Previous split'], ['fr', 'Passage précédent']]) {
  test(`${label} works during uninterrupted playback at and between splits`, () => {
    const f = fixture({ lang });
    const back = f.get('[data-action="back"]');
    assert.equal(back.getAttribute('aria-label'), label);
    const writes = [];
    const set = back.setAttribute;
    back.setAttribute = (name, value) => {
      if (name === 'aria-disabled') writes.push(value);
      set(name, value);
    };

    f.click('play');
    f.advance(1500);
    assert.equal(back.getAttribute('aria-disabled'), 'true');
    f.advance(0.25);
    assert.equal(f.slider.value, 1);
    assert.equal(back.getAttribute('aria-disabled'), 'false');
    for (let i = 0; i < 60; i++) f.advance(10);
    f.advance((18000 - f.slider.value) / 4);
    assert.equal(f.slider.value, 18000);
    assert.equal(f.active(), true);
    f.click('back');
    assert.equal(f.slider.value, 17840);
    assert.equal(f.active(), false);
    assert.deepEqual(writes, ['false']);

    f.click('resume');
    f.advance((34620 - 17840) / 4);
    assert.equal(f.slider.value, 34620);
    f.click('back');
    assert.equal(f.slider.value, 17840);
    assert.equal(f.active(), false);
    f.scrub(0);
    assert.equal(back.getAttribute('aria-disabled'), 'true');
    f.scrub(1);
    f.click('back');
    assert.equal(f.slider.value, 0);
    assert.deepEqual(writes, ['false', 'true', 'false', 'true']);
  });
}

test('spoken progress follows focus, locale, pausing, exact seeking and reduced motion', () => {
  const f = fixture();
  const spoken = () => f.slider.getAttribute('aria-valuetext');
  f.click('play');
  f.advance(6000);
  f.slider.dispatchEvent(new Event('focus'));
  assert.equal(spoken(), 'Next · Split 2');
  f.slider.dispatchEvent(new Event('blur'));
  f.advance(4500);
  f.slider.dispatchEvent(new Event('focus'));
  assert.equal(spoken(), 'Next · Split 3');
  f.ctx.lang = 'fr';
  f.api.refresh();
  assert.equal(spoken(), 'À suivre · Passage 3');
  f.click('pause');
  assert.equal(spoken(), '00:36,000 sur 01:09,670');
  f.click('resume');
  f.scrub(50949);
  assert.equal(spoken(), '00:50,949 sur 01:09,670');
  f.click('resume');
  f.advance(100);
  assert.equal(spoken(), 'À suivre · Arrivée');
  f.ctx.reduced = true;
  f.api.refresh();
  assert.equal(spoken(), '00:51,349 sur 01:09,670');
  f.click('skip');
  assert.equal(spoken(), '01:09,670 sur 01:09,670');
});

test('each ribbon lands at its own keys and the result holds without looping', () => {
  const f = fixture();
  const at = name => parseFloat(f.get(`[data-lane="${name}"]`).style['--at']);
  f.click('play');
  f.advance(1500);
  assert.equal(f.slider.value, 0);
  for (const [ms, name, percent] of [
    [17600, 'ghost', 25], [17840, 'pip', 25], [34620, 'pip', 50], [34770, 'ghost', 50],
    [50950, 'pip', 75], [51830, 'ghost', 75], [68420, 'pip', 100], [69670, 'ghost', 100],
  ]) {
    f.advance((ms - f.slider.value) / 4);
    assert.equal(at(name), percent);
    if (ms === 17600) assert.ok(at('pip') < 25);
    if (ms === 34620) {
      assert.ok(at('ghost') < 50);
      assert.match(f.status(), /Pip takes the lead/);
    }
    if (ms === 68420) assert.ok(at('ghost') < 100);
  }
  assert.match(f.status(), /New personal best[\s\S]*Rank 4 \/ 8 · 90 HP/);
  assert.equal(f.active(), false);
  f.click('replay');
  assert.equal(f.slider.value, 0);
  f.click('skip');
  assert.equal(f.slider.value, 69670);
  assert.equal(f.active(), false);
});

test('refresh preserves the controls, clock and running or paused state', () => {
  const f = fixture();
  const markup = f.root.innerHTML;
  f.click('play');
  f.advance(6000);
  f.ctx.lang = 'fr';
  f.ctx.large = true;
  f.api.refresh();
  assert.equal(f.root.innerHTML, markup);
  assert.ok(f.view.classes.has('dd-large'));
  assert.equal(f.labels.mock.textContent, 'Rediffusion scénarisée · Données fictives');
  assert.equal(f.slider.value, 18000);
  assert.match(f.status(), /00:17,840[\s\S]*En retard/);
  f.advance(250);
  f.click('pause');
  f.api.refresh();
  assert.equal(f.active(), false);
  assert.equal(f.slider.value, 19000);
  f.click('resume');
  f.advance(250);
  assert.equal(f.slider.value, 20000);
  f.scrub(50949);
  assert.equal(f.active(), false);
  assert.match(f.status(), /Pip prend la tête/);
  f.click('next');
  assert.equal(f.slider.value, 50950);
  f.click('back');
  assert.equal(f.slider.value, 34620);
});

test('reduced mode cancels animation, permits exact static navigation and never auto-resumes', () => {
  const f = fixture();
  f.click('play');
  f.advance(6400);
  f.ctx.reduced = true;
  f.api.refresh();
  assert.equal(f.slider.value, 19600);
  assert.equal(f.active(), false);
  f.click('next');
  assert.equal(f.get('[data-gem="pip-2"]').style['--flare'], 0);
  f.click('skip');
  assert.match(f.status(), /01:08.420/);
  f.click('back');
  assert.equal(f.slider.value, 50950);
  f.click('reset');
  assert.equal(f.slider.value, 0);
  f.ctx.reduced = false;
  f.api.refresh();
  assert.equal(f.active(), false);
});

test('host pause, leaving the view and destroy cancel outstanding frames', () => {
  const f = fixture();
  f.click('play');
  f.api.pause();
  assert.equal(f.active(), false);
  f.click('resume');
  f.document.hidden = true;
  f.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.active(), false);
  f.document.hidden = false;
  f.click('resume');
  f.window.dispatchEvent(new Event('pagehide'));
  assert.equal(f.active(), false);
  f.click('resume');
  f.view.getClientRects = () => [];
  f.advance(10);
  assert.equal(f.active(), false);
  f.click('resume');
  f.api.destroy();
  f.api.destroy();
  assert.equal(f.view.isConnected, false);
  assert.equal(f.active(), false);
});
