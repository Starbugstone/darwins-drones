'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const { browserReport, checkBaseline, compare, runComparisons } = require('./compare.cjs');

function report() {
  return {
    status: 'PASS', repeatable: true, workload: 'synthetic-v1',
    simulatedSecondsPerRun: 120, physicsStepsPerRun: 14400,
    decisionsPerRun: 3600, sensorRaysPerRun: 79200,
    allRunsMs: [1, 2, 3, 4, 5, 6],
    finalState: { x: 1, y: 2, vx: 3, vy: 4, theta: 5, angularVelocity: 6, contacts: 0 },
  };
}

test('ignores runtime metrics and timing differences', () => {
  compare({ ...report(), node: 'v24', peakProcessRSSMiB: 10 },
    { ...report(), firstRunMs: 99, allRunsMs: Array(6).fill(99) });
});

test('requires a passing, repeatable six-run report on both sides', () => {
  for (const [key, value] of [
    ['status', 'FAIL'], ['repeatable', 'true'], ['allRunsMs', Array(5).fill(1)],
    ['allRunsMs', [1, 2, 3, 4, 5, null]], ['finalState', null],
  ]) {
    const invalid = { ...report(), [key]: value };
    assert.throws(() => compare(invalid, report()), new RegExp(`Node: ${key}`));
    assert.throws(() => compare(report(), invalid), new RegExp(`Chromium: ${key}`));
  }
});

test('requires the full versioned workload even if both reports omit the same count', () => {
  for (const key of ['workload', 'simulatedSecondsPerRun', 'physicsStepsPerRun', 'decisionsPerRun', 'sensorRaysPerRun']) {
    const changed = { ...report(), [key]: 'other' };
    assert.throws(() => compare(report(), changed), new RegExp(key));
    delete changed[key];
    assert.throws(() => compare(changed, changed), new RegExp(key));
  }
});

test('reports all differences in order with both values', () => {
  const changed = report();
  changed.finalState.x += Number.EPSILON;
  changed.finalState.y = 0;
  changed.decisionsPerRun = 0;
  assert.throws(() => compare(report(), changed), {
    message: [
      'MISMATCH',
      'decisionsPerRun: Node 3600, Chromium 0, expected 3600',
      'finalState.x: Node 1, Chromium 1.0000000000000002',
      'finalState.y: Node 2, Chromium 0',
    ].join('\n'),
  });
});

function recordedPair() {
  const node = report();
  const chromium = report();
  node.finalState.vy = 0.0018341863844810462;
  chromium.finalState.vy = 0.0018341863844810434;
  return [node, chromium];
}

test('strict comparison fails the recorded pair and the diagnostic labels it MISMATCH', () => {
  const [node, chromium] = recordedPair();
  assert.throws(() => compare(node, chromium), /MISMATCH\nfinalState\.vy/);
  assert.equal(checkBaseline(node, chromium),
    'MISMATCH (known synthetic-v1 difference) finalState.vy: Node 0.0018341863844810462, Chromium 0.0018341863844810434');
  assert.equal(checkBaseline(node, node), 'MATCH');
  assert.equal(compare(node, node), 'MATCH');
});

test('the diagnostic rejects a reversed pair, changed values, or any other difference', () => {
  const [node, chromium] = recordedPair();
  assert.throws(() => checkBaseline(chromium, node), /MISMATCH\nfinalState\.vy/);
  for (const index of [0, 1]) {
    const pair = recordedPair();
    pair[index].finalState.vy = 0.001834186384481046;
    assert.throws(() => checkBaseline(...pair), /MISMATCH\nfinalState\.vy/);
  }
  chromium.finalState.contacts++;
  assert.throws(() => checkBaseline(node, chromium), /finalState\.vy.*\nfinalState\.contacts/);
  const changed = report();
  changed.finalState.y = 1;
  assert.throws(() => checkBaseline(report(), changed), /MISMATCH\nfinalState\.y/);
});

test('the recorded pair still requires valid reports and the exact workload', () => {
  for (const index of [0, 1]) {
    for (const [key, value] of [
      ['status', 'FAIL'], ['repeatable', false], ['allRunsMs', Array(7).fill(1)],
      ['allRunsMs', Array(5).fill(1)], ['workload', 'synthetic-v2'], ['physicsStepsPerRun', 0],
    ]) {
      const pair = recordedPair();
      pair[index][key] = value;
      assert.throws(() => checkBaseline(...pair), new RegExp(key));
    }
  }
});

test('rejects missing, nonnumeric, nonfinite and unmatched additional state fields', () => {
  for (const key of Object.keys(report().finalState)) {
    const changed = report();
    delete changed.finalState[key];
    assert.throws(() => compare(changed, changed), new RegExp(`finalState[.]${key}`));
  }
  for (const value of [null, '1', Infinity]) {
    const changed = report();
    changed.finalState.x = value;
    assert.throws(() => compare(changed, changed), /finalState\.x/);
  }
  const extra = report();
  extra.finalState.extra = 1;
  assert.throws(() => compare(report(), extra), /finalState\.extra/);
  assert.throws(() => compare(extra, report()), /finalState\.extra/);
});

test('rejects missing or failed page output and uncaught errors even with valid JSON', async () => {
  for (const text of [undefined, ' ', 'Running…', 'FAIL example']) {
    const page = Object.assign(new EventEmitter(), { setContent() {}, evaluate: () => text });
    await assert.rejects(browserReport(page, ''), /Chromium #result/);
  }
  const page = new EventEmitter();
  page.setContent = () => page.emit('pageerror', new Error('page exception'));
  page.evaluate = () => JSON.stringify(report());
  await assert.rejects(browserReport(page, ''), /page exception/);
});

function browserStub(...reports) {
  const events = [];
  const launches = [];
  const versions = [];
  const chromium = {
    async launch(options) {
      launches.push(options);
      events.push(['launch', ...options.args]);
      const version = versions.shift() ?? '149.0.7827.55';
      const result = reports.shift();
      const page = new EventEmitter();
      page.setContent = html => events.push(['content', html]);
      page.evaluate = (fn, input) => input === undefined ? JSON.stringify(result) : fn(input);
      return {
        version: () => version,
        newPage: () => page,
        close: () => events.push(['close']),
      };
    },
  };
  const log = line => events.push(['log', line]);
  return { events, launches, versions, options: { chromium, log, html: '<html></html>' } };
}

test('default mode rejects the known stock mismatch and closes its only browser', async () => {
  const [node, stock] = recordedPair();
  const { events, options } = browserStub(stock);
  await assert.rejects(runComparisons({ ...options, node }), /MISMATCH\nfinalState\.vy/);
  assert.deepEqual(events.filter(([type]) => type !== 'log'), [
    ['launch'], ['content', options.html], ['close'],
  ]);
});

test('the diagnostic reports stock first and uses the same HTML in a fresh browser', async () => {
  const [node, stock] = recordedPair();
  const { events, options } = browserStub(stock, node);
  await runComparisons({ ...options, node, baseline: true, env: { GITHUB_ACTIONS: 'true' } });
  const flag = '--js-flags=--no-use-libm-trig-functions';
  assert.deepEqual(events.filter(([type]) => type !== 'log'), [
    ['launch'], ['content', options.html], ['close'],
    ['launch', flag], ['content', options.html], ['close'],
  ]);
  const outcomes = events.filter(([type, line]) => type === 'log' && line.includes('MATCH'));
  assert.equal(outcomes.length, 2);
  assert.match(outcomes[0][1], /^::warning::MISMATCH .*Stock Chromium vs CI Node/);
  assert.match(outcomes[1][1], /^MATCH .*Flagged Chromium vs/);
  assert(events.indexOf(outcomes[0]) < events.findIndex(([type]) => type === 'close'));
  assert(events.some(([, line]) => line === `Flagged Chromium 149.0.7827.55 | V8 flag: ${flag}`));
});

test('both CI launches use Playwright headless Chromium despite an inherited CHROME_BIN', async () => {
  for (const marker of ['GITHUB_ACTIONS', 'CI']) {
    const { launches, options } = browserStub(report(), report());
    const env = { [marker]: 'true', CHROME_BIN: '/system/chromium' };
    await runComparisons({ ...options, node: report(), baseline: true, env });
    assert.equal(launches.length, 2);
    for (const launch of launches) {
      assert.equal(launch.headless, true);
      assert.equal(launch.executablePath, undefined);
    }
  }
});

test('local CHROME_BIN supports other stock versions and matching baseline browsers', async () => {
  const env = { CHROME_BIN: '/local/chromium' };
  const stock = browserStub(report());
  stock.versions.push('159.0.8154.58');
  await runComparisons({ ...stock.options, node: report(), env });
  assert.equal(stock.launches[0].executablePath, env.CHROME_BIN);
  const paired = browserStub(report(), report());
  await runComparisons({ ...paired.options, node: report(), baseline: true, env });
  assert.deepEqual(paired.launches.map(launch => launch.executablePath), [env.CHROME_BIN, env.CHROME_BIN]);
});

test('either baseline browser with the wrong version closes before loading the fixture', async () => {
  for (const [index, profile] of ['Stock', 'Flagged'].entries()) {
    const { events, versions, options } = browserStub(report(), report());
    versions[index] = '159.0.8154.58';
    await assert.rejects(runComparisons({ ...options, node: report(), baseline: true }), {
      message: `${profile} Chromium baseline requires 149.0.7827.55, launched 159.0.8154.58. ` +
        'Use the Chromium headless shell installed by Playwright 1.61.1.',
    });
    assert.equal(events.filter(([type]) => type === 'content').length, index);
    assert.equal(events.filter(([type]) => type === 'close').length, index + 1);
    assert.deepEqual(events.at(-1), ['close']);
  }
});

test('an unexpected stock difference stops the diagnostic before the second launch', async () => {
  const [node, stock] = recordedPair();
  stock.finalState.x++;
  const { events, options } = browserStub(stock);
  await assert.rejects(runComparisons({ ...options, node, baseline: true }), /MISMATCH\nfinalState\.x/);
  assert.equal(events.filter(([type]) => type === 'launch').length, 1);
  assert.deepEqual(events.at(-1), ['close']);
});

test('even after stock equality the flagged browser must reject the known pair', async () => {
  const [node, changed] = recordedPair();
  const { events, options } = browserStub(node, changed);
  await assert.rejects(runComparisons({ ...options, node, baseline: true }), /MISMATCH\nfinalState\.vy/);
  assert.equal(events.filter(([type]) => type === 'close').length, 2);
  assert.deepEqual(events.at(-1), ['close']);
});
