# Phase 0.1 synthetic comparison

Use Node 24 from the root of a clean Git checkout. Run the unit tests without
installing dependencies or executing the fixture.

```sh
node tools/phase0/compare.test.cjs
```

For the [browser comparison](../../docs/first-experiment.md#phase-01-browser-and-node-comparison),
install the locked Playwright 1.61.1 from the arcade tests and its Chromium.

```sh
npm ci --prefix arcade-tests --ignore-scripts --no-audit --no-fund
arcade-tests/node_modules/.bin/playwright install chromium
node tools/phase0/compare.cjs
```

With an existing Chromium installation, skip the browser install and run
`CHROME_BIN=/usr/bin/chromium node tools/phase0/compare.cjs`. Substitute the
actual executable path. The browser version may differ from CI.

The harness runs the same checkout's fixture twice, once for Node JSON and
once with `--browser-html` for Playwright. The HTML stays in memory. No server
is needed. Logs include HEAD, runtime versions and both reports. A nonzero
exit signals a failed run or comparison. Look for the first differing field.
Both reports must pass six repeatable runs of `synthetic-v1` with the documented
work counts and identical finite numeric final states. Timing values and
runtime metrics are excluded from equality checks.

The [workflow](../../.github/workflows/phase0-comparison.yml) compares Chromium
with CI Node on pull requests targeting `develop`. Local runs compare against
local Node. Neither establishes parity for the game engine or the historical
host run, which lacks raw final-state values.
