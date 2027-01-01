const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');

function fixture(t) {
  const temp = mkdtempSync(join(tmpdir(), 'dd-compose-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, 'checkout');
  for (const dir of ['workshop-preview', 'profile-preview', 'replay-preview', 'presentation-preview', 'arcade/art', 'arcade/fonts']) {
    mkdirSync(join(root, dir), { recursive: true });
  }
  for (const name of ['compose.mjs', 'shell.html', 'shell.css', 'shell.js']) {
    copyFileSync(join(__dirname, name), join(root, 'presentation-preview', name));
  }
  for (const name of ['art/mark.svg', 'art/grotto.svg', 'art/pip.webp', 'fonts/exo-2-latin-900-italic.woff2',
    'fonts/manrope-latin-wght-normal.woff2', 'fonts/exo-2-LICENSE.txt', 'fonts/manrope-LICENSE.txt']) {
    copyFileSync(join(dirname(__dirname), 'arcade', name), join(root, 'arcade', name));
  }
  function put(path, text) {
    writeFileSync(join(root, path), text);
  }
  function panels() {
    put('workshop-preview/colours.js', 'globalThis.DDColours = {};');
    put('workshop-preview/portrait.js', 'globalThis.DDLook = { url: "../arcade/art/pip.webp" };\r\n');
    put('workshop-preview/workshop.js', 'globalThis.DDWorkshop = {};');
    put('workshop-preview/workshop.css', '.dd-workshop { background: url(../arcade/art/grotto.svg); }');
    put('profile-preview/profile.js', 'globalThis.DDProfile = {};');
    put('profile-preview/profile.css', '.dd-profile { color: white; }');
    put('replay-preview/replay.js', 'globalThis.DDReplay = {};');
    put('replay-preview/replay.css', '.dd-replay { color: cyan; }');
    put('workshop-preview/extra.js', 'do not embed sibling files');
  }
  function run(...args) {
    return spawnSync(process.execPath, [join(root, 'presentation-preview/compose.mjs'), ...args],
      { cwd: temp, encoding: 'utf8' });
  }
  return { root, panels, put, run, output: join(temp, 'Gallery 1.html') };
}

test('absent panels fail with the required path and leave no partial HTML', t => {
  const { run, output } = fixture(t);
  const result = run(output);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Missing workshop-preview\/colours\.js/);
  assert.ok(!existsSync(output));
});

test('one absolute, new, external HTML file only', t => {
  const { root, panels, run, output } = fixture(t);
  panels();
  for (const args of [[], ['relative.html'], [output + '.js'], [output, 'extra']]) {
    assert.match(run(...args).stderr, /Usage/);
  }
  const link = join(dirname(output), 'alias');
  symlinkSync(root, link, 'dir');
  for (const dir of [root, link]) {
    assert.match(run(join(dir, 'inside.html')).stderr, /outside the checkout/);
  }
  assert.ok(!existsSync(join(root, 'inside.html')));
  writeFileSync(output, 'keep');
  const result = run(output);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /already exists/);
  assert.equal(readFileSync(output, 'utf8'), 'keep');
});

test('the offline document is deterministic with all assets, notices and matching script hashes', t => {
  const { panels, run, output, root } = fixture(t);
  panels();
  for (const path of [output, output + '.html']) {
    const result = run(path);
    assert.equal(result.status, 0, result.stderr);
  }
  const html = readFileSync(output, 'utf8');
  assert.ok(html === readFileSync(output + '.html', 'utf8'));
  assert.ok(!/\.\.\/arcade\/|@@\w+@@|do not embed sibling files/.test(html));
  for (const name of ['workshop', 'profile', 'replay']) {
    assert.ok(html.includes(`data-view="${name}" href="#${name}"`));
    assert.ok(html.includes(`id="${name}" hidden`));
  }
  for (const name of ['lang', 'large', 'reduced']) assert.ok(html.includes(`data-setting="${name}"`));
  const embedded = [...html.matchAll(/data:[\w/+.-]+;base64,([A-Za-z0-9+/=]+)/g)].map(match => match[1]);
  for (const file of ['art/mark.svg', 'art/grotto.svg', 'art/pip.webp', 'fonts/exo-2-latin-900-italic.woff2',
    'fonts/manrope-latin-wght-normal.woff2']) {
    assert.ok(embedded.includes(readFileSync(join(root, 'arcade', file), 'base64')), file);
  }
  for (const name of ['exo-2', 'manrope']) {
    const notice = readFileSync(join(root, 'arcade/fonts', name + '-LICENSE.txt'), 'utf8');
    assert.ok(html.includes(notice.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')));
  }
  const policy = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(policy, /default-src 'none'; base-uri 'none'; form-action 'none'; img-src data:; font-src data:/);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 6);
  const hashes = scripts.map(([, source]) => "'sha256-" + createHash('sha256').update(source).digest('base64') + "'");
  assert.equal(policy.split('script-src ')[1], hashes.join(' '));
});

test('rejects unsafe delimiters, unsupported assets and redirected source paths', t => {
  const { panels, put, root, run, output } = fixture(t);
  panels();
  put('profile-preview/profile.js', 'const a = "</ScRiPt>";');
  assert.match(run(output).stderr, /Unsafe inline script/);
  put('profile-preview/profile.js', 'const a = "../arcade/art/unlisted.webp";');
  assert.match(run(output).stderr, /Unknown arcade asset/);
  const path = join(root, 'profile-preview/profile.js');
  rmSync(path);
  symlinkSync(join(root, 'workshop-preview/extra.js'), path);
  assert.match(run(output).stderr, /linked input/);
  assert.ok(!existsSync(output));
});
