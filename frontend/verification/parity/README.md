# Practice outcome parity v4

Use Node 24 and Chromium. The repository pins Playwright 1.61.1
in `arcade-tests`. Run the comparisons from the repository root with the
[offline build prerequisites](../../../engine/web/README.md) already present.

```sh
bash engine/web/build.sh
node frontend/verification/parity/run.mjs
```

Set `PLAYWRIGHT_ROOT` to an alternative directory containing
`node_modules/playwright` and `CHROME_BIN` to a Chromium executable as needed.
For an exported source tree, set `SOURCE_REVISION` to the prepared commit.
Otherwise the receipt uses local Git HEAD, or null outside Git. Record any
uncommitted source changes separately. The Wasm and glue SHA-256 values
identify the actual build, independent of the checkout.

The runner reads the generated JS and Wasm once. Node and a fresh dedicated
module worker on an offline blank Chromium page use those bytes with
`initSync`. No server or frontend bundle is needed. A successful invocation
prints one JSON receipt with versions, inputs, counts and SHA-256 digests.
`repliesSha256` covers the ordered JSON arrays of raw reply strings including
samples. `outcomesSha256` covers parsed all-visible boundaries without samples.
On failure, the process exits nonzero. A cross-runtime mismatch reports the
first differing reply and field, including frame index, measured time and the
corresponding recorded tick where available. An encoding-only difference fails too.

## Reproduce the population study

After the Wasm build, run this optional study with Node 24. It uses no browser
and runs independently of the parity suites. The first command runs both
groups. The next two select one group each.

```sh
node frontend/verification/parity/study.mjs
node frontend/verification/parity/study.mjs --group unseen
node frontend/verification/parity/study.mjs --group training
```

Each seed starts a fresh population of 256 with balanced unit weights,
zero visible pilots and ten generations. The default omits `route` to
fly the single-room protocol from #20 with generator 3, motion 9 and
rewards 6. The command computes all results from the loaded build. The
counts quoted below are from motion 2, when Pip turned on two boosters. A
run with her four jets and no gravity gives other counts.

- `unseen` uses Open chamber seeds 1031, 2027, 3041, 4051, 5077, 6089, 7001
  and 8123. Compare `unseen.early` and `unseen.latest` in the pooled record
  for the generation-one and generation-ten winners. The earlier study recorded
  35 and 48 finishes respectively across 64 unseen trials per generation.
- `training` uses seeds 347, 481 and 917 for both First flight and Open
  chamber. Compare the first and last entries of each pooled `training`
  array. The earlier generation-one counts were 1,077 and 108 finishes
  respectively out of 2,304 training trials per style.

The [original study](../../../engine/experiment/README.md#historical-single-room-comparison)
has no confirmed source revision. The [PR #20 parity build](../../../engine/web/README.md#single-room-checks)
identifies the separate game checks. A later Node rerun of the single-room
Open chamber protocol at `f9230dfaf653c204b66d8c34f9d6d5a2e63c41df` used Wasm
SHA-256 `8efe921832e62791ea3a76efedf64877f7e4a3267033b1dd7b7aeee26b0ba529`.
It reproduced 35/64 finishes in generation one and 48/64 in generation ten.
Those counts describe single rooms only.

Add `--routes` for a separate two-screen study with generator 4, motion 9
and rewards 6. Each session seed also serves as its route seed. The study
checks the versions in each final save and reports gate counts on both replays.

Output is JSON Lines. The `practice-study-v1` seed and pooled rows retain
their format. Metadata includes the source revision, Node version, build
hashes and a `counts` object with `contract: 1`. Each group's `trialsFrom`
field says where its trial count comes from.

| Group | Trials | Source |
| --- | ---: | --- |
| Training, per generation | 768 | `assumed` from the reported 256 pilots and three caves per pilot |
| Initial validation | 768 | `reported` by the engine |
| Each validation champion | 3 | `reported` by the engine |
| Each unseen test result | 8 | `reported` by the engine |

The study infers finishes with `round(completion × trials)` and checks
that completion, progress and HP agree with whole trial counts. A whole
result alone cannot confirm the training denominator. The test replies
also omit the eight unseen cave seeds, so the study can verify the count
but cannot independently identify those caves.

Each seed record includes all training summaries, the final validation
report, separate eight-cave test results, the single replay's end positions
and a hash of the raw replies in order. `elapsedMs`
times one full-generation `advance` call, including any scheduled evaluation.
The reply hash excludes this measurement. Pooled records sum finish counts,
weight means by trial count and report the range of paired changes in unseen
finishes. The validation and test statistics for each seed report median
finish times. A null median means nobody finished. The [Node tests](#lightweight-node-tests)
include the study mocks and require no Wasm.

## Scrolling routes

Run this suite separately with generator 4, motion 9 or 10 and rewards 6. The
single-room suites keep their original inputs.

```sh
node --test frontend/verification/parity/route.node.mjs
node frontend/verification/parity/run.mjs --routes
```

The three main `practice-routes-v4` plans use 16 pilots, balanced rewards,
practice seed 731 and route seed 4729. They cover two generations each of
Open chamber (two screens), random (three) and custom (six). For each plan
the runner compares 16, five, one and zero visible pilots in that order,
with eight pilots per batch. Every reply must match across Node and a
fresh Chromium worker. Hidden runs must omit all samples and intermediate
comparisons. The final comparison and every summary must match the
all-visible control.

The body check uses the two-screen chamber with the same seed and pilots for
Pip, Miso, Zip and Luma. It compares all four starting layouts and tracks.
Each body must produce a distinct flight. It also checks each with one and
zero visible pilots and resumes the visible run after generation 1. Pip
keeps motion 9 with no body field. Motion 10 saves the chosen chassis.

Scrolling samples pair each track with its `pilots` entry. One visible pilot
shows slot zero in the first batch. Two or more span the population from
first to last, so the sample arrives in the final batch. The runner checks
the evenly spaced slot indices and matches each track and origin to that
slot in the all-visible control. A fresh first generation contains only
`fresh` pilots. Later generations and continued plans start with `unchanged`
pilots, then `mutated` pilots, then `fresh` pilots. The checks use the current
5% quotas at both ends. With five visible pilots out of 16, the slots are
0, 3, 7, 11 and 15. Each main case records both generations in `sparsePilots`.
After breeding, those slots show one unchanged pilot, three mutated pilots
and one fresh pilot. The engine labels each slot with the same rule it uses
for reproduction. One-room samples keep the first slots and omit `pilots`.

Each screen spans 64 units with 15,000 ms to its exit. Checkpoints sit at the screen joins,
and the finish is five units before the end. Each scrolling replay reports
integer `passedCheckpoints` and `checkpointCount`. The latter must match the
recorded course. The `checkpoint` flag is true exactly when the pilot passed
all intermediate gates in order. A finish requires that full sequence.
Progress must lie between the last gate passed and the next target.
One-room replays must omit both counts.

Each ordered gate counts once. A later crash or timeout preserves the
credit. Rewards 3 sums integer passes across all three training caves,
divides once by the total available gates, then scales that fraction by
`weights.checkpoint × 200`. On six screens, the same six passes out of 15
earn exactly 80 points at unit weight in any cave order. The runner checks
the winner's term against possible whole counts. The term alone cannot show
how passes split across caves. A zero multiplier requires zero points.

The runner checks reward terms, hazards and recorded choices. Replays
use 15 frames per second plus the terminal pose. Live tracks take every
first, second or third frame and keep the last tick, up to 451 poses.
The runner checks the 1.25-unit radius against
the end walls and nearest wall segments at each recorded pose, allowing
0.0001 unit for rounding. This cannot identify contact ticks between poses.
Each generation's first shared training layout must differ from the other
generation's and the replay's. Changing just the route seed to 4730 must
change the training and replay outlines. Four more custom runs rotate all
six picks through the remaining options. Each screen must show five distinct
outlines. Two-screen runs also cover First flight, Wide bend and gentle.
The narrowest gap at a wall knot must be smaller on the chosen custom
course than on First flight.

The runner checks three-trial time, HP and finish totals against all 16
first-course terminal poses. The public sample only shows the first course.
Aggregate times, HP and completion counts cannot prove that the other two
courses were shared by every pilot.

After generation one the runner saves and resumes an all-visible run of
each main plan. All replies must match uninterrupted play. Final saves must
match across visibility settings and after resume once the saved display
preference is zero. Two one-room plans with different practice seeds also
continue on the same six-screen route. Their early replays must differ and
each must stay fixed for two generations. This checks continuation from
legacy settings created by the current build. It does not import historical
save files or exercise the UI's per-bot unlocks.

The signed-weight check starts a two-screen First flight plan from the
final Open chamber save. It uses practice seed 1987, route seed 4729,
five visible pilots and batches of eight. The plan carries the `precision`
label and explicitly sets `time` to −2, `checkpoint` to −1.5 and `damage`
to 0.5. The runner compares two uninterrupted generations with
the same plan resumed after generation one. Both time contributions must
be positive. The receipt records them in `routes.continuation.timeRewards`.

The runner compares each save byte across runtimes. It reads rule versions
from the bounded JSON header of test saves. Every save uses format 7, motion 9
or 10 and rewards 6. Scrolling saves require generator 4, and the two one-room parent
saves require generator 3. For the signed continuation, it also checks the
continued flag, generation, preset and exact bits of all eight multipliers.
The runner never decodes pilot records or prints saves.

The full suite compares 142 replies and 39 saves. Each main plan contributes
four final saves in visibility order, the generation-one save and the resumed
final save. Next come the two single-room parents in seed order (731, 1987),
then the signed continuation's uninterrupted final save, generation-one
save and resumed final save. Finally each body adds two final saves, the
generation-one save and the resumed final save. `routes.checkpointsSha256` covers the combined
bytes in that order.

### Caves made of rooms

Run Vertical caves and the Custom room builder with `practice-rooms-v2`. Both use generator 5.

```sh
node frontend/verification/parity/run.mjs --rooms
```

The check trains 16 pilots for two generations in caves of two, four and six
rooms, with practice seed 731 and route seed 4729. It compares every reply and
save, then resumes each level after generation 1. Both runs of the two-room
cave go on through its [final exam](../../../engine/experiment/README.md#final-exam).
That saved bot continues on a six-card Custom course with a random room and
all three natural obstacles. Its two memories alternate between Vertical caves
and six hairpins with 17 checkpoints. Both runs go through the exam with the
same replies and final save. The check compares the builder examples across
runtimes and matches the Custom replay geometry to the example for its seed.

A last case trains 16 pilots in Gentle turns and sends them on to a two-room
cave. The report lists the kinds of room, the size, the time limit and the
progress of each case, and the results of both exams.

It also runs [official flights](../../../engine/experiment/README.md#official-flights),
as the server will. For each case, it takes the champion's brain out of the
save and makes a cave file with the same final deadline as the replay. The
file gives one fixed clock for the whole run. The official flight must match
that replay frame by frame, in Node and in Chromium. One more flight goes
straight through twelve rooms to the finish. A brain or a file that can't be
used must give the expected error. `rooms.flightsSha256` covers all of these,
and `repliesSha256` only practice.

### First flight finish check

Run the fixed starter case alone with the same Wasm in Node and Chromium.

```sh
node frontend/verification/parity/run.mjs --route-finish
```

The `practice-route-finish-v3` check repeats the two-screen First flight
case from `--routes` with all 16 pilots visible, practice seed 732 and route
seed 4729. Not every group of 16 untrained pilots has a clean finish, and
seed 732 does. The standalone run requires a clean
finish with 100 HP before 18,000 ms. It reports the result in
`cases[0].finish`. Compare it with `routes.starter.finish` from the full
suite. Its one reply repeats the same trial and adds no independent evidence
of learning.

A replay reports the gate counts and replay seed. A training track reports
the pilot slot, a measured time between the full-height gate and exit, and
the terminal pose at or beyond the exit. This identifies the training trial
without inferring an exact crossing tick. Training tracks stay separate from
the replay coverage below.

## Fixed game ticks

Use a build that exports `practiceFixtures()` from `dd_web.js`. Add `--ticks`
to run the default suite and the [fixed game comparison](../../../docs/first-experiment.md#repeat-with-the-game-engine).

```sh
node frontend/verification/parity/run.mjs --ticks
```

Node and a fresh Chromium worker call `practiceFixtures()` with no arguments.
The function runs three fixed pilots outside the training sessions. Version 2
uses the four bytes of each practice seed tag in big-endian order.

| Fixture | Seed tag | Style | Required outcome |
| --- | --- | --- | --- |
| `finish` | `Pip!` | `chamber` | Checkpoint before finish, 100 HP, before tick 1200 |
| `impact` | `BOOM` | `chamber` | Survive a damaging contact, then reach zero HP on a later hit |
| `timeout` | `Pip!` | `gentle` | Reach tick 1200 with HP remaining and no finish |

The runner requires identical raw JSON text. A mismatch reports the fixture,
first differing tick or score field, Node value, and worker value. The runner
checks each row from tick one through termination, including the final state.
It checks the eight signed score terms against the last row using the default
weights and sums them in the game's order.

After those checks, the runner compares `tickFixtures.sha256` with the
versioned baseline in [ticks.mjs](ticks.mjs). The hash covers the exact UTF-8
text returned by `practiceFixtures()`, including the version, all three cases,
and JSON formatting. The run fails if both runtimes produce the same changed
trace or report an unexpected version.

The diagnostic leaves `replies` and `repliesSha256` unchanged.
Each entry in `tickFixtures.fixtures`
reports the checkpoint, finish, and terminal ticks, final HP, and total score.
An unreached gate has a null tick. `contacts` lists the ticks when contact
begins on each side. `hpLoss` lists each `[tick, pointsLost]` pair. If several
sides make contact on one tick, the row gives only their combined HP loss.

These results cover the three fixed pilots. The tick rows omit the cave walls
and gate heights, so the runner checks the reported crossing flags and order
without independently reconstructing the openings. The ordinary training
replays still contain sampled frames.

### Updating the tick baseline

The digest comes from Wasm. A native build gives the same ticks, contacts,
HP and scores, but positions in `finish` can differ in the last digits because
the platform's `tanh` and `exp` differ.

1. For a deliberate change to the fixed traces, increment the report version
   in [fixtures.rs](../../../engine/experiment/src/game/fixtures.rs). Update
   `baseline.version` in [ticks.mjs](ticks.mjs), the synthetic tests and the
   affected expectations. Keep the previous digest during review.
2. Rebuild with `bash engine/web/build.sh` and run
   `node frontend/verification/parity/run.mjs --ticks`. Compare the old and
   new traces and confirm the first changed tick, events and scores follow
   from the intended change. Investigate unexplained differences even when
   both runtimes agree.
3. Use the SHA-256 reported for both runtimes in the mismatch message as
   `baseline.sha256` once the changes are accounted for. Rerun `--ticks` and
   `node --test frontend/verification/parity/course.node.mjs`. Commit the
   version and digest together with the rule change and its explanation.

## Replay evidence

`replayEvidence.examples` records the first clean finish, observed HP loss and
timeout among current winners in the all-visible matrices and uninterrupted
recovery controls. Each generation contributes once per control. A single
replay can satisfy more than one category. `missing` lists categories absent
from this invocation. Run all suites to check coverage across course types.

- A clean finish requires all checkpoints, full progress, a terminal position
  at or beyond the finish and 100 HP before the time limit. Finishes with lower
  positive HP are valid but do not count as clean.
- HP loss is evidence of damage. The first detected drop reports the time
  interval between recorded frames and the total HP lost in that interval.
  A timeout requires positive HP at the time limit without a finish.
  One-room plans use 10,000 ms.
- The game records every eighth tick and the terminal pose. At 120 Hz the
  rounded milliseconds uniquely identify each recorded tick. The runner
  checks this cadence. The adapter exposes checkpoint and finish flags,
  sampled poses, choices, jet powers, memory, rays, HP and training scores. It does not expose
  exact contact or checkpoint ticks, individual impact events, a per-replay
  score or a way to inject a fixed pilot. A matching receipt cannot establish
  equality between samples. Build hashes and the source revision identify the
  rules used alongside the route checks above.

## Default matrix

Use 16 pilots, balanced unit multipliers, practice seed 731 in chamber for
10 generations and seed 1987 in gentle for four. Each receipt schedule is
`[batch, repeatingVisibleCounts]`. Cap each batch at the generation boundary.

- Compare every raw `advance` reply across runtimes and repeat the 8-at-a-time,
  12-visible run exactly. Compare every completed generation across all
  schedules after separating the live `sample`. An intermediate generation
  must omit `comparison` if it started with zero visible pilots and include
  it otherwise. Always require the final comparison, all summaries and
  scheduled validation. Every comparison must match the all-visible run.
- Check zero, one, 12 and all 16 visible. During the five-at-a-time run,
  request the next count after the first batch. Check sample timing, geometry,
  shared start, increasing times, HP, terminal pose and the exact prefix of
  the all-visible tracks. Each track has at most 100 `[ms,x,y,a,hp]` poses.
- Check the shared replay course, frozen early result, both eight-trial
  statistics, terminal values, 32 memory values and 22 ray pairs per recorded
  frame. Generation 10 must include three validation seeds, 48 initial trials
  and three trials each for champions 1 and 10.
- Require `choices` on every early and latest replay frame. The pair records
  the last game choices applied before the frame. Both values must be finite
  and between zero and one inclusive. The initial pair must be `[0, 0]`.
  Live sample poses still contain only the five values listed above.
- Require a positive integer `summary.simulatedMs` at each completed generation.
  It totals the training trials for that generation, excluding comparisons and
  validation. Three caves per pilot at up to 10,000 ms each give an upper bound
  of 480,000 ms for 16 pilots. The runner checks this bound and compares the
  totals. The public reports omit individual trial times, so it cannot
  independently recompute the sum.

## Course geometry

The runner checks both live samples and replay tapes. Each wall spans 96
illustration units. The generator uses two grids.

| Style | Points per wall | Spacing |
| --- | ---: | ---: |
| `chamber`, `gentle` | 13 | 8 |
| `starter`, `breeze`, `custom`, `random` | 25 | 4 |

First flight uses full-height openings and omits both window fields. Every
other style requires `gateWindow` and `finishWindow`. Each field contains
two finite heights in ascending order. The runner interpolates the floor
and roof at the opening's x coordinate. Both endpoints must lie inside that
gap. The checkpoint and finish centres must each vary across Open chamber
training layouts. The receipt gives the lowest and highest centres in
`windowCentreRanges`.

The sprite's centre must cross each lit band to the right, checkpoint first.
The bands do not block movement. A recorded pose beyond a line alone cannot
prove a valid crossing.

## Lightweight Node tests

The CI command runs the course, route, tick and study tests together.
These tests use synthetic outlines, tick reports and checkpoints. They
check the hidden comparison rule and introduce deliberate differences in
tick fields, scores, raw encoding and save bytes. They require no browser or
Wasm.

```sh
node --test frontend/verification/parity/course.node.mjs
```

The command also runs the [frozen winner tests](frozen.node.mjs). A fake
`Practice` session checks that the runner selects every winner before
reading exam results and rejects altered reward multipliers in saved
checkpoints. The [Wasm study](frozen.md) runs only when invoked separately.

## Additional suites

`--recovery` and `--courses` select suites in place of the default. You can
combine both flags. Adding `--ticks` runs the fixed cases alongside the
selected suites.

```sh
node frontend/verification/parity/run.mjs --recovery
node frontend/verification/parity/run.mjs --courses
```

`--recovery` interleaves the two default populations and the marked custom
course below for 10 generations, saves at five, frees all instances and
resumes each. Every reply must match the uninterrupted control through
validation.

Each save also starts four generations with the speed preset. Time has a
multiplier of 2 and progress has a multiplier of 1.5. The seed and style stay
the same. The new early result must match the saved champion's replay and
statistics. Each branch must produce a different winning replay after its
first generation. The check requires no score increase.

For each of those seeds, recovery also starts fresh 0-, 1- and 12-visible
sessions at batch size five. Compare every non-sample field, including partial
updates, against the 12-visible control under the same omission rule. After
the final reply, set visibility to zero in all three sessions because the
display preference is saved. Compare all checkpoint bytes across those counts
within each runtime. `finalBytes` lists the common size per seed.

The worker also returns the nine final saves and three generation-five saves
to the local runner. It compares each byte with Node's corresponding save.
A mismatch reports the run and first differing byte offset or a length
difference. The `--recovery` suite never parses or prints the saves. The receipt gives
`recovery.checkpointsSha256` for the concatenated bytes in execution order.
First come the final saves in `seeds` order, with counts in `visible` order
for each seed. The generation-five saves follow in `seeds` order with lengths
in `sizes`. Checkpoint bytes stay separate from the reply and tick digests.

Last comes the [final exam](../../../engine/experiment/README.md#final-exam) for
each seed, with 0 and 12 pilots visible and once more after a restore at
generation five. All three must give the same replies and the same final save,
in both runtimes. `exams` lists the winner's finishes and whether she is a new
champion. At least one must be. These saves follow the others in
`checkpointsSha256`, two and then two for each seed.

`--courses` repeats the matrix for four generations at seed 731 with a custom
easy rise then hard dip, and with fully random style. The replay geometry must
differ between styles at the same replay seed. The random style must show a
vertical range of at least 12 and one to five hazards. A third matrix at seed
4729 uses a chimney with ice, a drop with magma, a straight with thorns,
a rise with the hazard omitted and a dip with explicit `none`. Samples and
replay tapes must place markers on three consecutive wall knots, pointing
inward from the correct side, in order and within their configured sections.
Classic and unmarked courses must omit the marker field.

Two more four-generation matrices use seed 731 for First flight (`starter`)
and Wide bend (`breeze`). Both keep the classic finish range and move the
start and checkpoint forward. First flight uses one third of the original
distance and Wide bend uses two thirds. Each route has a level ledge, one
broad bend, and no hazards. The four sampled layouts and the replay must
have distinct wall outlines within each style. `distanceRange` gives the
minimum and maximum distance from start to finish along x across those rooms.
Every measured First flight route must be shorter than every Wide bend route.

These checks cover the public Practice reports. They cannot independently
establish hidden trial histories, parent choices, internal ticks, model
identity or why an outcome changed. They exercise sampling in one dedicated
worker, excluding UI drawing, multi-worker scheduling, storage and device load.
