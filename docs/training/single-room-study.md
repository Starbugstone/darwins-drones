# What helped Pip finish Open chamber?

These results come from the game as it was before 30 December 2026, when Pip had two boosters, could turn, and read 32 inputs. She now has [four jets and never turns](architecture.md), so don't compare these finish rates with today's bots.

**For an Open chamber exam, training on Open chamber beat training on Gentle turns on every seed.**
On fresh seeds, the Open chamber champions finished 333 of 512 flights. The Gentle turns champions finished 121 on the same unseen caves.

Tripling the damage penalty changed the rankings. It did not consistently preserve HP.
Neither breeding pilots nor keeping recurrent memory showed a reliable advantage in the planned comparisons.

## What the two studies compared

The [native Rust studies](build.md#run-the-native-single-room-studies) used single rooms, generator 3, motion 2, and rewards 2.
The reference trained the game's [gated recurrent unit (GRU)](neural-network.md#one-decision) on Open chamber with **Balanced** rewards.
One study changed training settings. The other changed the network. They shared the same reference pilots and flights.

| Set | Training seeds |
| --- | --- |
| Original | 1031, 2027, 3041, 4051, 5077, 6089, 7001, 8123 |
| Replication | 14831191, 17212041, 19518397, 28317781, 30370423, 34251149, 43631399, 59300101 |

Within each set, every champion flew the same 64 unseen Open chamber caves, eight from each seed.
That gives 512 flights per group and **eight independent training seeds**. Each champion accounts for 64 repeated observations.
Only the replication set used fresh seeds and caves when the studies first ran. The [public rerun](results.md#what-the-public-rerun-reproduced) repeated both sets on known inputs. Keep the two sets separate.

## Network comparison

Each pair gives generation 1 then generation 10 finishes out of 512. The game selected each champion by training score before the exam.

| Network | Active weights | Original | Replication |
| --- | --- | --- | --- |
| GRU | 2,990 | 270 to 365 | 251 to 333 |
| GRU with memory cleared before each decision (`zero_state`) | 1,822 | 368 to 341 | 262 to 322 |
| Feedforward, middle layer of 16 (`ff16`) | 1,422 | 299 to 368 | 277 to 308 |
| Feedforward, middle layer of 58 (`ff58`) | 2,976 | 369 to 356 | 224 to 354 |

The planned test compared `ff16` with the GRU at generation 10. The difference changed direction on fresh seeds.
The reset and wider network comparisons were exploratory. All pilots still saw their previous left and right boost choices.
The feedforward pilots lost the GRU gates as well as memory. Each pilot had 2,990 parameters, but mutations could affect different numbers of active weights.
No comparison isolates memory alone.

The [earlier comparison](results.md#open-chamber-on-eight-seeds) used only each champion's own eight caves.
Those 64 flights per group are **part of** the original 512. The GRU repeated 35 to 46 finishes and the reset group repeated 51 to 41.
On the fresh set's own eight caves per champion, the GRU went from 32 to 40 and the reset group from 30 to 39.
The reset decline also appeared on the full original exam, then reversed on fresh seeds. Repeating the original flights adds no independent evidence.

## Training and selection

Every seed started with 256 random pilots and zero visible pilots. Three shared caves per generation over ten generations cost 7,680 ranked flights per seed.
Each generation used fresh layouts. These counts cover the entire training population, 6,144 flights per generation in each set.

| Training method | Original, generations 1 to 10 | Replication, generations 1 to 10 |
| --- | --- | --- |
| Open chamber reference | 172 to 3,147 | 221 to 2,674 |
| Damage penalty ×3 | 172 to 3,090 | 221 to 2,654 |
| Gentle turns | 282 to 4,083 | 356 to 3,977 |
| Fresh random pilots every generation | 172 to 200 | 221 to 197 |

Generation 1 preceded breeding. Its champion is the best of 256 initial draws.
Tripling the damage penalty left those flights and winners unchanged. It changed the ranks of 199 to 237 pilots per original seed and 172 to 229 per fresh seed.
The populations differed by generation 2 on every seed. Gentle turns changed the terrain and the first winner on every seed.
Changing only the preset name with fixed multipliers reproduced the reference on the first seed of each set.

Random search drew 256 new pilots each generation. **Best single score** selected the highest three-cave score among all 2,560 pilots.
This matched the reference's ranked flight count. Scores came from different batches of caves.
On fresh seeds, those flights took 161.08 hours of game time for random search and 134.05 for the reference.
**Rescored** gave all ten generation winners another flight on each of the 30 training caves and selected the highest mean.
That cost 300 extra flights per seed. Only random search got this extra selection step. The exploratory **Last generation** comparison used only the tenth winner.

In the recorded G3 settings study, random search selected the same pilot for two roles on five of the 16 training seeds. This happened three times in the original set and twice in the replication.
The [analyst who wrote the G4 protocol and checkers](results.md#what-the-public-rerun-reproduced) compared each pair's 64 exam records. Every field matched, including spin and the path digest. Count each pair as one pilot.
In the feedforward comparison, no pilot ID repeated within a group. The same ID across groups with different memory rules represents separate tests.

The [public G3 checker](../../tools/experiment/README.md#fresh-single-room-log) covers only the original settings study’s seed set. It does not compare the exam records of champions who fill more than one role.
The log contains validation summaries for the initial population and champions from generations 1 and 10. The checker verifies the schedule, trial counts and bounds. It cannot recompute those summaries because the individual validation flights are absent.

The settings study also ran 792 unranked validation and comparison flights per condition and seed. The network study skipped them.
Neither study used exam results to choose winners.

## Open chamber exam

The damage and Gentle turns rows use generation 10 champions. Finishes, checkpoint passes, crashes at zero HP, and timeouts count flights out of 512.
The range gives finishes per champion out of 64. Mean progress and HP include failures.
The median uses individual finishers' game times. The logs omit failure locations.

| Set | Winner | Finishes | Range | Checkpoints | Crashes | Timeouts | Progress | HP | Median ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Original | GRU gen 1 | 270 | 7 to 56 | 373 | 66 | 176 | 86.52% | 62.35 | 4,967 |
| Original | GRU gen 10 | 365 | 37 to 53 | 437 | 134 | 13 | 92.60% | 71.42 | 4,017 |
| Original | Damage ×3 | 368 | 34 to 56 | 426 | 124 | 20 | 91.89% | 72.92 | 3,954 |
| Original | Gentle turns | 152 | 6 to 35 | 292 | 360 | 0 | 78.14% | 29.69 | 2,817 |
| Original | Random, best single score | 264 | 14 to 51 | 330 | 248 | 0 | 82.79% | 51.56 | 4,029 |
| Original | Random, rescored | 400 | 39 to 59 | 477 | 29 | 83 | 96.48% | 85.34 | 6,604 |
| Original | Random, last generation | 290 | 23 to 49 | 348 | 186 | 36 | 84.64% | 59.00 | 4,796 |
| Replication | GRU gen 1 | 251 | 13 to 46 | 382 | 90 | 171 | 86.87% | 61.43 | 5,950 |
| Replication | GRU gen 10 | 333 | 29 to 50 | 421 | 138 | 41 | 90.99% | 67.98 | 4,017 |
| Replication | Damage ×3 | 296 | 26 to 56 | 409 | 166 | 50 | 89.75% | 59.09 | 4,312.5 |
| Replication | Gentle turns | 121 | 3 to 28 | 326 | 391 | 0 | 79.80% | 23.63 | 2,733 |
| Replication | Random, best single score | 263 | 19 to 49 | 450 | 244 | 5 | 92.97% | 51.39 | 4,083 |
| Replication | Random, rescored | 388 | 40 to 58 | 488 | 14 | 110 | 97.42% | 81.10 | 5,604 |
| Replication | Random, last generation | 321 | 22 to 52 | 421 | 96 | 95 | 90.96% | 66.53 | 4,983 |

Reference champions finished more often in generation 10 but also crashed more often. Timeouts fell in both sets.
Every finisher kept 100 HP. A pilot can also keep 100 HP by staying on the ledge, so HP alone cannot measure skill.
Rescoring selected slower finishers with fewer crashes than the best single score in both sets.

## Which differences replicated?

Protocol 2.0 fixed the questions and decision rules before the runs. Each row subtracts the second result from the first.
The reference is the generation 10 GRU champion. Random search comparisons use the same trained reference.
The differences are mean HP or percentage points of completion. The last two columns give two-sided p-values.

| Planned comparison | Original difference | Replication difference | Original p | Replication p |
| --- | --- | --- | --- | --- |
| Damage ×3 minus reference | +1.50 HP | −8.89 HP | 0.7969 | 0.2031 |
| Gentle turns minus reference | −41.60 | −41.41 | 0.0078 | 0.0078 |
| Reference minus best single score | +19.73 | +13.67 | 0.0469 | 0.0234 |
| Reference minus rescored | −6.84 | −10.74 | 0.1797 | 0.0156 |
| `ff16` minus GRU | +0.59 | −4.88 | 0.9375 | 0.5703 |

The exact sign-flip test tries all 256 ways to keep or reverse the signs of the eight paired seed differences.
The p-value is the fraction with an absolute mean at least as large as observed, including ties. The smallest possible value is 2/256.
It assumes independent seeds and differences symmetric around zero under no effect. Matching seeds cannot guarantee symmetry, especially for random search.

The three training claims used a Bonferroni limit of `p ≤ 0.05/3` in each set, with the same direction in both.
Only the course change passed. A breeding advantage required positive results against **both** random choices in **both** sets.
The reference beat the best single score on totals but fell behind the rescored choice. Neither direction met the rule.
The separate `ff16` comparison required `p < 0.05` and the same direction in both sets.
Eight seeds can miss real differences. Missing a threshold cannot establish equality.
These conclusions cover the chosen native single-room caves and budget. See the [separate Wasm results](results.md#single-rooms-and-scrolling-caves) for scrolling routes.
