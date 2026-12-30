# Reproduce the two-screen study from a clean clone

This folder lets anyone rerun the study of inheritance, damage rewards and
training style, then check the new logs with the original checker's rules. It
supports the [controlled comparison](../../docs/first-experiment.md#run-a-controlled-comparison)
and the [handoff evidence](../../AGENTS.md#handoff-evidence). It contains no result.

A rerun is a **reproduction**. The original recording is private, and nothing in
Git can prove it. The seeds were new only to that recording, so a rerun gives no
new confirmatory evidence. Every report and JSON file from
[reproduce.py](reproduce.py) says so and names its commit and code.

**Trust only logs that you made from a fresh build.** The checks show that a log is
complete and agrees with itself and with the named code's rules. They can't show
who made it. If someone sends you logs, treat a pass as a consistency check and
run the study yourself.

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
| "Only the replication uses fresh seeds" in the [engine guide](../../engine/experiment/README.md#optional-native-studies-protocol-2) | That was true once. A rerun of either single-room set is only a reproduction. |
| The sealed log | The original recording. Use [a fresh log](#fresh-single-room-log). |
| Identity sheet, coordinator and authorization | Steps of the original run. A reproduction doesn't need them. |

## Test the tools

These need Linux with GNU coreutils, Git, Bash and Python 3.12 or later. They run no game code.

```sh
python3 -B tools/experiment/test_reproduce.py
python3 -B tools/experiment/reproduce.py selftest GoodEvidence Statistics SealedPlan
```

Leave out the three names to run all of `tools/experiment/sealed/test_check_scrolling.py`.
That takes about two minutes. Don't start that file directly. It needs the original
folder names, which `selftest` recreates in a temporary folder.

## Choose the commit

Clone the repository with its full history. Then let the wrapper find the newest
commit on `develop` that still holds the study's exact code:

```sh
git fetch origin
git switch --detach origin/develop
git switch --detach "$(python3 -B tools/experiment/reproduce.py find)"
python3 -B tools/experiment/reproduce.py identity
```

This works after `develop` moves on. Later engine changes are refused on purpose,
so return to the commit that `find` prints instead of editing the pins. To test an
unmerged branch, use `find HEAD` there.

`identity` refuses the checkout unless:

- the commit has a parent and is on a remote-tracking branch
- `engine/experiment`, `engine/neural`, `engine/web` and the five study files in
  `frontend/verification/parity` match the pinned Git IDs
- no file is changed or untracked

## Run it

You need Rust 1.85.0, Node 24, GNU time at `/usr/bin/time` and the
[Wasm build tools](../../engine/web/README.md#build-from-the-repository-root).
Start `bash` at the root of the clean checkout and keep it open for every step.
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
summaries. These checks say nothing about the original private log.

The other three single-room commands are in the
[engine guide](../../engine/experiment/README.md#optional-native-studies-protocol-2).
This folder has no checker for their logs.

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

Run the format check, then the study:

```bash
parity=frontend/verification/parity
for mode in smoke study; do
  begin "wasm-$mode"
  node --version >> "$out/wasm-$mode/revision"
  sha256sum "$parity"/{frozen.mjs,frozen.node.mjs,frozen.md,study.mjs,route.mjs} >> "$out/wasm-$mode/revision"
  /usr/bin/time -v -o "$out/wasm-$mode/$mode.time" node "$parity/frozen.mjs" "--$mode" \
    > "$out/wasm-$mode/$mode.jsonl" 2> "$out/wasm-$mode/$mode.err"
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

Exit status 0 means the logs are complete and consistent, whatever they found. 1
means the wrapper refused the checkout or found a problem. 2 means wrong usage.

### Read an uninformative comparison

If both pooled champions finish fewer than 5% of their caves, or both more than
95%, completion can't separate them. That means at most 102 or at least 1,946 of
2,048 finishes. The report lists each such comparison, and the JSON sets
`uninformative` to `true`. For Wasm it also sets the pooled completion difference
to `null`. The values for each seed stay as recorded. Don't draw a conclusion from
them or put another outcome in their place.

## Report the outcome

The reports record the commit, code, compiler, C library, platform and Node
version. Add your commands, results and unresolved differences. Exact digits are
expected only from the same platform and toolchain. Report any other difference
as a finding.

For local comparisons, consider adding a short manual note about the CPU model
and relevant options from `RUSTFLAGS` or Cargo configuration overrides. Leave
out private paths and secrets. Avoid pasting environment or configuration dumps.

Share `reproduction.md`, `reproduction.json` and `g3.json`. Keep raw logs out of
Git. The `.err` files contain paths from your machine.

## Limits

- The wrapper trusts the `revision` file and the log's own account of which code
  ran. It can't detect an invented log, and it doesn't show that the physics is right.
- The older `frontend/verification/parity/study.mjs` compares two replays without
  their starting position. This study's `frozen.mjs` does compare it. Neither script
  rejects HP that rises during a replay. Stricter checks belong in a new version,
  because changing either file would change the study's identity.
