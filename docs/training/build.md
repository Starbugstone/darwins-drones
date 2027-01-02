# Build and verify the offline game

Use Linux with Bash, Git, tar, GNU coreutils, `cmp`, a native linker, rustup, Node 24.19.0, and npm.
The [wasm-bindgen download](#set-up-wasm-bindgen-for-this-shell) uses x86-64 Linux, `curl` and gzip.
Allow network access for the toolchain and dependency installs. The finished game runs offline.

## Choose the source

For local play, use `develop`. The default branch, `main`, lacks `frontend/package.json` and `engine/web/build.sh`.
Use one Bash session from checkout until you [make a permanent copy](#keep-a-permanent-copy).
If you already have a fresh clone on `main`, run `git switch develop` at its root. Otherwise, clone `develop` directly.

```bash
git clone --branch develop https://github.com/Starbugstone/darwins-drones.git && cd darwins-drones
```

For local play, [prepare the build directory](#prepare-a-private-build-directory) next.
To [repeat the six study runs](../../tools/experiment/README.md#choose-the-commit), use a separate clone at the PR #24 merge, `7d2aa33e7d72ae670a2aab3f523e1a14eaffd11d`.

### Historical builds

For a historical check, use the matching merge commit below. Each has the same source tree as the tested revision.

| Check | Tested revision | Merge commit |
| --- | --- | --- |
| [Single-room engine](results.md#node-and-chromium-agreement) | `3e7c15be` | `3e1d81cf9ded8c5ff564e98c24c381680313f096` |
| [Scrolling Wasm](results.md#release-build-and-commands) | `049e35ec` | `d1a7cc1e707ea99f3f64738f91a705c64db6c73d` |
| [Film and player timings](results.md#offline-player-speed) | `5d8c2cc9` | `8d0f325e6c1bd506e2192f65f130be5c677a5330` |

Skip the Vue build and player journey on both engine revisions. Skip the scrolling checks on the single-room revision.

## Prepare a private build directory

Run this block at the repository root. It switches to a temporary copy of the committed files.
For a historical check, replace `HEAD` below with the matching merge commit.
Keep the printed directory name for cleanup if a step fails.

```bash
set -euo pipefail
scratch=$(mktemp -d /tmp/dd-build.XXXXXXXX)
readonly scratch
echo "$scratch"
revision=$(git rev-parse HEAD)
echo "$revision"
git archive "$revision" | tar -x -C "$scratch"
cd "$scratch"
export SOURCE_REVISION="$revision" BUILD_REVISION="$revision"
export RUSTUP_TOOLCHAIN=1.85.0 CARGO_TARGET_DIR="$scratch/target"
export CARGO_BUILD_JOBS=1 RUST_TEST_THREADS=1
rustup toolchain install 1.85.0 --profile minimal --no-self-update \
	--component rustfmt --component clippy --target wasm32-unknown-unknown
```

## Set up wasm-bindgen for this shell

The [build script](../../engine/web/build.sh) requires exactly `wasm-bindgen 0.2.100`.
On x86-64 Linux, run this block in the build shell. It downloads the CLI only if needed and checks the archive against the [CI checksum](../../.github/workflows/game-checks.yml) before extraction.

```bash
if [[ $(wasm-bindgen --version 2>/dev/null) != "wasm-bindgen 0.2.100" ]]
then
	tools=$(mktemp -d "$scratch/wasm-bindgen.XXXXXXXX")
	cli=wasm-bindgen-0.2.100-x86_64-unknown-linux-musl
	curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 3 -o "$tools/$cli.tar.gz" \
		"https://github.com/wasm-bindgen/wasm-bindgen/releases/download/0.2.100/$cli.tar.gz"
	echo "63d6a38deb65bd7023c02bdf382ab66b0d2c0241c8582fd3413b5a808b8aeb5b  $tools/$cli.tar.gz" | sha256sum -c -
	tar -xzf "$tools/$cli.tar.gz" -C "$tools" --strip-components=1 "$cli/wasm-bindgen"
	export PATH="$tools:$PATH"
fi
test "$(wasm-bindgen --version)" = "wasm-bindgen 0.2.100"
```

The [isolated engine build](../../engine/web/README.md#isolated-linux-setup) sets `PATH` only inside its subshell. It leaves the calling shell unchanged.

## Test the native crates and build Wasm

Run the debug and release tests for each crate. Build the [shared Wasm module](../../engine/web/README.md) once for both runtimes.

```bash
for manifest in engine/{neural,experiment,web}/Cargo.toml
do
	cargo fmt --manifest-path "$manifest" --check
	cargo fetch --manifest-path "$manifest" --locked
	cargo clippy --manifest-path "$manifest" --frozen --all-targets -- -D warnings
	cargo test --manifest-path "$manifest" --frozen
	cargo test --manifest-path "$manifest" --frozen --release
done
bash engine/web/build.sh
sha256sum frontend/generated/dd_web_bg.wasm frontend/generated/dd_web.js
```

## Build the frontend

During development, use `npm --prefix frontend test` or `npm --prefix frontend run test:watch`. Both leave out the Workshop scene tests, which check thousands of poses and transitions. Run those with `npm --prefix frontend run test:heavy`. The full command below includes both sets and runs on every pull request into `develop`.

```bash
npm ci --prefix frontend --ignore-scripts --no-audit --no-fund
npm --prefix frontend run typecheck
npm --prefix frontend run test:full
npm --prefix frontend run build
npm --prefix frontend run build:offline
```

## Keep a permanent copy

1. Before opening the game, copy `frontend/dist-offline/index.html` to a permanent folder outside `$scratch`. Choose its filename now.
2. Open the permanent copy and [train your first bot](first-run.md). Before closing the tab, open **Bot** and wait for **Saved here**.
3. Reopen the same file in the same browser profile. Your bot loads by itself. Check its name and ID in **Bot**. [Browser storage](bot-memory.md#what-survives-a-reload) holds the saves. Moving or renaming the HTML file can hide them.

The separate `frontend/dist/` directory holds the web build. For local play, you can now [remove the temporary build](#remove-temporary-files). The remaining checks are optional.

## Check saved games

Keep older builds with their saves. Check the [reader](../../engine/experiment/src/checkpoint.rs) against all three course types in `PIPS` v7. Single rooms omit `route` and use generator 3. Scrolling courses use generator 4. Vertical courses and custom room plans use generator 5.

Check motion 9 for Pip and motion 10 for the other [flight bodies](../../engine/experiment/README.md#flight-bodies). Check rewards 6, 7 and 8 against the [saved plan](bot-memory.md#which-saves-are-compatible). All v7 saves use input order 5 and network layout 4.

Check that both actions below reject corrupt records, unknown formats and every save from `PIPS` v1 through v6. Verify that the original guest save stays intact when the game offers a fresh start.

- **Resume this level** restores the unfinished level at its last saved generation boundary. It keeps the original generator, plan, seed, ranked population, and random state.
- **Next level** starts a new level with a fresh training seed and the generator for the chosen course. The [saved population](bot-memory.md#which-saves-are-compatible) supplies the parents. Slot zero keeps the previous champion.

## Check the game in Chromium

Use identical inputs and the same Wasm module in Node and Chromium. For the single-room fixtures, compare the two runtimes’ replies and checkpoint bytes on the same build.
Keep native results separate. Native Rust and Wasm can give different [numerical results](neural-network.md#native-checks).

Install Playwright 1.61.1 and its Chromium shell. If Chromium needs system libraries, add `--with-deps` to the browser install on a dedicated test machine.
Clear `CHROME_BIN` to use the browser that Playwright installs with its default graphics settings.

```bash
unset CHROME_BIN
export PLAYWRIGHT_ROOT="$PWD/arcade-tests" PLAYWRIGHT_BROWSERS_PATH="$scratch/browsers"
npm ci --prefix arcade-tests --ignore-scripts --no-audit --no-fund
arcade-tests/node_modules/.bin/playwright install --only-shell chromium
node --test frontend/verification/parity/course.node.mjs
node frontend/verification/parity/run.mjs --ticks > parity.json
node frontend/verification/parity/run.mjs --courses > courses.json
node frontend/verification/parity/run.mjs --recovery > recovery.json
```

1. Check all three [parity reports](../../frontend/verification/parity/README.md) for `ok` set to `true` and matching `wasmSha256` and `glueSha256` values.
2. In `parity.json`, check `tickFixtures.fixtures` for a clean finish, a damaging hit followed by a fatal hit, and a timeout. The `--ticks` flag adds these three fixed games to the default suite.
3. Check `recovery.checkpointsSha256` in `recovery.json` against the [historical checks](results.md#node-and-chromium-agreement) for the same engine.

## Check scrolling routes

On a scrolling build, run each route suite separately. The one-screen checks above omit `route`.

```bash
node --test frontend/verification/parity/route.node.mjs frontend/verification/parity/study.node.mjs
node frontend/verification/parity/run.mjs --routes > routes.json
node frontend/verification/parity/run.mjs --route-finish > route-finish.json
node frontend/verification/parity/run.mjs --rooms > vertical.json
```

Check all three reports for `ok` set to `true` and the same module hashes as the one-screen checks on this build.

1. In `routes.json`, expect `practice-routes-v4`. Check ordered gates and checkpoint credit on two, three, and six screens. Check `routes.bodies` for all four flight bodies. Record `routes.checkpointsSha256` for the save comparison across visibility settings and resume.
2. In each main case, check `sparsePilots` for slots 0, 3, 7, 11, and 15. Expect five fresh pilots in generation 1 and one unchanged, three mutated, and one fresh in generation 2.
3. Check both `routes.continuation.timeRewards` values. A `time` multiplier of −2 must give a positive contribution before and after recovery.
4. In `route-finish.json`, expect `practice-route-finish-v3`. Check `cases[0].finish` for a two-screen **First flight** finish with 100 HP before 18,000 game ms. Use `source` to distinguish a training track from a champion replay.

Compare this finish with `routes.starter.finish`. Both suites use 16 visible pilots, training seed 732, and plan seed 4729. The separate check requires a clean finish on the same trial.

## Check the offline player journey

Run this check only with the Vue client and its matching offline build.

```bash
node frontend/verification/journey/journey.mjs \
	"$PWD/frontend/dist-offline/index.html" "$scratch/journey" --memory
```

Check `journey/report.json` for English desktop, French touch emulation, desktop without WebGL, reward cards, and saved bots.
Compare the fresh and inherited groups. Check that the resumed level matches the uninterrupted scores and champion comparison.
Compare the scrolling, **Whole cave**, and **Follow** captures at the same replay time. Inspect the narrow English and French views for overlapping labels. Confirm that each browser closed without errors.

For the [PR #23 playback checks](architecture.md#how-to-hold-a-frame), see `frontend/src/playback.test.ts` in the frontend test suite. To check by hand, enable **Follow** in **Group** and press End on the slider while training continues. Wait for **Show latest group**. Turn **Reduced motion** on and off. Check that the group generation, time and **Follow** stay the same. Replay the group to its natural end and check that the newer group starts.

## Compare single rooms with scrolling caves

If the build includes `study.mjs`, run the two Node studies separately. Neither command needs Chromium.

```bash
test "$(node --version)" = v24.19.0
node frontend/verification/parity/study.mjs > rooms.jsonl
test -s rooms.jsonl
node frontend/verification/parity/study.mjs --routes > scrolling.jsonl
test -s scrolling.jsonl
```

Check the metadata for generator 3 in `rooms.jsonl` and generator 4, motion 9, and rewards 6 in `scrolling.jsonl`.
Both studies use 256 fresh pilots, ten generations, **Balanced** rewards, and zero visible pilots. The second uses two screens and each population seed as its route seed.

Use `--group training` or `--group unseen` to run one group. In `counts`, check how the study infers finishes. It rounds `completion × trials`. Training assumes three attempts per pilot. Validation and tests report trial counts. The replies omit the eight test seeds.

1. In the pooled `training` group, compare the first and last `training` entries for each style. Each counts 2,304 attempts.
2. In the pooled `unseen` group, compare `unseen.early` with `unseen.latest`. Each counts 64 champion flights.
3. Use the per-seed rows to check regressions and finish times. The [historical results](results.md#webassembly-results) come from the two boosters, so don't compare them with a new run.

## Repeat the two-screen study

The [two-screen study](scrolling-study.md) used Rust 1.85.0 and Node 24.19.0. Its original results are already known for these practice seeds.
A rerun checks reproducibility on those seeds. It cannot verify the private original logs or provide an independent replication.

Use a separate, clean clone with full history. The archive from [the build steps](#prepare-a-private-build-directory) lacks Git history.
Follow [Choose the commit](../../tools/experiment/README.md#choose-the-commit) with Python 3.12 or later. Use the public merge of PR #24, `7d2aa33e7d72ae670a2aab3f523e1a14eaffd11d`.
The guide uses `find` to check the revision before switching to it and running `identity`. A later change anywhere in a pinned engine directory, including its README, makes `identity` refuse that checkout.

1. Run the short native trial, then generate a fresh single-room log for the comparison. The checker expects 142 trial rows and 469 single-room rows.
2. Run the native study with `tools/experiment/sealed/exam-caves.tsv`. In `native/study.log`, expect 912 rows of JSON. The `manifest` lists 112 winners before any `champion` row. To count first tries, take entries 0, 3, 6 and so on from `flights.finished` in each generation 1 `reference` row.
3. Build the [release Wasm and JavaScript](results.md#release-build-and-commands) from the separate release commit `d1a7cc1e707ea99f3f64738f91a705c64db6c73d`. Verify both hashes before copying the files into the study checkout. The release tree alone lacks `frontend/verification/parity/frozen.mjs`.
4. Run the scripts with Node 24.19.0. Reject empty logs even if Node exits successfully. Check for 18 rows in `wasm-smoke/smoke.jsonl` and 1,491 in `wasm-study/study.jsonl`. The `locked` row records 80 save hashes before the 1,280 exam batches. Keep the 16 `paired` rows and the final `complete` row separate from the native results.
5. Follow the checker’s reporting steps. Keep `reproduction.md`, `reproduction.json` and `g3.json` with the revision, commands, tool versions, timings and unresolved differences. Keep raw logs out of Git.

## Run the native single-room studies

For the [protocol 2.0 results](single-room-study.md), use the [same PR #24 checkout](#repeat-the-two-screen-study) with the two study modules below.
The tests used Rust and Cargo 1.85.0 on Linux x86-64, with the study code added to engine revision `049e35ec7026635af797f870275f78edff6576b6`.
The engine revision alone lacks the tests. The native studies need neither Wasm nor Chromium.

Start in the [private build directory](#prepare-a-private-build-directory) for the study checkout. Fetch the locked dependencies if the Cargo cache is empty.
Check the study sources against the recorded SHA-256 values.

```bash
cargo fetch --locked --manifest-path engine/experiment/Cargo.toml
sha256sum engine/experiment/src/tests/attribution.rs engine/experiment/src/game/baseline/feedforward.rs
```

| Study module | SHA-256 |
| --- | --- |
| `attribution.rs` | `5badd89ff09f0feead5f76c0d3b1fe945f4372e3f14c05e742ede2ca912e0db2` |
| `feedforward.rs` | `e27e15e17475c32df3b825cf03d3a6e89ca927aebbb3dacaaf4f137c3070ae2d` |

Run the four tests in order. Keep `--exact` so one command cannot select both seed sets.

```bash
out=$(mktemp -d "$scratch/studies.XXXXXXXX")
echo "$out"
(
	cd engine/experiment
	cargo test --release --locked --offline --jobs 1 --lib tests::attribution::study -- --exact --ignored --nocapture --test-threads=1 > "$out/attribution-original.log"
	cargo test --release --locked --offline --jobs 1 --lib tests::attribution::replication -- --exact --ignored --nocapture --test-threads=1 > "$out/attribution-replication.log"
	cargo test --release --locked --offline --jobs 1 --lib game::baseline::feedforward::chamber_arms -- --exact --ignored --nocapture --test-threads=1 > "$out/feedforward-original.log"
	cargo test --release --locked --offline --jobs 1 --lib game::baseline::feedforward::chamber_arms_replication -- --exact --ignored --nocapture --test-threads=1 > "$out/feedforward-replication.log"
)
grep 'test result:' "$out"/*.log
grep -c '^{' "$out"/*.log
```

1. Require one passing test in each log. Expect 469 JSON rows per attribution log and 103 per feedforward log.
2. Compare `seeds` and `examCaves` between studies within each set. Keep the original and replication sets separate.
3. Match the `pilot` identifiers and `stats` of `reference.first` and `reference.final` to `gru` at generations 1 and 10 for each seed.
4. Keep every failure. Record the source revision, `rustc -vV`, and elapsed time with the logs before [cleanup](#remove-temporary-files).

## Repeat the training comparison

Use the historical engine for the following checks. Run the three optional native diagnostics. The standard test runs skip them.

```bash
cargo test --manifest-path engine/experiment/Cargo.toml --release --locked --offline --jobs 1 --lib game::baseline:: -- --ignored --nocapture --test-threads=1
```

Check that `generation_one`, `paired_chamber`, and `memory::reset_each_decision` ran.
For the reset test alone, replace `game::baseline::` with `game::baseline::memory::reset_each_decision` in the command.
Match the [Open chamber flights](results.md#open-chamber-on-eight-seeds) by seed and cave before comparing finish times.

Use Node for the eight hidden runs and the [five courses](results.md#webassembly-results) with 12 visible pilots.
Compare the two audited courses again with group recording off.

```bash
node --input-type=module > trials.jsonl <<'JS'
import { readFileSync } from 'node:fs'
import { initSync, Practice } from './frontend/generated/dd_web.js'
initSync({ module: readFileSync('frontend/generated/dd_web_bg.wasm') })
const seeds = [1031, 2027, 3041, 4051, 5077, 6089, 7001, 8123]
const courses = ['chamber', 'breeze', 'starter', 'gentle', 'random']
const plans = [['chamber', 0, seeds], ...courses.map(style => [style, 12, [347, 481, 917]])]
for (const style of ['starter', 'chamber']) plans.push([style, 0, [347, 481, 917]])
for (const [style, visible, batch] of plans) {
	for (const seed of batch) {
		const settings = { style, population: 256, generations: 10, visible, preset: 'balanced' }
		const run = new Practice(JSON.stringify(settings), seed)
		try {
			while (true) {
				const start = performance.now()
				let reply
				do {
					reply = JSON.parse(run.advance(8))
				} while (!reply.summary)
				const { generation, summary, comparison, validation, done } = reply
				const elapsedMs = performance.now() - start
				const finishes = Math.round(summary.completion * 768)
				const champions = done ? [comparison.earlyStats, comparison.latestStats] : undefined
				console.log(JSON.stringify({ style, seed, visible, generation, elapsedMs, finishes, champions, validation }))
				if (done) break
			}
		} finally {
			run.free()
		}
	}
}
JS
```

Read `finishes` in `trials.jsonl` as a count out of 768 training attempts.
Use the final row of each run for both champions, in generation order. Multiply each `completion` in `champions` by eight for test finishes.
Compare counts, validation, and champions across visibility settings. Exclude local timings from the equality check.

## Check the archived pilot recording

These checks cover the [original single-room experiment](results.md#original-single-room-experiment). The [two-screen film](results.md#a-recorded-first-run-in-open-chamber) used a separate audit.
The public engine reports population summaries. The optional First Run Audit contains individual trials and observer tools. That archive is unpublished.
If you have the audit, open a second shell at its root. Keep the directories together. Use Node 24 and Python 3.11 or later.

```bash
(cd Data && sha256sum -c SHA256SUMS && node verify.mjs)
(cd Observed-inputs && sha256sum -c SHA256SUMS && python3 -I verify.py)
(cd Independent-check && node check.mjs && node check-inputs.mjs)
```

For the [93 individual decisions](results.md#what-chose-the-93-moves), run `node check-inputs.mjs --steps` in `Independent-check`.
Compare the largest differences with the reported tolerance. Use the files in `Data` for the flight counts.

1. Match `first.json` to the [pilot 1 record](results.md#pilot-1-on-first-flight) by population seed, slot, and cave seed.
2. Compare `group.json` track zero with every eighth pose in `first.json` and the final pose.
3. Use `champions.json` for the separate replay. Check the replay seed before comparing times.
4. Count finishes in `attempts.csv` by style and population seed. Use `pilots.csv` to count each pilot once per style.
5. Check `heldout.csv` for test, validation, and replay flights. Keep the three sets separate.

For the full ten-generation run, use `Raw/starter-347-visible.jsonl.gz`. Each generation has 32 replies of eight pilots each.
The six files under `Film/` pair each first attempt with its group and champions. See `provenance.json` for the module hashes.

For the [seed 917 comparison](results.md#why-native-rust-counted-one-more-finish), run `bash Runtime-comparison/Reproduce/check.sh` from the audit root. This checks the saved files and recomputes the reports without running the game. In `Runtime-comparison`, check `report.json` for slot 144 on cave index 2 and `corner.json` for the Wasm stop at tick 879.

## Render the training diagrams

Use the shell where you set up Playwright and Chromium above. At the root of the extracted `develop` source, check that `docs/training` contains this guide.
The historical game revisions and the pinned study checkout lack these diagrams.
Set `MERMAID_JS` to the absolute path of a local Mermaid 11.16.0 browser bundle, `dist/mermaid.min.js`. Run this block at the root of the extracted source tree. It needs no game build.

```bash
export MERMAID_JS="${MERMAID_JS:?Set the path to mermaid.min.js}"
node --input-type=module <<'JS'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium } = createRequire(process.env.PLAYWRIGHT_ROOT + '/package.json')('playwright')
const dir = 'docs/training'
mkdirSync('diagrams')
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined })
try {
	const page = await browser.newPage({ offline: true })
	await page.addScriptTag({ path: process.env.MERMAID_JS })
	await page.evaluate(() => mermaid.initialize({ startOnLoad: false, deterministicIds: true }))
	for (const file of readdirSync(dir).filter(name => name.endsWith('.md')).sort()) {
		const text = readFileSync(dir + '/' + file, 'utf8')
		let n = 0
		for (const [, source] of text.matchAll(/^`{3}mermaid\r?\n([\s\S]*?)^`{3}$/gm)) {
			const id = file.slice(0, -3) + '-' + ++n
			const svg = await page.evaluate(async ([id, source]) =>
				(await mermaid.render(id, source)).svg, [id, source])
			writeFileSync('diagrams/' + id + '.svg', svg)
			console.log(id, source.match(/accTitle: (.*)/)[1])
		}
	}
} finally {
	await browser.close()
}
JS
```

Open each SVG in `diagrams/`. Expect one each for architecture, bot memory, levels, the neural network, and Pip's reactions, plus two for evolution. Compare each title, label, and arrow with its source. Check for clipped text and overlapping labels at desktop width and at 390 pixels. If a viewer shrinks a figure, open its SVG to zoom in or follow the caption and nearby steps.

## Remove temporary files

Confirm the printed directory belongs to this build. Keep the game and any reports you need outside it.
Use the block below only in the original build shell because a new shell may lack `$scratch` or start in a different directory.

If a failure closed the build shell, inspect the exact path printed during setup and manually remove only the confirmed build directory.
If you lost the path, leave the files in place.

```bash
if [[ "$PWD" == "$scratch" && "$scratch" == /tmp/dd-build.???????? ]]
then
	cd - && rm -rf -- "${scratch:?}"
fi
```
