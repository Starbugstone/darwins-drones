// Journeys and accessibility checks that arcade-tests/smoke.mjs does not cover.
// Run through arcade-verify.sh, which copies this file next to the pinned Playwright install.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const [, , address, variant, name] = process.argv;
const out = process.env.ARCADE_SCREENSHOTS;
const base = new URL(address);
assert(base.hostname === '127.0.0.1' && base.href === base.origin + '/' && out, 'Run this through arcade-verify.sh');
const start = base.href + (variant === 'solo' ? '?solo' : '');
const failures = [];

async function open(browser, { width = 1280, height = 800, mobile = false, reduced = false } = {}) {
  const context = await browser.newContext({
    locale: 'en-US', serviceWorkers: 'block', viewport: { width, height },
    isMobile: mobile, hasTouch: mobile, reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  context.setDefaultTimeout(5000);
  context.on('weberror', (error) => failures.push(String(error.error())));
  context.on('response', (res) => { if (res.status() >= 400) failures.push(`${res.status()} ${res.url()}`); });
  context.on('request', (req) => { if (req.method() !== 'GET') failures.push(`${req.method()} ${req.url()}`); });
  await context.route((url) => url.origin !== base.origin, (route) => {
    failures.push(`Off-origin ${route.request().url()}`);
    return route.abort();
  });
  return context.newPage();
}

const main = (page) => page.getByRole('main');
const nav = (page) => page.getByRole('navigation', { name: 'Main navigation' });
const button = (root, label) => root.getByRole('button', { name: label, exact: true });
const focused = (locator) => locator.evaluate((el) => el === document.activeElement);
const headingFocused = (page) => page.waitForFunction(() => document.activeElement?.matches('main h1'));

async function visit(page, hash) {
  await page.goto(`${start}#${hash}`);
  await main(page).getByRole('heading', { level: 1 }).waitFor();
  // The shell adds each module's stylesheet on demand and draws without waiting for it.
  await page.waitForFunction(() => [...document.querySelectorAll('link[rel=stylesheet]')].every((link) => link.sheet));
  await page.evaluate(() => document.fonts.ready);
}

async function capture(page, label, fullPage = true) {
  await page.screenshot({ path: join(out, `${label}.png`), fullPage, animations: 'disabled' });
  await writeFile(join(out, `${label}.aria.txt`), await page.locator('body').ariaSnapshot());
  console.log('ok', label);
}

async function shell(browser) {
  const page = await open(browser);
  await visit(page, 'home');
  await page.keyboard.press('Tab');
  assert(await focused(button(page, 'Skip to content')), 'The first Tab must reach the skip link');
  await page.keyboard.press('Enter');
  assert(await focused(main(page)), 'The skip link must focus the main area');

  const labels = (await nav(page).getByRole('link').allTextContents()).map((text) => text.trim());
  assert.deepEqual(labels, variant === 'composed' ? ['Arcade', 'Studio', 'Standings', 'Profile'] : ['Arcade']);
  await main(page).getByRole('link', { name: 'Run result', exact: true }).click();
  await page.waitForURL(`${start}#results`);
  let previous = 'results';
  let last = previous;
  for (const link of (await nav(page).getByRole('link').all()).reverse()) {
    const hash = (await link.getAttribute('href')).slice(1);
    await link.click();
    await page.waitForURL(`${start}#${hash}`);
    await headingFocused(page);
    assert.equal(await link.getAttribute('aria-current'), 'page');
    const title = await page.title();
    assert(hash === 'home' ? title === 'Darwin’s Drones' : title.endsWith(` · ${(await link.textContent()).trim()}`), title);
    [last, previous] = [previous, hash];
  }
  await page.goBack();
  await page.waitForURL(`${start}#${last}`);
  await headingFocused(page);
  await page.goForward();
  await page.waitForURL(`${start}#home`);
  await visit(page, 'no-such-screen');
  await main(page).getByRole('heading', { level: 1, name: /Darwin[’']s Drones/i }).waitFor();
  await capture(page, 'home');

  await button(page, 'Settings').click();
  const dialog = page.getByRole('dialog');
  await capture(page, 'settings');
  await dialog.getByRole('switch', { name: 'Particles' }).uncheck();
  await dialog.getByRole('combobox', { name: 'Language' }).selectOption('fr');
  await button(dialog, 'Terminé').click();
  await dialog.waitFor({ state: 'hidden' });
  await page.reload();
  await page.locator('html[lang="fr"] body:not([data-particles])').waitFor();
  await button(page, 'Paramètres').click();
  assert.equal(await dialog.getByRole('combobox', { name: 'Langue' }).inputValue(), 'fr');
  assert.equal(await dialog.getByRole('switch', { name: 'Particules' }).isChecked(), false);
  await button(dialog, 'Fermer les paramètres').click();
  await dialog.waitFor({ state: 'hidden' });
  await capture(page, 'settings-kept-after-reload');

  const phone = await open(browser, { width: 320, height: 640, mobile: true });
  const panel = phone.getByRole('dialog');
  await visit(phone, 'home');
  await button(phone, 'Settings').click();
  await panel.getByRole('combobox', { name: 'Language' }).selectOption('fr');
  await panel.getByRole('switch', { name: 'Interface agrandie' }).check();
  assert(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth), 'Settings must not scroll sideways');
  await capture(phone, 'settings-320-fr-large');
  await panel.getByRole('switch', { name: 'Réduire les animations' }).check();
  await button(panel, 'Terminé').click();
  await panel.waitFor({ state: 'hidden' });
  await main(phone).getByRole('link', { name: 'Temps de passage', exact: true }).click();
  await main(phone).getByRole('heading', { level: 1, name: /Temps de passage/i }).waitFor();
  await main(phone).getByRole('link', { name: 'Voir le résultat', exact: true }).waitFor();
}

/** Changes the device preference and waits until the shell has redrawn for it. */
async function motion(page, reduced) {
  await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await page.locator(reduced ? 'body[data-reduced]' : 'body:not([data-reduced])').waitFor();
}

/** The Pause button goes away when motion is reduced. Focus must land somewhere safe and visible. */
async function replayMotion(browser) {
  const page = await open(browser, { width: 320, height: 640, mobile: true });
  const stays = async (label) => {
    await page.clock.runFor(15000);
    assert.equal(new URL(page.url()).hash, '#replay', `${label} must not open Results`);
  };
  const card = (label) => main(page).getByText(label, { exact: true }).waitFor();
  await page.clock.install();
  await visit(page, 'replay');
  const onward = (reduced) => main(page).getByRole('link', {
    name: reduced ? 'View result' : 'Skip to result', exact: true,
  });
  await onward(false).focus();
  for (const reduced of [true, false]) {
    await motion(page, reduced);
    assert(await focused(onward(reduced)), `The result link must keep focus when reduced motion becomes ${reduced}`);
    assert.equal(await onward(reduced).getAttribute('href'), '#results');
  }
  await page.clock.runFor(3600);
  await card('Split 2');
  await button(main(page), 'Pause').press('Enter');
  for (const label of ['Resume', 'Pause']) {
    const control = button(main(page), label);
    if (label === 'Pause') await button(main(page), 'Resume').press('Enter');
    assert(await focused(control));
    await motion(page, true);
    await headingFocused(page);
    const inView = await main(page).getByRole('heading', { level: 1 }).evaluate((el) => {
      const { top, bottom } = el.getBoundingClientRect();
      return top >= 0 && bottom <= innerHeight;
    });
    assert(inView, `The heading must be on screen after ${label} goes away`);
    await stays('Reduced motion');
    if (label === 'Resume') await capture(page, 'motion-reduced-320');
    await motion(page, false);
    await control.waitFor();
    await card('Split 2');
    if (label === 'Resume') {
      await stays('A paused replay');
      await card('Split 2');
    }
  }
  await page.clock.runFor(3600);
  await card('Split 3');
}

async function replay(browser) {
  const page = await open(browser);
  const card = (label) => main(page).getByText(label, { exact: true });
  await page.clock.install();
  await visit(page, 'home');
  await main(page).getByRole('link', { name: 'Watch replay' }).click();
  await page.waitForURL(`${start}#replay`);
  await card('Split 1').waitFor();
  await card('Mock data').waitFor();
  await button(main(page), 'Pause').click();
  await page.clock.runFor(15000);
  await card('Split 1').waitFor();
  await capture(page, 'paused');
  await button(main(page), 'Resume').click();
  await page.clock.runFor(3600);
  await card('Split 2').waitFor();
  await button(page, 'Settings').click();
  await page.clock.runFor(15000);
  assert.equal(new URL(page.url()).hash, '#replay', 'The replay must wait while Settings is open');
  await page.keyboard.press('Escape');
  await card('Split 2').waitFor();
  for (const label of ['Split 3', 'Finish']) {
    await page.clock.runFor(3600);
    await card(label).waitFor();
  }
  await page.clock.runFor(3600);
  await page.waitForURL(`${start}#results`);
  await main(page).getByRole('heading', { level: 1, name: /Cup result/ }).waitFor();
  await headingFocused(page);
  await card('Mock data').waitFor();
  const rows = main(page).getByRole('table').locator('tbody tr');
  assert.equal(await rows.count(), 4);
  assert.match(await rows.last().textContent(), /Finish[\s\S]*01:08\.420/);
  await capture(page, 'results-after-autoplay');
  await main(page).getByRole('link', { name: 'Replay', exact: true }).click();
  await page.waitForURL(`${start}#replay`);
  await card('Split 1').waitFor();
  await main(page).getByRole('link', { name: 'Skip to result' }).click();
  await main(page).getByRole('link', { name: 'Arcade home' }).click();
  await page.waitForURL(`${start}#home`);
  await replayMotion(browser);
}

/** Counts tiles whose drawing is faded, and tiles faded as a whole, which would fade their focus ring. */
async function faded(page) {
  return page.evaluate(async () => {
    const fades = document.getAnimations().filter((each) => each.effect.getTiming().iterations !== Infinity);
    await Promise.allSettled(fades.map((each) => each.finished));
    const cells = [...document.querySelectorAll('[role="gridcell"]')];
    const count = (nodes) => nodes.filter((node) => getComputedStyle(node).opacity !== '1').length;
    return { drawings: count(cells.map((cell) => cell.querySelector('svg'))), tiles: count(cells) };
  });
}

/** The selected tile must be whole inside the board's own scroll area. Reads only, never scrolls. */
async function selectedInView(page, when) {
  const state = await page.locator('.pt-view').evaluate((view) => {
    const tile = view.querySelector('[role="gridcell"][aria-selected="true"]');
    const outer = view.getBoundingClientRect();
    const { left, top, right, bottom } = tile.getBoundingClientRect();
    // The client box leaves out borders and scrollbars, which would hide a tile.
    const x = outer.left + view.clientLeft;
    const y = outer.top + view.clientTop;
    return {
      name: tile.getAttribute('aria-label'),
      tile: { left, top, right, bottom },
      view: { left: x, top: y, right: x + view.clientWidth, bottom: y + view.clientHeight },
      scroll: { left: view.scrollLeft, top: view.scrollTop, width: view.scrollWidth, height: view.scrollHeight },
    };
  });
  const { tile, view } = state;
  assert.match(state.name, /row 8, column 12$/);
  assert(tile.left >= view.left - 1 && tile.top >= view.top - 1 && tile.right <= view.right + 1 && tile.bottom <= view.bottom + 1,
    `The selected tile is out of view ${when}: ${JSON.stringify(state)}`);
}

async function studio(browser) {
  const page = await open(browser);
  await visit(page, 'tiles');
  const grid = page.getByRole('grid');
  const selected = grid.getByRole('gridcell', { selected: true });
  const board = (label) => page.getByRole('grid', { name: label, exact: true }).waitFor();
  // The zoom level is also a status by role, so match the attribute.
  const announced = () => page.locator('main [role="status"]').textContent();
  await page.locator('.pt-intro').getByText('Display only', { exact: true }).waitFor();
  await button(page, 'View mosaic').click();
  assert.equal(await page.evaluate(() => document.activeElement.matches('h3') && document.activeElement.textContent), 'Prism Grotto');
  await button(page, 'Next mosaic').click();
  await board('Sunken Sun');
  await page.getByText('Sunken Sun is on the board.').waitFor({ state: 'attached' });
  await button(page, 'Previous mosaic').click();
  await button(page, 'Previous mosaic').click();
  await board('Moonglass Atrium');
  assert.equal(await announced(), 'Moonglass Atrium is on the board.');
  await button(page, 'View mosaic').click();
  await board('Prism Grotto');
  assert.equal(await announced(), '', 'The title button must clear the old announcement');
  await button(page, 'Previous mosaic').click();
  assert.equal(await announced(), 'Moonglass Atrium is on the board.');
  await button(page, 'Velvet Lagoon').click();
  await board('Velvet Lagoon');
  assert.equal(await announced(), '', 'A gallery card must clear the old announcement');
  assert.equal(await button(page, 'Velvet Lagoon').getAttribute('aria-current'), 'true');

  const closeUp = page.getByRole('region', { name: 'Close-up' });
  await grid.getByRole('gridcell', { name: /row 1, column 1$/ }).click();
  await closeUp.getByText('Row 1, column 1', { exact: true }).waitFor();
  await page.keyboard.press('ArrowLeft');
  assert.match(await selected.getAttribute('aria-label'), /row 1, column 1$/, 'The edge must hold');
  await page.keyboard.press('Control+End');
  assert.match(await selected.getAttribute('aria-label'), /row 8, column 12$/);
  assert(await focused(selected));

  const zoom = page.getByRole('group', { name: 'Zoom' });
  for (const level of ['150%', '200%', '300%']) {
    await button(zoom, 'Zoom in').click();
    await zoom.getByText(level, { exact: true }).waitFor();
    await selectedInView(page, `at ${level}`);
  }
  assert.equal(await button(zoom, 'Zoom in').getAttribute('aria-disabled'), 'true');
  await selectedInView(page, 'before the capture');
  // Not full-page: that changes the board's scroll position, so it would not show what a player sees.
  await capture(page, 'zoomed', false);
  await selectedInView(page, 'after the capture');
  for (const size of [{ width: 768, height: 1024 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(size);
    // Let the page lay out and react to its new size.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await zoom.getByText('300%', { exact: true }).waitFor();
    await selectedInView(page, `after resizing to ${size.width}x${size.height}`);
  }
  await button(zoom, 'Fit the whole mosaic').click();
  await zoom.getByText('100%', { exact: true }).waitFor();
  await button(page, 'Spotlight this shape').click();
  assert.equal(await button(page, 'Spotlight this shape').getAttribute('aria-pressed'), 'true');
  const palette = page.getByRole('region', { name: 'Tile palette' });
  await button(palette, 'Radiant sun').click();
  await closeUp.getByText('From the palette', { exact: true }).waitFor();
  await closeUp.getByText('Radiant sun', { exact: true }).waitFor();
  assert.equal(await selected.count(), 0, 'A palette sample must clear the board selection');
  assert.deepEqual(await faded(page), { drawings: 0, tiles: 0 }, 'With no matching tile, the board must stay visible');
  await capture(page, 'spotlight-no-match');

  await button(palette, 'Faceted star').click();
  const others = await grid.getByRole('gridcell').count() - await grid.getByRole('gridcell', { name: /^Faceted star/ }).count();
  assert.deepEqual(await faded(page), { drawings: others, tiles: 0 }, 'Only the other drawings must fade');
  const current = page.locator('[role="gridcell"]:focus');
  for (let i = 0; i < 40 && !await current.count(); i++) await page.keyboard.press('Shift+Tab');
  assert.doesNotMatch(await current.getAttribute('aria-label'), /^Faceted star/, 'This check needs a tile that does not match');
  assert.notEqual(await current.evaluate((el) => getComputedStyle(el, '::after').outlineStyle), 'none', 'The tile must show focus');
  assert.deepEqual(await faded(page), { drawings: others, tiles: 0 }, 'The focus ring must keep its full strength');
  await capture(page, 'spotlight-keyboard-return');
  assert.match(await announced(), /^Faceted star, /);
  await page.keyboard.press('Enter');
  assert.equal(await selected.count(), 1);
  assert.equal(await announced(), '', 'Choosing a tile must clear the palette announcement');
}

async function profile(browser) {
  const page = await open(browser);
  const club = main(page);
  const says = (text) => club.getByRole('status').filter({ hasText: text }).waitFor();
  const privacy = club.getByRole('region', { name: 'Privacy' });
  const saved = club.getByRole('region', { name: 'Switch profile' });
  await visit(page, 'standings');
  assert.equal(await club.getByRole('navigation').count(), 0, 'The header already links to both Club screens');
  await club.getByText('Demo only.', { exact: true }).waitFor();
  assert.equal(await club.getByRole('rowheader').count(), 8);
  await club.getByRole('rowheader', { name: /Pip/ }).waitFor();
  await button(club, 'Choose a demo profile').click();
  await page.waitForURL(`${start}#profile`);
  await club.getByRole('radio', { name: 'Fern' }).check();
  await button(club, 'Create profile').click();
  await says('Fern is ready. The profile is private.');
  await privacy.getByText('Private player', { exact: true }).waitFor();
  await privacy.getByRole('switch').check();
  await privacy.getByText('Fern', { exact: true }).waitFor();

  await button(club, 'Add a profile').click();
  await button(club, 'Cancel').click();
  assert(await focused(button(club, 'Add a profile')), 'Cancel must return focus');
  await button(club, 'Add a profile').click();
  assert(await club.getByRole('radio', { name: /^Fern/ }).isDisabled(), 'A saved name must be taken');
  await club.getByRole('radio', { name: 'Luma' }).check();
  await button(club, 'Create profile').click();
  await says('Luma is ready. The profile is private.');
  await saved.getByRole('button', { name: /Fern/ }).click();
  await says('You are now using Fern.');
  await button(club, 'Delete Fern').click();
  assert(await focused(button(club, 'Keep Fern')), 'Confirmation must start on the safe choice');
  await capture(page, 'delete-confirmation');
  await button(club, 'Keep Fern').click();

  await page.reload();
  await button(club, 'Reset Fern').waitFor();
  assert.equal(await saved.getByRole('listitem').count(), 2, 'Both profiles must survive a reload');
  assert(await privacy.getByRole('switch').isChecked());
  await capture(page, 'kept-after-reload');
  const other = await page.context().newPage();
  await visit(other, 'profile');
  await main(other).getByText('Guest', { exact: true }).waitFor();
  await capture(other, 'another-tab-is-guest');
  await other.close();

  await nav(page).getByRole('link', { name: 'Standings' }).click();
  await club.getByRole('rowheader', { name: /Fern/ }).waitFor();
  await button(club, 'Manage profile').click();
  await page.waitForURL(`${start}#profile`);
  await button(club, 'Browse as a guest').click();
  await says('You are browsing as a guest.');
  await nav(page).getByRole('link', { name: 'Standings' }).click();
  await club.getByRole('rowheader', { name: /Pip/ }).waitFor();
  assert.equal(await club.getByRole('rowheader', { name: /Fern/ }).count(), 0);
}

// Solid-colour text on each screen. Gradient and outlined titles need a look at the screenshots.
const TEXT = {
  home: ['.cup-demo', '.cup-primary [data-copy]', '.cup-button:not(.cup-primary) [data-copy]', '.cup-time dt [data-copy]', '.cup-time dd', '.cup-comparison'],
  replay: ['.pc-kicker', '.pc-health', '.pc-action[href="#results"]'],
  results: ['.pc-medal', '.pc-record p:first-child', '.pc-time', '.pc-record .pc-gap b', '.pc-previous', '.pc-primary', '.pc-action:not(.pc-primary)'],
  tiles: ['.pt-cup', '.pt-intro .pt-badge', '.pt-lead', '.pt-intro .pt-main', '.pt-pick[aria-current="true"]', '.pt-card:first-child .pt-caption p'],
  standings: ['.c-kind', '.c-hero-text h1', '.c-hero-text p', '.c-gain span'],
  profile: ['.c-kind', '.c-hero-text h1', '.c-hero-text p', '.c-badge-name', '.c-badge-state'],
};

/** Runs in the page: WCAG contrast of the CSS text colour against the pixels behind its glyphs. */
async function measure(el, shots) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const pixels = [];
  for (const shot of shots) {
    const image = new Image();
    image.src = `data:image/png;base64,${shot}`;
    await image.decode();
    [canvas.width, canvas.height] = [image.width, image.height];
    context.drawImage(image, 0, 0);
    pixels.push(context.getImageData(0, 0, canvas.width, canvas.height).data);
  }
  const luminance = (rgb) => rgb
    .map((value) => value / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0.05);
  const style = getComputedStyle(el);
  const colour = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(style.webkitTextFillColor)?.slice(1).map(Number);
  if (!colour) return { count: 0 };
  const size = parseFloat(style.fontSize);
  const needed = size >= 24 || (size >= 56 / 3 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
  let count = 0;
  let lowest = Infinity;
  for (const node of el.childNodes) {
    if (node.nodeType !== Node.TEXT_NODE || !node.data.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const box of range.getClientRects()) {
      for (let y = Math.max(0, Math.floor(box.top)); y < Math.min(canvas.height, box.bottom); y++) {
        for (let x = Math.max(0, Math.floor(box.left)); x < Math.min(canvas.width, box.right); x++) {
          const at = (y * canvas.width + x) * 4;
          const [drawn, behind] = pixels.map((data) => [...data.subarray(at, at + 3)]);
          // Keep solid glyph interiors: drawn in the text colour, and different without the text.
          if (colour.some((value, i) => Math.abs(drawn[i] - value) > 24)) continue;
          if (colour.every((_, i) => Math.abs(drawn[i] - behind[i]) < 8)) continue;
          const [a, b] = [luminance(colour), luminance(behind)];
          lowest = Math.min(lowest, Math.max(a, b) / Math.min(a, b));
          count++;
        }
      }
    }
  }
  return { count, lowest, needed };
}

async function contrast(page, selector) {
  const target = page.locator(`main ${selector}`).first();
  await target.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const shots = [];
  for (const fill of ['', '-webkit-text-fill-color: transparent !important;']) {
    const style = `main ${selector} { text-shadow: none !important; ${fill} }`;
    shots.push((await page.screenshot({ scale: 'css', animations: 'disabled', style })).toString('base64'));
  }
  const { count, lowest, needed } = await target.evaluate(measure, shots);
  if (count < 10) return `REVIEW ${selector}: too few solid pixels to measure`;
  return `${lowest < needed ? 'FAIL' : 'ok'} ${selector}: ${lowest.toFixed(2)}, needs ${needed}`;
}

/** Runs in the page: remembers how each control looks at rest, before anything has focus. */
function prepare() {
  const host = (el) => el.closest('label, .pt-card') ?? el;
  const ring = (el) => [el, host(el)].flatMap((node) => [null, '::after'].map((part) => {
    const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(node, part);
    return outlineStyle === 'none' || outlineWidth === '0px' ? '' : outlineStyle + outlineWidth + outlineColor;
  })).join('|');
  const controls = [...document.querySelectorAll('a[href], button, input, select, [tabindex="0"]')]
    .filter((el) => el.tabIndex >= 0 && !el.disabled && el.checkVisibility());
  const label = (el) => (el.ariaLabel || el.labels?.[0]?.innerText || el.innerText || '').trim().replace(/\s+/g, ' ');
  const resting = new Map(controls.map((el) => [el, ring(el)]));
  const seen = new Set();
  window.probe = {
    small: controls.filter((el) => !el.matches('.arcade-skip')).flatMap((el) => {
      const { width, height } = host(el).getBoundingClientRect();
      return Math.min(width, height) < 24 ? [`${label(el)} is ${Math.round(width)}x${Math.round(height)}`] : [];
    }),
    unnamed: controls.filter((el) => !label(el)).map((el) => el.outerHTML.slice(0, 80)),
    stop() {
      const el = document.activeElement;
      if (el === document.body || seen.has(el)) return null;
      seen.add(el);
      const now = ring(el);
      const box = host(el).getBoundingClientRect();
      return {
        name: label(el),
        ring: now !== resting.get(el) && now.replaceAll('|', '') !== '',
        visible: box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth,
      };
    },
    // One stop covers a whole radio group.
    missed: () => controls.filter((el) => ![...seen].some((other) => other === el ||
      (el.type === 'radio' && other.type === 'radio' && other.name === el.name))).map(label),
  };
}

async function a11y(browser) {
  const problems = [];
  const report = [];
  const screens = ['home', 'replay', 'results', ...(variant === 'composed' ? ['tiles', 'standings', 'profile'] : [])];
  for (const width of [320, 1280]) {
    const first = await open(browser, { width, height: width === 320 ? 640 : 800, mobile: width === 320, reduced: true });
    for (const hash of screens) {
      const label = `${hash}-${width}`;
      const page = await first.context().newPage();
      const note = (line, wrong) => {
        report.push(`${label} ${line}`);
        if (wrong) problems.push(`${label} ${line}`);
      };
      await visit(page, hash);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 0) note(`scrolls sideways by ${wide}px`, true);
      if (await page.getByRole('heading', { level: 1 }).count() !== 1) note('needs exactly one h1', true);

      await page.evaluate(prepare);
      const { small, unnamed } = await page.evaluate(() => ({ small: probe.small, unnamed: probe.unnamed }));
      for (const item of small) note(`target under 24px: ${item}`, true);
      for (const item of unnamed) note(`control without a name: ${item}`, true);
      const stops = [];
      for (let i = 0; i < 100; i++) {
        await page.keyboard.press('Tab');
        const stop = await page.evaluate(() => probe.stop());
        if (!stop) break;
        stops.push(stop.name);
        if (!stop.ring) note(`no focus outline: ${stop.name}`, true);
        if (!stop.visible) note(`focused off screen: ${stop.name}`, true);
      }
      note(`tab order: ${stops.join(' > ')}`, stops[0] !== 'Skip to content');
      for (const item of await page.evaluate(() => probe.missed())) note(`not reached by Tab: ${item}`, true);

      for (const selector of TEXT[hash]) {
        const line = await contrast(page, selector);
        note(`contrast ${line}`, line.startsWith('FAIL'));
      }
      await capture(page, label);
      await page.emulateMedia({ forcedColors: 'active' });
      await capture(page, `${label}-forced-colors`);
      await page.close();
    }
    await first.context().close();
  }
  await writeFile(join(out, 'report.txt'), report.join('\n') + '\n');
  assert.deepEqual(problems, []);
}

const probes = { shell, replay, studio, profile, a11y };
assert(Object.hasOwn(probes, name), `Unknown probe ${name}`);
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
try {
  await probes[name](browser);
  assert.deepEqual(failures, []);
} catch (error) {
  const pages = browser.contexts().flatMap((context) => context.pages());
  await pages.at(-1)?.screenshot({ path: join(out, 'failure.png') }).catch(() => {});
  for (const failure of failures) console.error(failure);
  throw error;
} finally {
  await browser.close();
}
console.log('passed', name);
