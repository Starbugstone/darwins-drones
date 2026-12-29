# Reproduce the Phase 0.1 mismatch

The [synthetic comparison](../../docs/first-experiment.md#phase-01-browser-and-node-comparison)
still fails exact equality. At revision `0d5cde03bad4c27a420c615c075e82a4ad823b86`,
each runtime repeated all six `synthetic-v1` runs. Only `finalState.vy` differed.

| Runtime | Recorded value |
| --- | --- |
| Local Node 24.19.0 | `0.0018341863844810462` |
| Chromium 149.0.7827.55 with Playwright 1.61.1 | `0.0018341863844810434` |

Chromium 136.0.7103.25 and 159.0.8154.6 produced the same browser value.
The cause remains unresolved.

## Run the strict comparison

Use Node 24.19.0 at the root of a clean Git checkout.

1. Run the unit tests with `node tools/phase0/compare.test.cjs`. They need no browser or dependencies.
2. Install the locked Playwright 1.61.1 with `npm ci --prefix arcade-tests --ignore-scripts --no-audit --no-fund`.
3. Install Chromium with `arcade-tests/node_modules/.bin/playwright install chromium`.
4. Run `node tools/phase0/compare.cjs`.

To use an existing Chromium, skip step 3. In step 4, set `CHROME_BIN` to the executable path.

```sh
CHROME_BIN=/usr/bin/chromium node tools/phase0/compare.cjs
```

Check the revision, runtime versions, and both input reports in the log.
Each report's `PASS` describes that runtime alone. The comparison prints
`MISMATCH` and exits with code 1 for any difference in the work or final state.
Read the fields in order. The comparison ignores timing and runtime metrics.

## Check for a regression

Run `node tools/phase0/compare.cjs --check-baseline` to reproduce the
[Actions diagnostic](../../.github/workflows/phase0-comparison.yml).
The workflow runs on pull requests to `develop` that change `tools/phase0/`
or the workflow itself. It compares Chromium with CI Node.

Both commands require six repeatable runs per runtime and the documented work counts.
The diagnostic exits with code 0 for either of these outcomes.

- `MATCH` means every numeric final state field agrees exactly.
- `MISMATCH` with a warning means only `finalState.vy` differs by the exact pair above.

Any other difference, invalid report, or exception fails the diagnostic.
Keep the shared Wasm game's parity check separate. The historical host report
lacks raw final states, so neither command establishes host parity.
