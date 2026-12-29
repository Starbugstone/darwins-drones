# Pip's local cave experiment

[`dd-experiment`](src/lib.rs) trains one bot locally in Pip's arcade caves.
The [browser adapter](../web/README.md) exposes `Session` as `Practice`.
Pilots and their weights stay private to the bot.

## Session configuration

`Session::new(config_json: &str, seed: u32)` takes a JSON object as a string
and a local practice seed. Keep competition seeds out of every practice run.

```json
{
	"population": 256,
	"generations": 20,
	"visible": 12,
	"style": "chamber",
	"preset": "balanced",
	"weights": { "damage": 1.5 }
}
```

| Field | Accepted values |
| --- | --- |
| `population` | Integer from 16 to 1,024. Defaults to 256. |
| `generations` | Integer from 1 to 100. |
| `visible` | Integer from 0 to `population`. Defaults to 12. |
| `style` | One of the six [cave styles](#cave-generator-v3). |
| `sections` | Required for `custom`. Omit for all other styles. |
| `preset` | `balanced`, `speed`, `safety`, or `precision`. |
| `weights` | Optional object of [reward multipliers](#rewards-v2) from −3 to 3. Omitted terms default to 1. |

Rust validates `preset` as a label and reads the multipliers from `weights`.
If you set `preset` to `speed` and omit `weights`, all eight multipliers stay at 1.
Invalid values, missing required fields, and unknown fields return `Err(String)`.
The [separate Vue client](../web/README.md#vue-client-integration) sends all
eight values when you start training.

## Cave generator v3

All trials use the same recipe. The [generator](src/game/cave.rs) sizes
each window as a fraction of the height available to Pip's centre after
placing walls and hazards.

| `style` | Course | Checkpoint and finish |
| --- | --- | --- |
| `chamber` | Open chamber | Each window spans 44%. The seed sets each centre separately. |
| `starter` | First flight, a warm-up at one third of the Open chamber distance | Full height. Even untrained pilots can finish. |
| `breeze` | Wide bend, two thirds of the Open chamber distance | Centred, 84%. |
| `gentle` | Gentle turns, a narrower arch | Centred, 72%. |
| `random` | Fully random, one to five sections with a chimney or drop and at least one hazard | Centred, 72%. |
| `custom` | Custom, one to five ordered sections in one cave | Centred, 72%. |

For `custom`, supply an array of [section objects](src/game/sections.rs),
such as `"sections":[{"shape":"dip","difficulty":"easy","hazard":"ice"}]`.
Each `random` field gets a fresh draw per cave.

| Field | String choices |
| --- | --- |
| `shape` | `straight`, `rise`, `dip`, `arch`, `slalom`, `chimney`, `drop`, `random` |
| `difficulty` | `easy`, `medium`, `hard`, `random` |
| `hazard` | `none` by default, `ice`, `magma`, `thorns`, `random` |

## Motion v2 and crossings

Cave distances use illustration units with no defined SI scale.
[Pip's motion](src/game/motion.rs) updates 120 times per game second.
Right is positive x, up is positive y, and angles increase
counterclockwise in radians. Both glows turn with Pip. A brighter left glow
turns Pip clockwise and a brighter right glow turns Pip counterclockwise.

The game tracks contact separately for the floor, roof, and each end wall.
A hard bump costs HP only when contact starts. Sliding onto another spike
on the same surface costs no extra HP until Pip separates and hits it again.
Damage leaves handling unchanged.

Each pilot starts every [trial](src/game.rs) with 100 HP, zero previous
choices, and zeroed [GRU memory](../neural/README.md). Every four ticks
the pilot reads 32 inputs and chooses both glows. Inputs 27 and 28 give
the offset to the active opening's centre.

Pip's centre must cross the checkpoint and then the finish to the right,
with HP left, strictly before 10 seconds. The game interpolates the crossing
height between ticks and accepts both window edges. The bands do not block
Pip or the look lines. After a miss, Pip must return left and cross again.

## Rewards v2

Progress starts at zero and keeps the best valid route fraction. On approach, the
fraction is `(targetX − startX − distance) / (finishX − startX)`. Distance
measures the shortest line to the active window. Wall contact and positions
at or beyond a missed window earn no new approach credit.

Crossing the checkpoint guarantees at least its route fraction. Finishing
sets progress to 1. First flight uses horizontal progress up to the active
marker, including slides.

The [score](src/score.rs) averages each term over three caves in `f64`.
A zero multiplier disables a term. A negative multiplier reverses its effect.

| Term | Points per cave before the multiplier |
| --- | ---: |
| `finish` | +1,000 on completion |
| `progress` | +500 × best valid fraction |
| `checkpoint` | +200 on first passage |
| `health` | +0.5 per remaining HP on completion only |
| `time` | −0.5 per second |
| `damage` | −0.5 per HP lost |
| `spin` | −1.5 per absolute turn beyond the first, summed across both directions |
| `loss` | −60 at zero HP |

## Seed schedule and evolution v1

The [seed schedule](src/evolution.rs) uses separate SplitMix64 streams for
reproduction and four cave sets. Each cave seed carries its domain in the
top four bits. Within a domain, collisions advance to the next unused value.

Only the three shared training caves per generation determine rank. The
session ranks pilots by mean score after all trials, breaking ties by earlier
slot. Each new generation keeps the top 5% and adds 5% fresh pilots. Both
counts round to nearest, halves up, with at least one each. At 256 pilots,
each group has 13.

Initial and fresh pilots draw weights uniformly from `[-0.35, 0.35)`.
Each remaining slot copies the best of five distinct random parents without
crossover. Mutation strength starts at 0.12. A child inherits its parent's
strength times `exp(0.2 × Z)`, clamped to 0.02 through 0.30. Each weight has
an independent 10% chance of adding that strength times a new standard normal
draw. All normal draws, including `Z`, use the Box-Muller method.

## Updates and recordings

`advance(count: u32)` returns a JSON string after at most `count` candidates
and stops at the first generation boundary. Every reply includes `population`,
completed `generation` count, `evaluated` pilots in the current generation,
and `done`. At a boundary, `evaluated` resets to zero. A zero count or a call
after completion returns only these fields.

`set_visible(count: u32)` caps the request at the population. The session
reads the count at each generation start. Zero skips live tracks and
intermediate comparisons. Training, scheduled validation, and the final
comparison still run.

Check every reply for `sample`. If `visible` is positive, the first
`visible` pilots record their first training cave. The session sends `sample.tracks`
once, in the reply that completes the set. The one-based `sample.generation`
can exceed `generation` by one. Each [track](src/sample.rs) keeps at most
100 measured `[t, x, y, a, hp]` poses, including that pilot's final pose.

### Generation results

| Seed domain | Report fields | Flights counted |
| --- | --- | --- |
| 1. Training | `summary` at each boundary | Three fresh caves per pilot, `3 × population` flights. |
| 2. Validation | `validation.seeds`, `validation.initial`, and `validation.champions` every tenth generation | Three fresh caves shared by all frozen pilots. `initial` pools `3 × population` flights. Each champion flies three. |
| 3. Replay | `comparison.seed`, `comparison.early`, and `comparison.latest` | One shared fixed cave, excluded from test statistics. |
| 4. Test | `comparison.earlyStats` and `comparison.latestStats` | Eight other fixed caves per champion. |

`summary.best` and `summary.median` describe pilot scores. `summary.terms`
gives the winner's signed contributions. `summary.simulatedMs` sums the rounded
`Trial.ms` values for all `3 × population` training flights in the completed
generation. It excludes validation, replay, and test flights. Measure elapsed
wall time separately.

The summary and [evaluation statistics](src/evaluation.rs)
include crashes and timeouts in `completion`, `progress`, and `meanHp`.
Validation and test statistics also report `trials` and the finishers'
`medianMs`, or `null` if nobody finishes.

Validation freezes the pilots that flew generation 1 of this plan. Each
`champions` entry gives `generation` and `stats` for the winner of generation 1
or a multiple of ten through the current generation. Each training slot
evaluates one initial pilot and at most one older champion when validation
is due. The new champion flies after ranking.

A fresh plan uses its generation 1 winner as `early`, so both sides match
in generation 1. A continuation uses the saved winner on the new plan's
caves. `latest` always uses the current winner, even after a regression.

### Replay fields

Each run reports `finished`, `checkpoint`, `progress`, `hp`, `ms`, and `tape`.
The game records `tape.frames` every eighth tick and on the final tick.
Times are in milliseconds. Each frame adds 16 `memory` values, 22 ray
endpoints in `rays`, and `choices` to the pose. The `[left, right]` pair
records the last commands applied before that frame. It starts at `[0, 0]`.
Live tracks contain only poses.

Each tape and live sample carries one course with `length`, `height`, `gate`,
`finish`, `roof`, `floor`, and any `hazards`. Only `starter` omits `gateWindow`
and `finishWindow`, the inclusive `[lowY, highY]` ranges.

## Local saves v2

`checkpoint()` returns opaque bytes at a completed generation boundary,
including the last. It fails before the first result and during partial
generations. Keep each bot's last complete save until the next write succeeds.

- `Session::resume(bytes)` restores the configuration, generation, ranked
  pilots, archives, and random stream. A finished plan stays finished.
- `Session::continue_on(bytes, config_json, seed)` starts at generation zero
  with the saved ranks as parents. Use a new seed for new layouts.
  The new population sets both quotas. Slot zero keeps the saved winner.
  First-generation tournaments draw from the saved ranks.

If you expand a saved population from 16 to 1,024 pilots, the game cycles
through the 16 saved ranks to fill 51 unchanged slots. The 35 repeats limit
variety in the first generation of the new plan.

Both loaders check the whole [PIPS v2 container](src/checkpoint.rs).
They require `dd-experiment@0.1.0`, motion 2, generator 3, rewards 2, and
version 1 of the input order, seed schedule, evolution, and network layout.
The layout has dimensions `[32, 24, 16, 12, 2]` and 2,990 parameters.
Both methods reject v1 containers and generator 2 saves in v2 containers.
Invalid headers, lengths, checksums, or pilot values also cause errors.
Keep rejected bytes for a compatible build or restore a known good save.

The JSON header allows 2,048 bytes. Framing and checksum add 11 bytes.
Each pilot record uses 11,964 bytes of little-endian `f32` values for
mutation strength and weights. Saves include the ranks and older champions.
A fresh plan rebuilds its initial pilots from the seed. A continuation also
stores its initial group while validation remains, then only the prior
winner. Saves omit frames, working memory, partial trials, and score history.

## Verification

The native library test command runs from the repository root with the locked
dependencies cached.

```sh
cargo test --manifest-path engine/experiment/Cargo.toml --locked --offline --lib -j1 -- --test-threads=1
```

`practice_fixtures()` runs three fixed cases outside any session. The
[Wasm comparison](../web/README.md#game-verification) checks every game tick.

The optional native audits run from `engine/experiment/`.

```sh
cargo test --release --locked --offline --jobs 1 --lib game::baseline:: -- --ignored --nocapture --test-threads=1
```

- `generation_one` counts finishes per pilot across three training caves.
- `paired_chamber` compares the champions of generations 1 and 10 with a
  fixed pair of glow commands selected by grid search. Evolution and grid
  search each use 7,680 training flights per seed. All three pilots fly
  the same eight test caves per seed.
- `reset_each_decision` repeats training and evaluation on the same eight
  session seeds with fresh GRU state at every decision. The pilot still
  receives its previous choices.

Training totals alone cannot establish learning. The [controlled comparison](../../docs/first-experiment.md#run-a-controlled-comparison)
uses independent runs and common unseen caves. [Record the results](../../docs/first-experiment.md#record-the-results)
with the revision, rule versions, seeds, configuration, and failed trials.
If nobody finishes, report progress and failure locations and leave finish time blank.
