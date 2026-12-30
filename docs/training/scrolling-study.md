# How often did Pip finish two-screen Open chamber?

These results come from the game as it was before 30 December 2026, when Pip had two boosters, could turn, and read 32 inputs. She now has [four jets and never turns](architecture.md), so don't compare these finish rates with today's bots.

**50 of 4,096 fresh pilots (1.2%) finished on their first try.** Across three tries, 124 finished at least once and 13 finished all three.
The 16 winners of that first generation finished **1,230 of 2,048 unseen flights (60%)**. The generation 10 winners finished **1,636 of 2,048 (80%)**.

The first champion was already the highest scorer among 256 pilots. The exam measured the winners on different layouts from training.
The study found [no clear advantage for breeding](#did-breeding-help) over trying more fresh pilots. The result depended on how random search picked its winner.

These figures come from the original study. The [public rerun](results.md#what-the-public-rerun-reproduced) reproduced them on the same practice seeds. You can [repeat the study](build.md#repeat-the-two-screen-study) with the public code.

## What a fresh pilot knows

In this [native Rust study](build.md#repeat-the-two-screen-study), each of 16 new seeds started a population of 256.
The game drew all 2,990 network parameters from −0.35 up to, but excluding, 0.35. No pilot came from a save.
The [32 inputs](neural-network.md#what-the-game-supplies) already include clipped horizontal and vertical offsets to the next opening.
A finish cannot tell us which readings a pilot used.

Memory resets before each flight. The weights stay fixed throughout the flight.
[Rewards](evolution.md#how-a-cave-contributes-to-the-score) rank pilots after three shared caves. The game keeps 13 pilots, mutates 230 descendants and draws 13 fresh pilots for the next generation.

### First tries and training finishes

These are two-screen scrolling routes with generator 4, motion 3 and rewards 3. No pilots were visible.
The route seed matched the population seed. Each generation used three new training caves.
The reference used **Balanced** rewards on **Open chamber**. Each alternative started with the same pilots and cave seeds.

| Training | First cave out of 4,096 | Generation 1 out of 12,288 | Generation 10 out of 12,288 |
| --- | --- | --- | --- |
| Reference | 50 | 179 | 4,921 |
| Damage penalty ×3 | 50 | 179 | 4,640 |
| Gentle turns | 216 | 533 | 4,556 |
| Fresh random pilots every generation | 50 | 179 | 222 |

Before selection, the reference pilots finished 179 of 12,288 attempts (1.5%). They finished 50 on the first cave, 69 on the second and 60 on the third.
The [earlier Wasm study](results.md#three-populations-per-course) counted 54 of 2,304 attempts across three different seeds.
The [original 47%](results.md#generation-1-by-population) came from single-room **First flight**, where both openings accept any crossing height.
The [single-room studies](single-room-study.md) used different rules and layouts.

Even within one generation, the layout mattered. On seed 94444445 the same 256 reference pilots finished 42, 46 and 147 times on the three generation 10 caves.
The results do not identify which features made one layout harder.

Tripling the damage penalty changed 209 to 244 ranks per seed on identical generation 1 flights. All 16 first winners stayed the same.
Changing the course to Gentle turns changed the layouts and 14 first winners. Both settings changed all 16 generation 10 winners.
On the one seed tested, changing just the preset name to `safety` while keeping all eight multipliers at one reproduced the reference.

## How the winners took the exam

Training score alone selected the winners. Each flew the same 128 unseen Open chamber layouts, eight from each seed.
Each layout kept its own route and cave seed. That gives 2,048 flights per row and **16 independent training seeds**.

Random search drew 256 fresh pilots every generation. Its first generation matched the reference.
The study compared three ways to pick among the ten random winners.

- **Best score** took the highest reward earned on a winner's own three caves. Both this choice and breeding cost 7,680 ranked flights per seed.
- **Rescored** took the highest mean reward after all ten winners flew all 30 training layouts. Only this choice cost 300 extra flights per seed.
- **Last** took the tenth winner. This comparison was exploratory.

All 16 best-score picks finished their own three caves. Across the 30 layouts, those picks finished 268 of 480 flights and the rescored picks finished 426.
The study never gave breeding the same second look.

### Native exam results

A join counts a pass through the checkpoint opening. Progress and HP include failures. Times are median game seconds among finishers.

| Winner | Finishes | Joins | Crashes | Timeouts | Progress | HP | Seconds |
| --- | --- | --- | --- | --- | --- | --- | --- |
| First, generation 1 | 1,230 | 1,784 | 168 | 650 | 92.8% | 68.4 | 7.21 |
| Evolved, generation 10 | 1,636 | 1,874 | 131 | 281 | 95.5% | 81.7 | 5.80 |
| Damage ×3, generation 10 | 1,647 | 1,946 | 279 | 122 | 97.2% | 81.9 | 5.83 |
| Gentle turns, generation 10 | 756 | 1,237 | 0 | 1,292 | 77.0% | 76.5 | 8.29 |
| Random, best score | 1,088 | 1,466 | 622 | 338 | 84.8% | 57.0 | 6.19 |
| Random, last | 1,124 | 1,674 | 38 | 886 | 89.8% | 69.7 | 7.39 |
| Random, rescored | 1,790 | 1,963 | 0 | 258 | 97.8% | 92.4 | 9.30 |

All 16 Gentle turns winners finished their own three training caves in generation 10.
Five finished **none** of the 128 Open chamber layouts. This measures how well training transferred between courses.

### Where flights ended

Pip must pass the join at x = 64 and then the finish at x = 123 through their openings, with HP left before 12 seconds.
Of the evolved winners' 412 failures, 379 ended beyond x = 123. Of those, 161 missed the join and 218 cleared it but missed the finish opening.

All 1,238 crashes ended at zero HP against the far wall at x = 126.75, after a missed opening. A timeout means Pip was still alive at 12 seconds.
All 9,271 finishes retained 100 HP. Only failed flights contributed to differences in mean HP.
The logs omit earlier contacts and full paths, so they cannot explain why a pilot missed.

### Finishes by seed

Each count is out of 128. The last column gives the change in mean HP from tripling the damage penalty compared with the evolved reference.

| Seed | First | Evolved | Damage ×3 | Gentle turns | Best score | Last | Rescored | HP change |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 90000001 | 82 | 121 | 124 | 0 | 80 | 55 | 114 | +0.1 |
| 91111112 | 115 | 126 | 128 | 0 | 74 | 84 | 115 | +1.3 |
| 92222223 | 82 | 107 | 64 | 98 | 37 | 72 | 126 | −33.6 |
| 93333334 | 78 | 90 | 98 | 127 | 78 | 58 | 108 | +5.6 |
| 94444445 | 104 | 121 | 124 | 48 | 44 | 91 | 100 | +2.3 |
| 95555556 | 55 | 103 | 111 | 0 | 44 | 97 | 108 | +4.5 |
| 96666667 | 89 | 98 | 121 | 70 | 89 | 21 | 115 | +11.0 |
| 97777778 | 43 | 59 | 46 | 29 | 90 | 58 | 120 | −10.4 |
| 98888889 | 109 | 95 | 117 | 0 | 38 | 73 | 125 | +18.5 |
| 100000000 | 58 | 108 | 112 | 0 | 94 | 39 | 94 | +4.5 |
| 101111111 | 58 | 108 | 120 | 7 | 70 | 97 | 97 | +6.5 |
| 102222222 | 61 | 100 | 87 | 127 | 53 | 87 | 109 | −10.1 |
| 103333333 | 62 | 84 | 86 | 83 | 75 | 75 | 121 | +1.2 |
| 104444444 | 79 | 77 | 120 | 74 | 57 | 55 | 119 | +30.8 |
| 105555555 | 97 | 113 | 83 | 62 | 97 | 110 | 108 | −16.1 |
| 106666666 | 58 | 126 | 106 | 31 | 68 | 52 | 111 | −13.6 |

The rise from generation 1 to 10 was exploratory because earlier studies already suggested it.
Fourteen seeds improved. Seed 98888889 lost 14 finishes and 104444444 lost two.
Compared with the first winners, the best-score picks finished 142 fewer flights and the rescored picks finished 560 more.

## Did breeding help?

Protocol 1.0 required the evolved winners to beat **both** random choices below. A win for random search required both results to go the other way.
Of those two comparisons, only the one against the best score passed. The study detected no overall advantage. Sixteen seeds can miss a real difference.

Each row subtracts the second group from the first. Differences are percentage points of completion except for damage.
The sign test and approximate 95% t intervals check sensitivity and do not decide the result.

| Planned comparison | Difference | Seeds up / down | Sign-flip p | Sign test p | 95% interval |
| --- | --- | --- | --- | --- | --- |
| Evolved minus rescored | −7.52 | 7 / 9 | 0.13074 | 0.80362 | −17.45 to +2.41 |
| Evolved minus best score | +26.76 | 15 / 1 | 0.00064 | 0.00052 | +14.83 to +38.68 |
| Damage ×3 minus evolved | +0.16 HP | 11 / 5 | 0.96558 | 0.21011 | −7.76 to +8.09 |
| Gentle turns minus evolved | −42.97 | 2 / 14 | 0.00189 | 0.00418 | −65.63 to −20.31 |

Of the two secondary questions, only the course change showed a clear difference. Tripling the damage penalty gave no detectable change in mean HP.

The two-sided test tried all 65,536 ways to reverse or keep the signs of the 16 paired seed differences.
It counts absolute means at least as large as observed, including ties. The Bonferroni limit for three claims was `p ≤ 0.05/3`, at most 1,092 patterns.
This assumes independent seeds and symmetric differences under no effect. Pairing alone cannot guarantee symmetry.
The plan ruled out a comparison if both groups averaged below 5% or both above 95% completion.
No group reached either extreme, even though five Gentle turns winners finished zero flights and one damage ×3 winner finished all 128.

## Wasm in Node

The [release Wasm](results.md#release-build-and-commands) shared the seeds, starting pilots and exam layouts with native Rust.
This descriptive check adds no independent samples. Each row covers 2,048 exam flights.

| Winner | Wasm finishes | Progress | HP |
| --- | --- | --- | --- |
| First | 1,230 | 92.8% | 68.4 |
| Evolved | 1,636 | 95.5% | 81.7 |
| Damage ×3 | 1,634 | 97.3% | 81.2 |
| Gentle turns | 696 | 77.7% | 69.5 |
| Random, best score | 1,015 | 82.8% | 52.2 |

On their own exam seeds, the first, evolved and damage ×3 saves all reproduced their original Wasm test statistics and replay.
First and evolved winners matched native finish counts and mean HP on all 16 seeds.
Each runtime repeated its own results. Across runtimes, two cases differed in finishes and mean HP. In the third, neither winner finished a cave, but their mean HP differed.
Each winner flew 128 exam layouts per seed. Mean HP includes failures.

| Winner | Seed | Native finishes | Wasm finishes | Native mean HP | Wasm mean HP |
| --- | --- | ---: | ---: | ---: | ---: |
| Damage ×3 | 100000000 | 112 | 99 | 92.10 | 81.48 |
| Gentle turns | 92222223 | 98 | 38 | 88.99 | 49.47 |
| Gentle turns | 98888889 | 0 | 0 | 100.00 | 28.21 |

Compare `random.best` only within each runtime. Native Rust drew new pilots from one session's random stream and used the reference's ten training batches.
After the shared first round, Wasm started nine separate sessions. Their training caves differed from the native batches.
The separate `random.rescored` comparison ran only in native Rust. The public Wasm interface cannot rescore saved pilots on chosen training caves.
It reports eight tests together, so individual failures and a median over all finishers are unavailable.

### Why the builds chose different winners

**Small differences in the maths functions changed training scores, ranks and ultimately the winners.**
On 30 December 2026, after the [six runs with unmodified code](results.md#what-the-public-rerun-reproduced), a private diagnostic examined the three G4 cases above.
The [G3 comparison on seed 917](results.md#why-native-rust-counted-one-more-finish) was a separate investigation.
The G4 diagnostic ran on one Linux machine. Native Rust used glibc 2.39. The [release Wasm](results.md#release-build-and-commands) ran in Node 24.19.0 with its own maths functions.

In generation 5 on **Gentle turns** seed `92222223`, the saves put slot 103 in 89th place in native Rust and 16th in the Wasm release.
The release recorded flights only in the first cave, so it had no replay of slot 103's third flight.
On that flight the native pilot timed out with 15 HP. A reconstruction in native Rust using the five Wasm maths functions finished with 65 HP.
The two native runs put the paths about 0.0017 game units apart just before the finish. The reconstructed flights matched the release totals for the generation.
With the same random draws, [selection by rank](evolution.md#what-decides-the-next-generation) gave 142 of 256 pilots a different parent in generation 6.

Two checks separated training from the exam.

- **Same winner, different runtimes.** Each of the six selected winners flew the same 128 exam layouts in both runtimes. For each winner, finish counts and total HP matched in all 16 batches. The builds had selected different winners during training.
- **Same native program, different maths functions.** Loading the diagnostic library without replacing any functions reproduced all 30 native saves. The diagnostic then replaced `sin`, `cos`, `exp`, `log` and `tanh` together with their Wasm versions. All 30 saves and 30 raw replies matched Wasm byte for byte.

Reading a logged summary back can change its last digit. The diagnostic compared raw replies before that conversion.
Across the evolved, damage ×3 and Gentle turns groups, only the three cases with different exam finishes or HP used the replacement functions.
The other 45 training runs matched on both measures, though progress sometimes differed slightly.
The test did not isolate any one function or cover browsers or other platforms. It adds no independent samples and changes no reported game result.

## Run costs and limits

The original native Rust study ran 569,816 flights in total. These included 499,200 ranked flights with the one-seed preset check, 4,800 extra rescoring flights, 51,480 unranked session flights and 14,336 exam flights.
Ranked flights took 348 simulated hours for the reference and 385 for random search.
The native run took about 12 minutes 26 seconds. The Wasm run took 17 minutes 4 seconds in Node 24.19.0.
A generation took a median 1.27 seconds across 480 full training rounds in Node.

These runs did not test browser load, rendering, worker scheduling, resuming training or the effect of recurrent memory.
