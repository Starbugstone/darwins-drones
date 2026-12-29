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

function compare(node, chromium) {
  for (const [source, report] of [['Node', node], ['Chromium', chromium]]) {
    assert.equal(report?.status, 'PASS', `${source}: status must be PASS`);
    assert.equal(report.repeatable, true, `${source}: repeatable must be true`);
    assert(Array.isArray(report.allRunsMs) && report.allRunsMs.length === 6 &&
      report.allRunsMs.every(Number.isFinite), `${source}: allRunsMs must record six runs`);
    assert(report.finalState && typeof report.finalState === 'object' &&
      !Array.isArray(report.finalState), `${source}: finalState must be an object`);
  }

  for (const [key, expected] of Object.entries(work)) {
    assert(node[key] === expected && chromium[key] === expected,
      `${key}: Node ${inspect(node[key])}, Chromium ${inspect(chromium[key])}, expected ${inspect(expected)}`);
  }
  // Require the v1 fields and check any additions on either side as well.
  const fields = new Set([
    ...stateFields, ...Object.keys(node.finalState), ...Object.keys(chromium.finalState),
  ]);
  for (const key of fields) {
    const a = node.finalState[key];
    const b = chromium.finalState[key];
    assert(Number.isFinite(a) && a === b,
      `finalState.${key}: Node ${inspect(a)}, Chromium ${inspect(b)} (expected equal finite numbers)`);
  }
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
  assert.equal(process.versions.node.split('.')[0], '24', 'Phase 0.1 requires Node 24');
  const arcade = createRequire(path.resolve(__dirname, '../../arcade-tests/package.json'));
  const { chromium } = arcade('playwright');
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: __dirname, encoding: 'utf8' }).trim();
  const label = process.env.GITHUB_ACTIONS ? 'Chromium vs CI Node' : 'Chromium vs local Node';
  console.log(`${label} | ${revision} | Node ${process.version} | Playwright ${arcade('playwright/package.json').version}`);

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
    compare(node, report);
    console.log(`PASS: ${label} (${node.workload}, six runs each)`);
  } finally {
    await browser.close();
  }
}

module.exports = { compare, browserReport };
if (require.main === module) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
