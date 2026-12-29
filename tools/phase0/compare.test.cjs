'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const { browserReport, compare } = require('./compare.cjs');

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

test('reports the first exact state difference with both values', () => {
  const changed = report();
  changed.finalState.x += Number.EPSILON;
  changed.finalState.y = 0;
  assert.throws(() => compare(report(), changed), /finalState\.x: Node 1, Chromium 1\.0000000000000002/);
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
