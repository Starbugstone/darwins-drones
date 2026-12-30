# Pip's training results

Every result on this page comes from before 30 December 2026, when Pip had two boosters, could turn, and read 32 inputs. She now has [four jets and never turns](architecture.md), and 32 memory values instead of 16, so don't compare these finish rates with today's bots. To repeat a run, use the source revision given beside it.

The [two-screen study with 16 new seeds](scrolling-study.md) counted first tries separately. In native Rust, **50 of 4,096** fresh pilots finished their first Open chamber cave.
The champions flew 2,048 exam flights per generation on the same unseen layouts. Finishes rose from 1,230 in generation 1 to 1,636 in generation 10. With the same number of ranked flights, random search's best scores yielded 1,088 finishes.
Giving only random search 300 extra flights per seed to rescore its candidates raised its total to 1,790.
The [planned comparison](scrolling-study.md#did-breeding-help) detected no overall advantage for either method.

In the [three-seed Wasm study](#three-populations-per-course), untrained pilots finished **942 of 2,304 attempts (40.89%)** on two-screen **First flight** and **54 of 2,304 (2.34%)** on two-screen **Open chamber**.
In the [shorter single-room warm-up](#original-single-room-experiment), untrained pilots finished 1,077 of 2,304 attempts (47%).

On eight other Open chamber seeds, the two-screen champions improved from **27 to 50 finishes in 64 tests**.
Seven populations improved. Seed 6089 fell from eight finishes to seven.

In the separate [native single-room studies](single-room-study.md), champions trained on **Open chamber** finished more Open chamber tests than champions trained on **Gentle turns**.
The tests found no consistent advantage for recurrent memory or for breeding pilots over random search.

In [a new bot's first run](#a-recorded-first-run-in-open-chamber), pilot 1 missed the finish and ranked fifth of 32. The champions flew the same eight unseen caves. The generation 1 champion finished none and the generation 3 champion finished six.

## What the public rerun reproduced

**All six study logs matched the original outcomes.** On 30 December 2026, a different operator used a clean, anonymous clone of [PR #24's merge](https://github.com/Starbugstone/darwins-drones/commit/7d2aa33e7d72ae670a2aab3f523e1a14eaffd11d), tree `fc2b0da4932685f3ddacf39cd12b4e37c5a45a39`.
The operator ran the studies one at a time, without retries, and sealed the logs with hashes before the comparison with the private originals.
The [six logs](../../tools/experiment/README.md#compare-the-six-logs) cover two protocols. G3 protocol 2.0 accounts for 1,144 single-room rows. G4 protocol 1.0 accounts for 912 native rows and 1,491 Wasm rows.
The counts include headers and summaries. They exclude the format trial, copy check and Wasm smoke test.

A separate count from the flight records agreed on all 432 results by winner and seed and all 26 comparisons.
The analyst who compared the G3 and G4 logs also wrote the G4 protocol and checkers. The comparison was unblinded because the analyst knew the original outcomes.
Reusing known seeds left the sample sizes, p-values and conclusions unchanged.
The rerun shows repeatability on one toolchain. It cannot authenticate the original recordings or establish agreement across platforms.

The [G3 study](single-room-study.md) includes each winner's own eight caves from the [historical comparison](#open-chamber-on-eight-seeds).
Across 64 tests per generation, the rerun reproduced the native change from 35 to 46 finishes and the memory reset change from 51 to 41.
The historical G3 Wasm run in Node recorded 35 then 48 finishes out of 64. Fixed command pairs finished 29 of 64. The rerun omitted both checks.
The [G4 differences between native and Wasm](scrolling-study.md#wasm-in-node) appeared again.
A separate [post hoc diagnostic](scrolling-study.md#why-the-builds-chose-different-winners) traced the three cases to changes in training ranks and parent selection.

### Rerun environment

| Component | Recorded setup |
| --- | --- |
| Platform | Intel Core i7-10750H, x86-64, `Linux 6.18.58.1-microsoft-standard-WSL2`, glibc 2.39 |
| Native build | Rust and Cargo 1.85.0, LLVM 19.1.7. No global Rust flags, Cargo configuration file or profile overrides. |
| Wasm build | [Release module](#release-build-and-commands), `wasm32-unknown-unknown` with a separate sysroot and linker, wasm-bindgen 0.2.100 |
| Runners | Node 24.19.0 and Python 3.12.3 |

The first setup check found Node 18.20.6. The operator put Node 24.19.0 first on `PATH` before any build or measurement.
The original logs omitted the CPU and C library versions.

## A recorded first run in Open chamber

**Pilot 1 passed the checkpoint, missed the finish opening and timed out at 12 seconds with 48 HP.**
This was a new bot's first attempt on two scrolling screens. A [later replay](#how-the-first-attempt-was-checked) placed pilot 1 fifth across three training caves.
The dashed line in **Compare** belongs to a different pilot, the generation 1 winner.

### What the browser showed

The plan called for one opening without entering a seed. A storage check stopped the first opening before any interaction or training.
In a new, empty offline Chromium session, the recorder typed the original **Plan seed** on screen, selected **Apply** and pressed **Start training** once.

The 77-second recording shows **Light trial** with all 32 pilots visible and **Balanced** pace and rewards.
One worker completed training. The 1.43 seconds from Start to the observed completion included interface delays.
At 25 seconds the game had saved generation 3 while **Reduced motion** held generation 1 at the start.
At about 30 seconds **Group** began playing the first shared cave at 1×. The pilots overlap, so the picture alone cannot identify pilot 1.

Each generation used **32 pilots × 3 shared caves = 96 attempts**, or 288 across three generations.
The player printed the first count directly. The later counts come from multiplying each saved completion fraction by 96 and rounding.

| Generation | Finishes | Best score | Median score | Mean progress | Mean HP |
| --- | --- | --- | --- | --- | --- |
| 1 | 0 / 96 | 581.35 | 102.18 | 33.8% | 47.18 |
| 2 | 0 / 96 | 646.08 | 178.03 | 47.4% | 44.48 |
| 3 | 15 / 96 | 1,745.17 | 322.40 | 62.3% | 37.85 |

The first and last champions flew the **same eight unseen test caves**. Means include failures. The median covers finishers only.
This short run ended before the generation 10 validation batch.

| Champion | Finishes | Mean progress | Mean HP | Median finish time |
| --- | --- | --- | --- | --- |
| Generation 1 | 0 / 8 | 85.3% | 22.13 | |
| Generation 3 | 6 / 8 | 98.8% | 100 | 9.44 s |

At about 58 seconds, **Compare** played both champions on **one additional unseen cave**.
Both passed the checkpoint. The first showed **Unfinished** at 83% with 22 HP. The full 12-second clock and remaining HP indicate a timeout.
The latest finished in 9.9 seconds with 100 HP.

### How the first attempt was checked

1. **Before the draw**, the audit plan (v1) specified generation 1, slot 0 and the first training cave. Version 2 kept that choice.
   The independent checker and its tolerances were fixed before filming.
2. **In the browser**, the recorder read 32 tracks from the paused group. Pilot 1 had 91 sampled poses.
   After filming, the recorder also read the final save's header and digest, an exception to the plan. It exported no save bytes or weights.
   Earlier saves had been replaced. The recorder captured no worker messages, per-pilot training flags or per-tick decisions.
3. **Before replay**, the v2 package check rejected the recorded file. It expected one Wasm copy and a shorter script.
   A reviewed v3 supplement, written after filming, handled the two identical copies. Only the package check changed.
4. **In Node**, the release module and a private copy with logging repeated the run using the plan and training seeds shown in the film.
   All 12 replies and three saves matched byte for byte between replays. The re-encoded first group and final save digest matched the browser records.
   All 91 poses agreed exactly. The other 1,350 ticks have no browser observation.

**All three generation summaries failed strict comparison.** Seven of 42 fields had `-0` in the replay and `0` in the browser file.
They were spin and loss in every generation, plus damage in generation 3. The recorder used `JSON.stringify`, which drops the sign of zero.
The browser file cannot recover the original signs of its 13 zeros. Checks added after the failure found all 42 numbers equal and all three re-encoded summaries identical.

### What influenced pilot 1

The replay placed the checkpoint pass at 7.508 game seconds. At 10.267 seconds Pip crossed x = 123 at height 10.09, below the opening from 18.15 to 30.49.
HP fell from 100 to 48 at 10.425 seconds. The browser samples bracket that loss at 10.400 and 10.533 seconds.

The game supplies [32 inputs](neural-network.md#one-decision), including distances to walls, offsets to the active opening, HP and the previous boost pair.
Memory and previous boosts started at zero. The network chose left and right boosts every four ticks. Its first pair rounded to 0.468 and 0.449.
The game applied those choices to Pip and handled contact with the cave.

The player chose the course and rewards. **Balanced** set all eight multipliers to one.
Even without a finish, the first winner earned 426.18 points for progress and 200 for checkpoints before time and damage penalties.
[Scores](evolution.md#how-a-cave-contributes-to-the-score) ranked potential parents. They never entered the network.
All 32 pilots started with random weights. Generations 2 and 3 each kept two pilots, added 28 mutated descendants and drew two fresh pilots.
Weights stayed fixed during each flight.

### What the independent calculation verified

**All 72 original checks passed.** This calculation loaded no game code and ran separately from the browser comparison.
It rebuilt the 32 starting pilots from the training seed and used the logged rank order to reconstruct the first replay save.
From the cave outline and replay poses it recalculated 11,520 inputs across 360 decisions. One forward reading differed by 1.79 × 10⁻⁷.
Using its own previous boosts and memory, the checker reproduced both choices at every decision within the 10⁻⁵ limit.
The largest differences were 1.19 × 10⁻⁷ for boosts and 1.79 × 10⁻⁷ for memory.
The checker caught all 17 deliberate errors, including switching pilots and clearing memory.

The checker matched turns and angles on all 1,440 ticks and movement on 1,125 ticks without contact.
It accepted the logged position corrections on 315 contact ticks, the cave outline, HP loss and checkpoint event.
This supports the network calculation for one replay. It cannot establish every hidden browser step or a general advantage for training.
The [93 decisions](#what-chose-the-93-moves) and [47% warm-up result](#original-single-room-experiment) belong to generator 3.
The [controlled two-screen study](scrolling-study.md) used other populations. Its totals exclude the filmed run.

### What a clean checkout can verify

The filmed [offline player](#offline-player-speed) and [PR #22 merge `8d0f325e`](https://github.com/Starbugstone/darwins-drones/commit/8d0f325e6c1bd506e2192f65f130be5c677a5330) share the same source tree.
This run used generator 4, motion 3, rewards 3, input order 1, network layout 1 and the [release Wasm](#release-build-and-commands).
You can [build and test the player](build.md#test-the-native-crates-and-build-wasm) and inspect the [decision loop](https://github.com/Starbugstone/darwins-drones/blob/8d0f325e6c1bd506e2192f65f130be5c677a5330/engine/experiment/src/game.rs#L350-L380).
The film and its evidence bundle are unpublished. The bundle contains the browser records, instrumented build, logs and independent checker. A clean checkout cannot repeat those comparisons.

## Does drawing fewer pilots change training?

**All four display settings produced identical ranked pilots and scores.** Each run resumed the same bot after generation 1 and completed generations 2 through 6. One worker evaluated 256 pilots per generation on three shared caves, for 3,840 training flights per run.

Each setting ran once in table order on two-screen **Open chamber** with **Balanced** pace and rewards and 1× playback. Chromium Headless Shell 149.0.7827.55 ran offline at 1440 × 960 on Linux with an Intel Core i7-10750H and SwiftShader software rendering.

| Group display | Elapsed (s) | Sampled CPU (s) | Active playback (est. FPS) |
| --- | --- | --- | --- |
| 12 shown | 10.397 | 15.82 | 59.5 |
| Graphics off | 6.534 | 6.90 | — |
| 64 shown | 10.782 | 17.87 | 59.2 |
| 12 shown, effects switched off | 10.495 | 15.39 | 59.4 |

Timing began at **Resume this level** and ended at the final score update. CPU seconds sum work across Node and browser processes in complete half-second samples within that window. They include measurement overhead and can exceed elapsed time.
FPS estimates use consecutive draws while playback advanced. In the last run, effects switched off 2.416 seconds after resume. Elapsed time includes startup, while FPS covers only playback after the switch.

Graphics off took **37.2% less time** than showing 12 pilots. At zero, **Balanced** also skips its 16 ms wait between batches and the game defers champion comparisons until the last generation. One save and one fixed order cannot isolate drawing cost or predict a speedup.

### What matched

At each save, the test compared the other three runs with the first. All 15 comparisons matched byte for byte across 256 ranked pilots and one archived champion (3,074,748 bytes). The random state, score histories, eight reward terms and simulated flight time also matched.

Both runs showing 12 had identical `PIPS` v2 checkpoints. At 64 and zero, the `visible` header value and checksum changed. Zero also shortened the header by one byte and changed its length field. The separate bot metadata comparison excluded `updated`, `size`, `integrity` and `config.visible`.

On the same eight unseen caves, all four runs showed **one finish for the first champion and five for the generation 6 champion**. Median time among finishers fell from 7.15 to 4.84 seconds. Mean HP rose from 32.38 to 62.50, while mean progress fell from 97.9% to 80.6%. The test did not compare every flight path or reach generation 10 validation.

### Repeat with a fresh save

The tested player `05697e1f02f1b5defc41f8cc51121987c9326246` and PR #23 merge `193e4e8096ae42a704ec103e82f754cf6b651a07` share a source tree. The offline HTML SHA-256 was `0ca09322bdf543ca8253d9e37ff315f47e72f04feacb9eaffabbe78c56c7dd22`.
The first input check stopped before browser launch because it expected the older build manifest and base commit. The approved correction updated only the metadata checks. The game, workload and resource limits stayed the same.

1. [Build the offline player](build.md#prepare-a-private-build-directory) at the #23 merge (generator 4, motion 3, rewards 3). In a fresh test profile, use the settings above with 12 shown and a six-generation budget. Pause after the first score, select **Stop** and check **Saved here** at generation 1.
2. The test copied the bot's `bots` and `checkpoints` records from IndexedDB into four empty profiles. For a manual repeat, close the browser and make four copies of the disposable test profile instead. Open the same HTML file in each copy.
3. Resume the copies one at a time in table order. In the last run, turn off **Animated effects** as soon as the control appears. Compare **Results by generation** and **Champion comparison** after each run.
4. For the byte check, set up a browser observer before resuming. After each save, read both records together in one read-only transaction on `darwins-drones-bots`. Compare matching generations. Mask only the digits of `visible` in the original [checkpoint header](../../engine/experiment/src/checkpoint.rs) text to preserve the exact random state. Compare the pilot records byte for byte.

## Offline player speed

These earlier **PR #22** runs used different seeds. For a direct comparison, see [the four runs from one save](#does-drawing-fewer-pilots-change-training).

With 12 visible pilots, six generations took **12.66 seconds** on a two-screen course and **27.45 seconds** on a six-screen course.
Each run trained 256 pilots per generation in G4 **Open chamber** at **Balanced** pace with one worker.
The four runs used fresh offline profiles in Chromium Headless Shell 149.0.7827.55 on Linux, at 1440 × 960 on an Intel Core i7-10750H. WebGL 2 used SwiftShader software rendering.

The PR #22 film and timings used an unpublished local package. If you have it, compare `Build.json` and the `SHA256SUMS` entry for `Darwins-Drones-Training.html` with the table below.
You can [build the game from source](build.md#choose-the-source) without that package.

| Item | Tested value |
| --- | --- |
| Player revision | `5d8c2cc9aca6f47a2555e3ee433f36d6231f2b27` |
| Engine revision | `049e35ec7026635af797f870275f78edff6576b6` |
| HTML SHA-256 | `71d67a283ed6d3411aebe5cc3c89e8d5c4653ab0f27251429b244b02d7e4f57d` |

| Screens | Shown / off screen | Plan / training seed | Run (s) | Pilots/s | Game s/s | Generation p95 (ms) | Est. FPS | Playback gap p95 / worst (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2 | 12 / 244 | 868962965 / 709826522 | 12.66 | 121.3 | 3,972.6 | 2,424.9 | 59.9 | 16.8 / 33.3 |
| 2 | 0 / 256 | 1441840451 / 3151728618 | 7.22 | 212.7 | 6,373.8 | 1,399.5 | None | None |
| 2 | 64 / 192 | 560614433 / 2232385750 | 12.93 | 118.8 | 3,655.7 | 2,305.6 | 59.8 | 16.7 / 33.4 |
| 6 | 12 / 244 | 1807740779 / 1380395098 | 27.45 | 56.0 | 4,961.4 | 5,139.9 | 58.6 | 16.8 / 83.4 |

Each run completed 1,536 pilot evaluations. Each evaluation covers three flights. [Game seconds / s](architecture.md#what-the-rates-measure) measures their combined simulated time per active second.
At zero visible pilots, **Group** drew no frames and **Balanced** skipped its usual 16 ms wait between batches. You can still [compare the final champions](first-run.md#compare-the-test-flights).
Each run used different seeds. The six-screen bot also inherited a population trained for 20 generations with 16 pilots and graphics off. These runs cannot isolate the effect of visibility or course length.

The 95th percentile (p95) for generation time is the slowest of just six generations.
The FPS estimate uses gaps between consecutive draws while the recording advanced. It excludes the wait for playback to start and cannot confirm what a physical display showed.
On six screens, the first motion took 5.27 seconds. Eight of 1,300 playback gaps exceeded 50 ms despite the 58.6 FPS average.

### Earlier graphics tests

On revision `0273eed6`, the test skipped showing all 1,024 pilots after a 66.7 ms playback gap with all 256 visible. The 1,024-pilot run with graphics off completed.

Two runs with matching seeds, 12 visible pilots and forced SwiftShader averaged 14 FPS with WebGL 2 and 13 FPS with manual 2D. Disabling WebGL separately triggered automatic 2D at 59.5 FPS.
The manual 2D pixel check timed out after saving. A separate short run confirmed that Pip moved and the 2D box stayed checked in French after saving. Neither test established a speedup from switching to 2D.
Touch tests used a simulated viewport. These results do not cover physical phones, hardware graphics acceleration, automatic calibration, or multiple workers.

## Single rooms and scrolling caves

The [release study](#release-build-and-commands) used the same Wasm module for both generators. Each session started with 256 random pilots, **Balanced** rewards, ten generations, and zero visible pilots.
These are local practice results. No official courses or scores enter the studies.

| Version | Course | Time limit | Open chamber window height | Motion and rewards |
| --- | --- | --- | --- | --- |
| G3 | Single room | 10 seconds | 44% of usable height | Both v2 |
| G4 | Two scrolling screens | 12 seconds | 50% of usable height | Both v3 |

Both versions have one checkpoint and a finish. **First flight** accepts crossings at any height.
G4 used the population seed as the plan seed. Equal seeds produced different terrain across versions.
The comparison cannot isolate the effect of distance, motion, or any single rule.

Each pair below gives generation 1 then generation 10. Training uses three fresh caves shared by all pilots each generation.
Generation 1 training precedes selection. The champion tests use the highest-scoring pilot from each generation.
The [engine](https://github.com/Starbugstone/darwins-drones/blob/d1a7cc1e707ea99f3f64738f91a705c64db6c73d/engine/experiment/src/evaluation.rs#L23-L45) gives both champions the same eight test caves per seed. Validation uses three other caves at generation 10.

The study infers finishes by rounding `completion × attempts`. It assumes 256 pilots × 3 caves for training. The engine reports test and validation denominators.
The replies omit individual training and test outcomes and the eight test cave IDs. They cannot establish how many distinct pilots finished or independently confirm the cave pairing.
Mean progress and HP include failures. Median game times include only finishers.

### Three populations per course

Seeds 347, 481, and 917 each contributed 768 training attempts per generation on each course.
Each champion flew eight tests and three validation flights.

| Course | Training out of 2,304 | Tests out of 24 | Validation out of 9 | Mean test progress | Mean test HP |
| --- | --- | --- | --- | --- | --- |
| G3 First flight | 1,077 to 2,244 | 24 to 24 | 9 to 9 | 100% to 100% | 99.625 to 100 |
| G4 First flight | 942 to 2,224 | 24 to 24 | 9 to 9 | 100% to 100% | 99.5 to 100 |
| G3 Open chamber | 108 to 1,173 | 15 to 17 | 7 to 8 | 87.61% to 89.51% | 74.79 to 71.75 |
| G4 Open chamber | 54 to 1,053 | 17 to 18 | 5 to 7 | 89.10% to 97.69% | 86.125 to 80.625 |

The frozen starting populations also flew the validation caves. Out of 2,304 attempts per course, G3 and G4 finished 1,079 and 941 on First flight, and 87 and 49 on Open chamber.

| Course | Seed | G3 training | G4 training | G3 tests | G4 tests | G3 median test ms | G4 median test ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| First flight | 347 | 361 to 744 | 324 to 737 | 8 to 8 | 8 to 8 | 2,304 to 1,454 | 4,346 to 3,267 |
| First flight | 481 | 372 to 750 | 331 to 741 | 8 to 8 | 8 to 8 | 2,229.5 to 1,550 | 4,683.5 to 3,333 |
| First flight | 917 | 344 to 750 | 287 to 746 | 8 to 8 | 8 to 8 | 2,312.5 to 1,471 | 4,879 to 3,562.5 |
| Open chamber | 347 | 32 to 405 | 26 to 414 | 5 to 7 | 7 to 7 | 5,083 to 5,092 | 9,725 to 5,708 |
| Open chamber | 481 | 46 to 310 | 23 to 319 | 7 to 7 | 3 to 6 | 8,667 to 3,883 | 11,258 to 6,412.5 |
| Open chamber | 917 | 30 to 458 | 5 to 320 | 3 to 3 | 7 to 5 | 6,475 to 3,733 | 10,208 to 6,500 |

On G4 Open chamber, seed 481 gained three test finishes and seed 917 lost two.
On the separate replay for 481, both champions missed the checkpoint and timed out at 12 seconds with 54 and 25 HP.
The replay counts toward neither tests nor validation.

### Eight other Open chamber populations

Each seed contributed eight tests per champion. The 64 flights share eight training histories per version.
Training counts below use 768 attempts per seed, or 6,144 per version. The median time is blank for the champion with no finishes.

| Seed | G3 training | G4 training | G3 tests | G4 tests | G4 median test ms, gen 1 | G4 median test ms, gen 10 |
| --- | --- | --- | --- | --- | --- | --- |
| 1031 | 11 to 530 | 9 to 230 | 5 to 7 | 2 to 5 | 5,550 | 5,733 |
| 2027 | 16 to 382 | 9 to 309 | 7 to 3 | 0 to 6 | | 6,258.5 |
| 3041 | 29 to 339 | 10 to 355 | 1 to 5 | 6 to 8 | 10,541.5 | 4,920.5 |
| 4051 | 25 to 334 | 16 to 58 | 5 to 8 | 1 to 7 | 8,467 | 6,192 |
| 5077 | 37 to 517 | 31 to 422 | 4 to 6 | 1 to 4 | 5,675 | 5,962.5 |
| 6089 | 19 to 347 | 12 to 341 | 5 to 5 | 8 to 7 | 10,262.5 | 6,275 |
| 7001 | 12 to 367 | 8 to 199 | 2 to 7 | 4 to 7 | 6,608.5 | 5,558 |
| 8123 | 23 to 296 | 19 to 310 | 6 to 7 | 5 to 6 | 8,400 | 5,141.5 |
| Total | 172 to 3,112 | 114 to 2,224 | 35 to 48 | 27 to 50 | | |

G3 mean test progress rose from 87.23% to 93.16% and mean HP from 64.19 to 75.27. Seed 2027 lost four finishes.
G4 mean test progress rose from 81.53% to 94.25% and mean HP from 54.58 to 80.91.
Champion validation finishes rose from 15 to 17 of 24 in G3 and 11 to 16 in G4.

G4 seed 2027 gained six finishes while mean test progress fell from 96.95% to 87.24%.
On its separate replay, the first champion timed out at x 126.75, y 9.67 with 95.61% progress and 30 HP.
Seeds 1031 and 5077 gained finishes but had slower median times. The set of finishers changed.
These comparisons cover the tested populations. They do not measure the effect of recurrent memory.

### Release build and commands

The four serial runs used Node 24.19.0 and revision `049e35ec` of [`practice-study-v1`](https://github.com/Starbugstone/darwins-drones/blob/d1a7cc1e707ea99f3f64738f91a705c64db6c73d/frontend/verification/parity/study.mjs).
Each run used a separate copy of the same [Wasm build](build.md#test-the-native-crates-and-build-wasm) and study scripts from that revision.
Repeat the runs from the root of the public merge below. It has the same source tree. The commands label the new output with that merge commit.

```bash
export SOURCE_REVISION=d1a7cc1e707ea99f3f64738f91a705c64db6c73d
test "$(node --version)" = v24.19.0 || exit 1
node frontend/verification/parity/study.mjs --group training
node frontend/verification/parity/study.mjs --group training --routes
node frontend/verification/parity/study.mjs --group unseen
node frontend/verification/parity/study.mjs --group unseen --routes
```

| Build file | SHA-256 |
| --- | --- |
| `dd_web_bg.wasm` | `0e656c89ee1b73673e45040b0d8009ccce860bb9ab9a63563d77fd954c9ba2e6` |
| `dd_web.js` | `0e281edd74a69bd69a94c78326b94760bb258804518605f63f29a7db8c505789` |

All 14 G3 sessions matched the corresponding `repliesSha256` from the previous build. Each hash covers ten raw replies and excludes local timings.
The earlier G4 draft used motion v2. Its six generation 1 counts matched this release, but all six reply hashes changed.
On the three Open chamber seeds, generation 10 training finishes fell from 1,128 in the draft to 1,053 in the release. Test finishes rose from 16 to 18.

| Group | Version | Median generation (ms) | Wall time (s) | Peak resident memory (KiB) |
| --- | --- | --- | --- | --- |
| Three seeds, both courses | G3 | 856 | 44.39 | 76,148 |
| Three seeds, both courses | G4 | 1,266 | 75.60 | 87,008 |
| Eight seeds, Open chamber | G3 | 961 | 85.56 | 78,228 |
| Eight seeds, Open chamber | G4 | 1,272 | 113.45 | 85,064 |

The median covers one `advance(256)` call per generation, including scheduled evaluation. Wall time and memory cover each whole Node process.
These jobs measured no browser rendering or frame rates.

## Starting Wide bend with a saved population

Three pairs of bots trained on Wide bend for ten generations each. In each pair, one bot had **ten prior Open chamber generations** and the other had **no prior training**.
The continued population led in all 30 generation comparisons, by at least 73 finishes out of 768 training attempts.
The fresh populations narrowed the gap in every pair.

### Paired runs

This separate study used the [same release](#release-build-and-commands) in Node. Every level used two G4 screens, 256 pilots, ten generations, **Balanced** rewards, zero visible pilots, and batches of eight.
The runner created each Open chamber bot and its save in memory. It used no player saves.
After generation 10, the runner passed the bot's `checkpoint()` to [`Practice.continueOn`](https://github.com/Starbugstone/darwins-drones/blob/d1a7cc1e707ea99f3f64738f91a705c64db6c73d/engine/web/src/lib.rs#L32-L47) for Wide bend.
It then started a fresh bot with `new Practice` on the same Wide bend seeds. Each cell below gives the training seed followed by the plan seed.

| Pair | Open chamber, no prior training | Wide bend, both starts |
| --- | --- | --- |
| 1 | 11292032 / 27931981 | 13759103 / 33186680 |
| 2 | 237079378 / 2357244 | 24680213 / 41823498 |
| 3 | 5425053 / 202819125 | 35791327 / 266300291 |

The [saved ranking](bot-memory.md#which-population-starts-a-level) supplied the parents. Each continued population kept 13 pilots, added 230 mutated descendants, and drew 13 fresh pilots.
In each pair, the runner recorded matching hashes for the 13 leaders in order and an unchanged source save hash.
The archive kept those hashes but no raw saves. Short-term memory reset at each cave.

### Wide bend training

Wide bend generations 1 and 10 were lifetime generations **11 and 20** with ten prior generations, or **1 and 10** with none.
Each generation gave 256 pilots three shared caves, or 768 training attempts. The runner inferred finishes by rounding `completion × 768`.

| Pair | Prior generations | Lifetime generations | First Wide bend generation | Tenth Wide bend generation |
| --- | --- | --- | --- | --- |
| 1 | 10 | 11 to 20 | 532 (69.27%) | 387 (50.39%) |
| 1 | 0 | 1 to 10 | 60 (7.81%) | 314 (40.89%) |
| 2 | 10 | 11 to 20 | 619 (80.60%) | 469 (61.07%) |
| 2 | 0 | 1 to 10 | 33 (4.30%) | 387 (50.39%) |
| 3 | 10 | 11 to 20 | 480 (62.50%) | 428 (55.73%) |
| 3 | 0 | 1 to 10 | 30 (3.91%) | 351 (45.70%) |

Between the first and tenth Wide bend generations, training finishes fell in each continued population and rose in each fresh population.
The gap sometimes grew between successive generations. Each generation faced new caves, so these changes alone cannot show whether the pilots got better or worse.

### Unseen Wide bend caves

At Wide bend generation 10, the game evaluated the frozen starting population and both Wide bend champions on three validation caves.
The two champion validation counts follow the lifetime generations shown. The last two columns show the final champion's separate eight-cave test and median time among finishers.

| Pair | Prior generations | Lifetime generations | Starting population validation out of 768 | Champion validation out of 3 | Final test out of 8 | Median test ms |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 10 | 11 to 20 | 591 | 3 to 3 | 8 (100%) | 3,912.5 |
| 1 | 0 | 1 to 10 | 63 | 3 to 3 | 8 (100%) | 3,712.5 |
| 2 | 10 | 11 to 20 | 639 | 3 to 3 | 8 (100%) | 4,112.5 |
| 2 | 0 | 1 to 10 | 33 | 2 to 3 | 7 (87.5%) | 3,967 |
| 3 | 10 | 11 to 20 | 485 | 3 to 3 | 8 (100%) | 3,546 |
| 3 | 0 | 1 to 10 | 32 | 3 to 3 | 8 (100%) | 4,121 |

Each saved Open chamber winner finished all eight Wide bend tests without any Wide bend training.
The fresh bot's early reference was its first Wide bend winner, which also finished all eight in each pair.
Only validation compares the two first Wide bend winners directly.

In pairs 1 and 2, the fresh champion at lifetime generation 10 had a faster median than the continued champion at lifetime generation 20.
In pair 2, the fresh median covers seven finishes. Including the failure, that champion averaged 93.66% progress and 87.5 HP.
The continued champion averaged 100% progress and 100 HP.

The final champions tied on test finishes in two pairs. With seven or eight finishes out of eight, the tests left little room to distinguish the champions.
The continued bots had 20 lifetime generations against 10 for fresh bots. This comparison cannot tell which approach works better for the same training budget.

Validation seeds and the separate replay geometry matched within each pair. The runner inferred matching training and test caves from the settings and seed schedule.
The replies omitted those layouts. Pilots shared caves and ancestry, so the 30 comparisons represent only three pairs.
Wide bend's centred windows span 84% of usable height. Open chamber has 50% windows at varying heights.
The study did not test a move to a harder course.

## Original single-room experiment

Pilot 1 finished the **First flight** warm-up on its first attempt, before training or selection.
In Wasm, untrained pilots finished 1,077 of 2,304 attempts. That rounds from 46.74% to the reported **47%**. Native Rust recorded [one extra finish](#why-native-rust-counted-one-more-finish).

Of 768 pilots, 363 finished at least one warm-up cave.
Only 69 of the same 768 did so on **Open chamber**.

The remaining [practice results](build.md#repeat-the-training-comparison) cover the original one-screen game.
The audit used separate recordings to count individual pilots.

### Pilot 1 on First flight

The audit specified population seed 347, generation 1, slot 0, and cave index 0 before inspecting individual outcomes.
The local record of that choice came after the aggregate results. No pilot had flown and no selection had occurred when slot 0 took off.

On practice cave `381918375`, the pilot started with zero memory and zero previous choices.
Its first left and right outputs were 0.541 and 0.390. The left output stayed higher throughout the flight.
The table gives measured positions in game units and angles in radians, rounded to six decimals.

| Event | Tick | Game ms | x | y | Angle | HP |
| --- | --- | --- | --- | --- | --- | --- |
| Start | 0 | 0 | 62.060524 | 7.203800 | 0 | 100 |
| Checkpoint | 296 | 2,467 | 77.977348 | 9.779417 | −0.424888 | 100 |
| Finish | 370 | 3,083 | 88.777870 | 9.551340 | −0.514382 | 100 |

The [recording](build.md#check-the-archived-pilot-recording) includes 371 states counting the start.
All 48 poses on the first group track matched the corresponding states. Progress reached 100% with 100 HP.
Pip touched the floor on 51 ticks including launch. Full HP does not imply a contact-free run.

**Group** showed the first 12 pilots on cave 1 in draw order. Pilots 1, 2, 3, 5, 7, and 12 finished all three caves.
Pilots 4, 6, 8, 9, 10, and 11 timed out on the first and finished none.
The six visible finishes represent half that group. The whole population finished 119 of 256 first attempts and 361 of 768 attempts overall.

Pilot 1 finished in 3,083, 3,083, and 3,075 ms and ranked 30th of 256 by mean training score.
Pilot 124 won and finished the first cave in 2,300 ms.
With seed 481, pilot 1 ran out of HP after 6,508 ms on its first attempt. With seed 917, pilot 1 finished in 2,333 ms and won the generation.

On the separate replay cave `891957101`, the generation 1 and 10 champions finished in 2,308 and 1,458 ms.
Their median times across eight other test caves were 2,304 and 1,454 ms.

### What chose the 93 moves

The game fixes the [network layout](neural-network.md#one-decision) at 32 inputs, 24 encoder units, 16 recurrent values, 12 decoder units, and two boosts.
**Balanced** sets the reward multipliers to one. Each fresh pilot draws 2,990 weights and biases uniformly in `[−0.35, 0.35)`.
The independent check regenerated all 256 pilots in order from seed 347 and matched their recorded digests.
On a [continued level](bot-memory.md#which-population-starts-a-level), slot 0 inherits the saved champion. Generation 1 alone does not establish a fresh draw.

The original runs logged summaries. A later `game10` replay recorded the [32 inputs](neural-network.md#game-inputs-and-outputs-version-2), memory before and after each call, and both boosts.
It matched the unmodified module's 32 generation replies, 256 ranked pilot digests, and save digest.
Pip made 93 decisions at ticks 0, 4, 8, and so on through 368. The last pair drove ticks 369 and 370.
All 370 post-start poses matched the logged boosts and memory exactly.

A separate JavaScript calculation used the [one-screen rules](https://github.com/Starbugstone/darwins-drones/blob/3e1d81cf9ded8c5ff564e98c24c381680313f096/engine/experiment/src/game.rs#L303-L325) without loading the game or Wasm.
The table gives the largest absolute differences against the [recorded calls](build.md#check-the-archived-pilot-recording). The comparison tolerance was `1e-5`.

| Calculation | 2,976 inputs | 186 boosts | 1,488 updated memory values |
| --- | --- | --- | --- |
| Seed alone | `4.17e-7` | `5.96e-8` | `2.38e-7` |
| Logged inputs, memory carried by the calculation | Supplied | `5.96e-8` | `1.19e-7` |

The seed alone reproduced the finish tick and HP. It matched 161 of 186 boosts exactly.
Using the next pilot instead raised the largest boost difference to 0.103. Clearing memory at each decision raised it to 0.031.
The random network accounts for this flight within tolerance. Both calculations share the game rules.
The independent check used the recorded inputs and build report. It did not rebuild the observer.
One replay cannot rule out every override, establish skill, or show that memory improves completion.

### What the game counts

Pip starts level on a ledge. Every route leads right. **First flight** has no hazards and spans one third of the Open chamber distance.
Both openings accept any crossing height. This makes rightward drift a useful starting strategy.

In generator v3, the default **Open chamber** has two lit bands at varying heights, each spanning 44% of the space available to Pip's centre.
Pip's centre must cross the checkpoint then the finish to the right, with HP left before tick 1,200 at 120 Hz.
Every four ticks the pilot gets privileged guidance alongside 22 rays. Inputs 27 and 28 give the scaled, clipped offset to the active opening's centre, even beyond ray range.
These runs cannot show that pilots inferred the target from terrain alone. Switching courses changes both distance and opening size.

| Result | Flights counted |
| --- | --- |
| **Generation 1 training** | Each of 256 pilots tries three shared caves. The percentage counts finishes out of 768 attempts. |
| **Champion comparison** | The training winners fly the same eight unseen caves per run. Each finish changes the rate by 12.5 percentage points. The replay uses another cave. |
| **Latest validation** | Every ten generations, the frozen starting population and saved champions fly three other caves. Each champion gets three attempts. |

Progress keeps the best valid fraction of the route. First flight counts horizontal slides. Open chamber gives no approach credit for wall contact or moving past a missed band.
The game resets memory before each flight. Only training scores affect selection. The first champion already beat or tied the other 255 pilots on mean score.
Eight finishes out of eight describe that test batch. They cannot establish perfect performance on new caves.

### Generation 1 by population

The Wasm audit used three independent population seeds with **Balanced** rewards.
Each seed reused the same initial pilots and cave seeds across both styles. The styles generated different terrain.
Each generation used three fresh training caves. Selection began after the first 768 attempts.
Each row covers 256 pilots. The three cave counts sum to the finishes in 768 attempts.

| Course | Seed | Cave 1 | Cave 2 | Cave 3 | Finishes | Zero HP | Timeouts |
| --- | --- | --- | --- | --- | --- | --- | --- |
| First flight | 347 | 119 | 122 | 120 | 361 | 39 | 368 |
| First flight | 481 | 124 | 124 | 124 | 372 | 49 | 347 |
| First flight | 917 | 115 | 114 | 115 | 344 | 63 | 361 |
| Open chamber | 347 | 13 | 16 | 3 | 32 | 63 | 673 |
| Open chamber | 481 | 15 | 13 | 18 | 46 | 70 | 652 |
| Open chamber | 917 | 12 | 11 | 7 | 30 | 60 | 678 |

Counting each pilot once gives a different result. The middle columns group pilots by how many caves they finished.

| Course | Seed | None | One | Two | Three | At least one |
| --- | --- | --- | --- | --- | --- | --- |
| First flight | 347 | 134 | 2 | 1 | 119 | 122 |
| First flight | 481 | 132 | 0 | 0 | 124 | 124 |
| First flight | 917 | 139 | 3 | 1 | 113 | 117 |
| First flight | All | 405 | 5 | 2 | 356 | 363 |
| Open chamber | 347 | 236 | 9 | 10 | 1 | 20 |
| Open chamber | 481 | 227 | 13 | 15 | 1 | 29 |
| Open chamber | 917 | 236 | 12 | 6 | 2 | 20 |
| Open chamber | All | 699 | 34 | 31 | 4 | 69 |

| Course | First cave out of 768 pilots | Any cave out of 768 pilots | All attempts out of 2,304 |
| --- | --- | --- | --- |
| First flight | 358 (46.6%) | 363 (47.3%) | 1,077 (46.7%) |
| Open chamber | 40 (5.2%) | 69 (9.0%) | 108 (4.7%) |

The 4,608 attempts reuse 768 pilots across two styles and just nine caves per style.
Among successful flights, 274 warm-up flights and no chamber flights touched a boundary for at least 120 consecutive ticks.
This includes launch and stationary contact.

### Visible and hidden runs

Recording 12 pilots or none gave the same finish counts. Each pair gives generation 1 then generation 10.
The last two columns give elapsed time for ten generations in Node. The builds differed and Node drew no graphics.
These timings cannot isolate the cost of rendering.

| Course | Seed | Training out of 768 | Champion tests out of 8 | 12 visible (ms) | Hidden (ms) |
| --- | --- | --- | --- | --- | --- |
| First flight | 347 | 361 to 744 | 8 to 8 | 5,616 | 4,307 |
| First flight | 481 | 372 to 750 | 8 to 8 | 5,254 | 4,149 |
| First flight | 917 | 344 to 750 | 8 to 8 | 5,599 | 4,725 |
| Open chamber | 347 | 32 to 405 | 5 to 7 | 10,918 | 10,249 |
| Open chamber | 481 | 46 to 310 | 7 to 7 | 10,789 | 9,325 |
| Open chamber | 917 | 30 to 458 | 3 to 3 | 10,434 | 9,788 |

The **First flight** champions finished all 24 tests at both generations. Median finish time fell from 2,292 to 1,475 ms.
On **Open chamber**, finishes rose from 15 to 17 of 24, both gains in seed 347. Median time among finishers fell from 6,517 to 3,900 ms.
The first champions timed out nine times. The later champions timed out once and lost all HP six times. Mean HP fell from 74.8 to 71.8.
On the separate replay for seed 481, the early champion finished and the later one ran out of HP.

On the nine validation caves per style, champion finishes stayed at nine on **First flight** and rose from seven to eight on **Open chamber**.
The frozen starting populations finished 1,079 and 87 of 2,304 validation attempts respectively.

### Open chamber on eight seeds

Eight new seeds gave eight independent starting populations with **Balanced** rewards and zero visible pilots.
All 256 pilots shared three fresh caves per generation. Ten generations cost 7,680 training attempts per seed, or 61,440 per method.

For each seed, both native GRU runs started with the same weights and cave schedule. Each selected its own champions.
The ordinary GRU carried state between decisions. The reset test cleared that state before each decision during training and evaluation.
The reset pilots still received their previous left and right choices through inputs 29 and 30.

Each pair gives generation 1 then generation 10 finishes on the same eight test caves for that seed.
The 64 outcomes share eight training histories per method.
Node 24.19.0 ran the browser's WebAssembly module with ordinary memory on the same seeds.

| Seed | Native Rust | Native with reset | Wasm in Node | Fixed pair | Zero inputs |
| --- | --- | --- | --- | --- | --- |
| 1031 | 5 to 5 | 6 to 7 | 5 to 7 | 4 | 0 to 6 |
| 2027 | 7 to 4 | 6 to 3 | 7 to 3 | 3 | 0 to 0 |
| 3041 | 1 to 6 | 7 to 5 | 1 to 5 | 3 | 0 to 4 |
| 4051 | 5 to 7 | 8 to 7 | 5 to 8 | 2 | 0 to 0 |
| 5077 | 4 to 6 | 5 to 5 | 4 to 6 | 6 | 0 to 5 |
| 6089 | 5 to 5 | 8 to 5 | 5 to 5 | 2 | 0 to 0 |
| 7001 | 2 to 6 | 4 to 2 | 2 to 7 | 3 | 0 to 0 |
| 8123 | 6 to 7 | 7 to 7 | 6 to 7 | 6 | 0 to 0 |
| Total out of 64 | 35 to 46 | 51 to 41 | 35 to 48 | 29 | 0 to 15 |

The last two columns are native controls. A separate search tested 256 constant output pairs on all 30 training layouts.
The pair with the highest mean score flew the tests. The zero-input test gave the ordinary generation 1 and 10 champions 32 zeros at each decision.
Their recurrent state remained active.

#### Native finishes and failures

Five ordinary populations improved, two tied, and one lost three finishes.
Only the later champion finished 17 caves, only the first finished six, and both failed on 12.
On the 29 caves both finished, the later champion saved a median of 925 ms.

Progress and remaining HP include failures. Median finish times include only finishers.

| Champion | Checkpoints | Mean progress | Mean HP left | Median finish | Zero HP | Timeouts |
| --- | --- | --- | --- | --- | --- | --- |
| Ordinary gen 1 | 48 | 87.2% | 64.2 | 5,083 ms | 8 | 21 |
| Ordinary gen 10 | 57 | 94.2% | 72.0 | 4,067 ms | 17 | 1 |
| Reset gen 1 | 57 | 94.4% | 85.5 | 6,242 ms | 0 | 13 |
| Reset gen 10 | 45 | 85.5% | 64.6 | 4,375 ms | 20 | 3 |
| Fixed pair | 58 | 94.0% | 45.3 | 3,642 ms | 35 | 0 |
| Zero inputs gen 1 | 0 | 21.7% | 66.7 | No finishes | 0 | 64 |
| Zero inputs gen 10 | 29 | 71.6% | 23.4 | 4,000 ms | 49 | 0 |

At generation 10, both native groups finished 36 of the same caves. Only ordinary pilots finished ten and only reset pilots finished five.
Both failed on 13. The ordinary champions started 16 finishes behind and ended five ahead.
Even their later total fell short of the reset group's initial 51. These eight populations do not demonstrate a reliable advantage for recurrence.
The reset still allowed feedback through previous choices. A [later native study](single-room-study.md#network-comparison) added two feedforward networks.
Its larger exam includes the native GRU and reset flights above. On fresh seeds, reset champions improved from 262 to 322 finishes in 512 flights.
The earlier decline did not repeat. The difference between native Rust and Wasm on the original eight seeds remains unexplained.

### Why the warm-up is a weak test

The [native generation 1 test](https://github.com/Starbugstone/darwins-drones/blob/3e1d81cf9ded8c5ff564e98c24c381680313f096/engine/experiment/src/game/baseline.rs#L182) used seeds 347, 481, and 917.
Setting all weights and biases to zero gave constant boosts of 0.5 on both sides and no finishes on either course.
Of 768 randomly initialized pilots, 363 finished **First flight** at least once.
They finished 1,078 of 2,304 attempts. Holding each pilot's first output pair constant still produced 1,037 finishes.
Random rightward drift can carry a bot through both openings. A warm-up finish alone gives little evidence of learning.

On **Open chamber**, 69 of 768 pilots finished at least once, for 108 finishes. Just four pilots finished all three caves.
Holding the first outputs constant produced 117 finishes, so an early success here can also happen by chance.
The original generation 1 and paired chamber tests took 87.78 seconds together. The separate reset test took 56.60 seconds.

### WebAssembly results

In the eight Open chamber runs in Node, failures fell from 29 to 16 out of 64. Median generation time was 924 ms.

The `game07` five-course study used seeds 347, 481, and 917, **Balanced** rewards, and 12 visible pilots.
Each pair shows generation 1 then generation 10. Training totals cover three populations. Each test column counts one champion's finishes out of eight.

| Course | Training out of 2,304 | Test 347 | Test 481 | Test 917 | Median generation time |
| --- | --- | --- | --- | --- | --- |
| Open chamber | 108 to 1,173 | 5 to 7 | 7 to 7 | 3 to 3 | 947.5 ms |
| Wide bend | 337 to 1,799 | 8 to 8 | 8 to 8 | 8 to 8 | 491.5 ms |
| First flight | 1,077 to 2,244 | 8 to 8 | 8 to 8 | 8 to 8 | 304.5 ms |
| Gentle turns | 127 to 1,565 | 8 to 8 | 8 to 8 | 7 to 8 | 704 ms |
| Fully random | 124 to 517 | 2 to 3 | 3 to 1 | 3 to 4 | 1,180 ms |

On **Open chamber** with seed 917, both champions finished three tests. Mean HP fell from 62.5 to 37.5.
Both finished all three validation caves. The smaller validation batch gave a different picture.

The table covers 30 generations per course on one machine, including validation. These times do not measure browser frame rates.

In generation 1 on **Open chamber** with seed 347, native Rust and Wasm both recorded 32 finishes. Mean HP differed at 64.27 and 64.32 respectively.
On **Fully random**, native Rust recorded 52, 50, and 22 finishes in seed order. Wasm recorded 51, 50, and 23.
The causes of these differences remain unknown.

### Why native Rust counted one more finish

The [runtime comparison](build.md#check-the-archived-pilot-recording) traced only generation 1 of **First flight** with population seed 917. Across those 768 attempts, one finish changed. In the third cave (`433331917`), pilot 145 (slot 144) finished in native Rust at tick 1,166, or 9,717 game ms. Wasm timed out at tick 1,200 with 95.1% progress. Both ended with 73 HP.

That gave native Rust 116 finishes on the third cave and Wasm 115. Across the three caves the counts were 345 and 344. Across all three populations they were 1,078 and 1,077.

The starting weights and cave geometry matched bit for bit. In all 768 traces, the first difference was a `tanh` result in the first network layer on the first decision. With identical inputs, the results differed by one unit in the last place in 715 attempts and two in 53.

For pilot 145, contact with the roof magnified a small difference. At tick 879, Wasm detected two contacts on the same sloping roof segment, number 19. The second was about 0.000002 game units deep. The contact normals had a dot product near 1. The direction test in `clear_corner` returned about `−9.31e-10`. Because the value was negative, the game set both velocity components to zero. The native run skipped that test on this tick and kept moving right at 0.072 units per tick.

Only the diagnostic rerun substituted Wasm's `sin`, `cos`, `tanh`, and `exp` results together. All 768 native traces then matched Wasm exactly. The check cannot isolate any one function's contribution to the timeout or establish agreement on other seeds or machines. The audit traced the contact rule only for pilot 145 on the third cave. This was a motion v2 single room. [Scrolling caves use motion v3](architecture.md#how-a-plan-becomes-a-cave), which excludes repeated contact with one slope from the corner test.

The audit used revision `3e7c15be`, Rust 1.85.0, glibc 2.39, and Node 24.19.0 on one Intel i7-10750H. A fresh build on that machine reproduced the trial rows and detailed trace byte for byte. The original Wasm archive allowed checks by attempt. The original native archive contained only aggregate counts and totals.

### Which build produced each result

The archive labels identify separate Wasm builds. All used motion v2 and neural layout v1.
The `game10` Wasm SHA-256 was `f0ede1d11eb3f3e6da102846bd913eab5db4407f8b27d18b571a5fc743f54804`.

| Archive | Evidence |
| --- | --- |
| `game06` | Original 12-visible First flight runs under generator v2 and rewards v1. Its full-height Open chamber results do not apply to generator v3. |
| `game07` | Generator v3 and rewards v2. Original 12-visible Open chamber runs and the five-course study. |
| `game08` | Module embedded in the earlier offline game. The eight-seed Wasm comparison ran in Node. |
| `game10` | Later generator v3 build with simulated training time and recorded choices. It supplied the hidden runs, group tracks, and champion tapes. |

The audit recovered all 12 original reply hashes across the two courses, three seeds, and two visibility settings.
Those hashes exclude the live sample. Direct comparisons of the visible runs with `game10` matched all shared fields, including tracks, and all ranked records across 60 generations.
The original summaries omitted individual trials. A separate observer recorded those trials and the detailed pilot trace on replay.
It reproduced 1,920 raw `game10` replies and all 60 checkpoints byte for byte.
The input recording came from a second observer. Neither recording came from the offline HTML or a player's saved game.

With zero or 12 visible pilots, `game10` returned identical training summaries, ranked pilots, final comparisons, and validation.
Hidden runs skipped group tracks and intermediate comparisons. Six single-bot repeats matched the first track and generation 1 rankings.
These Node checks cover recording. They do not measure screen rendering or multiple workers.

### Node and Chromium agreement

The [engine checks](build.md#check-the-game-in-chromium) used revision `3e7c15be6ac1ad9ae0b345c411b5467e6927d473`.
Two clean builds produced identical Wasm and JavaScript. Node 24.19.0 and a stock Chromium 149.0.7827.55 worker used the same module with Playwright 1.61.1.
The Wasm SHA-256 was `ef902e506549fe514d1d4d2b84516cbf06feb4e19d613637ebe37e16a9c8e9e6`.
All 1,542 `practice-parity-v4` replies and 12 saves matched byte for byte.
The fixture name refers to the test suite. These 16-pilot checks used cave generator v3.

| Fixed case | Result in both runtimes |
| --- | --- |
| Finish | Checkpoint at tick 431, finish at 549 with 100 HP |
| Impact | Lost 63 HP at tick 121 and the remaining 37 at tick 713 |
| Timeout | Reached tick 1,200 with 100 HP and no finish |

Only the three fixed cases checked every game tick. Ordinary replay checks compare sampled frames.
The combined checkpoint SHA-256 was `bd0395b96d6f8d104cc7827522312962412565d941c1d17f002ec821f8a6b31b`.

The separate [synthetic JavaScript fixture](../first-experiment.md#phase-01-browser-and-node-comparison) exposed a small difference in `Math.cos` and `finalState.vy` with stock Chromium.
Chromium matched Node exactly on `synthetic-v1` with `--js-flags=--no-use-libm-trig-functions`.
