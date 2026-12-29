import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [mode, file, out, ...extra] = process.argv.slice(2);
const { PLAYWRIGHT_ROOT, CHROME_BIN } = process.env;
const composed = mode === 'composed';
const modules = ['workshop', 'profile', 'replay'];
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
await mkdir(out); // Exclusive. Never reuse, empty or overwrite an evidence directory.

// Preview contract. Settings are shared in composed mode and local on source pages.
const view = (page, name) => page.locator(`.dd-${name}:visible`);
const action = (root, key) => root.locator(`[data-action="${key}"]:visible`);
const setting = (page, key) => page.locator(`[data-setting="${key}"]:visible`);
const groups = ['palette', 'expression', 'accessory'];
const option = (root, group) => root.locator(`input[name="${group}"][type=radio]`);
const board = root => root.locator('table:visible');
const mock = { en: /\b(mock|demo|fictional|sample)\b/i, fr: /\b(ficti(?:fs?|ves?)|démo|démonstration)\b/i };
const fallback = {
  en: /unavailable|could(n’t|n't| not)|cannot|only (?:in|for) this|until (?:you )?reload/i,
  fr: /indisponible|impossible|uniquement|seulement|jusqu.au rechargement/i,
};
// Independent oracle for the four authored comparisons in arcade/replay/view.js.
const splits = [
  ['00:17.840', '00:17.600', '+0.240'],
  ['00:34.620', '00:34.770', '-0.150'],
  ['00:50.950', '00:51.830', '-0.880'],
  ['01:08.420', '01:09.670', '-1.250'],
];

function checkSplits(rows, lang) {
  assert.equal(rows.length, splits.length, 'Expected exactly four visible split rows');
  const words = lang === 'fr' ? [/retard/i, /avance/i] : [/slower|behind/i, /faster|ahead/i];
  for (const [i, values] of splits.entries()) {
    const row = rows[i].replaceAll('−', '-');
    for (const value of values) {
      const expected = lang === 'fr' ? value.replace('.', ',') : value;
      assert(row.includes(expected), `Missing ${expected} in ${row}`);
    }
    assert.match(row, words[i === 0 ? 0 : 1], 'Give the direction in words too');
  }
}

// Only score opaque CSS text on a solid background. Keep artwork for visual review.
function inspectLayout() {
  const issues = [];
  const contrast = [];
  const rgb = color => /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color)?.slice(1).map(Number);
  const light = color => color.map(v => v / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0.05);
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth)
    issues.push(`Viewport ${innerWidth}, content ${root.scrollWidth}`);
  for (const el of document.querySelectorAll('h1,h2,p,label,button,th,td,small,span,legend,li')) {
    if (!el.checkVisibility({ opacityProperty: true }) || el.getBoundingClientRect().width <= 1) continue;
    const text = [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE)
      .map(n => n.textContent.trim()).join(' ').trim().slice(0, 80);
    if (!text) continue;
    const style = getComputedStyle(el);
    if (el.clientWidth && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) &&
        /hidden|clip/.test(style.overflow)) issues.push(`Check clipped text: ${text}`);
    const fg = rgb(style.webkitTextFillColor);
    let bg;
    for (let node = el; node; node = node.parentElement) {
      const s = getComputedStyle(node);
      if (s.opacity !== '1' || s.filter !== 'none' || s.backgroundImage !== 'none') break;
      if (s.backgroundColor === 'rgba(0, 0, 0, 0)') continue;
      bg = rgb(s.backgroundColor);
      break;
    }
    const size = parseFloat(style.fontSize);
    const needed = size >= 24 || (size >= 56 / 3 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
    const ratio = fg && bg ? light(fg) / light(bg) : null;
    const score = ratio && Math.max(ratio, 1 / ratio);
    if (score && score < needed) issues.push(`Low contrast: ${text}`);
    contrast.push({ text, size, needed, ratio: score ? score.toFixed(2) : 'REVIEW' });
  }
  return { issues, contrast };
}

// Keep references in the page handle so the probe never changes the tab order or app state.
function inspectControls() {
  const items = [...document.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]')]
    .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') && el.checkVisibility());
  const host = el => el.matches('input[type=radio],input[type=checkbox]') ? el.labels?.[0] ?? el : el;
  const name = el => (el.ariaLabel || el.labels?.[0]?.innerText || el.innerText || el.name || el.outerHTML.slice(0, 70)).trim();
  const outline = el => [...new Set([el, host(el)])].flatMap(node => [null, '::before', '::after'].map(p => {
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
  const layout = await page.evaluate(inspectLayout);
  const { issues } = layout;
  run.audits[label] = { ...layout, tabs: [] };
  for (const role of ['button', 'link', 'checkbox', 'switch', 'textbox', 'radio', 'combobox', 'tab']) {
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
      if (!stop.ring || !stop.changed || !stop.visible || Math.min(stop.width, stop.height) < 24)
        issues.push(`Check focus, obstruction or target size: ${stop.name}`);
    }
    for (const item of await controls.evaluate(probe => probe.missed())) issues.push(`Tab missed ${item}`);
  } finally {
    await controls.dispose();
  }
  for (const issue of issues) report.errors.push(`${run.id} ${label}: ${issue}`);
}

async function exercise(page, run) {
  const { id, width, lang, denied } = run;
  const touch = width < 400;
  const body = page.locator('body');
  const current = () => page.locator(modules.map(m => `.dd-${m}:visible`).join(','));
  const ready = async root => {
    await root.waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    assert.equal(await current().count(), 1, 'Expected one visible module');
    assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1, 'Expected one main heading');
    assert.equal(await root.getByRole('heading', { level: 1, name: /\S/ }).count(), 1);
    assert.equal(await page.evaluate(() => innerWidth), width, 'Unexpected viewport width');
    assert.match(await body.innerText(), mock[lang], 'Keep the fictional data notice visible');
    if (touch) {
      const continuous = await page.evaluate(() => document.getAnimations().some(animation =>
        animation.playState === 'running' && animation.effect?.getTiming().iterations === Infinity));
      assert(!continuous, 'Continuous animation with motion reduced');
    }
  };
  async function capture(label, inspect = false) {
    await ready(current());
    const path = join(out, `${id}-${label}`);
    await writeFile(path + '.aria.txt', await body.ariaSnapshot());
    await page.screenshot({ path: path + '.png', fullPage: true });
    if (!inspect) return;
    await audit(page, run, label);
    await page.emulateMedia({ forcedColors: 'active' });
    try {
      await page.screenshot({ path: path + '-forced.png', fullPage: true });
    } finally {
      await page.emulateMedia({ forcedColors: 'none' });
    }
  }

  async function tabTo(control) {
    await control.waitFor({ state: 'attached' });
    const limit = await page.locator('button,input,select,a[href],[tabindex],textarea,summary').count() + 3;
    for (let i = 0; i < limit; i++) {
      if (await control.evaluate(el => document.activeElement === el)) return;
      await page.keyboard.press('Tab');
    }
    throw Error(`Tab did not reach ${control}`);
  }
  async function activate(control) {
    if (touch) {
      const target = control.locator('xpath=ancestor::label[1]');
      if (await target.count()) return target.tap();
      return control.tap();
    }
    await tabTo(control);
    const toggle = await control.evaluate(el => el.matches('input[type=checkbox],input[type=radio],[role=switch]'));
    await page.keyboard.press(toggle ? 'Space' : 'Enter');
  }
  async function edit(control, text) {
    if (touch) await control.tap();
    else await tabTo(control);
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText(text);
    assert.equal(await control.inputValue(), text);
  }
  async function open(key) {
    const root = view(page, key);
    if (composed && !await root.count()) await activate(page.locator(`[data-view="${key}"]:visible`));
    await ready(root);
    return root;
  }
  async function save(root, key) {
    const selector = '[role=status],[role=alert],[aria-live=polite],[aria-live=assertive]';
    const live = page.locator(selector);
    const before = await live.allTextContents();
    await activate(action(root, key));
    await page.waitForFunction(({ selector, before }) => [...document.querySelectorAll(selector)]
      .some(el => el.checkVisibility() && el.textContent.trim() && !before.includes(el.textContent)), { selector, before });
    run.announcements[key] = await live.allTextContents();
  }
  async function configure() {
    await current().waitFor();
    const language = setting(page, 'lang');
    if (!await page.locator(`html[lang|="${lang}"]`).count()) {
      if (await language.evaluate(el => el.tagName === 'SELECT')) await language.selectOption(lang);
      else await activate(language);
    }
    await page.locator(`html[lang|="${lang}"]`).waitFor({ state: 'attached' });
    if (!touch) return;
    const size = () => current().getByRole('heading', { level: 1 }).evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    const before = await size();
    await activate(setting(page, 'large'));
    assert(await size() > before, 'Enlarged text did not increase heading size');
    if (width === 360) await activate(setting(page, 'reduced'));
  }

  await page.clock.install();
  await page.goto(url);
  await configure();
  let original;
  if (mode === 'profile' || composed) {
    const profile = await open('profile');
    const alias = profile.locator('[name=alias]');
    const remember = profile.locator('[name=remember]');
    original = await board(profile).innerText();
    assert(original.trim(), 'Missing mock standings');
    assert.equal(await remember.isChecked(), false, 'Remember must be opt-in');
    await capture('guest', true);
    await edit(alias, 'Zoé');
    await activate(remember);
    assert(await remember.isChecked());
    await save(profile, 'save-profile');
    assert.equal(await alias.inputValue(), 'Zoé');
    assert.equal(await board(profile).innerText(), original, 'Alias changed mock standings');
    await capture('profile');
    if (denied) {
      assert.match(await body.innerText(), fallback[lang], 'Explain unavailable storage');
      await page.reload();
      if (composed && !await profile.count()) await activate(page.locator('[data-view=profile]:visible'));
      assert.notEqual(await alias.inputValue(), 'Zoé', 'Failed storage write persisted');
      return;
    }
  }
  if (mode === 'workshop' || composed) {
    const workshop = await open('workshop');
    const name = workshop.locator('[name=name]');
    const choices = async () => Promise.all(groups.map(group => option(workshop, group)
      .evaluateAll(items => items.find(el => el.checked)?.value)));
    await capture('workshop', true);
    const initial = await choices();
    await edit(name, 'Étoile');
    for (const group of groups) {
      const radios = option(workshop, group);
      assert(await radios.count() >= 2, `Missing ${group} choices`);
      if (touch) await activate(radios.and(page.locator(':not(:checked)')).first());
      else {
        await tabTo(radios.and(page.locator(':checked')));
        await page.keyboard.press('ArrowRight');
      }
    }
    const selected = await choices();
    assert(selected.every((value, i) => value && value !== initial[i]), 'Each cosmetic choice should change');
    await save(workshop, 'save-look');
    assert.equal(await name.inputValue(), 'Étoile');
    assert.deepEqual(await choices(), selected);
    await capture('applied');
    await edit(name, 'Brouillon');
    await activate(action(workshop, 'revert-look'));
    assert.equal(await name.inputValue(), 'Étoile');
    assert.deepEqual(await choices(), selected);
    await capture('reverted');
    if (composed) {
      await page.reload();
      await open('workshop');
      assert.equal(await name.inputValue(), 'Étoile');
      assert.deepEqual(await choices(), selected);
      await capture('restored');
    }
  }
  if (mode === 'profile' || composed) {
    if (!composed) await page.reload();
    const profile = await open('profile');
    assert.equal(await profile.locator('[name=alias]').inputValue(), 'Zoé');
    assert(await profile.locator('[name=remember]').isChecked());
    assert.equal(await board(profile).innerText(), original);
    await capture('remembered');
  }
  if (mode === 'replay' || composed) {
    const replay = await open('replay');
    const press = key => activate(action(replay, key));
    const compare = async () => {
      const rows = replay.locator('tbody tr:visible');
      await rows.first().waitFor();
      checkSplits(await rows.allInnerTexts(), lang);
    };
    if (touch) {
      await compare();
      const text = await replay.innerText();
      await page.clock.fastForward(15000);
      assert.equal(await replay.innerText(), text, 'Static replay changed');
      assert.equal(await action(replay, 'pause').count(), 0);
      await capture('static', true);
    } else {
      await press('play');
      await press('pause');
      await action(replay, 'resume').waitFor();
      const paused = await replay.innerText();
      await page.clock.fastForward(5000);
      assert.equal(await replay.innerText(), paused, 'Replay progressed while paused');
      await capture('paused', true);
      await press('resume');
      await action(replay, 'pause').waitFor();
      await press('skip');
      await compare();
      await capture('result', true);
      await press('replay');
      await action(replay, 'pause').waitFor();
      await press('skip');
      await compare();
    }
    if (composed) assert.equal(await board(await open('profile')).innerText(), original, 'Replay changed standings');
  }
}

async function scenario(browser, width, denied = false) {
  const lang = width === 1280 ? 'en' : 'fr';
  const id = `${lang}-${width}${denied ? '-storage-denied' : ''}`;
  const run = { id, width, lang, denied, audits: {}, announcements: {} };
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
    if (denied) await context.addInitScript(() => {
      Storage.prototype.setItem = () => { throw new DOMException('Storage unavailable', 'QuotaExceededError'); };
    });
    page = await context.newPage();
    await exercise(page, run);
    run.finished = true;
  } catch (error) {
    fail(error.stack);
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
    await scenario(browser, 1280, true);
    await scenario(browser, 320, true);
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
