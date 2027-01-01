import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [mode, file, out, ...extra] = process.argv.slice(2);
const { PLAYWRIGHT_ROOT, CHROME_BIN } = process.env;
const composed = mode === 'composed';
const modules = ['workshop', 'profile', 'replay'];

// Compare visible cells with the original arcade fixtures, independently of the preview.
const standings = [
  ['Brio', '01:05.310', '96'], ['Quill', '01:06.180', '88'], ['Saffron', '01:07.940', '100'],
  ['Pip', '01:08.420', '90'], ['Marble', '01:09.050', '72'], ['Ziggy', '01:10.760', '84'],
  ['Onyx', '01:12.230', '61'], ['Wick', '01:14.900', '78'],
];
const splits = [
  ['00:17.840', '00:17.600', '+0.240'],
  ['00:34.620', '00:34.770', '-0.150'],
  ['00:50.950', '00:51.830', '-0.880'],
  ['01:08.420', '01:09.670', '-1.250'],
];
const localized = (value, lang) => lang === 'fr' ? value.replace('.', ',') : value;
const clean = value => value.replaceAll('−', '-').replace(/\s+/g, ' ').trim();

function checkTables(times, places, lang) {
  const fr = lang === 'fr';
  assert.deepEqual(places, standings.map(([name, time, hp], i) =>
    [String(i + 1), name, localized(time, lang), hp]));
  assert.equal(times.length, 4, 'Expected exactly four visible split rows');
  for (const [i, values] of splits.entries()) {
    const [time, previous, gap] = values.map(value => localized(value, lang));
    const direction = fr ? (i ? 'En avance' : 'En retard') : (i ? 'Ahead' : 'Behind');
    const title = i === 3 ? (fr ? 'Arrivée' : 'Finish') : `${fr ? 'Passage' : 'Split'} ${i + 1}`;
    const [label, ...cells] = times[i];
    assert(label.startsWith(title), `Expected ${title}, saw ${label}`);
    // Only the finish has recorded HP. Earlier cells must show an em dash (U+2014).
    assert.deepEqual(cells, [time, previous, i === 3 ? '90' : '—', `${gap} s ${direction}`]);
  }
}

// Exercise the same cell comparisons offline, before loading Playwright.
if (mode === '--check-replay' && file === undefined) {
  for (const lang of ['en', 'fr']) {
    const fr = lang === 'fr';
    const places = standings.map(([name, time, hp], i) => [String(i + 1), name, localized(time, lang), hp]);
    const labels = fr ? ['Passage 1', 'Passage 2', 'Passage 3', 'Arrivée'] : ['Split 1', 'Split 2', 'Split 3', 'Finish'];
    const health = ['\u2014', '\u2014', '\u2014', '90'];
    const times = splits.map(([time, previous, gap], i) => {
      const direction = i ? (fr ? 'En avance' : 'Ahead') : (fr ? 'En retard' : 'Behind');
      return [labels[i], localized(time, lang), localized(previous, lang),
        health[i], `${localized(gap, lang)} s ${direction}`];
    });
    checkTables(times, places, lang);
    for (const [i, row] of times.entries()) {
      const badValues = i === 3 ? ['—', '91', '90.0'] : ['90', '100', '0', '-', '–', '−', ''];
      for (const value of badValues) {
        const altered = times.with(i, row.with(3, value));
        assert.throws(() => checkTables(altered, places, lang), assert.AssertionError,
          `${lang} ${labels[i]} accepted HP ${JSON.stringify(value)}`);
      }
    }
    console.log(`${lang}: accepted reference table and rejected invalid HP in all four rows`);
  }
  process.exit(0);
}

assert((composed || modules.includes(mode)) && !extra.length && isAbsolute(file ?? '') &&
  isAbsolute(out ?? '') && /\.html?$/i.test(file),
  'Usage: node preview-checks/smoke.mjs workshop|profile|replay|composed /absolute/file.html /absolute/new-directory');
assert((await stat(file)).isFile(), 'Expected a local HTML file');
assert(isAbsolute(PLAYWRIGHT_ROOT ?? ''), 'Set PLAYWRIGHT_ROOT to the absolute directory containing node_modules');
const require = createRequire(import.meta.url);
const pkg = join(PLAYWRIGHT_ROOT, 'node_modules/playwright');
const { version } = require(join(pkg, 'package.json'));
assert.equal(version, '1.61.1');
const { chromium } = require(pkg);
const url = pathToFileURL(file).href;
const digest = async path => createHash('sha256').update(await readFile(path)).digest('hex');
const report = { mode, file, sha256: await digest(file), script: await digest(new URL(import.meta.url)),
  node: process.version, playwright: version, runs: [], errors: [] };
if (!composed) {
  report.assets = {};
  const assets = [`${mode}.js`, `${mode}.css`];
  if (mode === 'workshop') assets.push('portrait.js');
  for (const asset of assets) report.assets[asset] = await digest(join(dirname(file), asset));
}
await mkdir(out); // Exclusive. Never reuse, empty or overwrite an evidence directory.

// Preview contract. Settings are shared in composed mode and local on source pages.
const view = (page, name) => page.locator(`.dd-${name}:visible`);
const action = (root, key) => root.locator(`[data-action="${key}"]:visible`);
const groups = ['palette', 'accessory', 'scarf', 'badge', 'expression'];

// Compare glyph interiors to the same pixels with transparent text. This samples
// gradients and backdrop illustrations without treating them as flat CSS colours.
async function inspectLayout(shots) {
  const issues = [];
  const contrast = [];
  const pixels = [];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  for (const png of shots) {
    const img = new Image();
    img.src = 'data:image/png;base64,' + png;
    await img.decode();
    canvas.width = img.width;
    canvas.height = img.height;
    ctx.drawImage(img, 0, 0);
    pixels.push(ctx.getImageData(0, 0, img.width, img.height).data);
  }
  const light = color => color.map(v => v / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0.05);
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth) issues.push(`Viewport ${innerWidth}, content ${root.scrollWidth}`);
  const [ink, paper] = pixels;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const el = node.parentElement;
    const text = node.data.trim().slice(0, 90);
    if (!text || !el.checkVisibility({ opacityProperty: true }) || el.closest('svg,select,script,style,.dw-sr')) continue;
    if (el.closest('thead')?.offsetWidth === 1) continue; // Repeated mobile column labels
    const style = getComputedStyle(el);
    if (el.clientWidth && /hidden|clip/.test(style.overflow) &&
      (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1))
      issues.push(`Check clipped text: ${text}`);
    const fg = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(style.webkitTextFillColor)?.slice(1).map(Number);
    const size = parseFloat(style.fontSize);
    const needed = size >= 24 || (size >= 56 / 3 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
    const range = document.createRange();
    range.selectNodeContents(node);
    let count = 0;
    let lowest = Infinity;
    for (const box of range.getClientRects()) {
      if (box.bottom < 0 || !box.width) continue;
      if (box.left < -1 || box.right > innerWidth + 1) issues.push(`Text outside viewport: ${text}`);
      if (!fg) continue;
      for (let y = Math.max(0, Math.floor(box.top)); y < Math.min(canvas.height, box.bottom); y++) {
        for (let x = Math.max(0, Math.floor(box.left)); x < Math.min(canvas.width, box.right); x++) {
          const at = (y * canvas.width + x) * 4;
          if (fg.some((v, j) => Math.abs(ink[at + j] - v) > 18)) continue;
          if (fg.every((_, j) => Math.abs(ink[at + j] - paper[at + j]) < 8)) continue;
          const ratio = light(fg) / light([...paper.subarray(at, at + 3)]);
          lowest = Math.min(lowest, Math.max(ratio, 1 / ratio));
          count++;
        }
      }
    }
    const ratio = count < 10 ? 'REVIEW' : lowest.toFixed(2);
    if (count >= 10 && lowest < needed) issues.push(`Contrast ${ratio} < ${needed}: ${text}`);
    contrast.push({ text, size, count, needed, ratio });
  }
  return { issues, contrast };
}

// Keep references in the page handle so the probe never changes the tab order or app state.
function inspectControls() {
  const items = [...document.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]')]
    .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') && el.checkVisibility());
  const host = el => el.matches('input[type=radio],input[type=checkbox]') ? el.labels?.[0] ?? el : el;
  const name = el => (el.ariaLabel || el.labels?.[0]?.innerText || el.innerText || el.name || el.outerHTML.slice(0, 70)).trim();
  const outline = el => [...new Set([el, host(el), el.parentElement])].flatMap(node => [null, '::before', '::after'].map(p => {
    const s = getComputedStyle(node, p);
    if ((p && s.content === 'none') || s.outlineStyle === 'none' || !parseFloat(s.outlineWidth) ||
        s.outlineColor === 'rgba(0, 0, 0, 0)') return '';
    return s.outline;
  })).filter(Boolean).join(' ');
  const resting = new Map(items.map(el => [el, outline(el)]));
  const initial = document.activeElement;
  const seen = new Set();
  // Tab visits just one member of a radio group. Measure the others too.
  const small = items.filter(el => {
    if (el.type !== 'radio') return false;
    const box = host(el).getBoundingClientRect();
    return Math.min(box.width, box.height) < 24;
  }).map(name);
  return {
    count: items.length,
    small,
    stop() {
      const el = document.activeElement;
      if (initial !== el && resting.has(initial)) resting.set(initial, outline(initial));
      if (el === document.body) return null;
      if (seen.has(el)) return { repeat: true };
      seen.add(el);
      const box = host(el).getBoundingClientRect();
      const { x, y, width, height } = box;
      const hit = document.elementFromPoint(x + width / 2, y + height / 2);
      const ring = outline(el);
      return { name: name(el), x, y, width, height, ring, changed: ring !== resting.get(el),
        visible: x >= -1 && y >= -1 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1 &&
          (host(el).contains(hit) || el.contains(hit)) };
    },
    missed: () => items.filter(el => !seen.has(el) && !(el.type === 'radio' && el.name &&
      [...seen].some(other => other.type === 'radio' && other.name === el.name && other.form === el.form))).map(name),
  };
}

async function audit(page, run, label) {
  const shots = [];
  for (const fill of ['', '-webkit-text-fill-color: transparent !important;']) {
    const style = `body * { text-shadow: none !important; ${fill} }`;
    const image = await page.screenshot({ scale: 'css', fullPage: true, style });
    shots.push(image.toString('base64'));
  }
  const layout = await page.evaluate(inspectLayout, shots);
  const { issues } = layout;
  run.audits[label] = { ...layout, tabs: [] };
  for (const role of ['button', 'link', 'checkbox', 'switch', 'textbox', 'radio', 'combobox', 'slider', 'tab']) {
    if (await page.getByRole(role, { name: '', exact: true }).count()) issues.push(`Unnamed ${role}`);
  }
  const controls = await page.evaluateHandle(inspectControls);
  try {
    const count = await controls.evaluate(probe => probe.count);
    for (const name of await controls.evaluate(probe => probe.small)) issues.push(`Small radio target: ${name}`);
    for (let i = 0; i < count + 3; i++) {
      await page.keyboard.press('Tab');
      const stop = await controls.evaluate(probe => probe.stop());
      if (!stop) continue;
      if (stop.repeat) break;
      run.audits[label].tabs.push(stop);
      if (!stop.visible || !stop.ring || !stop.changed)
        await page.screenshot({ path: join(out, `${run.id}-${label}-focus-${i}.png`) });
      if (!stop.ring || !stop.changed) issues.push(`No new focus outline: ${stop.name}`);
      if (!stop.visible) issues.push(`Focus offscreen or covered: ${stop.name} at ${stop.x}, ${stop.y}`);
      if (Math.min(stop.width, stop.height) < 24)
        issues.push(`Small target: ${stop.name} (${stop.width} × ${stop.height})`);
    }
    for (const item of await controls.evaluate(probe => probe.missed())) issues.push(`Tab missed ${item}`);
  } finally {
    await controls.dispose();
  }
  for (const issue of issues) report.errors.push(`${run.id} ${label}: ${issue}`);
}

// Chromium can reset forced colours while resizing for a full-page screenshot.
// Capture overlapping viewports instead, allowing for sticky labels at the top.
async function captureForced(page, path) {
  await page.emulateMedia({ forcedColors: 'active' });
  try {
    const { height, end, color } = await page.evaluate(() => ({
      height: innerHeight, end: Math.max(0, document.documentElement.scrollHeight - innerHeight),
      color: getComputedStyle(document.body).color,
    }));
    for (let i = 0; ; i++) {
      const top = Math.min(end, Math.floor(i * height * 0.7));
      await page.evaluate(y => scrollTo(0, y), top);
      await page.screenshot({ path: path + '-forced' + (i ? '-' + i : '') + '.png' });
      assert(await page.evaluate(before => matchMedia('(forced-colors: active)').matches &&
        getComputedStyle(document.body).color === before, color), 'Forced colours changed during capture');
      if (top === end) break;
    }
  } finally {
    await page.emulateMedia({ forcedColors: 'none' });
    await page.evaluate(() => scrollTo(0, 0));
  }
}

async function exercise(page, run) {
  const { id, width, lang, variant } = run;
  const touch = width < 400;
  const t = (en, fr) => lang === 'fr' ? fr : en;
  const body = page.locator('body');
  const current = page.locator(modules.map(m => `.dd-${m}:visible`).join(','));
  const workshop = view(page, 'workshop');
  const profile = view(page, 'profile');
  const replay = view(page, 'replay');
  const setting = key => page.locator(composed ? `header [data-setting="${key}"]` :
    mode === 'replay' ? `header #${key}` : `header [name="${key}"]`);
  const label = async locator => clean(await locator.innerText());
  const step = name => { run.steps.push(name); };
  const problem = message => report.errors.push(`${id} ${run.steps.at(-1)}: ${message}`);
  const expectText = async (control, expected) => {
    const actual = await label(control);
    if (actual !== expected) problem(`Expected “${expected}”, got “${actual}” on ${control}`);
  };
  const named = async (root, role, name) => {
    if (await root.getByRole(role, { name, exact: true }).count() !== 1)
      problem(`Expected one accessible ${role} named “${name}”`);
  };
  const status = async (root, expected, { prefix = false } = {}) => {
    const live = root.getByRole('status');
    await live.waitFor();
    const text = await label(live);
    run.announcements.push({ step: run.steps.at(-1), text });
    const matches = expected instanceof RegExp ? expected.test(text)
      : prefix ? text.startsWith(expected) : text.includes(expected);
    if (!matches) problem(`Expected announcement ${prefix ? 'starting with' : 'containing'} “${expected}”, got “${text}”`);
  };

  async function tabTo(control) {
    await control.waitFor();
    const limit = await page.locator('button,input,select,a[href],[tabindex]').count() + 3;
    for (let i = 0; i < limit; i++) {
      if (await control.evaluate(el => document.activeElement === el)) return;
      await page.keyboard.press('Tab');
    }
    throw Error(`Tab did not reach ${control}`);
  }
  async function activate(control) {
    if (touch) {
      if (await control.evaluate(el => el.matches('input[type=checkbox],input[type=radio]')))
        return control.locator('xpath=ancestor::label[1]').tap();
      return control.tap();
    }
    await tabTo(control);
    await page.keyboard.press(await control.evaluate(el => el.matches('input[type=checkbox]')) ? 'Space' : 'Enter');
  }
  async function edit(control, text) {
    if (touch) await control.tap();
    else await tabTo(control);
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText(text);
    assert.equal(await control.inputValue(), text);
  }
  async function language(value) {
    if (await page.locator('html').getAttribute('lang') === value) return;
    if (composed) await activate(setting('lang'));
    else if (touch) await setting('lang').selectOption(value);
    else {
      await tabTo(setting('lang'));
      await page.keyboard.press(value === 'fr' ? 'End' : 'Home');
    }
    await page.locator(`html[lang="${value}"]`).waitFor({ state: 'attached' });
  }
  const enabled = key => setting(key).evaluate(el => el.matches(':checked,[aria-pressed=true]'));
  async function checkDefaults() {
    await current.waitFor();
    run.initial = {
      document: await page.locator('html').getAttribute('lang'),
      module: await current.getAttribute('lang'),
      reduced: await enabled('reduced'),
    };
    assert.deepEqual(run.initial, { document: lang, module: lang, reduced: width === 320 },
      'Check browser preferences before changing any settings');
    if (mode === 'workshop' || composed) {
      assert.equal((await workshop.locator('h1').textContent()).trim(), t('Workshop', 'Atelier'));
      if (!composed) assert.equal(await setting('lang').inputValue(), lang);
      assert.equal(await workshop.evaluate(el => el.classList.contains('dw-reduced')), run.initial.reduced,
        'Workshop motion does not match the initial setting');
    }
  }
  async function configure() {
    await current.waitFor();
    await language(lang);
    if (!touch) return;
    const size = () => current.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    if (!await enabled('large')) {
      const before = await size();
      await activate(setting('large'));
      assert(await size() > before, 'Enlarged text did not increase module type size');
    }
    if (width === 360 && !await enabled('reduced')) await activate(setting('reduced'));
  }
  async function reload() {
    step('reload and reapply display preferences');
    await page.reload();
    await configure();
  }
  async function ready() {
    await current.waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].filter(el => el.checkVisibility()).map(el => el.decode()));
    });
    assert.equal(await current.count(), 1);
    assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1, 'Expected one main heading');
    assert.equal(await current.getByRole('heading', { level: 1, name: /\S/ }).count(), 1);
    assert.equal(await current.getAttribute('lang'), lang);
    assert.equal(await page.evaluate(() => innerWidth), width, 'Unexpected viewport width');
    if (touch) {
      assert(await enabled('large'), 'Lost enlarged text');
      assert(await enabled('reduced'), 'Lost reduced motion');
      const continuous = await page.evaluate(() => document.getAnimations().some(animation =>
        animation.playState === 'running' && animation.effect?.getTiming().iterations === Infinity));
      if (continuous) problem('Continuous animation with motion reduced');
    }
  }
  async function open(key) {
    const root = view(page, key);
    if (composed && !await root.isVisible()) {
      const link = page.locator(`header [data-view="${key}"]`);
      await activate(link);
      await root.waitFor();
      assert.equal(await link.getAttribute('aria-current'), 'page');
      if (!await root.locator('h1:focus').count()) problem(`Heading did not receive focus entering ${key}`);
    }
    await ready();
  }
  async function capture(name, inspect = false) {
    await ready();
    const path = join(out, `${id}-${name}`);
    await page.evaluate(() => scrollTo(0, 0));
    await writeFile(path + '.aria.txt', await body.ariaSnapshot());
    await page.screenshot({ path: path + '.png', fullPage: true });
    if (!inspect) return;
    await audit(page, run, name);
    await captureForced(page, path);
  }

  // Compare rendered artwork across mounts, ignoring per-instance SVG paint IDs.
  const portrait = async root => {
    const svg = root.locator('.dw-portrait svg, .dp-portrait svg');
    await svg.waitFor();
    const markup = await svg.evaluate(el => el.outerHTML.replace(/dd-pip-\d+-/g, 'dd-pip-'));
    return createHash('sha256').update(markup).digest('hex');
  };
  const name = workshop.locator('[name=name]');
  const description = workshop.getByTestId('description');
  const appearance = description.locator('[aria-live=polite]');
  const alias = profile.locator('[name=alias]');
  const remember = profile.locator('[name=remember]');
  const forget = action(profile, 'forget-profile');
  const profileKey = 'darwins-drones.profile.v1';
  // Inspect bytes independently of the getItem failure injected in the read test.
  const savedCopy = () => page.evaluate(key => localStorage[key], profileKey);
  const saveLook = action(workshop, 'save-look');
  const defaults = ['sunrise', 'none', 'raspberry', 'star', 'smile'];
  const selected = ['lagoon', 'beret', 'clover', 'heart', 'wink'];
  const labels = [t('Lagoon', 'Lagon'), t('Beret', 'Béret'), t('Clover', 'Trèfle'), t('Heart', 'Cœur'), t('Wink', 'Clin d’œil')];
  const choices = () => Promise.all(groups.map(group => workshop.locator(`[name=${group}]:checked`).inputValue()));
  const apply = t('Apply look', 'Appliquer');
  const save = t('Save look', 'Enregistrer');
  let originalArt, savedArt;
  async function checkLook(character, values, art) {
    assert.equal(await name.inputValue(), character);
    await expectText(workshop.getByTestId('preview-name'), character);
    assert.deepEqual(await choices(), values);
    assert.equal(await portrait(workshop), art, 'Unexpected workshop illustration');
  }
  async function typeCharacterName() {
    // The full description includes the name. Only cosmetics should be live.
    assert(await description.evaluate(el => !el.closest('[aria-live=polite],[aria-live=assertive]')),
      'The entire Workshop description is live');
    const initial = await appearance.textContent();
    assert(initial.trim(), 'Missing live appearance description');
    await edit(name, 'É');
    assert.equal(await appearance.textContent(), initial, 'Typing changed the live appearance');
    for (const letter of 'toile') {
      await page.keyboard.insertText(letter);
      assert.equal(await appearance.textContent(), initial, 'Typing changed the live appearance');
    }
    assert.equal(await name.inputValue(), 'Étoile');
  }
  async function customize(persist) {
    step(persist ? 'remembered workshop' : 'guest workshop');
    await open('workshop');
    await named(workshop, 'textbox', t('Name', 'Nom'));
    await named(workshop, 'button', t('Undo edits', 'Annuler les modifications'));
    originalArt = await portrait(workshop);
    await checkLook('Pip', defaults, originalArt);
    await expectText(saveLook, persist ? save : apply);
    const scope = persist ? t('Saves on this device only.', 'Enregistrement sur cet appareil uniquement.')
      : composed ? t('This session only.', 'Pour cette session uniquement.')
        : t('Reloading or closing this page clears the look.', 'Fermer ou recharger la page efface ce style.');
    await status(workshop, scope);
    if (!persist) await capture('workshop', true);
    await typeCharacterName();
    let art = originalArt;
    for (const [i, group] of groups.entries()) {
      if (touch) await activate(workshop.locator(`[name=${group}][value=${selected[i]}]`));
      else {
        await tabTo(workshop.locator(`[name=${group}]:checked`));
        await page.keyboard.press('ArrowRight');
      }
      const next = await portrait(workshop);
      assert.notEqual(next, art, `${group} did not change illustration`);
      art = next;
    }
    const pending = composed ? t('Unsaved changes', 'Modifications non enregistrées') :
      t('Changes to apply', 'Modifications à appliquer');
    await status(workshop, pending);
    assert((await description.textContent()).includes('Étoile'), 'Character name missing from description');
    const spoken = await appearance.textContent();
    run.announcements.push({ step: run.steps.at(-1), text: spoken });
    for (const part of labels)
      assert(spoken.includes(part), `Missing ${part} in live description ${spoken}`);
    if (composed) {
      await open('profile');
      await expectText(profile.locator('.dp-caption bdi'), 'Pip');
      await open('workshop');
    }
    await language(t('fr', 'en'));
    await language(lang);
    await checkLook('Étoile', selected, art);
    await status(workshop, pending);
    await capture(persist ? 'save-pending' : 'apply-pending');
    await activate(saveLook);
    const message = persist ? t('Look saved', 'Style enregistré')
      : composed ? t('Look kept in your profile', 'Style gardé dans votre profil') : t('Look applied', 'Style appliqué');
    await status(workshop, message);
    assert(await saveLook.isDisabled(), 'Unmodified saved look can still be submitted');
    await edit(name, 'Brouillon');
    await activate(action(workshop, 'undo-look'));
    await checkLook('Étoile', selected, art);
    await status(workshop, message);
    savedArt = art;
    await capture(persist ? 'saved' : 'applied');
  }

  async function checkProfile(nickname, persistent, styled) {
    assert.equal(await alias.inputValue(), nickname);
    await expectText(profile.locator('.dp-id bdi'), nickname || t('Guest', 'Invité'));
    await expectText(profile.locator('.dp-caption bdi'), styled ? 'Étoile' : 'Pip');
    assert.equal(await remember.isVisible(), !persistent, 'Consent availability');
    assert.equal(await forget.isVisible(), persistent, 'Forget availability');
    await expectText(profile.locator('.dp-mode'), persistent ? t('Saved in this browser', 'Enregistré dans ce navigateur')
      : t('This tab only', 'Dans cet onglet uniquement'));
    if (styled) assert.deepEqual((await profile.locator('dd').allInnerTexts()).map(clean), labels);
    if (composed && originalArt) assert.equal(await portrait(profile), styled ? savedArt : originalArt);
  }
  async function updateAlias(optIn) {
    step(optIn ? 'remember nickname' : 'temporary nickname');
    await open('profile');
    await named(profile, 'checkbox', t('Remember me in this browser', 'Mémoriser mon profil dans ce navigateur'));
    await named(profile, 'button', t('Save profile', 'Enregistrer le profil'));
    assert.equal(await remember.isChecked(), false, 'Remember must be opt-in');
    await edit(alias, 'Zoé');
    if (optIn) await activate(remember);
    await language(t('fr', 'en'));
    await language(lang);
    assert.equal(await alias.inputValue(), 'Zoé');
    assert.equal(await remember.isChecked(), optIn);
    await activate(action(profile, 'save-profile'));
    if (variant === 'storage-write-denied') {
      await status(profile, t('Couldn’t confirm the save.', 'Enregistrement non confirmé.'), { prefix: true });
      await expectText(profile.locator('.dp-mode'), t('Storage unconfirmed', 'Stockage non confirmé'));
      assert.equal(await alias.inputValue(), 'Zoé');
      assert(await remember.isVisible() && !await remember.isChecked(), 'Retry must offer a fresh opt-in');
      assert(!await forget.isVisible());
      await capture('failed-write');
      return;
    }
    await status(profile, optIn ? t('Profile saved in this browser.', 'Profil enregistré dans ce navigateur.')
      : t('Profile updated in this tab.', 'Profil mis à jour dans cet onglet.'));
    await checkProfile('Zoé', optIn, false);
    await capture(optIn ? 'remember' : 'temporary');
  }
  async function keyboardOptIn() {
    step('Space then Enter on Remember');
    await open('profile');
    await edit(alias, 'Zoé');
    await tabTo(remember);
    assert(!await remember.isChecked(), 'Remember must start unchecked');
    await page.keyboard.press('Space');
    assert(await remember.isChecked(), 'Space did not select Remember');
    assert(await remember.evaluate(el => el === document.activeElement), 'Space moved focus off Remember');
    await page.keyboard.press('Enter');
    await checkProfile('Zoé', true, false);
    await status(profile, 'Profile saved in this browser.');
    const target = profile.locator('[name=alias]:focus-visible, [data-action=save-profile]:focus-visible');
    assert(await target.isVisible(), 'Expected keyboard focus on Nickname or Save profile after Remember disappeared');
    assert(await target.isEnabled(), 'Profile returned focus to a disabled control');
    run.optInFocus = await focusEvidence(target);
    assert(run.optInFocus.visible, 'Focused profile control is covered or offscreen');
    assert(run.optInFocus.outline, 'No visible focus outline after opting in');
    await capture('remember-keyboard');
  }
  function focusEvidence(target) {
    return target.evaluate(el => {
      const { x, y, width, height } = el.getBoundingClientRect();
      const hit = document.elementFromPoint(x + width / 2, y + height / 2);
      const style = getComputedStyle(el);
      const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0 &&
        style.outlineColor !== 'rgba(0, 0, 0, 0)' ? style.outline : '';
      return { control: el.name || el.dataset.action, visible: el.contains(hit), outline };
    });
  }
  async function workshopQuota() {
    step('Workshop write fails after consent');
    await open('workshop');
    await expectText(saveLook, save);
    await edit(name, 'Étoile');
    const pending = await label(workshop.getByRole('status'));
    const before = await savedCopy();
    assert(before, 'No saved profile after opt-in');
    // Fail only the next profile write. The player can retry through Profile.
    await page.evaluate(profileKey => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (this !== localStorage || key !== profileKey) return write.call(this, key, value);
        Storage.prototype.setItem = write;
        throw new DOMException('Storage full', 'QuotaExceededError');
      };
    }, profileKey);
    await activate(saveLook);
    assert.equal(await savedCopy(), before, 'Failed save altered the stored profile');
    await status(workshop, t(/couldn.t save|failed to save|unable to save/i, /impossible|échec/i));
    await expectText(saveLook, apply);
    assert(await saveLook.isEnabled(), 'Cannot apply the draft after a failed save');
    assert.match(await label(workshop.getByTestId('scope')), t(/session|tab/i, /session|onglet/i));
    assert.equal(await name.inputValue(), 'Étoile');
    await capture('quota-draft');

    step('renew consent without saving the draft');
    await open('profile');
    await expectText(profile.locator('.dp-caption bdi'), 'Pip');
    await expectText(profile.locator('.dp-mode'), t('Storage unconfirmed', 'Stockage non confirmé'));
    assert(await remember.isVisible() && !await remember.isChecked());
    await capture('quota-profile');
    await activate(remember);
    await activate(action(profile, 'save-profile'));
    await checkProfile('Zoé', true, false);
    await open('workshop');
    await expectText(saveLook, save);
    assert.equal(await name.inputValue(), 'Étoile');
    assert.equal(await label(workshop.getByRole('status')), pending, 'Stale failure after restoring storage');
    await capture('quota-recovered');
    await activate(saveLook);
    await reload();
    await open('profile');
    await expectText(profile.locator('.dp-caption bdi'), 'Étoile');
  }
  const conflict = t(/(?=.*\btab\b)(?=.*reload)/i, /(?=.*onglet)(?=.*recharg)/i);
  async function conflictFocus(panel) {
    step('another tab saves while Forget has keyboard focus');
    const field = panel.locator('[name=alias]');
    assert.equal(await field.inputValue(), 'Zoé');
    await field.fill('Léa');
    await page.bringToFront();
    await edit(alias, 'Brouillon');
    await tabTo(forget);
    assert(await forget.evaluate(el => el.matches(':focus-visible')), 'Forget must have keyboard focus');
    await field.press('Enter');
    await expectText(panel.locator('.dp-id bdi'), 'Léa');

    // Inspect the storage event's result before any navigation or locator can move focus.
    await profile.getByRole('status').filter({ hasText: conflict }).waitFor();
    assert(!await forget.isVisible(), 'Forget stayed visible after a conflict');
    assert.equal(await alias.inputValue(), 'Brouillon', 'The other tab replaced an unsaved draft');
    assert(await alias.evaluate(el => document.activeElement === el && el.matches(':focus-visible')),
      'Expected focus to transfer from Forget to Nickname and stay there');
    run.conflictFocus = await focusEvidence(alias);
    assert(run.conflictFocus.visible && run.conflictFocus.outline, 'Nickname focus is covered or missing');
    await page.screenshot({ path: join(out, `${id}-conflict-focus.png`) });
    await page.keyboard.press('End');
    await page.keyboard.press('x');
    assert.equal(await alias.inputValue(), 'Brouillonx', 'Keyboard input did not reach Nickname');
    await page.keyboard.press('Backspace');
    assert.equal(await alias.inputValue(), 'Brouillon');
  }
  async function staleProfile() {
    const other = await page.context().newPage();
    try {
      await other.goto(url + '#profile');
      await conflictFocus(view(other, 'profile'));
    } finally {
      await other.close();
    }
    await open('workshop');
    await expectText(saveLook, apply);
    await capture('stale-workshop');
    await open('profile');
    assert.equal(await alias.inputValue(), 'Brouillon', 'The other tab replaced an unsaved draft');
    await status(profile, conflict);
    assert(!await forget.isVisible(), 'The older tab can remove the newer copy');
    await capture('stale-profile');
    if (await remember.isVisible() && await remember.isEnabled()) await activate(remember);
    const submit = action(profile, 'save-profile');
    if (await submit.isEnabled()) await activate(submit);
    await reload();
    await open('profile');
    await checkProfile('Léa', true, false);
    await capture('latest-profile');
  }
  async function longNames() {
    step('24-character guest names');
    const full = 'W'.repeat(24);
    if (mode !== 'profile') {
      await open('workshop');
      if (!touch) await edit(name, full);
      else {
        // Scrolling to the body picker moves the portrait beside the name.
        // A wide name mustn't shift the controls as the robot moves in.
        const scene = workshop.locator('.dw-scene');
        const height = () => workshop.locator('.dw-plate').evaluate(plate => plate.offsetHeight);
        for (const wide of [full.slice(0, 12), full]) {
          await edit(name, wide);
          await scene.evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
          await scene.getByTestId('portrait').waitFor();
          const before = await height();
          await scene.evaluate(el => scrollBy({ top: el.offsetHeight / 2, behavior: 'instant' }));
          const expand = workshop.getByTestId('full-robot');
          await expand.waitFor();
          assert.equal(await height(), before, 'The name bar jumped as the portrait moved');
          if (wide === full) await expand.tap();
          else {
            // Moving back up by hand mustn't strand focus on the hidden button.
            await expand.focus();
            await scene.evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
          }
          await scene.getByTestId('portrait').waitFor();
          assert(await workshop.locator('h1:focus').count(), 'Focus did not return to the Workshop');
        }
      }
      await activate(saveLook);
      await checkLook(full, selected, savedArt);
      await capture('long-character');
    }
    if (mode !== 'workshop') {
      await open('profile');
      await edit(alias, full);
      await activate(action(profile, 'save-profile'));
      await expectText(profile.locator('.dp-id bdi'), full);
      await expectText(profile.locator('.dp-caption bdi'), composed ? full : 'Pip');
      await capture('long-profile');
    }
  }
  async function reopen(saved) {
    step(saved ? 'reopen saved profile' : 'reopen forgotten profile');
    const fresh = await page.context().newPage();
    try {
      await fresh.goto(composed ? url + '#profile' : url);
      const panel = view(fresh, 'profile');
      assert.equal(await panel.locator('[name=alias]').inputValue(), saved ? 'Zoé' : '');
      await expectText(panel.locator('.dp-caption bdi'), composed && saved ? 'Étoile' : 'Pip');
      assert.equal(await panel.locator('[name=remember]').isVisible(), !saved);
      if (composed) assert.equal(await portrait(panel), saved ? savedArt : originalArt);
      await writeFile(join(out, `${id}-reopen-${saved ? 'saved' : 'forgotten'}.aria.txt`),
        await panel.ariaSnapshot());
      if (!composed && saved && width !== 360) {
        await conflictFocus(panel);
        // Restore the nickname from the newer tab for the existing reload and Forget checks.
        const field = panel.locator('[name=alias]');
        await field.fill('Zoé');
        await field.press('Enter');
        await expectText(panel.locator('.dp-id bdi'), 'Zoé');
      }
    } finally {
      await fresh.close();
    }
  }
  async function requestForget(accept) {
    const question = profile.getByRole('alertdialog', { name: t('Forget saved profile?', 'Oublier le profil enregistré ?'), exact: true });
    const answer = name => question.getByRole('button', { name, exact: true });
    await activate(forget);
    await question.waitFor();
    const cancel = answer(t('Cancel', 'Annuler'));
    assert(await cancel.evaluate(el => el === document.activeElement), 'Cancel must have the focus first');
    const text = await question.innerText();
    assert(text.includes(t('until you reload', 'rechargement de la page')), text);
    const box = await question.boundingBox(), size = page.viewportSize();
    assert(box.x >= 0 && box.y >= 0 && box.x + box.width <= size.width && box.y + box.height <= size.height, 'The question leaves the screen');
    if (accept) await activate(answer(t('Forget profile', 'Oublier le profil')));
    else {
      await page.screenshot({ path: join(out, `${id}-forget-question.png`) });
      if (touch) await cancel.tap();
      else await page.keyboard.press('Escape');
    }
    await question.waitFor({ state: 'hidden' });
    if (!accept) assert(await forget.evaluate(el => el === document.activeElement), 'Cancel must return focus to Forget');
  }
  async function deniedRead() {
    step('deny reads on reopening a saved profile');
    const before = await savedCopy();
    assert(before, 'Expected a saved profile before denying reads');
    await page.addInitScript(profileKey => {
      const read = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key) {
        if (this === localStorage && key === profileKey) throw new DOMException('Read denied', 'SecurityError');
        return read.call(this, key);
      };
    }, profileKey);
    await reload();
    await open('profile');
    const unavailable = t(/unavailable.*reload.*unsaved/i, /indisponible.*recharg.*non enregistr/i);
    await status(profile, unavailable);
    assert.equal(await alias.inputValue(), '');
    assert(!await forget.isVisible(), 'Cannot forget a profile we could not read');
    await edit(alias, 'Léa');
    await activate(remember);
    await activate(action(profile, 'save-profile'));
    await status(profile, unavailable);
    await expectText(profile.locator('.dp-mode'), t('Storage unconfirmed', 'Stockage non confirmé'));
    await expectText(profile.locator('.dp-id bdi'), 'Léa');
    assert(await remember.isVisible() && !await remember.isChecked());
    assert.equal(await savedCopy(), before, 'A denied read must not allow replacing the saved profile');
    await capture('unavailable');
  }
  async function failedForget() {
    step('confirm Forget with removal blocked');
    const before = await savedCopy();
    assert(before, 'Expected a saved profile before Forget');
    await page.evaluate(profileKey => {
      const remove = Storage.prototype.removeItem;
      Storage.prototype.removeItem = function (key) {
        if (this !== localStorage || key !== profileKey) return remove.call(this, key);
        Storage.prototype.removeItem = remove;
        throw new DOMException('Removal denied', 'SecurityError');
      };
    }, profileKey);
    await requestForget(true);
    const warning = t(/(?:couldn.t|cannot|failed|unable).*remov|copy may (?:still|remain)/i,
      /suppression non confirm|impossible.*supprim|peut-être encore/i);
    await status(profile, warning);
    await expectText(profile.locator('.dp-mode'), t('Storage unconfirmed', 'Stockage non confirmé'));
    assert.equal(await savedCopy(), before);
    assert.equal(await alias.inputValue(), 'Zoé');
    await capture('failed-forget');

    step('edit after failed removal without renewing consent');
    await edit(alias, 'Léa');
    await activate(action(profile, 'save-profile'));
    assert.equal(await savedCopy(), before, 'Edited nickname overwrote the copy after failed removal');
    await expectText(profile.locator('.dp-id bdi'), 'Léa');
    await expectText(profile.locator('.dp-mode'), t('Storage unconfirmed', 'Stockage non confirmé'));
    await status(profile, warning);
    assert(await remember.isVisible() && !await remember.isChecked(), 'Require a fresh opt-in after Forget');
    await capture('edited-after-forget');
    if (composed) {
      await open('workshop');
      await expectText(saveLook, apply);
      await edit(name, 'Étoile');
      await activate(saveLook);
      assert.equal(await savedCopy(), before, 'Workshop overwrote the copy after failed removal');
      await open('profile');
      await expectText(profile.locator('.dp-caption bdi'), 'Étoile');
    }
    step('renew consent after failed removal');
    await activate(remember);
    await activate(action(profile, 'save-profile'));
    await reload();
    await open('profile');
    assert.equal(await alias.inputValue(), 'Léa');
    await expectText(profile.locator('.dp-caption bdi'), composed ? 'Étoile' : 'Pip');
    assert(!await remember.isVisible() && await forget.isVisible());
  }
  async function forgetProfile() {
    await open('profile');
    for (const accept of [false, true]) {
      step(accept ? 'confirm forget' : 'cancel forget');
      await requestForget(accept);
      await checkProfile('Zoé', !accept, composed);
      if (accept) {
        await status(profile, t('Saved copy removed.', 'Copie supprimée.'));
        assert(await alias.evaluate(el => el === document.activeElement), 'Return focus to nickname');
      }
      await capture(accept ? 'forgotten' : 'cancelled');
    }
    assert.deepEqual(await page.evaluate(() => window.removals), [profileKey],
      'Forget must remove only the preview profile');
    await reopen(false);
    if (composed) {
      await open('workshop');
      await expectText(saveLook, apply);
      await checkLook('Étoile', selected, savedArt);
      await compare();
    }
    await reload();
    await open('profile');
    await checkProfile('', false, false);
    if (composed) {
      await open('workshop');
      await checkLook('Pip', defaults, originalArt);
      await compare();
    }
  }

  async function compare() {
    await open('replay');
    const notice = replay.locator('[data-label=mock]');
    await notice.waitFor();
    await expectText(notice, t('Scripted replay · Mock data', 'Rediffusion scénarisée · Données fictives'));
    const rows = table => replay.locator(`.dd-${table} tbody tr:visible`).evaluateAll(items =>
      items.map(row => [...row.cells].map(cell => {
        // Narrow cells repeat the column label in a small element.
        const label = cell.querySelector('small[aria-hidden=true]');
        const prefix = label?.checkVisibility() ? label.innerText : '';
        const text = cell.innerText;
        const value = text.startsWith(prefix) ? text.slice(prefix.length) : text;
        return value.replaceAll('−', '-').replace(/\s+/g, ' ').trim();
      })));
    const times = await rows('comparison');
    const places = await rows('standings');
    checkTables(times, places, lang);
    run.comparisons++;
  }
  async function playback() {
    step('initial replay');
    await compare();
    await named(replay, 'slider', t('Replay position', 'Position de lecture'));
    await named(replay, 'button', t('Previous split', 'Passage précédent'));
    await named(replay, 'button', t('Skip to result', 'Passer au résultat'));
    await named(replay, 'table', t('Standings', 'Classement'));
    await named(replay, 'table', t('Split comparison', 'Comparaison des temps'));
    await capture('replay', true);
    const seek = action(replay, 'seek');
    const position = async () => Number(await seek.inputValue());
    const press = async key => {
      step(`replay ${key}`);
      await activate(action(replay, key));
    };
    const markers = () => replay.locator('[data-lane] img').evaluateAll(images =>
      images.map(img => img.getBoundingClientRect().x));
    const still = async ms => {
      const before = [await position(), await markers(), await label(replay.getByRole('status'))];
      await page.clock.fastForward(ms);
      assert.deepEqual([await position(), await markers(), await label(replay.getByRole('status'))], before,
        'Position, markers or readout changed while stopped');
    };
    if (touch) {
      await expectText(replay.locator('.dd-rate'), 'Images fixes');
      assert(!await action(replay, 'play').count());
      await press('next');
      await status(replay, '00:17,840');
      await still(20000);
      await capture('static');
      await press('back');
      assert.equal(await position(), 0);
      await press('next');
      await press('reset');
      assert.equal(await position(), 0);
    } else {
      await tabTo(seek);
      await page.keyboard.press('ArrowRight');
      assert.equal(await position(), 1);
      await page.keyboard.press('Home');
      assert.equal(await position(), 0);
      await press('play');
      // 1.5 s countdown, then 5 s at 4× puts Pip between the first two splits.
      await page.clock.fastForward(6500);
      const playing = await position();
      assert(playing > 17840 && playing < 34620, `Unexpected playback position ${playing}`);
      assert(await action(replay, 'pause').isVisible(), 'Replay stopped before Previous split');
      if (await action(replay, 'back').isEnabled()) {
        await press('back');
        assert.equal(await position(), 17840);
        await status(replay, '00:17.840');
        await still(1000);
        await press('resume');
        await page.clock.fastForward(1000);
        assert(await position() > 17840, 'Playback did not restart from split 1');
      } else {
        problem('Previous split still disabled during playback');
      }
      await press('pause');
      await action(replay, 'resume').waitFor();
      await still(5000);
      await capture('paused');
      const paused = await position();
      await press('resume');
      await page.clock.fastForward(1000);
      assert(await position() > paused, 'Resume did not advance');
    }
    await press('skip');
    assert.equal(await position(), 69670);
    await status(replay, t('Rank 4 / 8 · 90 HP', 'Rang 4 / 8 · 90 PV'));
    await status(replay, localized('01:08.420', lang));
    await compare();
    assert.equal(await replay.locator('[data-gate].dd-passed:visible').count(), 4);
    assert.equal(await replay.locator('[data-gem].dd-lit:visible').count(), 8);
    await capture('result');
    await captureForced(page, join(out, `${id}-result`));
    if (!touch) {
      await press('replay');
      await action(replay, 'pause').waitFor();
      assert(await position() < 69670);
      await press('skip');
      await compare();
    }
  }

  step('load');
  await page.clock.install();
  await page.goto(url);
  await checkDefaults();
  await configure();
  if (variant) {
    await updateAlias(true);
    if (variant === 'storage-read-denied') return deniedRead();
    if (variant === 'forget-failed') return failedForget();
    if (variant === 'workshop-quota') return workshopQuota();
    if (variant === 'stale-profile') return staleProfile();
    assert.equal(variant, 'storage-write-denied');
    await reload();
    await open('profile');
    await checkProfile('', false, false);
    return;
  }
  if (composed && !touch) {
    step('keyboard skip link');
    await page.keyboard.press('Tab');
    assert(await page.locator('.gallery-skip:focus').count(), 'First Tab should reach Skip to content');
    await page.keyboard.press('Enter');
    assert(await workshop.locator('h1:focus').count(), 'Skip link did not focus the Workshop heading');
  }
  if (composed) await compare();
  if (mode === 'profile' || composed) {
    step('anonymous guest');
    await open('profile');
    await checkProfile('', false, false);
    await capture('guest', true);
    await updateAlias(false);
  }
  if (mode === 'workshop' || composed) {
    await customize(false);
    if (composed) {
      await open('profile');
      await checkProfile('Zoé', false, true);
    }
  }
  if (mode !== 'replay') {
    await longNames();
    await reload();
    if (mode !== 'profile') {
      await open('workshop');
      await checkLook('Pip', defaults, originalArt);
    }
    if (mode === 'workshop') return;
    await open('profile');
    await checkProfile('', false, false);
    await updateAlias(true);
    if (composed) await customize(true);
    await reopen(true);
    await reload();
    if (composed) {
      await open('workshop');
      await checkLook('Étoile', selected, savedArt);
      await expectText(saveLook, save);
      await capture('restored');
    }
    await open('profile');
    await checkProfile('Zoé', true, composed);
    await capture('remembered', true);
  }
  if (mode !== 'profile') await playback();
  if (mode === 'profile' || composed) {
    await forgetProfile();
    if (!touch) await keyboardOptIn();
  }
}

async function scenario(browser, width, variant = '') {
  const lang = width === 1280 ? 'en' : 'fr';
  const id = [lang, width, variant].filter(Boolean).join('-');
  const denied = variant === 'storage-write-denied' || variant === 'storage-read-denied';
  const run = { id, width, lang, variant, denied, audits: {}, steps: [], announcements: [], comparisons: 0 };
  report.runs.push(run);
  const fail = message => report.errors.push(`${id}: ${message}`);
  const context = await browser.newContext({
    offline: true, serviceWorkers: 'block', acceptDownloads: false,
    locale: lang === 'en' ? 'en-US' : 'fr-FR', hasTouch: width < 400, isMobile: width < 400,
    viewport: { width, height: width === 320 ? 640 : 800 },
    reducedMotion: width === 320 ? 'reduce' : 'no-preference',
  });
  let page;
  try {
    context.setDefaultTimeout(4000);
    context.on('weberror', err => fail(err.error()));
    context.on('console', msg => { if (msg.type() === 'error') fail(msg.text()); });
    context.on('requestfailed', req => fail(`${req.failure()?.errorText} ${req.url()}`));
    await context.routeWebSocket('**/*', socket => {
      fail(`Blocked WebSocket ${socket.url()}`);
      return socket.close();
    });
    await context.route('**/*', route => {
      const target = route.request().url();
      if (['file:', 'data:', 'blob:'].includes(new URL(target).protocol)) return route.continue();
      fail(`Blocked request ${target}`);
      return route.abort();
    });
    if (!variant && (mode === 'profile' || composed)) await context.addInitScript(() => {
      // Observe deletion without adding test keys or seeding profile data.
      window.removals = [];
      for (const method of ['clear', 'removeItem']) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function (...args) {
          window.removals.push(method === 'clear' ? 'clear' : args[0]);
          return original.apply(this, args);
        };
      }
    });
    if (variant === 'storage-write-denied') await context.addInitScript(() => {
      Storage.prototype.setItem = () => { throw new DOMException('Storage unavailable', 'QuotaExceededError'); };
    });
    page = await context.newPage();
    await exercise(page, run);
    run.finished = true;
  } catch (error) {
    fail(`${run.steps.at(-1)}: ${error.stack}`);
    if (page && !page.isClosed()) await page.screenshot({ path: join(out, id + '-failed.png'), fullPage: true })
      .catch(err => fail(err.message));
  } finally {
    await context.close();
    run.closed = !browser.contexts().includes(context);
    assert(run.closed, 'Context still open');
  }
}

let browser;
try {
  browser = await chromium.launch({ executablePath: CHROME_BIN || undefined });
  report.chromium = browser.version();
  for (const width of [1280, 320, 360]) await scenario(browser, width);
  if (mode === 'profile' || composed) {
    for (const width of [1280, 320]) {
      await scenario(browser, width, 'storage-write-denied');
      await scenario(browser, width, 'storage-read-denied');
      await scenario(browser, width, 'forget-failed');
      if (composed) {
        await scenario(browser, width, 'workshop-quota');
        await scenario(browser, width, 'stale-profile');
      }
    }
  }
} catch (error) {
  report.errors.push(error.stack);
} finally {
  if (browser) {
    await browser.close().catch(error => report.errors.push(error.stack));
    report.browserClosed = !browser.isConnected() && browser.contexts().length === 0;
    if (!report.browserClosed) report.errors.push('Browser teardown unconfirmed');
  }
  await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
}
for (const error of report.errors) console.error(error);
console.log(mode, out, 'browser closed:', report.browserClosed ?? 'never launched');
if (report.errors.length) process.exitCode = 1;
