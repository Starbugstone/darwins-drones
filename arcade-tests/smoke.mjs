import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium } from 'playwright';

const [, , url, mode = 'all'] = process.argv;
const modes = ['solo', 'composed', 'tiles', 'club'];
assert(url && (mode === 'all' || modes.includes(mode)),
  'Usage: node smoke.mjs http://127.0.0.1:PORT/ [solo|composed|tiles|club]');
const base = new URL(url);
assert(['http:', 'https:'].includes(base.protocol) &&
  ['127.0.0.1', '[::1]', 'localhost'].includes(base.hostname) &&
  base.href === base.origin + '/', 'Provide a loopback origin without credentials, path, query or hash.');

const screenshots = process.env.ARCADE_SCREENSHOTS;
const failures = new Set();

async function openPage(browser, narrow) {
  const page = await browser.newPage({
    locale: 'en-US', serviceWorkers: 'block',
    viewport: narrow ? { width: 360, height: 800 } : { width: 1280, height: 800 },
    reducedMotion: narrow ? 'reduce' : 'no-preference',
  });
  page.setDefaultTimeout(5000);
  const context = page.context();
  context.on('weberror', error => failures.add(String(error.error())));
  context.on('requestfailed', req => failures.add(`${req.failure()?.errorText} ${req.url()}`));
  context.on('response', res => {
    if (res.status() >= 400) failures.add(`${res.status()} ${res.url()}`);
  });
  await context.routeWebSocket('**/*', socket => {
    failures.add(`Unexpected WebSocket ${socket.url()}`);
    return socket.close();
  });
  await context.route('**/*', async route => {
    const target = route.request().url();
    if (new URL(target).origin !== base.origin) {
      failures.add(`Blocked ${target}`);
      return route.abort();
    }
    // A redirect followed by Chromium could bypass the origin check.
    try {
      const response = await route.fetch({ maxRedirects: 0 });
      if (response.status() < 300 || response.status() >= 400) {
        await route.fulfill({ response });
        return;
      }
      failures.add(`Unexpected redirect ${target}`);
    } catch (error) {
      failures.add(String(error));
    }
    return route.abort();
  });
  return page;
}

async function capture(page, label, fullPage = true) {
  if (screenshots) {
    await page.screenshot({ path: join(screenshots, label + '.png'), fullPage, animations: 'disabled' });
  }
}

async function checkView(page, label) {
  await page.getByRole('main').getByRole('heading', { level: 1, name: /\S/ }).waitFor();
  const issues = await page.evaluate(async () => {
    const errors = [];
    await document.fonts.ready;
    await Promise.all([...document.images].map(async image => {
      image.loading = 'eager';
      try { await image.decode(); }
      catch { errors.push(`Broken image ${image.currentSrc || image.src}`); }
    }));
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) errors.push(`Width ${root.scrollWidth} > ${root.clientWidth}`);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches &&
        document.getAnimations().some(a => a.playState === 'running' && a.effect.getTiming().iterations === Infinity)) {
      errors.push('Continuous animation with reduced motion enabled');
    }
    return errors;
  });
  assert.deepEqual([...failures, ...issues], [], label);
  await capture(page, label);
  console.log('ok', label);
}

const button = (root, name) => root.getByRole('button', { name, exact: true });
const link = (root, name) => root.getByRole('link', { name, exact: true });
const focused = locator => locator.evaluate(el => el === document.activeElement);

async function checkHome(page, label, french = false) {
  const main = page.getByRole('main');
  await main.getByRole('heading', { level: 1, name: /^Darwin[’']s Drones$/i }).waitFor();
  const comparison = french ? 'sur l’ancien record' : 'vs previous best';
  const labels = french
    ? ['Grotte des prismes', 'Course de démo de Pip', 'Record perso', 'Temps gagné', comparison]
    : ['Prism Grotto', 'Pip’s demo run', 'Personal best', 'Time saved', comparison];
  for (const text of labels) await main.getByText(text, { exact: true }).waitFor();
  await main.locator('.cup-demo + .cup-actions').waitFor();
  await link(main, french ? 'Résultat' : 'Run result').waitFor();
  const spoken = await main.locator('.cup-gain').ariaSnapshot();
  const previous = french
    ? 'par rapport à l’ancien record de 01:09,670'
    : 'compared with the previous best of 01:09.670';
  assert(spoken.includes(previous), spoken);
  assert.equal(spoken.match(/previous best|ancien record/gi)?.length, 1, spoken);
  assert.equal(spoken.match(/01:09[.,]670/g)?.length, 1, spoken);
  await checkView(page, label);
}

async function checkPilot(main, fernAvatar) {
  const pip = 'img[src$="/pip.webp"]';
  await main.locator(`.cup-pip ${pip}`).waitFor();
  const pilot = main.locator('.cup-pilot');
  await pilot.getByText(fernAvatar ? 'Fern' : 'Pip', { exact: true }).waitFor();
  await main.getByText(fernAvatar ? 'Fern’s demo run' : 'Pip’s demo run', { exact: true }).waitFor();
  const badge = pilot.locator('.cup-portrait');
  if (!fernAvatar) return badge.locator(`${pip}:only-child`).waitFor();
  const avatar = badge.locator('svg[aria-hidden="true"]:only-child');
  await avatar.waitFor();
  assert.equal(await avatar.innerHTML(), fernAvatar, 'Pilot badge should match Fern’s standings portrait');
}

async function settings(page, narrow, prefix) {
  const size = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  const before = await size();
  await button(page, 'Settings').press('Enter');
  const dialog = page.getByRole('dialog');
  const language = dialog.getByRole('combobox', { name: 'Language' });
  assert(await focused(language), 'Settings should focus Language');
  const reduced = dialog.getByRole('switch', { name: /Reduce motion/ });
  assert.equal(await reduced.isDisabled(), narrow);
  assert.equal(await reduced.isChecked(), narrow);
  await page.keyboard.press('Tab');
  assert(await focused(dialog.getByRole('switch', { name: 'Larger interface' })));
  await page.keyboard.press('Space');
  assert(await size() > before, 'Larger interface must increase the type size');
  await language.selectOption('fr');
  if (narrow) {
    assert(await dialog.getByRole('switch', { name: 'Interface agrandie' }).isChecked());
    assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth), 'French settings overflow');
    await capture(page, prefix + '-fr-large-settings', false);
  }
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert(await focused(button(page, 'Paramètres')), 'Escape should return focus to Settings');
  await page.locator('html[lang="fr"]').waitFor();
  await link(page, narrow ? 'Temps de passage' : 'Voir la rediffusion').waitFor();
  await checkHome(page, prefix + '-fr-large', true);
}

async function studio(page, prefix) {
  await checkView(page, prefix + '-tiles');
  // Playwright's text snapshot omits descriptions. Check the heading Chromium exposes on entry.
  const session = await page.context().newCDPSession(page);
  try {
    const { nodes } = await session.send('Accessibility.getFullAXTree');
    const heading = nodes.find(node => node.role?.value === 'heading' &&
      node.properties.some(prop => prop.name === 'level' && prop.value.value === 1));
    assert.equal(heading?.name?.value, 'Prism Grotto');
    assert.equal(heading.description?.value, 'Display only');
    if (prefix !== 'standalone') assert(await focused(page.getByRole('heading', { level: 1 })));
    console.log(prefix, 'Studio h1', heading.name.value, 'description', heading.description.value);
  } finally {
    await session.detach();
  }
  await button(page, 'Sunken Sun').click();
  const grid = page.getByRole('grid', { name: 'Sunken Sun' });
  await grid.getByRole('gridcell', { selected: true }).press('Control+Home');
  await page.keyboard.press('ArrowRight');
  await grid.getByRole('gridcell', { selected: true, name: /row 1, column 2$/ }).waitFor();
  await checkView(page, prefix + '-selected');
}

async function cycleMotion(page, check) {
  const original = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  for (const reduce of [!original, original]) {
    await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
    await page.waitForFunction(value => document.body.hasAttribute('data-reduced') === value, reduce);
    await check();
  }
}

async function createProfile(page, prefix, menu) {
  const club = page.getByRole('main');
  await club.getByRole('rowheader', { name: /Pip/ }).waitFor();
  if (menu) assert.equal(await page.getByRole('navigation').count(), 1, 'Duplicate standings navigation');
  await checkView(page, prefix + '-standings');
  await button(club, menu ? 'Choose a demo profile' : 'Profile').click();
  if (menu) await page.waitForURL(base.href + '#profile');
  const fern = club.getByRole('radio', { name: 'Fern' });
  await fern.check();
  if (menu) {
    assert.equal(await page.getByRole('navigation').count(), 1, 'Duplicate profile navigation');
    await cycleMotion(page, async () => {
      assert(await fern.isChecked(), 'Changing device motion preference cleared the draft name');
    });
  }
  await club.getByRole('radio', { name: 'Gecko' }).check();
  await button(club, 'Create profile').click();
  const privacy = club.getByRole('switch', { name: /Show my name/ });
  assert.equal(await privacy.isChecked(), false);
  await privacy.check();
  await checkView(page, prefix + '-profile');
  if (menu) await menu('standings');
  else await button(club, 'Standings').click();
  await club.getByRole('rowheader', { name: /Fern/ }).waitFor();
}

async function checkDeleteFocus(page) {
  const club = page.getByRole('main');
  const trigger = button(club, 'Delete Fern');
  await button(club, 'Reset Fern').press('Tab');
  assert(await focused(trigger), 'Tab should reach Delete Fern');
  await page.keyboard.press('Enter');
  assert(await focused(button(club, 'Keep Fern')), 'Confirmation should focus Keep Fern');
  await cycleMotion(page, async () => {
    assert(await club.getByRole('group', { name: /Delete Fern/ }).isHidden(), 'Confirmation stayed open');
    assert(await focused(trigger), 'Motion change should restore focus to Delete Fern');
    assert(await club.getByRole('radio', { name: 'Gecko' }).isChecked(), 'Avatar changed');
    assert(await club.getByRole('switch', { name: /Show my name/ }).isChecked(), 'Privacy changed');
  });
}

async function clearProfile(page) {
  const club = page.getByRole('main');
  assert(await club.getByRole('radio', { name: 'Gecko' }).isChecked());
  await button(club, 'Reset Fern').click();
  assert(await club.getByRole('radio', { name: 'Lamp bot' }).isChecked());
  assert.equal(await club.getByRole('switch', { name: /Show my name/ }).isChecked(), false);
  await button(club, 'Delete Fern').click();
  await button(club.getByRole('group', { name: /Delete Fern/ }), 'Delete Fern').click();
  await club.getByText('Guest', { exact: true }).waitFor();
  assert(await club.getByRole('radio', { name: 'Fern' }).isEnabled());
}

async function shell(page, variant, narrow) {
  const prefix = variant + (narrow ? '-narrow' : '-wide');
  const composed = variant === 'composed';
  const start = base.href + (composed ? '' : '?solo');
  const main = page.getByRole('main');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  async function menu(hash) {
    const name = hash === 'standings' ? /^Standings$/ : /\S/;
    const item = nav.getByRole('link', { name }).and(page.locator(`[href="#${hash}"]`));
    await item.click();
    await page.waitForURL(start + '#' + hash);
    await item.and(page.locator('[aria-current="page"]')).waitFor();
  }
  await page.goto(start + '#home');
  await nav.waitFor();
  await page.locator('html[lang="en"]').waitFor();
  assert.equal(await nav.getByRole('link').count(), composed ? 4 : 1);
  await checkHome(page, prefix + '-home');

  if (composed) {
    await checkPilot(main);
    await menu('tiles');
    await studio(page, prefix);
    await menu('standings');
    await createProfile(page, prefix, menu);
    const fern = main.getByRole('rowheader', { name: /Fern/ });
    const avatar = await fern.locator('svg[aria-hidden="true"]').innerHTML();
    await menu('home');
    await checkPilot(main, avatar);
    await checkView(page, prefix + '-personalized');
  }

  const replay = link(main, narrow ? 'Split times' : 'Watch replay');
  for (let i = 0; i < 12 && !await focused(replay); i++) await page.keyboard.press('Tab');
  assert(await focused(replay), 'Tab must reach the primary home action');
  await page.keyboard.press('Enter');
  await page.waitForURL(start + '#replay');
  const onward = link(main, narrow ? 'View result' : 'Skip to result');
  await onward.waitFor();
  if (narrow) {
    await main.getByRole('heading', { level: 1, name: /Split times/i }).waitFor();
    const table = main.getByRole('table', { name: 'Split times', exact: true });
    await table.waitFor();
    assert.equal(await table.locator('tbody tr').count(), 4);
    assert.equal(await button(main, 'Pause').count(), 0);
  } else {
    await main.getByRole('heading', { level: 1, name: /Cup replay/i }).waitFor();
    await button(main, 'Pause').click();
    await button(page, 'Settings').click();
    await page.getByRole('switch', { name: 'Particles' }).uncheck();
    await page.keyboard.press('Escape');
    await button(main, 'Resume').waitFor();
  }
  assert.match(await main.innerText(), composed ? /\bFern\b/i : /\bPip\b/i);
  await main.locator('.pc-name').getByText(composed ? 'Profile · Fern' : 'Pip', { exact: true }).waitFor();
  await main.getByRole('img', { name: /^Pip, an amber star bunny/ }).waitFor();
  await checkView(page, prefix + '-replay');
  await onward.click();
  await page.waitForURL(start + '#results');
  await main.getByRole('heading', { level: 1, name: /result/i }).waitFor();
  await main.getByRole('table').waitFor();
  await main.getByRole('columnheader', { name: composed ? 'Fern' : 'Pip', exact: true }).waitFor();
  await link(main, narrow ? 'Split times' : 'Replay').waitFor();
  await checkView(page, prefix + '-results');

  if (composed) {
    await menu('profile');
    await checkDeleteFocus(page);
    await clearProfile(page);
  }
  await menu('home');
  await replay.waitFor();
  if (composed) await checkPilot(main);
  await settings(page, narrow, prefix);
  await link(main, 'Résultat').click();
  await page.waitForURL(start + '#results');
  await main.getByRole('heading', { level: 1, name: /résultat/i }).waitFor();
  await checkView(page, prefix + '-fr-results');
  if (narrow) {
    await link(main, 'Temps de passage').click();
    await page.waitForURL(start + '#replay');
    await main.getByRole('heading', { level: 1, name: /Temps de passage/i }).waitFor();
    await main.getByRole('table', { name: 'Temps de passage', exact: true }).waitFor();
    await link(main, 'Voir le résultat').click();
    await page.waitForURL(start + '#results');
  }
}

async function standalone(page, variant) {
  await page.goto(new URL(variant + '/index.html', base).href);
  if (variant === 'tiles') return studio(page, 'standalone');
  await createProfile(page, 'standalone');
  await button(page, 'Profile').click();
  await clearProfile(page);
  await checkView(page, 'standalone-guest');
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
try {
  for (const variant of mode === 'all' ? modes : [mode]) {
    const isShell = variant === 'solo' || variant === 'composed';
    for (const narrow of isShell ? [false, true] : [true]) {
      const page = await openPage(browser, narrow);
      if (isShell) await shell(page, variant, narrow);
      else await standalone(page, variant);
      await page.close();
      assert.deepEqual([...failures], []);
    }
  }
} finally {
  await browser.close();
  for (const failure of failures) console.error(failure);
}
