// Run with: node --test arcade-tests/club.test.mjs
// No browser and no packages: the DOM below is only what mount() touches.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CLUB = fileURLToPath(new URL('../arcade/club/', import.meta.url));
const source = (name) => readFileSync(CLUB + name, 'utf8');
const { AVATARS, FIRST_AVATAR, GUEST_EXAMPLE, HANDLES, RIVALS, RUN, parse, reduce } = await import('../arcade/club/demo.js');
const { COPY } = await import('../arcade/club/copy.js');
const { avatar } = await import('../arcade/club/art.js');

class Part {
  innerHTML = '';
  textContent = '';
  children = [];
  get firstElementChild() { return this.children[0]; }
  append(...next) { this.children.push(...next); }
  replaceChildren(...next) { this.children = next; }
  focus() {}
}

class Box extends Part {
  listeners = {};
  parts = {};
  asked = [];
  addEventListener(type, listener) { this.listeners[type] = listener; }
  querySelector(selector) {
    const name = /^\[data-part="(\w+)"\]$/.exec(selector)?.[1];
    if (name) return (this.parts[name] ??= new Part());
    this.asked.push(selector);
    return null;
  }
  // Stands in for the marked spots, each holding its drawn avatar.
  querySelectorAll(selector) {
    assert.equal(selector, '[data-pip]');
    return (this.spots = Array.from({ length: count(this.html, /data-pip/g) }, () => Object.assign(new Part(), { children: ['drawing'] })));
  }
  get html() { return this.innerHTML + ['top', 'hero', 'page'].map((name) => this.parts[name]?.innerHTML ?? '').join(''); }
  click(act, value) { this.listeners.click({ target: { closest: () => ({ dataset: { act, value } }) } }); }
  pick(name, value, checked = true) { this.listeners.change({ target: { name, value, checked } }); }
  submit() { this.listeners.submit({ preventDefault() {} }); }
}

let saved;
let events;
let root;
let copyOfView = 0;
let mount;
let activeName;
let paintActiveAvatar;

beforeEach(async () => {
  saved = new Map();
  events = [];
  globalThis.document = { createElement: () => new Box() };
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value), removeItem: (key) => saved.delete(key),
  } });
  root = {
    children: ['old'],
    replaceChildren(...next) { this.children = next; },
    dispatchEvent(event) { events.push(event.detail.section); },
  };
  // A query string gives each test its own module, as a fresh tab would.
  ({ mount, activeName, paintActiveAvatar } = await import(`../arcade/club/view.js?tab=${copyOfView += 1}`));
});

const open = (options = {}) => {
  mount(root, { lang: 'en', large: false, reduced: false, particles: true, section: 'standings', ...options });
  assert.equal(root.children.length, 1);
  return root.children[0];
};
const text = (html) => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/ +|\n/g, ' ').replace(/ {2,}/g, ' ');
const count = (html, pattern) => (html.match(pattern) ?? []).length;

function assertSound(box, label) {
  const { html } = box;
  assert.equal(count(html, /<h1[\s>]/g), 1, `${label}: one h1`);
  assert.equal(/\b(undefined|NaN|null)\b|\[object/.exec(html)?.[0], undefined, label);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, `${label}: unique ids`);
  assert.ok(ids.every((id) => id.startsWith('pgc-')), `${label}: prefixed ids`);
  for (const [, id] of html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)) assert.ok(ids.includes(id), `${label}: ${id} exists`);
  const stack = [];
  for (const [tag, close, name, self] of html.matchAll(/<(\/?)([a-z][\w-]*)[^>]*?(\/?)>/gi)) {
    if (self || ['input', 'br'].includes(name)) continue;
    if (close) assert.equal(stack.pop(), name, `${label}: ${tag} closes its own element`); else stack.push(name);
  }
  assert.deepEqual(stack, [], `${label}: every element closed`);
}

test('standings show the prewritten demo result in both languages', () => {
  const english = text(open().html);
  for (const part of ['Prism Grotto', 'Pip', '01:08.420', '01:09.670', '1.250 s faster', '90 HP', 'Demo only.', 'Demo player']) assert.ok(english.includes(part), part);
  const french = text(open({ lang: 'fr' }).html);
  for (const part of ['Grotte des prismes', 'Pip', '01:08,420', '01:09,670', '1,250\u00a0s de mieux que l’ancien record', 'Ancien record', '90\u00a0PV', 'Démo uniquement.']) assert.ok(french.includes(part), part);
  assert.doesNotMatch(french, /\d\.\d/, 'French never shows a decimal point');
  assert.match(open().html, /<tr role="row" class="is-mine">\s*<td[^>]*><span[^>]*>4<\/span>/);
});

test('every state is well formed in both languages', () => {
  for (const lang of ['en', 'fr']) {
    saved.clear();
    for (const section of ['standings', 'profile']) assertSound(open({ lang, section }), `${lang} guest ${section}`);
    const box = open({ lang, section: 'profile' });
    box.submit();
    assertSound(box, `${lang} profile`);
    for (const act of ['ask', 'keep', 'add', 'cancel', 'guest']) { box.click(act); assertSound(box, `${lang} ${act}`); }
    box.click('switch', 'juno');
    box.click('go', 'standings');
    assertSound(box, `${lang} standings with a profile`);
    box.click('go', 'profile');
    box.click('delete');
    assertSound(box, `${lang} deleted`);
  }
});

test('creating a profile explains the tab limit and the unchanged demo before submission', () => {
  const english = open({ section: 'profile' });
  assert.match(text(english.html), /Nothing is sent or published\./);
  assert.match(text(english.parts.page.innerHTML), /private and stays in this tab only\. Same demo, different name\. Create profile/);
  const french = open({ section: 'profile', lang: 'fr' });
  assert.match(text(french.html), /Rien n’est envoyé ni publié\./);
  assert.match(text(french.parts.page.innerHTML), /privé par défaut et limité à cet onglet\. Même démo, autre nom\. Créer le profil/);
});

test('a guest creates a private profile, edits it, resets it and deletes it', () => {
  const box = open({ section: 'profile' });
  assert.equal(saved.size, 0, 'a guest stores nothing');
  assert.doesNotMatch(box.html, /<(input type="(?!radio|checkbox)|textarea|select)/, 'nothing to type');
  box.pick('pgc-handle', 'luma');
  box.pick('pgc-face', 'moth');
  assert.match(box.parts.badge.innerHTML, /Luma/);
  box.submit();
  const stored = () => JSON.parse([...saved.values()][0]);
  assert.deepEqual(stored(), { active: 'luma', profiles: [{ handle: 'luma', avatar: 'moth', shown: false }] });
  assert.match(box.parts.toast.textContent, /Luma is ready. The profile is private./);
  assert.match(box.parts.page.innerHTML, /Private player/);

  box.pick('pgc-shown', 'on', true);
  assert.equal(stored().profiles[0].shown, true);
  assert.match(box.parts.seen.innerHTML, /Luma/);
  box.pick('pgc-wear', 'gecko');
  assert.equal(stored().profiles[0].avatar, 'gecko');
  box.click('reset');
  assert.deepEqual(stored().profiles, [{ handle: 'luma', avatar: FIRST_AVATAR, shown: false }]);

  box.click('ask');
  assert.equal(box.asked.at(-1), '[data-act="keep"]', 'focus lands on the safe choice');
  assert.equal(stored().profiles.length, 1, 'asking deletes nothing');
  box.click('delete');
  assert.equal(saved.size, 0, 'the last delete leaves nothing behind');
});

test('profiles switch, and the board follows the one in use', () => {
  const box = open({ section: 'profile' });
  box.submit();
  box.click('add');
  assert.match(box.parts.page.innerHTML, /value="juno" disabled/);
  box.pick('pgc-handle', 'tock');
  box.submit();
  box.click('go', 'standings');
  assert.match(text(box.parts.page.innerHTML), /Tock’s demo run/);
  box.click('go', 'profile');
  box.click('switch', 'juno');
  box.click('go', 'standings');
  assert.match(text(box.parts.page.innerHTML), /Juno’s demo run.*Juno You/);
  assert.deepEqual(events, ['standings', 'profile', 'standings'], 'the parent hears each section change');
  // A language change is a new mount: the profile stays, and focus is left alone.
  const french = open({ lang: 'fr' });
  assert.match(text(french.parts.page.innerHTML), /Course de démo de Juno.*Juno Vous/);
  assert.deepEqual(french.asked, []);
});

test('a guest with every name saved still gets a usable page', () => {
  const box = open({ section: 'profile' });
  box.submit();
  for (let i = 1; i < Object.keys(HANDLES).length; i += 1) { box.click('add'); box.submit(); }
  assertSound(box, 'full');
  assert.doesNotMatch(box.parts.page.innerHTML, /data-act="add"/);
  box.click('guest');
  assertSound(box, 'full guest');
  assert.doesNotMatch(box.parts.page.innerHTML, /type="submit"/);
  const english = text(box.html);
  assert.match(english, /Choose one of your profiles below.*Guest.*No profile in use.*Choose a saved profile/);
  assert.doesNotMatch(english, /Private|Preview|It is kept|01:08/, 'nothing describes a profile that is not in use');
  assert.match(text(open({ lang: 'fr', section: 'profile' }).html), /Choisissez l’un de vos profils.*Aucun profil actif.*Choisir un profil enregistré/);
  box.click('switch', 'tock');
  assert.equal(activeName(), 'Tock');
});

test('activeName follows the tab store, and Pip is only ever the guest example', () => {
  assert.equal(activeName(), 'Pip', 'works before the first mount');
  assert.ok(!Object.values(HANDLES).includes(GUEST_EXAMPLE.name));
  const box = open({ section: 'profile' });
  assert.doesNotMatch(box.parts.page.innerHTML, /Pip/);
  box.pick('pgc-handle', 'fern');
  assert.equal(activeName(), 'Pip', 'a draft is not a profile');
  box.submit();
  assert.equal(activeName(), 'Fern');
  box.click('guest');
  assert.equal(activeName(), 'Pip');
  box.click('switch', 'fern');
  assert.equal(activeName(), 'Fern');
  box.click('delete');
  assert.equal(activeName(), 'Pip');
  assert.match(text(open().html), /Pip Demo player/);
});

test('table roles are spelled out, so the phone layout keeps its associations', () => {
  const table = /<table[\s\S]*<\/table>/.exec(open().html)[0];
  const tally = (role) => count(table, new RegExp(` role="${role}"`, 'g'));
  assert.deepEqual(['table', 'rowgroup', 'row', 'columnheader', 'rowheader', 'cell'].map(tally), [1, 2, 9, 4, 8, 24]);
  assert.equal(count(table, /<(table|thead|tbody|tr|th|td)[\s>]/g), 1 + 2 + 9 + 12 + 24, 'no table element is without one');
  assert.equal(count(table, /<th [^>]*scope="col"/g), 4);
  assert.equal(count(table, /<th [^>]*scope="row"/g), 8);
});

test('the parent can lend a picture of Pip, for the guest example only', () => {
  const pipPortrait = './art/pip.webp';
  let box = open({ pipPortrait });
  assert.equal(box.spots.length, 2, 'the run card and the table row');
  for (const spot of box.spots) {
    const [frame] = spot.children;
    const [picture] = frame.children;
    assert.deepEqual([frame.className, picture.src, picture.alt], ['c-ava c-frame', pipPortrait, '']);
    picture.listeners.error();
    assert.deepEqual(spot.children, ['drawing'], 'a missing file brings the drawing back');
  }
  assert.doesNotMatch(box.html, /pip\.webp/, 'the path never goes through HTML');

  assert.equal(open().spots, undefined, 'without the option the drawing stays');
  for (const bad of ['https://example.org/pip.webp', '//example.org/pip.webp', 'javascript:x.png', 'data:image/png', './pip.webp" onload="x', './pip.svg', {}, null]) {
    assert.equal(open({ pipPortrait: bad }).spots, undefined, String(bad));
  }

  box = open({ section: 'profile', pipPortrait });
  assert.equal(box.spots.length, 0, 'the profile page never shows Pip');
  box.submit();
  box.click('go', 'standings');
  assert.equal(box.spots.length, 0, 'a real profile keeps its own avatar');
});

const checked = (box, name) => new RegExp(`name="${name}" value="(\\w+)" checked`).exec(box.parts.page.innerHTML)?.[1];

test('an unfinished form survives a remount of the same section on the same root', () => {
  // Reported: Tab to the names, ArrowRight from Juno to Luma, then the reduced-motion setting changes.
  let box = open({ section: 'profile' });
  assert.equal(checked(box, 'pgc-handle'), 'juno');
  box.pick('pgc-handle', 'luma');
  box.pick('pgc-face', 'moth');
  box = open({ section: 'profile', reduced: true });
  assert.deepEqual([checked(box, 'pgc-handle'), checked(box, 'pgc-face')], ['luma', 'moth']);
  assert.match(box.parts.badge?.innerHTML ?? box.parts.page.innerHTML, /c-badge-name">Luma/);
  assert.equal(saved.size, 0, 'a draft is never stored');
  box.submit();
  assert.equal(activeName(), 'Luma', 'the kept draft is the one that gets created');

  // The same while adding a second profile, and through several changes in a row.
  box.click('add');
  box.pick('pgc-handle', 'fern');
  box.pick('pgc-face', 'gecko');
  for (const options of [{ lang: 'fr' }, { large: true }, { particles: false }]) box = open({ section: 'profile', ...options });
  assert.match(box.parts.page.innerHTML, /data-act="cancel"/, 'still adding');
  assert.deepEqual([checked(box, 'pgc-handle'), checked(box, 'pgc-face')], ['fern', 'gecko']);
  assert.doesNotMatch([...saved.values()].join(), /fern/);
  box.click('cancel');
  box.click('add');
  assert.equal(checked(box, 'pgc-face'), FIRST_AVATAR, 'cancel drops the draft');
});

test('a draft stays with its root and section, and a delete confirmation never carries over', () => {
  const start = () => { const box = open({ section: 'profile' }); box.pick('pgc-handle', 'tock'); return box; };
  start();
  open({ section: 'standings' });
  assert.equal(checked(open({ section: 'profile' }), 'pgc-handle'), 'juno', 'the parent moved to another section');
  const box = start();
  box.click('go', 'standings');
  box.click('go', 'profile');
  assert.equal(checked(box, 'pgc-handle'), 'juno', 'the player moved to another section');
  start();
  const first = root;
  root = { ...first, children: [] };
  assert.equal(checked(open({ section: 'profile' }), 'pgc-handle'), 'juno', 'another root');

  root = first;
  const mine = open({ section: 'profile' });
  mine.submit();
  mine.click('ask');
  assert.match(mine.parts.page.innerHTML, /data-act="delete"/);
  assert.doesNotMatch(open({ section: 'profile' }).parts.page.innerHTML, /data-act="delete"/);
  assert.equal(activeName(), 'Tock');
});

test('after a remount closes the confirmation, focus goes back to the button that only asks', () => {
  // The parent's rule: the control with the same id, or else the one at the same position.
  const controls = (box) => [...box.html.matchAll(/<(?:button|input)\b[^>]*>/g)].map(([tag]) => ({
    id: / id="([^"]+)"/.exec(tag)?.[1], act: / data-act="([^"]+)"/.exec(tag)?.[1],
  }));
  for (const embedded of [false, true]) {
    for (const focused of ['keep', 'delete']) {
      const box = open({ section: 'profile', embedded });
      if (activeName() === GUEST_EXAMPLE.name) box.submit();
      box.click('ask');
      assertSound(box, `confirming, focus on ${focused}`);
      const before = controls(box);
      const index = before.findIndex(({ act }) => act === focused);
      const after = controls(open({ section: 'profile', embedded, reduced: true }));
      const restored = after.find(({ id }) => id && id === before[index].id) ?? after[index];
      assert.equal(restored.act, 'ask', `${focused}, embedded ${embedded}`);
    }
  }
});

test('embedded leaves out the section tabs and nothing else', () => {
  for (const lang of ['en', 'fr']) {
    const t = COPY[lang];
    const box = open({ lang, embedded: true });
    assert.doesNotMatch(box.html, /<nav|aria-current="page"/);
    for (const kept of [t.guest, t.noProfile, t.notice, t.choose]) assert.ok(text(box.html).includes(kept), kept);
    box.click('go', 'profile');
    assert.equal(events.at(-1), 'profile', 'the parent still hears the change');
    assertSound(box, `${lang} embedded profile`);
    assert.doesNotMatch(box.html, /<nav/, 'and it stays out after a repaint');
    box.submit();
    assert.ok(text(open({ lang, embedded: true }).html).includes(t.manage));
    open({ lang, section: 'profile', embedded: true }).click('delete');
  }
  assert.equal(count(open().html, /<nav/g), 1, 'the tabs stay by default');
});

test('feedback goes away as soon as an edit or another action makes it stale', () => {
  const box = open({ section: 'profile' });
  const toast = () => box.parts.toast.textContent;
  box.submit();
  for (const edit of [
    () => box.pick('pgc-shown', 'on', true), () => box.pick('pgc-wear', 'bat'),
    () => box.click('ask'), () => box.click('keep'), () => box.click('add'), () => box.pick('pgc-handle', 'fern'), () => box.click('cancel'),
  ]) {
    box.click('reset');
    assert.equal(toast(), 'Juno was reset. The profile is private.');
    edit();
    assert.equal(toast(), '');
  }
  // It sits in the page, ahead of the controls. Pinned to the screen, it would cover them.
  assert.ok(box.innerHTML.indexOf('data-part="hero"') < box.innerHTML.indexOf('role="status"'));
  assert.ok(box.innerHTML.indexOf('role="status"') < box.innerHTML.indexOf('data-part="page"'));
  assert.doesNotMatch(source('style.css'), /position:\s*(fixed|sticky)/);
});

test('paintActiveAvatar shows the profile in use, and leaves a guest portrait alone', () => {
  const pip = '<img src="./art/pip.webp" alt="">';
  const painted = () => { const host = { innerHTML: pip }; paintActiveAvatar(host); return host.innerHTML; };
  assert.equal(painted(), pip, 'a guest, before the first mount');
  paintActiveAvatar(null); // A page without the portrait is fine.

  const box = open({ section: 'profile' });
  box.pick('pgc-handle', 'fern');
  box.pick('pgc-face', 'gecko');
  assert.equal(painted(), pip, 'a draft is not a profile');
  box.submit();
  assert.equal(painted(), avatar('gecko'));
  assert.ok(box.parts.top.innerHTML.includes(painted()), 'the same drawing as in the club');
  box.pick('pgc-wear', 'bat');
  assert.equal(painted(), avatar('bat'), 'follows an avatar change');
  box.click('guest');
  assert.equal(painted(), pip);
  box.click('switch', 'fern');
  box.click('delete');
  assert.equal(painted(), pip);
});

test('a saved profile is active again after a reload', async () => {
  open({ section: 'profile' }).submit();
  const reloaded = await import('../arcade/club/view.js?tab=reload');
  assert.equal(reloaded.activeName(), 'Juno');
});

test('the standalone page speaks both languages', async () => {
  const names = ['language', 'large', 'reduced', 'particles'];
  const html = source('index.html');
  const labels = [...html.matchAll(/data-text="(\w+)">([^<]+)</g)].map(([, key, words]) => ({ dataset: { text: key }, textContent: words }));
  assert.deepEqual(labels.map((label) => label.dataset.text), names);
  const elements = { lang: { value: 'en' }, large: {}, reduced: {}, particles: {} };
  const attributes = {};
  let change;
  const options = { elements, querySelectorAll: () => labels, setAttribute: (key, value) => { attributes[key] = value; }, addEventListener: (type, listener) => { change = listener; } };
  let follow;
  root.addEventListener = (type, listener) => { follow = listener; };
  Object.assign(globalThis.document, { documentElement: {}, querySelector: (selector) => (selector === '#club' ? root : options) });
  const before = [html.match(/<title>(.*)<\/title>/)[1], html.match(/aria-label="([^"]+)"/)[1], ...labels.map((label) => label.textContent)];
  const shown = () => [document.title, attributes['aria-label'], ...labels.map((label) => label.textContent)];
  await import('../arcade/club/standalone.js');
  assert.deepEqual(shown(), before, 'the English in the HTML matches the script');
  elements.lang.value = 'fr';
  change();
  assert.equal(document.documentElement.lang, 'fr');
  assert.deepEqual(shown(), ['Démo du club', 'Options d’aperçu', 'Langue', 'Grand texte', 'Animations réduites', 'Particules']);

  root.children[0].click('go', 'profile');
  follow({ detail: { section: 'profile' } });
  root.children[0].pick('pgc-handle', 'luma');
  elements.reduced.checked = true;
  change();
  assert.match(root.children[0].className, /is-still/);
  assert.equal(checked(root.children[0], 'pgc-handle'), 'luma', 'its options keep the draft too');
});

test('options reach the wrapper, and blocked storage falls back to memory', () => {
  const box = open({ large: true, reduced: true, particles: false });
  assert.equal(box.className, 'pg-club is-large is-still');
  assert.doesNotMatch(box.html, /c-mote/);
  assert.match(open().html, /c-mote/);
  const full = () => { throw new Error('blocked'); };
  Object.assign(globalThis.sessionStorage, { setItem: full, removeItem: full });
  const blocked = open({ section: 'profile' });
  blocked.submit();
  assert.match(blocked.parts.toast.textContent, /Juno is ready/);
});

test('stored text can only produce listed names and avatars', () => {
  const guest = { active: null, profiles: [] };
  for (const bad of [null, '', '{', '[]', '{"profiles":1}', '{"profiles":[null,{"handle":"<img>","avatar":"bat"},{"handle":"toString","avatar":"bat"},{"handle":"pip","avatar":"bat"},{"handle":"juno","avatar":"x"}],"active":"pip"}']) assert.deepEqual(parse(bad), guest);
  assert.deepEqual(parse('{"active":"juno","profiles":[{"handle":"juno","avatar":"bat","shown":"yes","email":"x"},{"handle":"juno","avatar":"mole"}]}'),
    { active: 'juno', profiles: [{ handle: 'juno', avatar: 'bat', shown: false }] });
  assert.deepEqual(reduce(guest, { type: 'create', handle: '<b>', avatar: 'bat' }), guest);
  assert.deepEqual(reduce(guest, { type: 'delete' }), guest);
});

test('fixtures and translations are complete', () => {
  assert.deepEqual([...RIVALS.map((row) => row.rank), RUN.rank].sort(), [1, 2, 3, 4, 5, 6, 7, 8]);
  const byRank = [...RIVALS, RUN].sort((a, b) => a.rank - b.rank).map((row) => row.time);
  assert.deepEqual(byRank, [...byRank].sort());
  assert.ok(RIVALS.every((row) => ![...Object.values(HANDLES), GUEST_EXAMPLE.name].includes(row.name)));
  assert.deepEqual(Object.keys(COPY.fr), Object.keys(COPY.en));
  for (const key of Object.keys(COPY.en)) assert.equal(typeof COPY.fr[key], typeof COPY.en[key], key);
  for (const { avatars } of Object.values(COPY)) assert.deepEqual(Object.keys(avatars), AVATARS);
  const french = Object.values(COPY.fr).flatMap((entry) => (typeof entry === 'function' ? entry('1') : typeof entry === 'string' ? entry : Object.values(entry)));
  for (const line of french) assert.doesNotMatch(line, /(^|[^\u00a0\u202f])[:;?!»]|«[^\u00a0]|'/, line);
});

test('banner text keeps its contrast even over pure white artwork', () => {
  const css = source('style.css');
  const token = (name) => new RegExp(`--c-${name}: ([^;]+);`).exec(css)[1];
  const [r, g, b, alpha] = token('veil').match(/[\d.]+/g).map(Number);
  const light = (rgb) => rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const behind = light([r, g, b].map((v) => v * alpha + 255 * (1 - alpha)));
  const amber = token('amber').match(/\w\w/g).map((pair) => parseInt(pair, 16));
  for (const [name, colour] of [['white', [255, 255, 255]], ['amber', amber]]) {
    const ratio = (light(colour) + 0.05) / (behind + 0.05);
    assert.ok(ratio >= 4.5, `${name} ${ratio.toFixed(2)}`);
  }
  // Tied to the text box: a veil sized from the banner lets long headings run past it.
  assert.doesNotMatch(css, /\.c-hero(-slim)?::before/);
  assert.equal(count(css, /var\(--c-veil\) calc\(100% - var\(--fade\)\), transparent/g), 2);
});

test('styles stay inside the wrapper and the module stays offline', () => {
  const css = source('style.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const top = [];
  let depth = 0;
  let head = '';
  for (const char of css) {
    if (char === '{') { if (!depth) top.push(head.trim()); depth += 1; head = ''; }
    else if (char === '}') { depth -= 1; head = ''; }
    else head += char;
  }
  assert.equal(depth, 0);
  assert.deepEqual(top, ['.pg-club', '@keyframes pg-club-glow', '@keyframes pg-club-mote']);
  assert.doesNotMatch(css, /@import|url\(|:root/);

  const modules = ['view.js', 'demo.js', 'copy.js', 'art.js'].map(source).join('\n');
  const classes = new Set([...modules.matchAll(/[" ](c-[\w-]+)/g)].map((match) => match[1]).filter((name) => !name.endsWith('-')));
  const unstyled = [...classes].filter((name) => !css.includes(`.${name}`));
  assert.deepEqual(unstyled, [], 'every class has a rule');

  for (const name of readdirSync(CLUB)) {
    const file = source(name);
    assert.doesNotMatch(file, /https?:|\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|document\.cookie|\bimport\(/, name);
    for (const [, path] of file.matchAll(/from '([^']+)'/g)) assert.ok(readdirSync(CLUB).includes(path.replace('./', '')), path);
  }
  assert.doesNotMatch(modules, /(window|document)\.addEventListener| style="/);
});
