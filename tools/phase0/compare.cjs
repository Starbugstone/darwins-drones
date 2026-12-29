'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');
const path = require('node:path');
const { inspect } = require('node:util');

const baselineChromium = '149.0.7827.55';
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

async function runComparisons({ chromium, node, html, baseline = false, log = console.log, env = process.env }) {
  const ci = env.GITHUB_ACTIONS || (env.CI && env.CI !== 'false');
  const runtime = ci ? 'CI Node' : 'local Node';
  const executablePath = ci ? undefined : env.CHROME_BIN || undefined;
  const source = executablePath ? 'local CHROME_BIN' : 'Playwright Chromium headless shell';
  log(`Chromium vs ${runtime} | Browser source: ${source}`);
  const theta = node?.finalState?.theta;
  if (Number.isFinite(theta)) log(`${runtime} Math.cos(${theta}) = ${Math.cos(theta)}`);

  async function runProfile(name, args, check) {
    const browser = await chromium.launch({ headless: true, executablePath, args });
    try {
      const version = browser.version();
      log(`${name} ${version} | V8 flag: ${args[0] ?? 'none'}`);
      if (baseline && version !== baselineChromium) {
        throw new Error(`${name} baseline requires ${baselineChromium}, launched ${version}. ` +
          'Use the Chromium headless shell installed by Playwright 1.61.1.');
      }
      const page = await browser.newPage();
      const report = await browserReport(page, html);
      log(`${name} report ${JSON.stringify(report)}`);
      if (Number.isFinite(theta)) {
        const cosine = await page.evaluate(t => Math.cos(t), theta);
        log(`${name} Math.cos(${theta}) = ${cosine}`);
      }
      const outcome = check(node, report);
      const warning = env.GITHUB_ACTIONS ? '::warning::' : 'WARNING ';
      const prefix = outcome === 'MATCH' ? '' : warning;
      log(`${prefix}${outcome} | ${name} vs ${runtime} (${node.workload}, six runs each)`);
    } finally {
      await browser.close();
    }
  }

  await runProfile('Stock Chromium', [], baseline ? checkBaseline : compare);
  if (baseline) {
    await runProfile('Flagged Chromium', ['--js-flags=--no-use-libm-trig-functions'], compare);
  }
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
  console.log(`Revision ${revision} | Node ${process.version} | Playwright ${playwrightVersion}`);
  const baseline = args[0] === '--check-baseline';
  if (baseline) {
    assert.equal(process.versions.node, '24.19.0', 'The baseline requires Node 24.19.0');
    assert.equal(playwrightVersion, '1.61.1', 'The baseline requires Playwright 1.61.1');
  }

  const fixture = path.join(__dirname, 'drone-runner-check.cjs');
  const run = (...args) => execFileSync(process.execPath, [fixture, ...args], { encoding: 'utf8', timeout: 30000 });
  const node = parseReport('Node', run());
  console.log('Node report', JSON.stringify(node));
  const html = run('--browser-html');
  await runComparisons({ chromium, node, html, baseline });
}

module.exports = { compare, checkBaseline, browserReport, runComparisons };
if (require.main === module) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
