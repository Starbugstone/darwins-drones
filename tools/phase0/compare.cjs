'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');
const path = require('node:path');
const { inspect } = require('node:util');

const work = {
  workload: 'synthetic-v1',
  simulatedSecondsPerRun: 120,
  physicsStepsPerRun: 14400,
  decisionsPerRun: 3600,
  sensorRaysPerRun: 79200,
};
const stateFields = ['x', 'y', 'vx', 'vy', 'theta', 'angularVelocity', 'contacts'];

function parseReport(source, text) {
  assert(text?.trim(), `${source}: missing report`);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${source}: expected JSON, received ${text.slice(0, 200)}`);
  }
}

function findDifferences(node, chromium) {
  for (const [source, report] of [['Node', node], ['Chromium', chromium]]) {
    assert.equal(report?.status, 'PASS', `${source}: status must be PASS`);
    assert.equal(report.repeatable, true, `${source}: repeatable must be true`);
    assert(Array.isArray(report.allRunsMs) && report.allRunsMs.length === 6 &&
      report.allRunsMs.every(Number.isFinite), `${source}: allRunsMs must record six runs`);
    assert(report.finalState && typeof report.finalState === 'object' &&
      !Array.isArray(report.finalState), `${source}: finalState must be an object`);
  }

  const differences = [];
  for (const [key, expected] of Object.entries(work)) {
    if (node[key] !== expected || chromium[key] !== expected) {
      differences.push(`${key}: Node ${inspect(node[key])}, Chromium ${inspect(chromium[key])}, ` +
        `expected ${inspect(expected)}`);
    }
  }
  // Require the v1 fields and check any additions on either side as well.
  const fields = new Set([
    ...stateFields, ...Object.keys(node.finalState), ...Object.keys(chromium.finalState),
  ]);
  for (const key of fields) {
    const a = node.finalState[key];
    const b = chromium.finalState[key];
    if (!Number.isFinite(a) || a !== b) {
      differences.push(`finalState.${key}: Node ${inspect(a)}, Chromium ${inspect(b)}`);
    }
  }
  return differences;
}

function requireMatch(differences) {
  if (differences.length) throw new Error(`MISMATCH\n${differences.join('\n')}`);
  return 'MATCH';
}

function compare(node, chromium) {
  return requireMatch(findDifferences(node, chromium));
}

function checkBaseline(node, chromium) {
  const differences = findDifferences(node, chromium);
  // The recorded pair must account for the sole difference.
  if (differences.length === 1 &&
      node.finalState.vy === 0.0018341863844810462 &&
      chromium.finalState.vy === 0.0018341863844810434) {
    return `MISMATCH (known synthetic-v1 difference) ${differences[0]}`;
  }
  return requireMatch(differences);
}

async function browserReport(page, html) {
  let pageError;
  page.on('pageerror', error => { pageError ??= error; });
  await page.setContent(html);
  // The self-contained HTML writes its result synchronously.
  const text = await page.evaluate(() => document.getElementById('result')?.textContent);
  if (pageError) throw pageError;
  return parseReport('Chromium #result', text);
}

async function main() {
  const args = process.argv.slice(2);
  assert(args.length === 0 || (args.length === 1 && args[0] === '--check-baseline'),
    'Usage: node tools/phase0/compare.cjs [--check-baseline]');
  assert.equal(process.versions.node.split('.')[0], '24', 'Phase 0.1 requires Node 24');
  const arcade = createRequire(path.resolve(__dirname, '../../arcade-tests/package.json'));
  const { chromium } = arcade('playwright');
  const playwrightVersion = arcade('playwright/package.json').version;
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: __dirname, encoding: 'utf8' }).trim();
  const label = process.env.GITHUB_ACTIONS ? 'Chromium vs CI Node' : 'Chromium vs local Node';
  console.log(`${label} | ${revision} | Node ${process.version} | Playwright ${playwrightVersion}`);
  const check = args[0] === '--check-baseline' ? checkBaseline : compare;
  if (check === checkBaseline) {
    assert.equal(process.versions.node, '24.19.0', 'The baseline requires Node 24.19.0');
    assert.equal(playwrightVersion, '1.61.1', 'The baseline requires Playwright 1.61.1');
  }

  const fixture = path.join(__dirname, 'drone-runner-check.cjs');
  const run = (...args) => execFileSync(process.execPath, [fixture, ...args], { encoding: 'utf8', timeout: 30000 });
  const node = parseReport('Node', run());
  console.log('Node report', JSON.stringify(node));
  const html = run('--browser-html');
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined });
  try {
    console.log('Chromium', browser.version());
    const report = await browserReport(await browser.newPage(), html);
    console.log('Chromium report', JSON.stringify(report));
    const outcome = check(node, report);
    const warning = process.env.GITHUB_ACTIONS && outcome !== 'MATCH' ? '::warning::' : '';
    console.log(`${warning}${outcome} | ${label} (${node.workload}, six runs each)`);
  } finally {
    await browser.close();
  }
}

module.exports = { compare, checkBaseline, browserReport };
if (require.main === module) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
