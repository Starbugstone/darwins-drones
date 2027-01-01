import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const scripts = [
  'workshop-preview/colours.js',
  'workshop-preview/portrait.js',
  'profile-preview/profile.js',
  'workshop-preview/workshop.js',
  'replay-preview/replay.js',
  'presentation-preview/shell.js',
];
const styles = [
  'presentation-preview/shell.css',
  'workshop-preview/workshop.css',
  'profile-preview/profile.css',
  'replay-preview/replay.css',
];
const assets = {
  'arcade/art/mark.svg': 'image/svg+xml',
  'arcade/art/grotto.svg': 'image/svg+xml',
  'arcade/art/pip.webp': 'image/webp',
  'arcade/fonts/exo-2-latin-900-italic.woff2': 'font/woff2',
  'arcade/fonts/manrope-latin-wght-normal.woff2': 'font/woff2',
};
const licenses = ['arcade/fonts/exo-2-LICENSE.txt', 'arcade/fonts/manrope-LICENSE.txt'];

function input(name, encoding = 'utf8') {
  // Check each component so even a redirected source directory is rejected.
  let path = root;
  for (const part of name.split('/')) {
    path = join(path, part);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) throw new Error(`Missing ${name}. Assemble all three reviewed panels first.`);
    if (stat.isSymbolicLink()) throw new Error(`Refusing a linked input: ${name}`);
  }
  if (!lstatSync(path).isFile()) throw new Error(`Expected a regular file: ${name}`);
  return readFileSync(path, encoding);
}

function outputPath(args) {
  const [name] = args;
  if (args.length !== 1 || !isAbsolute(name) || extname(name).toLowerCase() !== '.html' || name.endsWith(sep)) {
    throw new Error('Usage: node presentation-preview/compose.mjs <new-absolute-external-HTML-filename.html>');
  }
  const path = join(realpathSync(dirname(name)), basename(name));
  const fromRoot = relative(root, path);
  if (!isAbsolute(fromRoot) && !fromRoot.startsWith('..' + sep)) {
    throw new Error('Choose an output outside the checkout.');
  }
  return path;
}

function compose() {
  const urls = new Map(Object.entries(assets).map(([name, mime]) =>
    ['../' + name, `data:${mime};base64,${input(name, 'base64')}`]));
  function embed(name) {
    let source = input(name).replace(/\r\n?/g, '\n');
    for (const [path, url] of urls) source = source.replaceAll(path, url);
    if (source.includes('../arcade/')) throw new Error(`Unknown arcade asset in ${name}`);
    return source;
  }

  // Keep each classic script separate. Hash the exact inline text parsed by HTML.
  const hashes = [];
  const js = scripts.map(name => {
    const source = embed(name);
    if (/<\/script/i.test(source)) throw new Error(`Unsafe inline script delimiter in ${name}`);
    const digest = createHash('sha256').update(source).digest('base64');
    hashes.push(`'sha256-${digest}'`);
    return `<script>${source}</script>`;
  }).join('\n');
  const css = styles.map(name => {
    const source = embed(name);
    if (/<\/style/i.test(source)) throw new Error(`Unsafe inline style delimiter in ${name}`);
    return `<style>${source}</style>`;
  }).join('\n');
  const notices = licenses.map(name => input(name)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')).join('\n');
  const parts = { hashes: hashes.join(' '), css, js, notices };
  return embed('presentation-preview/shell.html').replace(/@@(hashes|css|js|notices)@@/g, (_, key) => parts[key]);
}

try {
  const path = outputPath(process.argv.slice(2));
  writeFileSync(path, compose(), { flag: 'wx' });
  console.log(`Created ${path}`);
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'Output already exists. Choose a new filename.' : error.message);
  process.exitCode = 1;
}
