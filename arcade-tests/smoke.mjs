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
  if (screenshots) await page.screenshot({ path: join(screenshots, label + '.png'), fullPage: true });
  console.log('ok', label);
}

function link(page, hash, name = /\S/) {
  return page.getByRole('link', { name }).and(page.locator(`[href$="#${hash}"]:visible`)).first();
}

async function follow(page, hash) {
  const heading = page.getByRole('main').getByRole('heading', { level: 1 });
  const previous = await heading.innerText();
  await link(page, hash).click();
  await page.waitForURL(`**#${hash}`);
  await heading.filter({ hasNotText: previous }).waitFor();
}

async function shell(page, variant, narrow) {
  const prefix = variant + (narrow ? '-narrow' : '-wide');
  await page.goto(new URL(variant === 'solo' ? '?solo#home' : '#home', base).href);
  await page.getByRole('navigation', { name: /\S/ }).first().waitFor();
  await page.locator('html[lang|="en"]').waitFor();
  await checkView(page, prefix + '-home');

  const replay = link(page, 'replay', /watch replay/i);
  await replay.waitFor();
  const focused = () => replay.evaluate(el => el === document.activeElement);
  for (let i = 0; i < 24 && !await focused(); i++) {
    await page.keyboard.press('Tab');
  }
  assert(await focused(), 'Tab must reach Watch replay');
  await page.keyboard.press('Enter');
  await page.waitForURL('**#replay');
  const skip = page.getByRole('button', { name: /skip to result/i }).or(link(page, 'results', /skip to result/i));
  await skip.waitFor();
  await checkView(page, prefix + '-replay');
  await skip.click();
  await page.waitForURL('**#results');
  await page.getByRole('heading', { level: 1, name: /results?/i }).waitFor();
  await checkView(page, prefix + '-results');

  for (const hash of ['tiles', 'standings', 'profile']) {
    await follow(page, 'home');
    await follow(page, hash);
    await checkView(page, prefix + '-' + hash);
    if (variant === 'composed' && hash !== 'standings') await selectOption(page, prefix + '-' + hash);
  }
  await follow(page, 'home');
  const french = page.getByRole('button', { name: /français|french|^fr$/i });
  if (!await french.isVisible()) await page.getByRole('button', { name: /settings/i }).click();
  await french.click();
  await page.locator('html[lang|="fr"]').waitFor();
  await link(page, 'replay', /voir|regarder|revoir/i).waitFor();
  await checkView(page, prefix + '-fr');
}

async function standalone(page, variant) {
  await page.goto(new URL(variant + '/index.html', base).href);
  await checkView(page, variant);
  if (variant === 'club') await follow(page, 'profile');
  await selectOption(page, variant);
}

async function selectOption(page, label) {
  const main = page.getByRole('main');
  const choice = main.getByRole('button', { name: /\S/, pressed: false })
    .or(main.getByRole('radio', { name: /\S/, checked: false })).first();
  const selected = main.getByRole('button', { pressed: true }).or(main.getByRole('radio', { checked: true }));
  const labels = () => selected.evaluateAll(nodes => nodes.map(n => n.ariaLabel || n.innerText || n.value));
  const before = await labels();
  await choice.click();
  await selected.first().waitFor();
  assert.notDeepEqual(await labels(), before, label + ' selection must change');
  await checkView(page, label + '-selected');
}

const browser = await chromium.launch();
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
