# Should every checkpoint earn points?

**Keep the base at zero.** None of the three bonuses reliably improved finishes across the 16 populations. One population accounted for most of the extra finishes at 0.1. The proposed 0.2 helped pilots with Armour and Gentle Hands reach more gates, but they still timed out and took more damage. Players can choose Gatekeeper when they want to reward crossings.

## Continued training in Gentle turns

G1 is the first winner of the new level and G6 is the final exam winner. Other measures describe G6. The two tables show the same experiment grouped two ways.

### Plans with Explorer

Explorer already pays for approaching and crossing a gate. With Explorer alone, with Finish Line or with Gatekeeper, both gate share and progress dipped at 0.1 and 0.2 compared with zero. Each row covers 1,536 attempts per generation across both course lengths.

| Base | Finishes, G1 → G6 | Gates passed | Progress |
| ---: | ---: | ---: | ---: |
| 0 | 185 → 431 | 71.7% | 75.3% |
| 0.1 | 185 → 460 | 70.7% | 74.9% |
| 0.2 | 186 → 434 | 70.9% | 74.5% |
| 0.3 | 186 → 453 | 72.2% | 75.8% |

### All four card choices

Adding Armour with Gentle Hands gives 2,048 attempts per generation. Each card choice accounts for a quarter of them, regardless of how often players choose it. The last column compares G6 with the zero baseline in percentage points, with the paired 95% range.

| Base | Finishes, G1 → G6 | Gates passed | Progress | HP | Median finish | Finish rate change |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 187 → 431 | 53.8% | 56.5% | 44.1 | 9.82 s | — |
| 0.1 | 193 → 460 | 56.2% | 58.8% | 45.0 | 10.05 s | +1.42 (−0.20 to +3.32) |
| 0.2 | 196 → 434 | 57.6% | 59.5% | 44.3 | 9.98 s | +0.15 (−1.66 to +2.05) |
| 0.3 | 197 → 453 | 59.8% | 61.9% | 43.9 | 10.20 s | +1.07 (−0.68 to +2.88) |

**What happened at 0.2?** On two screens it added 11 finishes and on six screens it lost eight. Compared with zero, six populations finished more caves overall, two tied and eight finished fewer. The gate share rose 3.84 percentage points (95% range +0.35 to +7.34). One card pair explains that gain.

**Armour and Gentle Hands.** At zero, the final winners made no measurable progress. At 0.2, they passed 77 of 256 available gates on two screens and 69 of 1,280 on six. All final flights with this pair timed out at every setting. Neither card paid for reaching the flag. On the long course none passed more than three gates.

The bonus also worked against both chosen goals. On two screens, flights with damage rose from 0 of 256 at zero to 44 at 0.2 and 53 at 0.3. Mean changes in jet power per flight rose from less than 0.001 to 0.122 and 0.198 respectively, measured in changes from off to full power.

### Finishes by card and length

Each cell gives G1 → G6 finishes out of 256 attempts per generation.

| Screens | Cards | 0 | 0.1 | 0.2 | 0.3 |
| ---: | --- | ---: | ---: | ---: | ---: |
| 2 | Explorer | 53 → 123 | 53 → 107 | 53 → 124 | 53 → 129 |
| 2 | Armour + Gentle Hands | 2 → 0 | 8 → 0 | 10 → 0 | 11 → 0 |
| 2 | Explorer + Finish Line | 68 → 138 | 68 → 159 | 69 → 148 | 69 → 151 |
| 2 | Explorer + Gatekeeper | 53 → 126 | 53 → 126 | 53 → 126 | 53 → 126 |
| 6 | Explorer | 4 → 17 | 4 → 22 | 4 → 15 | 4 → 14 |
| 6 | Armour + Gentle Hands | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| 6 | Explorer + Finish Line | 3 → 16 | 3 → 28 | 3 → 9 | 3 → 21 |
| 6 | Explorer + Gatekeeper | 4 → 11 | 4 → 18 | 4 → 12 | 4 → 12 |

**Why 0.1 is inconclusive.** Of the 29 extra finishes at 0.1, 24 came on six screens. Population 3 alone contributed 15 of those 24. Five populations had no G6 finishes at any setting on six screens. With Explorer alone on two screens, 0.1 lost 16 finishes compared with zero. The paired sign-flip test gave p = 0.117 on six screens and p = 0.164 across both lengths for 0.1 against zero.

## New bots in Open chamber

With Explorer alone, 0.3 had the most finishes. Its lead over zero varied from one population to another. Seven finished more caves, five tied and four finished fewer. The estimated gain was 4.3 percentage points with a 95% range from −8.6 to +16.8. The gate itself was already easy. At zero, the final winners passed it on 251 of 256 flights.

Each row has 256 attempts per generation. G1 is the first winner and G6 is the final exam winner. All other columns describe G6.

| Base | Finishes, G1 → G6 | Gates passed | Progress | HP | Median finish |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 112 → 187 | 98.0% | 98.3% | 70.1 | 4.37 s |
| 0.1 | 109 → 188 | 96.9% | 97.8% | 66.0 | 4.70 s |
| 0.2 | 101 → 189 | 96.9% | 97.8% | 68.8 | 4.95 s |
| 0.3 | 101 → 198 | 96.9% | 98.0% | 73.5 | 4.83 s |

## How we tested it

We added 0, 0.1, 0.2 or 0.3 to the checkpoint multiplier for these runs only. That gives 0, 20, 40 or 60 points **across the whole course**. A six-screen cave has five checkpoints, so 0.2 adds 8 points at each one. Passing the same checkpoint twice earns nothing extra. With Gatekeeper the multiplier becomes 0.8, 0.9, 1 or 1.1.

We used the [card study](card-audit.md) budget of 64 pilots and six generations. Each generation scored three fresh caves per pilot. The top 16 pilots then flew the game's 16-cave final exam. For each of 16 independent starting populations we ran two comparisons.

- **New bot.** Start from the same random pilots in two-screen Open chamber with Explorer, the starting card.
- **Next level.** Train once for 20 generations in two-screen Open chamber with Explorer and Armour at zero baseline to unlock six screens. From that same save, train on two or six screens of Gentle turns. Try Explorer alone, Armour with Gentle Hands, Explorer with Finish Line and Explorer with Gatekeeper. All cards use their front face at full strength. There are no training memories.

Only the added checkpoint weight changed within a comparison. The four settings shared the same initial pilots, cave schedule and random draws. Different rankings could change parents and hence later pilots. For each run we froze the first generation's winner and the final exam winner. We flew each on the same 16 held-out practice caves, separate from training and the exam. The first generation already uses its own reward setting, so its winner can differ across settings. We compare final results directly.

The main outcome is finishing on unfamiliar caves. We also measured the fraction of required checkpoints passed in order, best valid progress, remaining HP and median finish time. Gate share, progress and HP include failures. A flight with five gates has the same weight as a flight with one. Only finishers count towards time, so differences in time can reflect which caves they finished.

We give each continued card and length combination equal weight and report new bots separately. For uncertainty we resampled the 16 populations with replacement 10,000 times, preserving all paired runs and caves within each population. The 95% ranges are exploratory percentile intervals for differences in finish rates and gate shares. With so few populations, a single large gain can make these ranges misleading. As a sensitivity check we also computed two-sided p-values by flipping the sign of each population's finish difference in every possible combination. This test assumes independent differences symmetric around zero under the null. Neither analysis adjusts for multiple comparisons.

The shared warm-up isolates a change on the next level. It cannot tell us what happens if a bonus applies from the start and carries across levels. We skipped intermediate lengths on the way to six screens. The final exam took 16 of 64 pilots (25%), compared with 16 of 256 (6.25%) at the default ten-generation budget. We did not test reversed or weakened cards, Fully random, room courses, other bodies or the browser build.

The original batch stopped after 572 of 576 runs. We rebuilt the same warm-up for population 15 and ran its four remaining six-screen Gatekeeper plans. We also repeated its last completed plan, Explorer with Finish Line at 0.3 on six screens. All 32 rows matched byte for byte. We kept each flight once, for 18,432 evaluation flights in all.

## Reproduce the study

Use the [offline Rust test](../../engine/experiment/src/tests/checkpoint_reward.rs) and [Python summary](../../tools/experiment/checkpoint_reward.py) from this revision. The game code was `e422674d`, native `dd-experiment@0.1.0`, Rust 1.85.0 in release mode. Pip used motion 7, scrolling generator 4, seed schedule and evolution 1, input order and network layout 3 (31 inputs, 32 GRU cells), rewards 6 or 7 with Gentle Hands. Rendering was off.

For population `i` from 0 to 15, add `i` to each seed below. These are local practice seeds only.

| Stage | Session | Route |
| --- | ---: | ---: |
| Warm-up | 201301 | 101301 |
| New bot | 501301 | 401301 |
| Continued | 601301 | 401301 |

The evaluation seeds come from `Caves::fresh(301301 + i)`. Its stream is separate from all session streams. From the repository root, run the following in Bash with Python 3.12. Lower the worker count on a smaller machine. The CSV files stay in the temporary directory printed at the end.

```bash
set -eu
export RESULTS="$(mktemp -d)"
manifest=engine/experiment/Cargo.toml
cargo +1.85.0 test --manifest-path "$manifest" --release --locked --lib --no-run --message-format=json > "$RESULTS/build.jsonl"
export RUNNER="$(python3 -c '
import json, sys
print(next(r["executable"] for r in map(json.loads, sys.stdin)
           if r.get("executable") and r["target"]["name"] == "dd_experiment"))
' < "$RESULTS/build.jsonl")"
seq 0 15 | xargs -P 8 -n 1 sh -c 'POPULATION=$1 "$RUNNER" tests::checkpoint_reward::compare --ignored --exact' sh
python3 tools/experiment/checkpoint_reward.py "$RESULTS"
cat "$RESULTS"/{00..15}.csv | sha256sum
echo "$RESULTS"
```

The combined CSV files, in filename order with all 16 headers, gave SHA-256 `42221d25c74ccb08ff8118cdbcbbaf59e81e216e155a0cec81247c89b7091fdb` on Linux x86-64.
