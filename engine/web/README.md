# Browser practice module

[`dd-web`](src/lib.rs) 0.1.0 wraps one private Rust
[`Session`](../experiment/README.md) per JavaScript `Practice` instance.
The module and its parity checks run independently of the Vue client.

## Build from the repository root

[build.sh](build.sh) requires Bash, GNU coreutils, `cmp`, Rust and Cargo
1.85.0, the matching `wasm32-unknown-unknown` standard library, and
`wasm-bindgen` CLI 0.2.100. The CLI must match the [crate pin](Cargo.toml).
Keep [Cargo.lock](Cargo.lock) and both sibling crates, [dd-experiment](../experiment/Cargo.toml)
and [dd-neural](../neural/Cargo.toml), in the checkout.

The first command fetches locked dependencies. The second builds offline.

```bash
cargo fetch --locked --manifest-path engine/web/Cargo.toml --target wasm32-unknown-unknown
bash engine/web/build.sh
```

The script checks tool versions and builds in a temporary Cargo workspace
with a copy of the lockfile. It remaps build paths, runs Cargo with
`--release --frozen`, then runs `wasm-bindgen --target web --typescript`.
`CARGO_TARGET_DIR` defaults to `engine/web/target`. If the frozen build lacks
dependencies, check the target library and repeat the fetch with the same
`CARGO_HOME`. Rebuild after engine changes and before bundling the frontend.

The script stages `dd_web.js`, `dd_web_bg.wasm`, `dd_web.d.ts`, and
`dd_web_bg.wasm.d.ts` in `frontend/generated/`. It records their SHA-256
hashes in `.dd-web.sha256`. Keep all five files out of Git.

The script refuses symlinks at `frontend`, `generated`, and the five output
paths. It checks the existing files against the existing record before
replacement. If the set is incomplete, edited, or unrecognised, move the
remaining files and record aside together before rebuilding. Leave unrelated
files in place.

### Isolated Linux setup

This optional x86-64 Linux build uses a private sysroot, Cargo cache, and
target directory. It requires an existing native Rust 1.85.0 toolchain,
`curl`, and `tar` with xz and gzip support. Set `native` to that toolchain's
directory. Run the block from the repository root. Both downloads must
match the pinned SHA-256 values before extraction.

```bash
(
  set -euo pipefail
  native="$HOME/.rustup/toolchains/stable-x86_64-unknown-linux-gnu"
  tools=$(mktemp -d /tmp/dd-web.XXXXXXXX)
  printf 'Private tool and build directory %s\n' "$tools"
  mkdir "$tools"/{bin,sysroot,tmp,cargo-home}
  (
    cd "$tools"
    std=rust-std-1.85.0-wasm32-unknown-unknown
    cli=wasm-bindgen-0.2.100-x86_64-unknown-linux-musl
    curl -q --proto '=https' --proto-redir '=https' -fsSLO \
      "https://static.rust-lang.org/dist/2025-02-20/$std.tar.xz"
    curl -q --proto '=https' --proto-redir '=https' -fsSLO \
      "https://github.com/wasm-bindgen/wasm-bindgen/releases/download/0.2.100/$cli.tar.gz"
    echo "aff693dd50ffd905c2f381c7bc5ac7e71249ca8fe4ad9961be89ff9d4aaf1fd5  $std.tar.xz" | sha256sum -c
    echo "63d6a38deb65bd7023c02bdf382ab66b0d2c0241c8582fd3413b5a808b8aeb5b  $cli.tar.gz" | sha256sum -c
    tar -xJf "$std.tar.xz" -C sysroot --strip-components=2 "$std/rust-std-wasm32-unknown-unknown/lib"
    tar -xzf "$cli.tar.gz" -C bin --strip-components=1 "$cli/wasm-bindgen"
    for tool in cargo rustc rustdoc; do ln -s "$native/bin/$tool" "bin/$tool"; done
    ln -s "$native/lib/rustlib/x86_64-unknown-linux-gnu/bin/rust-lld" bin/rust-lld
  )
  export PATH="$tools/bin:$PATH" CARGO_HOME="$tools/cargo-home"
  export TMPDIR="$tools/tmp" CARGO_TARGET_DIR="$tools/target"
  export RUSTC="$tools/bin/rustc" RUSTDOC="$tools/bin/rustdoc"
  unset RUSTFLAGS CARGO_ENCODED_RUSTFLAGS RUSTC_WRAPPER RUSTC_WORKSPACE_WRAPPER
  export CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS="--sysroot=$tools/sysroot"
  export CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_LINKER="$tools/bin/rust-lld"
  cargo fetch --locked --manifest-path engine/web/Cargo.toml --target wasm32-unknown-unknown
  bash engine/web/build.sh
)
```

Remove the printed temporary directory after use. The browser outputs
remain in `frontend/generated/`.

## JavaScript API

This example uses an import relative to `frontend/`. Pass the contents of
`dd_web_bg.wasm` as a `Uint8Array`.

```js
import { initSync, Practice } from './generated/dd_web.js'

export function runExample(module) {
	initSync({ module })
	const configJson = JSON.stringify({
		population: 16, generations: 1, visible: 0, style: 'chamber', preset: 'balanced',
	})
	const practice = new Practice(configJson, 731)
	try {
		return JSON.parse(practice.advance(16))
	} finally {
		practice.free()
	}
}
```

Initialise the module once per worker. Pass unsigned 32-bit integers for
seeds and counts. The example returns a final summary and comparison without
a live sample. For longer runs, reuse the instance until `done`, and for the
[final exam](../experiment/README.md#final-exam) if you want it. Then free it
once. Free it on failure or cancellation too.

| Call | Result |
| --- | --- |
| `previewRooms(routeJson, caveSeed)` | An example of a [custom practice course](../experiment/README.md#caves-made-of-rooms-v5). Pass only its JSON `route` with `mover` set to `none` in every room. The result is a JSON string containing the replay geometry and an extra `path` of suggested [x, y] points. It creates no session. |
| `new Practice(configJson, seed)` | A fresh plan using the [session configuration](../experiment/README.md#session-configuration). |
| `practice.advance(count)` | A [JSON report](../experiment/README.md#updates-and-recordings) string for up to `count` pilots. Stops at a generation boundary. |
| `practice.enableLeadEvents()` | Enables group and scrolling comparison annotations for this instance. Call before the first batch, including after loading a save. |
| `practice.setVisible(count)` | Caps the count at the population and applies it at the next generation start. |
| `practice.checkpoint()` | An opaque `Uint8Array` after any complete generation, including the last. |
| `Practice.resume(bytes)` | A new instance at the saved boundary. A completed plan stays complete. |
| `Practice.continueOn(bytes, configJson, seed)` | A new plan at generation zero with the saved ranks as parents and the previous winner as the early pilot. The plan must use the saved body. |
| `inspectChampion(bytes)` | JSON for the first ranked pilot of the saved generation and any earlier comparison winner. This module function creates no session. |
| `measureChanges(bytes)` | JSON that compares the saved champion with the bot from before this plan in [16 fresh caves](../experiment/README.md#extra-rewards-v7). This module function creates no session. |
| `replayChampion(bytes)` | JSON with the saved champion's test flight, what she sensed, and pilots of her generation. This module function creates no session. |
| `championBrain(bytes)` | The saved champion's weights, 26,456 bytes. This module function creates no session. |
| `brainKind()` | The name of the kind of brain that this module flies. |
| `new OfficialCave(file)` | A cave for [official flights](../experiment/README.md#official-flights), from the bytes of its file. Only the server will use it. Free it after the last flight. |
| `cave.fly(brain)` | A flight with `summary`, a JSON string, and `recording`, a `Uint8Array`. Read both, then free it. |

If `cave.fly` throws a string, the brain can't fly, whatever the cave is like.
Anything else that it throws is a crash.

Construction, saving, loading and inspection throw the session's error string on
failure. All readers accept compatible [v6 saves](../experiment/README.md#local-saves)
for single rooms (generator 3), scrolling caves (generator 4) and caves made of
rooms (generator 5). Pip uses motion 9. The other [flight bodies](../experiment/README.md#flight-bodies)
use motion 10 and save the plan's `chassis`. All support rewards 6, 7 and 8. The readers reject
every earlier save: those from before the four jets, those of bots with 16
memory values, those of bots that learned to fly with gravity and those using four independent outputs.
Keep the last complete save until the next write succeeds.

### Inspect a saved champion

Call `JSON.parse(inspectChampion(bytes))` on demand in a local worker.
The reader checks every record and reports rank 1 of the saved
`population`. Ties keep the earlier training slot. The report identifies the
level by its training `seed`, completed `generation`, budget `generations` and
`continued` flag. For generator 3, `routeSeed` is null and `screens` is 1.
Generators 4 and 5 report the plan's own seed. `screens` counts the screens of
generator 4 and the rooms of generator 5.
Keep the bot ID and lifetime progress with the request. Only
`comparison.latest` from the same checkpoint reply can supply this winner's replay frames.

The optional `reference` holds the earlier winner's `kind`, `weights` and
`sigma`. A fresh level omits it at generation 1 and reports that first
winner as `first` from generation 2 onward. A continued level always
reports the previous level's saved winner as `previous`, even at generation 1.
Its optional `first` holds the `weights` and `sigma` of the bot's very first
champion. The report omits `first` in a first level, and when the save
[lost its copy](../experiment/README.md#local-saves).
Differences between winners cannot establish ancestry or how either pilot
will perform on a new course.

`layout`, `inputOrder`, `dimensions` and `parameters` describe the
[network](../../docs/training/neural-network.md#weight-layout).
`sigma` is the pilot's mutation strength. `Float32Array.from(report.weights)`
recovers all 6,614 parameters exactly. Each entry in `blocks` names a
layer or gate. Its zero-based offsets count parameters. Read `w` as a
row-major matrix of `rows` by `cols`, `u` as a square matrix of width
`rows` when present, and `b` as `rows` biases.

### Fly a saved champion again

`JSON.parse(replayChampion(bytes))` repeats the flights that training recorded for the saved generation. It needs only the save, and it changes nothing. The [How Pip learns](../../docs/training/how-pip-learns.md) page uses it.

| Field | Meaning |
| --- | --- |
| `generation` | The completed generation of the save |
| `comparison` | The same comparison that training reported for this generation. The champion is `latest`. It leaves out the optional [lead events](#optional-lead-events). |
| `inputs` | The 29 inputs of the champion at each decision in `comparison.latest`, 30 per second |
| `firstChampion` | The bot's very first champion in the same caves: `run` is her flight, and `stats` her results in the eight test caves. Present only when the inspection reports `first`. |
| `current` | A [sample](../experiment/README.md#live-samples) of 12 pilots, from the best score to the lowest |
| `first` | A sample of 12 pilots of generation 1. A continued level omits it, because the save no longer holds their parents. |

### Scrolling samples

For a two-screen Open chamber, add `route: { version: 4, seed: 4729, screens: 2 }`
to the example configuration. Keep the session seed as the separate second
argument to `Practice`. Set `visible` to 3 to record slots 0, 7, and 15.
The [sample](../experiment/README.md#live-samples) arrives with the last batch.
Read `sample.pilots[i]` alongside `sample.tracks[i]`. A single-room plan
omits `pilots` and records the first slots instead.

For caves made of rooms, use `route: { version: 5, seed: 4729, rooms: 2 }` with
the `random` style. The sample then has `level` instead of `roof` and `floor`.

### Optional lead events

The local training worker opts in. Each group then carries `sample.leadEvents` for `tracks[0]`.
With several pilots, `sample.otherEvents[i - 1]` holds the events for `tracks[i]` after the first.
`sample.trackProgress[i][j]` gives the best valid progress at pose `j` of track `i`, rounded to ten-thousandths of the course. Use it to compare pilots at the same replay time. Both extra arrays are omitted with one pilot.

With one or more pilots, `sample.trackHeadings[i][j]` stores the travel ray’s direction at the same pose as two signed components, each multiplied by 32,767 and rounded. At rest it points right. The player can switch pilots without changing which heading goes with each track. Group uses the most recent sampled heading between poses. Compare carries the actual endpoints instead.

Each scrolling comparison carries
`comparison.latest.tape.leadEvents` for the latest champion. The early
tape stays unchanged even when both champions share their first flight.

Each entry has a `kind` and a `t` in elapsed game milliseconds, rounded
like the poses. A tick can fall between poses. Each new tenth of valid
progress yields `progress`, each ordered first passage yields `checkpoint`,
and a tick that reduces HP yields `impact`. Each new impact includes
`hp` and `pose: [x, y, a]`, the remaining integer health and corrected
pose at the end of that tick. Several hits can fall between samples.
There are no new sensor rays, choices or jet powers on an impact record. If either
field is absent, keep its last observed value until the next sample.
The last entry is `finish`,
`loss` at zero HP, or `timeout` with HP remaining. Keep tied entries in
order, including an impact followed by a loss at the same time.

These are observations. They carry no points or reward signs. Saves omit
them. Older recordings, single-room comparisons and calls without opt-in omit the
arrays. Treat missing annotations as unknown. Poses alone cannot establish
which openings the game credited.

### Reading checkpoint credit

For each scrolling run in `comparison.early` and `comparison.latest`, read
`run.passedCheckpoints` and use `run.tape.checkpoints.length` for the total.
Use `run.checkpointCount` if the recorded course is unavailable. Single-room
runs omit both counts and use only `checkpoint`.

For example, a five-screen replay can include these fields after a timeout.

```json
{ "passedCheckpoints": 2, "checkpointCount": 4, "checkpoint": false, "finished": false }
```

`checkpoint` stays false until Pip clears all four joins. In training, this
result would earn `200 × 2 / 4 = 100` checkpoint points before the multiplier.
The [training score](../experiment/README.md#rewards-v6) divides
total passes by total available checkpoints across three training caves.
It excludes this replay.

## Game verification

The [practice parity runner](../../frontend/verification/parity/README.md)
loads the same generated JavaScript and game Wasm bytes in Node and a Chromium
worker. Its receipts record `revision`, `glueSha256`, `wasmSha256`, and runtime
versions.

Use Node 24, Playwright, and Chromium. For an engine-only checkout, set
`PLAYWRIGHT_ROOT` to the directory containing `node_modules/playwright`.
Run from the repository root after building the module.

### Single-room checks

`practice-parity-v4` uses generator 3, motion 9, and rewards 6. Run each
command separately. The `--ticks` flag adds three fixed cases to the default
suite. The `--courses` flag selects five more course configurations.

```sh
node frontend/verification/parity/run.mjs --ticks
node frontend/verification/parity/run.mjs --courses
node frontend/verification/parity/run.mjs --recovery
```

The module export `practiceFixtures()` takes no arguments and returns a v3
JSON string for a clean finish, damaging contacts, and a timeout. The runner
compares every completed tick through termination and checks the score terms.
It reports the first differing tick or score field. The raw JSON must keep
the [v3 SHA-256 digest](../../frontend/verification/parity/ticks.mjs)
`09e425f4bc6c3180ebcc658e923df9665c7ba8ddd5261bc34e029e6405997ef9`.
Champion replays still use sampled frames.

With `--recovery`, the runner compares 12 checkpoints byte for byte between
Node and the Chromium worker. Three come from generation 5. The other nine
come from generation 10 across three seeds and visible counts of 0, 1, and
12. The runner sets the saved visibility to zero for those nine after the
final replies. The receipt records the combined digest in
`recovery.checkpointsSha256`.

The historical single-room checks for PR #20 used revision
`3e7c15be6ac1ad9ae0b345c411b5467e6927d473` and Wasm SHA-256
`ef902e506549fe514d1d4d2b84516cbf06feb4e19d613637ebe37e16a9c8e9e6`.
Node 24.19.0 and a Chromium 149.0.7827.55 worker matched byte for byte on
1,542 replies, 12 saves, and the three fixed traces. Both runtimes used
the same Wasm module. The 16-pilot plans and fixed cases covered only
single rooms. These checks excluded native Rust.

### Scrolling checks

Run the scrolling suite separately with generator 4, motion 9 or 10, and rewards 6.

```sh
node --test frontend/verification/parity/route.node.mjs
node frontend/verification/parity/run.mjs --routes
```

The suite compares route geometry, replies, and saves across runtimes.
It checks sample timing, matches tracks and origins by slot, and tests
continuation from a single room to six screens. Run
[`--rooms`](../../frontend/verification/parity/README.md#caves-made-of-rooms)
separately for generator 5.

### Population studies

The optional study runs the game Wasm in Node without a browser. Use Node
24.19.0 and [check that each log has output](../../docs/training/build.md#compare-single-rooms-with-scrolling-caves). To repeat the
[historical Open chamber protocol](../experiment/README.md#historical-single-room-comparison),
omit `--routes` and compare pooled `unseen.early` and `unseen.latest` finishes.
Keep each run's revision and build hashes with its results.

```sh
node frontend/verification/parity/study.mjs --group unseen
```

The two-screen study reuses each session seed as `route.seed`. It generates
separate layout seeds for each training batch. Report its results separately.

```sh
node frontend/verification/parity/study.mjs --group unseen --routes
```

## Vue client integration

The offline game uses the Vue client in [frontend/src](../../frontend/src).

Choose one or two cards. [The client](../../frontend/src/cards/plan.ts) builds
the multipliers from those cards, including their direction and balance.
It sends the eight base values and any active extras to the worker. Card
names stay in the client. The preset label for a new level is `balanced`.

`frontend/src/training.worker.ts` embeds the Wasm bytes in both builds.
The same worker trains bots and [reads saved champions](#read-a-saved-champion).
Both builds put the worker inside the game's own script. Each training run
or inspection starts a new worker from that copy, so neither downloads
anything. The build fails unless the worker holds exactly one copy of the
engine.

In the web build, `frontend/src/web-build.ts` puts the styles, fonts and
artwork in the page and its script. A fresh visit then takes two requests.
The first use of the engine takes no more, whether the player starts
training or inspects a saved pilot. The build stops if it writes another
file. The [web check](../../frontend/verification/web/README.md) counts the
requests in Chromium.

`TrainingStart` in `frontend/src/types.ts` carries `configJson`, `seed`, and
optional `memory`. The worker requires explicit integer `population` and
`generations` values, even though Rust defaults the population to 256.
The worker requires a scrolling `route` for new levels and continuations.
It can resume an unfinished single-room save under its original rules.
The direct `Practice` API also supports new single-room plans.

| `memory` | Behaviour |
| --- | --- |
| Omitted | Start fresh without checkpoint replies. |
| `{ mode: 'new' }` | Start fresh with checkpoints. |
| `{ mode: 'resume', bytes, generation }` | Resume an unfinished plan. Supply its saved budget and generation. The worker reapplies `visible`, defaulting to 12. |
| `{ mode: 'continue', bytes, generation: 0 }` | Start a new plan with the supplied settings and seed. |

The start request runs the first batch. Each subsequent `'advance'` runs
up to eight pilots. `frontend/src/runtime.ts` waits for
each reply before requesting another batch. A `{ visible: count }` request
changes visibility without advancing or sending a reply.

A normal reply contains `{ snapshot }`. With `memory` enabled, the worker also
transfers `checkpoint` at each completed generation and at the end of the
[final exam](../experiment/README.md#final-exam). Check every snapshot for
`sample`. The worker closes after the exam, not at `done`.

In **Group**, set **Visible pilots** to zero to turn off group graphics.
Generations that start at zero visibility skip live tracks and intermediate
comparisons. All pilots still fly three caves. The worker still reports
summaries, scheduled validation, and the final comparison.

With one visible pilot, the first scrolling sample arrives in the first
batch. With two or more, it arrives when the generation ends. **Group**
can keep playing an earlier recording while training advances. Its
generation and origins describe the displayed tracks. **Show latest group**
switches to the newest available recording. When a group plays to the end
during training, the next available group starts. Moving the slider to the
end [holds that frame](../../docs/training/architecture.md#how-to-hold-a-frame).

**Compare** keeps the recorded pair and its generation on screen even when
a new pair arrives. Select **Load latest replay** or return to **Group**
and reopen **Compare** to see the newest pair.

If checkpoint creation fails, the worker warns, sends the snapshot alone,
and retries at the next boundary if one remains. If storage fails,
`frontend/src/bot-ui/memory.ts` keeps the latest save in the current tab.
Closing the tab can lose that progress.

The worker frees the instance and closes after the final reply. An invalid
budget, missing embedded module, rejected save, or inconsistent progress
ends the worker with `{ error }`. Restart with a valid plan or the bot's last
compatible checkpoint.

### Read a saved champion

The **Brain** page reads a champion through a one-shot worker. The client
creates it on demand, while the page is open and the tab is visible.
Training keeps its own worker, which never handles this request.

| Direction | Message | Meaning |
| --- | --- | --- |
| Input | `{ inspect: Uint8Array }` | The full checkpoint of the selected bot |
| Input | `{ inspect: Uint8Array, replay: true }` | The same, and [the flights](#fly-a-saved-champion-again) too |
| Response | `{ champion: string }` | The [report](#inspect-a-saved-champion) from `inspectChampion(bytes)` |
| Response | `{ champion: string, replay: string }` | The report and the result of `replayChampion(bytes)` |
| Response | `{ failure: 'incompatible' }` | The engine rejected the checkpoint. |
| Response | `{ failure: 'error' }` | Anything else failed, such as loading the engine. |

The worker sends one response and closes. The types `InspectionRequest` and
`InspectionReply` are in `frontend/src/brain-data/reader.ts`.

The client follows these steps for each request:

1. Check that the byte count matches the bot's saved `size`. A mismatch
   gives `incompatible` without starting a worker.
2. Send a copy of the bytes. Never transfer the buffer, because the save
   library still uses it.
3. Stop the worker after a response, a cancelled request, or 15 seconds. A
   timeout gives `error`.
4. Check the report again in `parseChampion`. The layout, sizes, seed,
   generation, budget, and course must match the selected bot.
5. Freeze the report. If the bot or its checkpoint changed during the read,
   drop the report and return `changed`.

The report carries all 6,614 weights as exact Float32 values. Round them for
display only. `reference` holds the earlier winner. Subtract its weights to
compare the two pilots. The difference can't show that one descends from the
other, or which mutations happened.

The checkpoint holds no flight. The client offers a recording only if it
arrived in the same training reply as those checkpoint bytes. It checks and
copies that recording, and keeps it in memory. The next checkpoint replaces
it, or clears it if that reply has no recording. Reloading the page, starting
or resuming a level, or changing bots also clears it. The weights stay
readable from the save. If the recording is missing or malformed, the client
still shows the weights.
