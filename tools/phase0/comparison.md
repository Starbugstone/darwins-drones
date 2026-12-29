# Compare the Phase 0.1 fixture in Node and Chromium

Stock Chromium and Node still disagree on `finalState.vy` in
[the historical JavaScript fixture](../../docs/first-experiment.md#phase-01-browser-and-node-comparison).
A separate Chromium launch with `--js-flags=--no-use-libm-trig-functions`
matched Node exactly. That result applies only to `synthetic-v1` with the flag.
Ordinary browsers and the shared Wasm game need separate checks.

## Run the strict stock comparison

Use Node 24.19.0 at the root of a clean Git checkout.

1. Run `node tools/phase0/compare.test.cjs`. The unit tests need no browser or dependencies.
2. Install Playwright 1.61.1 with `npm ci --prefix arcade-tests --ignore-scripts --no-audit --no-fund`.
3. Install the Chromium headless shell with `arcade-tests/node_modules/.bin/playwright install --only-shell chromium`.
4. Run `node tools/phase0/compare.cjs`.

To test a different stock Chromium locally, skip step 3. Set `CHROME_BIN` to the executable path.

```sh
CHROME_BIN=/usr/bin/chromium node tools/phase0/compare.cjs
```

The default command runs only stock Chromium. Expect `MISMATCH` and exit code 1
for any difference in work counts or numeric final state fields.
Each input report's `PASS` describes that runtime alone.

## Run both Chromium profiles

Run the [Actions diagnostic](../../.github/workflows/phase0-comparison.yml) locally with one command.

```sh
CHROME_BIN= node tools/phase0/compare.cjs --check-baseline
```

Clearing `CHROME_BIN` selects Playwright's headless shell. You can also set
`CHROME_BIN` locally to a matching executable. The diagnostic checks for
Chromium `149.0.7827.55` before each browser loads the fixture. If the check
fails, compare the logged browser source and version with the required version.

Both profiles use the same Node report and generated HTML. Each runtime must
report six repeatable runs and the documented work counts. The comparison
ignores timing and runtime metrics.

1. Check the stock result first. Only the exact `vy` pair below can produce a
   `MISMATCH` warning and continue. Any other difference stops the diagnostic.
2. Check the result for a fresh Chromium process with the V8 flag.
   The diagnostic requires `MATCH` for every numeric field, even if stock Chromium matched.

Any invalid report or exception fails the diagnostic. CI ignores `CHROME_BIN`
and uses the headless shell installed by Playwright 1.61.1. The workflow runs
on pull requests to `develop` that change `tools/phase0/`,
`arcade-tests/package*.json`, or the workflow itself.

## Verify the recorded values

Check the revision, runtime versions, flag, and reports in the log.
With Playwright 1.61.1 and Chromium 149.0.7827.55, the recorded angle
was `t = 0.5738460272550158`. The script measures `Math.cos(t)` separately
at the Node report's angle. The comparison uses the original reports.

| Runtime | `Math.cos(t)` | `finalState.vy` |
| --- | --- | --- |
| Local Node 24.19.0 | `0.839819314051141` | `0.0018341863844810462` |
| Stock Chromium | `0.8398193140511411` | `0.0018341863844810434` |
| Chromium with the V8 flag | `0.839819314051141` | `0.0018341863844810462` |

The stock result at revision `0d5cde03bad4c27a420c615c075e82a4ad823b86`
also reproduced with Chromium 136.0.7103.25. Chromium 159.0.8154.6 showed
the same `vy` difference. The historical host report lacks raw final states,
so neither command establishes host parity.
