# Reproduce the two-screen study from a clean clone

This folder lets anyone rerun the study of inheritance, damage rewards and
training style, then check the new logs with the original checker's rules. It
supports the [controlled comparison](../../docs/first-experiment.md#run-a-controlled-comparison)
and the [handoff evidence](../../AGENTS.md#handoff-evidence). The guide includes
[six reference hashes](#compare-the-six-logs). The raw logs stay private.

A rerun is a **reproduction**. The original recording is private, and nothing in
Git can prove it. The seeds were new only to that recording, so a rerun gives no
new confirmatory evidence. Every report and JSON file from
[reproduce.py](reproduce.py) says so and names its commit and code.

Run the study from a fresh build. A pass means the supplied logs met the
[checks below](#limits). The checker cannot authenticate the logs or establish who made them.

All seeds are public practice seeds. Never use them for a championship.

## What is here

[reproduce.py](reproduce.py) holds the SHA-256 of each archived file and refuses
to run if one changed.

| File | Content |
| --- | --- |
| [sealed/protocol-1.0.txt](sealed/protocol-1.0.txt) | The plan, byte for byte. It is plain text because three of its links have no target here. |
| [sealed/seeds.tsv](sealed/seeds.tsv) | The 160 session seeds |
| [sealed/exam-caves.tsv](sealed/exam-caves.tsv) | The 128 exam caves in order |
| [sealed/check_scrolling.py](sealed/check_scrolling.py) | The original checker. It accepts only the commits of the original recording. |
| [sealed/test_check_scrolling.py](sealed/test_check_scrolling.py) | Its synthetic tests. One redraws every exam cave from the seeds. |
| [test_reproduce.py](test_reproduce.py) | Tests of the wrapper, with invented logs and small stand-in repositories |

## Names you will meet in the study files

The archived files, `two_screens.rs` and `frozen.md` keep their original wording,
because their hashes identify the study. They mention things this repository
doesn't contain.

| They mention | What to know |
| --- | --- |
| `PROTOCOL.md` | It is [sealed/protocol-1.0.txt](sealed/protocol-1.0.txt) here. |
| `Scrolling-final`, `Scrolling-before`, `Continuation` | Reports on earlier runs. They are not published, so the earlier counts quoted in the plan and `frozen.md` can't be checked here. |
| Commits `5e68a83`, `acd454d` and `a174678` | Development commits that a clone may lack. The pinned Git IDs in [reproduce.py](reproduce.py) identify the code instead. |
| Commit `049e35e` | The release. Commit `d1a7cc1` on `develop` has the same tree. |
| A "sealed and private" module | `engine/experiment/src/tests/attribution.rs`, included with the study |
| "confirmatory, new seeds" and "fresh seeds and caves" in raw logs | These labels describe the original runs. Those seeds have now been flown, so in your logs they mean a reproduction. |
| `replication` in the [engine guide](../../engine/experiment/README.md#optional-native-studies-protocol-2) | Those seeds were fresh only when the study first ran. Both sets now use known inputs. |
| The sealed log | The original recording. Use [a fresh log](#fresh-single-room-log). |
| Identity sheet, coordinator and authorization | Steps of the original run. A reproduction doesn't need them. |

## Choose the commit

Use a separate, clean clone with full history, Linux, GNU coreutils, Git,
Bash and Python 3.12 or later. Keep this guide and the
[CLI setup](../../docs/training/build.md#set-up-wasm-bindgen-for-this-shell)
open while you switch commits. PR #24 predates these instructions.
Run the commands from the repository root in a new Bash session.

The walkthrough uses the public merge of PR #24. The study pins whole engine
directories. The later README edits in `engine/experiment` and `engine/web`
change both Git IDs, so `identity` must refuse that checkout. To compare all
[six logs](#compare-the-six-logs), include the [other three G3 runs](#other-three-g3-runs)
before the native study.

```bash
set -eu
git fetch origin
git switch --detach origin/develop
study=7d2aa33e7d72ae670a2aab3f523e1a14eaffd11d
git merge-base --is-ancestor "$study" origin/develop
test "$(python3 -B tools/experiment/reproduce.py find "$study")" = "$study"
git switch --detach "$study"
python3 -B tools/experiment/reproduce.py identity
```

With no argument, `python3 -B tools/experiment/reproduce.py find` searches
the first-parent history of `origin/develop` for the newest commit with the
wrapper and matching sources. The commands above start that search at the
PR #24 merge. If the check fails, check your clone and revision. Leave the pins intact.

`identity` refuses the checkout unless:

- the commit has a parent and is on a remote-tracking branch
- `engine/experiment`, `engine/neural`, `engine/web` and the five study files in
  `frontend/verification/parity` match the pinned Git IDs
- tracked files are unchanged and any untracked files match the repository’s ignore rules

## Test the tools

These tests run without the game.

```sh
python3 -B tools/experiment/test_reproduce.py
python3 -B tools/experiment/reproduce.py selftest GoodEvidence Statistics SealedPlan
```

Leave out the three names to run all of `tools/experiment/sealed/test_check_scrolling.py`.
That takes about two minutes. Don't start that file directly. It needs the original
folder names, which `selftest` recreates in a temporary folder.

## Run it

Use Rust 1.85.0 with the `wasm32-unknown-unknown` target, wasm-bindgen CLI
0.2.100, Node 24.19.0, GNU time at `/usr/bin/time` and the
[Wasm build tools](../../engine/web/README.md#build-from-the-repository-root).
Keep the same Bash session open for every step.
Any failure closes that shell. Your logs stay in the folder that the first step prints.

To work offline, load your prepared tools first. Then export
`CARGO_NET_OFFLINE=true` and point `CARGO_HOME` at a writable copy of the package
cache. Point `CARGO_TARGET_DIR` and `TMPDIR` at new folders outside the checkout.
If rustup has 1.85.0 under another name, export that name as `RUSTUP_TOOLCHAIN`.

The original runs took about this long on one laptop, one after another. Yours
will differ, and the first build comes on top.

| Step | Time |
| --- | ---: |
| Short native check | 2 minutes |
| Fresh single-room log | 4 to 5 minutes |
| Native study | 12 to 13 minutes |
| Wasm study | 17 minutes |

```bash
set -euo pipefail
umask 077
out=$(mktemp -d)
echo "$out"
export RUSTUP_TOOLCHAIN=${RUSTUP_TOOLCHAIN:-1.85.0}
if [[ $("${RUSTC:-rustc}" --version) != "rustc 1.85.0 "* || $(cargo --version) != "cargo 1.85.0 "* ]]; then
  echo "This study needs Rust 1.85.0" >&2
  exit 1
fi
python3 -B tools/experiment/reproduce.py identity
fetch() { [[ ${CARGO_NET_OFFLINE-} == true ]] || cargo fetch --locked "$@"; }
fetch --manifest-path engine/experiment/Cargo.toml
export STUDY_REVISION=$(git rev-parse HEAD)
begin() {
  mkdir "$out/$1"
  git log -1 --format='%H %T %P' > "$out/$1/revision"
  git status --porcelain > "$out/$1/git-status"
}
native_tools() {
  { "${RUSTC:-rustc}" -vV; cargo --version; getconf GNU_LIBC_VERSION; uname -srm; } >> "$out/$1/revision"
}
finish() { (cd "$out/$1" && sha256sum -- * > SHA256SUMS); }
fly() {
  cargo test --manifest-path engine/experiment/Cargo.toml --release --locked --offline --jobs 1 \
    --lib "$1" -- --ignored --exact --nocapture --test-threads=1
}
```

If you need wasm-bindgen on x86-64 Linux, set `scratch="$out"` in this
shell and run the [CLI setup block](../../docs/training/build.md#set-up-wasm-bindgen-for-this-shell)
from the current guide. Keep this shell open so the release build sees the CLI.

### Short native check

```bash
begin trial
native_tools trial
fly tests::two_screens::trial > "$out/trial/trial.log" 2> "$out/trial/trial.err"
python3 -B tools/experiment/reproduce.py guard --native "$out/trial"
```

### Fresh single-room log

`two_screens.rs` repeats functions from `attribution.rs`. Its comparison test asks
for a "sealed log". Give it a fresh one from this checkout. All 67 rows for seed
1031 must match character for character.

```bash
begin g3
native_tools g3
fly tests::attribution::study > "$out/g3/g3.log" 2> "$out/g3/g3.err"
SEALED_LOG="$out/g3/g3.log" fly tests::two_screens::single_room_rows_match_the_sealed_log \
  > "$out/g3/copy.log" 2> "$out/g3/copy.err"
finish g3
python3 -B tools/experiment/reproduce.py g3 "$out/g3" --json "$out/g3.json"
```

The copy test covers only seed 1031. For all eight seeds, the wrapper checks row
order, seeds, engine settings and caves. It recomputes training and exam summaries
from the logged flights. The log omits individual validation flights, so the
wrapper checks the validation schedule, trial counts and plausible bounds on the
initial population and generation 1 and 10 champion summaries. A pass cannot
verify those values against raw flights. The wrapper also skips the original
analyst’s comparison of exam records when one pilot fills two champion roles.
These checks say nothing about the original private log.

### Other three G3 runs

Skip this step if you only want the two-screen study. The
[engine guide](../../engine/experiment/README.md#optional-native-studies-protocol-2)
lists all four single-room commands. The previous step already ran
`attribution-original`. Only that log goes through the G3 wrapper.

Use the same Bash session to run the other three tests. Check for one passing
test in each log.

```bash
single_room() {
	begin "$1"
	native_tools "$1"
	fly "$2" > "$out/$1/$1.log" 2> "$out/$1/$1.err"
	finish "$1"
	grep -F 'test result: ok. 1 passed' "$out/$1/$1.log"
}
single_room attribution-replication tests::attribution::replication
single_room feedforward-original game::baseline::feedforward::chamber_arms
single_room feedforward-replication game::baseline::feedforward::chamber_arms_replication
```

### Native study

```bash
begin native
native_tools native
EXAM_CAVES="$PWD/tools/experiment/sealed/exam-caves.tsv" fly tests::two_screens::study \
  > "$out/native/study.log" 2> "$out/native/study.err"
finish native
```

### Release Wasm

The study used the release module, so build it from the release commit in a
separate clone. If a hash differs, stop and report it. Don't edit the hash.

```bash
release=d1a7cc1e707ea99f3f64738f91a705c64db6c73d
git clone --quiet --no-checkout . "$out/release"
git -C "$out/release" checkout --quiet --detach "$release"
test "$(git rev-parse "$release^{tree}")" = 0380c992f21d7e07756b794dd7afc88c9b774eab
(
  cd "$out/release"
  fetch --manifest-path engine/web/Cargo.toml --target wasm32-unknown-unknown
  bash engine/web/build.sh
  cd frontend/generated
  sha256sum -c <<'SUMS'
0e656c89ee1b73673e45040b0d8009ccce860bb9ab9a63563d77fd954c9ba2e6  dd_web_bg.wasm
0e281edd74a69bd69a94c78326b94760bb258804518605f63f29a7db8c505789  dd_web.js
SUMS
)
test ! -e frontend/generated
cp -rT "$out/release/frontend/generated" frontend/generated
```

This copies the whole generated folder, including its hidden checksum file, so the
normal `engine/web/build.sh` can replace it later. The step stops if
`frontend/generated` already exists. Start from a checkout without one.

Use Node 24.19.0, the version tested for this command. The script runs only
when `import.meta.main` is true. A runtime that leaves it undefined can exit
successfully with an empty log. Check the version and each output file.

```bash
test "$(node --version)" = v24.19.0
parity=frontend/verification/parity
for mode in smoke study; do
  begin "wasm-$mode"
  node --version >> "$out/wasm-$mode/revision"
  sha256sum "$parity"/{frozen.mjs,frozen.node.mjs,frozen.md,study.mjs,route.mjs} >> "$out/wasm-$mode/revision"
  /usr/bin/time -v -o "$out/wasm-$mode/$mode.time" node "$parity/frozen.mjs" "--$mode" \
    > "$out/wasm-$mode/$mode.jsonl" 2> "$out/wasm-$mode/$mode.err"
  test -s "$out/wasm-$mode/$mode.jsonl"
  finish "wasm-$mode"
  if [[ $mode == smoke ]]; then
    python3 -B tools/experiment/reproduce.py guard --wasm "$out/wasm-smoke"
  fi
done
```

### Check and report

```bash
python3 -B tools/experiment/reproduce.py study --native "$out/native" --wasm "$out/wasm-study" \
  --unblind --json "$out/reproduction.json" > "$out/reproduction.md"
```

If Wasm can't run, replace `--wasm DIR` with `--no-wasm "REASON"`. The report
repeats your reason, so leave out names and paths from your machine.

| Output | Expected rows |
| --- | ---: |
| `trial.log` | 142 |
| `g3.log` | 469, of which 67 for seed 1031 |
| `study.log` | 912 |
| `smoke.jsonl` | 18 |
| `study.jsonl` | 1,491 |

Exit status 0 means the requested checks passed, whatever the study found.
Status 1 means the wrapper refused the checkout or found a problem. Status 2
means wrong usage.

### Read an uninformative comparison

If both pooled champions finish fewer than 5% of their caves, or both more than
95%, completion can't separate them. That means at most 102 or at least 1,946 of
2,048 finishes. The report lists each such comparison, and the JSON sets
`uninformative` to `true`. For Wasm it also sets the pooled completion difference
to `null`. The values for each seed stay as recorded. Don't draw a conclusion from
them or put another outcome in their place.

## Compare the six logs

Start at [Choose the commit](#choose-the-commit) and include the [other three G3 runs](#other-three-g3-runs).
After the [Wasm and native report](#check-and-report), run this block in the same shell.
Keep JSON lines that start with `{` in their original order. Hash G3 rows
byte for byte, including each final line feed.

For G4, remove only the top-level `revision` from the native protocol row
and the top-level `elapsedMs` arrays from Wasm rows. Those arrays hold 624
computer timings across 192 rows. Use Python 3.12.3 to write compact JSON
with sorted keys and one line feed per row. Keep the game times.

```bash
python3 -B - "$out" <<'PY'
import hashlib, json, sys
from pathlib import Path

root = Path(sys.argv[1])
for name, omit in [
	("g3/g3.log", None),
	("attribution-replication/attribution-replication.log", None),
	("feedforward-original/feedforward-original.log", None),
	("feedforward-replication/feedforward-replication.log", None),
	("native/study.log", "revision"),
	("wasm-study/study.jsonl", "elapsedMs"),
]:
	digest = hashlib.sha256()
	count = 0
	with (root / name).open("rb") as log:
		for line in log:
			if not line.startswith(b"{"):
				continue
			if omit:
				row = json.loads(line)
				row.pop(omit, None)
				line = (json.dumps(row, sort_keys=True, separators=(",", ":")) + "\n").encode()
			digest.update(line)
			count += 1
	print(name, count, digest.hexdigest())
PY
```

Compare each count and SHA-256 with the table below. The [rerun report](../../docs/training/results.md#what-the-public-rerun-reproduced) describes the tested environment and limits.
If a result differs, keep the log and report the difference with the tool versions.

| Log under `$out` | Rows | SHA-256 |
| --- | ---: | --- |
| `g3/g3.log` | 469 | `b14b528f238c28550d8f96762d06601f6a473cb94ea2cb3b6a4e6d3b376bc0e4` |
| `attribution-replication/attribution-replication.log` | 469 | `b3902398bb7b685f6101eb03833cdb64cc1a69eab667dbc577df1cf9a82c8911` |
| `feedforward-original/feedforward-original.log` | 103 | `3ec78a4bdc3c9054fc54b4a449cc999bdd458f83289012141cbb774d597d20fd` |
| `feedforward-replication/feedforward-replication.log` | 103 | `5e1e5926fd8477b06b1340372dc82e6a86fe9150d22851366040c8c055e04538` |
| `native/study.log` | 912 | `cbacf84b4945f7abde9177bf81b7a176f75bd773d1e1347be10992520d1ae9a5` |
| `wasm-study/study.jsonl` | 1491 | `af13e22a2aa504e5d305c463390b3afd9a45c334907445875dcf73b72bfcce67` |

## Report the outcome

Each run’s `revision` file starts with the Git commit, tree and parents.
For native runs, `native_tools` adds the compiler details, Cargo version,
glibc version, kernel and architecture. The Wasm steps record the Node version
and script hashes. The wrapper relies on these records for the reported tool versions.

Record the CPU model separately. Note any compiler or Cargo overrides that
affected the build, or say if you used none. Include the Wasm target,
wasm-bindgen CLI version, commands, results and unresolved differences.
Omit machine names, local paths and private settings. Avoid configuration dumps.
Different platforms and toolchains can give different results.

Share `reproduction.md`, `reproduction.json` and `g3.json`. Keep raw logs out of
Git. The `.err` files contain paths from your machine.

## Limits

- The native study and the Wasm study report validation summaries without
  individual validation flights. The checker can test their schedules, counts
  and bounds. It cannot recompute the results. It also relies on the recorded
  path, layout, save and reply hashes.
- The wrapper trusts the `revision` file and the log's own account of which code
  ran. It can't detect an invented log, and it doesn't show that the physics is right.
- The older `frontend/verification/parity/study.mjs` compares two replays without
  their starting position. This study's `frozen.mjs` does compare it. Neither script
  rejects HP that rises during a replay. Stricter checks belong in a new version,
  because changing either file would change the study's identity.
