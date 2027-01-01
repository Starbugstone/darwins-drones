# How Pip's pilots learn across generations

Each bot trains its own population of pilots. A pilot keeps its [neural network weights](neural-network.md#weight-layout) fixed across three cave trials. Its short-term memory starts at zero in each cave. A high training score gives the pilot a better chance of passing its weights to the next generation.

The [project brief](../project-brief.md#learning-and-experiments) calls this process neuroevolution. The [implementation baseline](../implementation-baseline.md#evolution-and-rewards) sets the population rules. The [training results](results.md#single-rooms-and-scrolling-caves) cover specific settings and courses. All pilots use `GameV3`. The game uses no backpropagation, NEAT, PPO, or crossover.

## What decides the next generation

A fresh plan starts with 256 random pilots by default. You can choose 16 to 1,024 pilots and 1 to 100 generations. A continued plan uses the bot's saved population as parents.

`Pilot::fresh` in `engine/experiment/src/evolution.rs` draws all 6,688 values, including biases, uniformly from −0.35 inclusive to 0.35 exclusive. Mutation strength `sigma` starts at 0.12. The browser draws a training seed for each new level. That seed fixes the random pilot draws. The editable [plan seed](levels.md#fly-the-course) shapes the caves.

The [network](neural-network.md#one-decision) draws no random numbers during a trial. A sigmoid returns 0.5 at zero input. Random weights and biases already push the four [jet choices](neural-network.md#four-choices-four-jets) a little above or below that on the first decision, before any selection.

```mermaid
flowchart TD
	accTitle: How one generation of 256 pilots produces the next
	accDescr: All 256 pilots try the same three fresh caves. Eight reward multipliers affect the mean training score. Rank determines the 13 elites and tournament winners for 230 copies. Another 13 pilots start fresh. Validation and comparison never feed back into selection.
	P["256 pilots"] -->|3 shared caves each| T["768 trials"]
	T -->|8 reward multipliers| S["Mean score per pilot"]
	S --> R["Rank all 256 pilots"]
	R --> E["Keep the top 13"]
	E --> A["Draw from all ranks"]
	A -->|Best of 5 per copy| M["Mutate 230 copies"]
	M --> F["Add 13 fresh pilots"]
	F -->|Next generation| P
```

*Figure 1. Rank all 256 pilots by mean score on three fresh caves. Keep the top 13 unchanged, mutate 230 copies of tournament winners and add 13 fresh pilots. Validation and comparison never affect rank. After the last generation, the [final exam](#the-final-exam) can change who comes first.*

`Caves::new` draws three fresh practice seeds per generation. All pilots in that generation face the same three caves. Separate random streams keep reproduction independent of the cave schedule. The six sets of seeds for training, validation, replay, comparison statistics, the final exam, and the [comparison before and after a training](../../engine/experiment/README.md#extra-rewards-v7) cannot overlap within a session.

`Session` in `engine/experiment/src/lib.rs` ranks the population once every pilot has completed all three trials. The highest mean score wins. A stable sort keeps the earlier slot first when the full `f64` totals tie. Two scores that look equal after rounding can still rank differently. A pilot cannot become a parent during its own generation.

The player influences selection through the course plan and the seven [reward multipliers](#what-a-card-changes) on the page. The game measures progress, crossings, health, and time during each trial. The score uses those outcomes after the trial. A pilot never receives its score as an input.

Validation, replay, and the eight held-out test caves measure frozen pilots. None contributes points, changes a parent, or stops training early. The plan ends after its chosen generation count and the final exam, unless the player stops it.

## The final exam

Three caves decide each generation, and that leaves much to luck. A pilot can come first because she took a risk that happened to pay off. So after the last generation, its 16 best pilots all fly 16 new caves of the same course. The one with the best score becomes the champion. A tie keeps the pilot who ranked higher in training. The champion of the last generation always takes part.

- **The player's rewards decide here too.** The exam uses the same [score](#how-a-cave-contributes-to-the-score) as training. A player who wants an unhurt Pip gets the pilot who did that best in 16 caves.
- **The winner moves to the front of the saved ranking.** She is the champion in **Compare** and **Brain**, and the first pilot of the next level. Everyone she passes drops one place.
- **An unfinished exam loses nothing.** The game saves the last generation before the exam starts. If the player stops it, closes the page, or the exam fails, the champion of the last generation stays. The level is complete either way, so a reload doesn't start the exam again.
- **The seeds are practice seeds of their own.** The exam never uses a cave from training, validation, or the comparison.

The dock shows a short line during the exam. Afterwards it says how many of the 16 caves the champion finished. **Results** keeps that count, also after a reload. Read it with care. It belongs to the best of 16 pilots in exactly these caves, so it is usually higher than her finish rate elsewhere. The [test caves](#what-the-results-measure) stay the fair comparison with generation 1.

The exam is `engine/experiment/src/exam.rs`. It always flies 256 trials. That adds 3% to the 7,680 training trials of 256 pilots in ten generations. A small level pays more: 64 pilots in two generations fly only 384.

### What the exam changes

Sixteen bots trained through **Open chamber**, **Gentle turns**, and **Fully random** in that order, with 256 pilots, two screens, and **Balanced** rewards. Each bot trained twice, once with an exam after every level and once without. Every bot and level had its own terrain and its own 64 caves for the count, which nobody trained on or saw in an exam. The table shows how often a level's champion finished those 64 caves, with the standard error over the 16 bots. The differences are rounded from the exact values.

| Course, in order | Generations | Without an exam | Exam after this level only | Difference per bot | Bots better, same, worse |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Open chamber** | 10 | 66% ± 5 | 90% ± 2 | +24 ± 5 points | 13, 3, 0 |
| **Gentle turns** | 10 | 65% ± 4 | 84% ± 3 | +20 ± 5 points | 13, 0, 3 |
| **Fully random** | 20 | 27% ± 3 | 32% ± 4 | +6 ± 4 points | 8, 3, 5 |

- **It helps on average, and how much depends on the bot and the terrain.** On **Open chamber**, single bots gained between 0 and 61 points. On **Gentle turns** the results went from 23 points worse to 61 better. On **Fully random** the average gain is small and could still be luck.
- **It improves the champion of its own level.** Exams after the earlier levels made no clear difference to a later one. They added 3 ± 3 points on **Gentle turns** and took away 1 ± 5 on **Fully random**.
- **It can't create skill.** On **Fully random** the very best of the 16 pilots, picked with hindsight, finished 38% of the unseen caves on average. Only more training can go beyond that.
- **The count in the exam is too kind.** With an exam after every level, the winners finished 95%, 94%, and 47% of their exam caves, but 90%, 87%, and 31% of the unseen ones.
- **Speed and Safety gain about as much.** Sixteen bots trained with an exam after each of the first two levels. With **Speed**, the exams improved their champions by 19 ± 4 points on **Open chamber** and 24 ± 6 on **Gentle turns**. With **Safety** it was 20 ± 5 and 26 ± 7.
- **Score or finishes first?** The player's score and "most finishes first" picked the same pilot in 95 of 96 exams with **Balanced**, in all 32 with **Speed**, and in 30 of 32 with **Safety**. The score also respects other wishes. If only damage counts, Pip learns to stay where she is, and that pilot stays the champion.

To repeat the table, run [`what_the_exam_changes`](../../engine/experiment/README.md#final-exam).

## What pace and visibility change

The [performance controls](../project-brief.md#performance-controls) keep the population independent of the visible count. With 256 pilots, the game runs 768 training trials per generation at every pace. The validation schedule also stays the same.

`frontend/src/training.worker.ts` evaluates up to eight training pilots per batch. **Training pace** sets the delay between batches in `frontend/src/runtime.ts`. **Eco** waits 48 milliseconds. **Balanced** waits 16 milliseconds with pilots visible and skips the wait at zero. **Performance** and **Maximum** add no delay.

In `frontend/src/session.ts`, **Maximum** also sets the visible count to zero. Showing pilots again switches **Maximum** to **Balanced**. The engine reads the visible count at the start of each generation.

With pilots visible, the game records the first training cave for that many pilots and compares champions after the generation. At zero, it skips those recordings and defers the comparison until pilots are visible again or the plan ends.

The [group labels](architecture.md#why-the-visible-count-can-change-during-training) describe only the displayed tracks. On scrolling courses, `Origin::of` identifies how the game filled each slot. A **mutated** copy can still make the same choices as its parent.

## Which caves the pilots share

`defaultConfig` in `frontend/src/types.ts` selects **Open chamber** with two screens. The worker in `frontend/src/training.worker.ts` requires a [scrolling route](#scrolling-caves) for every new level. It can resume a compatible single-room save. The same plan applies to training, validation, and comparison.

A window defines the heights where Pip's centre can cross a checkpoint or finish. The game guide calls these windows lit bands.

### Single-room caves

The original experiment uses generator 3. A plan without `route` keeps this version, including a custom plan with several sections in one room. Each cave has one checkpoint, one finish, and a 10-second limit.

| `style` | English | French | Cave layout | Window at each crossing |
| --- | --- | --- | --- | --- |
| `chamber` | **Open chamber** | **Salle ouverte** | A wide room with a shallow arch. | 44% of the usable height. The seed sets each midpoint separately between 26% and 74% of that height. |
| `starter` | **First flight** | **Premier vol** | A short, broad bend. | Full height |
| `breeze` | **Wide bend** | **Virage large** | A longer, gentle bend. | Middle 84% |
| `gentle` | **Gentle turns** | **Virages doux** | A narrower room with a higher arch. | Middle 72% |
| `random` | **Fully random** | **Tout aléatoire** | One to five sections, including a chimney or a drop and at least one hazard. | Middle 72% |
| `custom` | **Custom** | **Sur mesure** | The player sets one to five sections in order. Each can have a fixed or random shape, difficulty, and hazard. | Middle 72% |

For the same seed, **First flight** covers one third of the **Open chamber** distance and **Wide bend** covers two thirds. Both keep the same finish and relative checkpoint position. The first four styles have no hazards.

**First flight** is a warm-up. On this short route, a steady push to the right can carry a pilot through both full-height markers. The [first recorded pilot](results.md#pilot-1-on-first-flight) finished before any selection took place. Its success cannot establish that training helped.

`Cave::with_windows` in `engine/experiment/src/game/cave.rs` measures where Pip's centre can pass clear of both walls, including nearby hazards. In `engine/experiment/src/sample.rs`, `Course` pairs each marker's horizontal position with its inclusive height limits. Live samples and comparison recordings use `gate` with `gateWindow` and `finish` with `finishWindow`. **First flight** omits both windows.

`valid_course` in `engine/experiment/src/game/sections.rs` requires a `sections` list for `custom` and rejects it for other styles. An omitted hazard means none. In `engine/experiment/src/game/hazards.rs`, ice changes the roof, magma changes the floor, and thorns can change either. Hazards add no separate reward term.

### Scrolling caves

The [terrain design](../project-brief.md#terrain-and-presentation) gives each section one screen. Generator 4 in `engine/experiment/src/game/route.rs` requires an explicit `route` with `version` 4, a nonzero `seed`, and 2 to 6 `screens`. Each screen adds 64 game units and nine seconds to the trial. A checkpoint separates adjacent screens. The finish sits five units before the end.

For example, a three-screen route has checkpoints at 64 and 128, a finish at 187, and a 27-second limit. Crossing a screen boundary preserves Pip's remaining health, elapsed time, and [GRU memory](neural-network.md#one-decision).

| Style | Window as a fraction of usable height | Midpoint measured from the lower limit |
| --- | --- | --- |
| `chamber` | 50% | 28% to 72% |
| `starter` | Full height | Halfway between floor and roof |
| `breeze` | 84% | 50% |
| `gentle` | 70% | 40% to 60% |
| `random` and `custom` | 80% on easy sections, 70% on medium, 58% on hard | 42% to 58% |

For `custom`, each screen has one ordered section and one entry in `route.picks` between 0 and 4. Other styles omit both `sections` and `picks`. A fixed choice preserves the section's shape, difficulty, or hazard. The generator draws each `random` choice again for each cave. The route seed and picks combine with the fresh cave seed to vary the layout.

The app [unlocks longer routes](bot-memory.md#how-experience-changes-the-next-level) as your bot completes generations. The engine accepts lengths of two to six screens.

[**Vertical caves**](levels.md#climb-through-vertical-caves) don't use this generator. Their rooms come from [generator 5](architecture.md#caves-made-of-rooms), and each opening is a line across the way through instead of a window at one distance.

Scrolling recordings add `screenWidth`, `timeLimitMs`, and an ordered `checkpoints` list. Each entry gives `x` and an optional `window`. The original `gate` and `gateWindow` fields describe the first checkpoint.

## How the game measures progress

Pip starts with 100 health points. A finish requires a left-to-right crossing of every checkpoint in order and then the finish line. Each crossing must occur with health left and strictly before the cave's time limit.

In `engine/experiment/src/game.rs`, `Trial::advance_route` handles both generators. The tick must start left of the active marker and end on or beyond it. The game interpolates the height of Pip's centre between those positions. Both edges of the window count. A miss leaves the same marker active until Pip crosses inside the window from the left.

Single rooms and scrolling routes use the same progress calculation. It measures distance to the nearest point of the active window. The [network inputs](neural-network.md#game-inputs-and-outputs-version-3) give the offset to its midpoint. The game uses this formula while Pip is left of the marker and clear of the walls.

```text
dx = marker_x - pip_x
dy = pip_y - clamp(pip_y, low, high)
remaining = sqrt(dx × dx + dy × dy)
fraction = (marker_x - start_x - remaining) / (finish_x - start_x)
```

For example, suppose the checkpoint sits 40 units along an 80-unit route. Three units before it and four above its upper edge, Pip is five units from the window. That gives `35 / 80` progress, worth 218.75 base points. At the same horizontal position within the band, the distance falls to three units. Progress rises to `37 / 80`, worth 231.25 points.

The game computes the fraction in `f64`, then converts it to `f32`. Progress starts at zero and keeps the best fraction. Sliding along a wall or lining up beyond a missed window earns no further approach points.

The game checks crossings first. A valid checkpoint crossing guarantees at least the checkpoint's horizontal fraction of the route, `40 / 80` in the example. A valid finish sets progress to 1.

**First flight** uses horizontal distance alone, capped at the next marker. Even a slide along the wall can earn progress there.

## How a cave contributes to the score

`Score::new` in `engine/experiment/src/score.rs` combines three training caves and sums the eight contributions in `f64`. The table gives each term's value for one cave before the player's multipliers.

| Term | Points per cave |
| --- | --- |
| `finish` | +1,000 for a finish |
| `progress` | +500 times the best valid fraction of the route |
| `checkpoint` | +200 × intermediate checkpoints passed in order ÷ total intermediate checkpoints |
| `health` | +0.5 per remaining health point on a finish, zero otherwise |
| `time` | −0.0005 per elapsed millisecond, including failed trials |
| `damage` | −0.5 per health point lost |
| `spin` | Always zero. Pip no longer turns, so this retired term ignores its multiplier. |
| `loss` | −60 at zero health |

Under the [first-passage rule](../implementation-baseline.md#evolution-and-rewards), only the first valid crossing of each checkpoint in order earns its share. The finish has a separate reward. A single room has one checkpoint, which earns all 200 base points.

On a three-screen generator 4 route, the checkpoints at 64 and 128 each earn 100 base points. Suppose Pip crosses the first twice, then times out or loses all HP before the second. The checkpoint term is 100 with the usual rewards or 200 with **Aim for the middle**, which sets the multiplier to 2. Clearing both earns 200 base points even if Pip misses the finish.

On scrolling routes, the game sums the integer passes and available checkpoints across all three caves. The game divides once, then multiplies the fraction by `weights.checkpoint × 200`. All three caves have the same number of checkpoints. The other terms use the mean over the three trials.

On six screens, `[4, 1, 1]` and `[1, 1, 4]` both give six passes out of 15. Each earns exactly 80 points with the usual rewards. Adding rounded fractions for each cave could break that tie.

Rewards v6 retired the `spin` term when Pip got her four jets. The report and the saved plan keep all eight terms in the same order, so an older plan that sets `spin` still loads. The page no longer shows it.

A timeout with health left costs time but incurs no `loss` penalty. The score has no separate bonus for survival or penalty for the number of wall contacts.

For example, the synthetic finish in `engine/experiment/src/tests.rs` takes four seconds and leaves 80 health points. With every multiplier at 1, the terms add up in table order.

```text
1000 + 500 + 200 + 40 - 2 - 10 + 0 + 0 = 1728
```

Three identical trials give the pilot a mean of 1,728.

### Rewards for how she flies

The engine also scores twelve habits, such as flying close to a wall or using one jet. A plan lists them in `extras`, each with a multiplier from −3 to 3. The [engine guide](../../engine/experiment/README.md#extra-rewards-v7) gives their points. The page offers eleven of them, through [cards](#what-a-card-changes) and sliders. The page leaves out `miss`, because bots haven't learned to turn back to a missed gate yet. An unfinished level keeps the rewards it started with.

The engine counts these habits in every training flight, even if the plan doesn't use them. Without extra rewards, scores and saves stay exactly as they were.

## What a card changes

A plan holds a multiplier for each reward. A multiplier can change which pilots become parents without changing any pilot's 6,688 network weights. The seven usual rewards start at 1, and the [rewards for how she flies](#rewards-for-how-she-flies) at 0, so without a card they count nothing. The plan's `weights` object supplies an eighth usual one to `Score::new`, the retired `spin`, which changes nothing.

Each multiplier ranges from −3 to 3, and `time` up to 10, because its points are small. Zero disables a term. A negative multiplier reverses its sign. In the four-second example, a `time` multiplier of −1 changes the contribution from −2 to +2 points.

[A card](first-run.md#give-pip-cards) moves one or more multipliers by a step. The steps of the five slots add up from the usual value and stop at the ends of the range. `made` in `frontend/src/cards/plan.ts` does that sum. This table repeats `frontend/src/cards/list.ts`, and a test compares the two.

| Card | Group | Steps |
| --- | --- | --- |
| **Go further** | Speed and distance | `progress` +2, `idle` +0.5 |
| **Reach the flag** | Speed and distance | `finish` +2 |
| **Be quick** | Speed and distance | `time` +9 |
| **Protect HP** | Safety | `damage` +2, `loss` +2, `health` +2 |
| **Keep your distance** | Safety | `near` +1 |
| **Aim for the middle** | Gates | `checkpoint` +1, `centre` +1 |
| **Calm moves** | Jets | `jumpy` +1 |

These are the **Strong** steps. **Light** halves each step and rounds to the nearest tenth, so the idle penalty moves by 0.3. The setting travels with its card if you swap slots. Each level saves the active cards and strengths alongside its own course. Starting a new level keeps the trained population and lets you change the plan. Resuming keeps the original plan.

With **Reach the flag** and **Aim for the middle** together at full strength, the flag earns 3,000 points and the gates share 400. Passing near the middle can earn up to 150 more. The full-height gates of **First flight** have no centre bonus.

**Fine-tuning** uses a separate set of weights. The editor keeps the inactive draft while you switch modes. The save keeps only the active score and its card slots. An empty array means manual tuning. An older plan whose saved score differs from the cards still available opens as manual tuning with its original weights. Resuming a level always uses the original score. The engine reads only the multipliers.

The plan also keeps one of the older preset names: `balanced`, `speed`, `safety` or `precision`. It names the preset that has the same usual multipliers, or `balanced` if none has, so a version of the game from before the cards can still open the save. Rust checks that name and doesn't score with it.

High costs can teach a bot to crash early. In a small test, three bots with 15 generations trained six more on six screens. With every cost at its highest value they flew 43% to 55% of the way. With the usual rewards it was 66% to 85%. On two screens, two new bots with the same costs still learned to finish. The full plan shows a hint when the costs of one flight can outweigh the whole way and the finish.

### How the cards were tested

**1 January 2027.** In a local comparison, 24 new bots each trained with the usual rewards and again with each trial plan, starting from the same seed. Each run used 128 pilots, eight generations, the final exam and 16 unseen comparison caves. For indices 0 through 23, the practice seed was 7001 + 107 × index and the plan seed was 137 + index. The course cycled through **Gentle turns**, **Fully random** and **Open chamber** on two generator 4 screens.

**Protect HP** reduced average HP loss from 53.1 to 40.0 per flight. It reduced loss on 17 of the 24 seeds, but mean progress fell from 89.84% to 86.96%. **Go further** raised mean progress from 89.84% to 90.35%, with gains on 11 seeds, losses on nine and four ties. **Be quick** reduced mean flight time from 9.94 to 9.25 seconds, including crashes. **Reach the flag** showed no consistent gain in finishes. A variant that also doubled checkpoint points reduced average progress, so gate points belong to **Aim for the middle** alone. That card improved mean accuracy on 13 seeds but the overall distance from the middle rose slightly, from 0.94 to 0.95 body widths. A separate detour penalty gave shorter paths on 12 seeds and longer ones on 12, so it remains a manual setting. These small trials test scoring choices. They give no guarantee of better flight.

**Changing goals between levels.** A second test trained 24 bots on **Open chamber** with **Aim for the middle** at full strength. Each saved population then started four separate **Gentle turns** runs. The first level used the seeds above. The second kept the plan seed and used 24101 + 107 × index for practice. Both levels used 128 pilots and eight generations. Each row averages 16 unseen Gentle turns caves per bot. For each bot, all four comparisons used the same caves and the same previous champion.

| Goals on Gentle turns | Mean progress | Mean HP lost | Mean changes of jet power |
| --- | ---: | ---: | ---: |
| Usual rewards | 96.52% | 52.8 | 2.30 |
| Protect HP and Calm moves both Light | 96.30% | 57.3 | 2.12 |
| Protect HP Strong, Calm moves Light | 97.13% | 50.6 | 1.83 |
| Protect HP and Calm moves both Strong | 94.80% | 58.1 | 1.99 |

With **Protect HP** strong and **Calm moves** light, 16 of 24 bots changed jet power less than with usual rewards. Only 12 lost less HP. Increasing both goals to full strength gave worse averages on all three measures than the mixed setting. Check the trade-off on your own bot before carrying a goal into the next level.

**31 December 2026, original deck.** Eighteen cards were tried and 11 shipped. The results below refer to that version. For each card, three bots on each of three courses trained one level of ten generations. Then the bot from before and the bot from after flew the same 16 fresh caves, which makes 48 flights per card and course. Every training ended with the [final exam](#the-final-exam). The bots already mastered **Gentle turns** and **Open chamber**, but not **Fully random**. A card counts as working if its flights went further in its direction than those of the same bots trained without it.

| Card | Measured | Went further than training without it |
| --- | --- | ---: |
| **Calm moves** | Changes of power | 88% |
| **Flies high or low** | Way flown in the upper half | High 83%, low 77% |
| **Lazy day** | Time standing still | 80% |
| **Up jet** | Time at full power | Less 78%, more 74% |
| **Right jet** | Time at full power | Less 74%, more 78% |
| **Down jet** | Time at full power | Less 74%, more 72% |
| **Little dance** | Hops | 77% |
| **Rests her jets** | Time of all jets at full power | 76% |
| **Be quick** | Flight time | 76% |
| **Through the middle** | Distance from the middle of gates | 67% |

Luck alone gives 50%. Luck reaches 67% in about 4 of 100 tries, and the other values in about 1 of 100 or fewer.

**Keep your distance** got new points later and a test of its own, with six bots. In 14 of 18 trainings on scrolling courses and 11 of 12 in vertical caves, the bot then spent less time near a wall than after a level without the card. It finished 79% of its flights, against 83% without the card.

- **Known courses only.** **Through the middle**, **Be quick**, **Lazy day**, **Little dance** and more of the right or down jet did nothing clear on **Fully random**. The original cards mentioned this in their help.
- **Vertical caves.** The same test ran with three bots that had already learned caves of two rooms, an easy shaft and an easy passage. With **Keep your distance** from its own test, 14 of the 15 settings did what the card asks for. More of the up jet did so in two of three bots, so it's likely but not sure. Caves with more rooms weren't tested.
- **No more finishes.** With a card, 42.8 of 48 flights finished on **Gentle turns** and 43.9 of 48 on **Open chamber**, on average. Without a card it was 46 and 47, in only one training per bot, so the gap may be luck. Before the training it was 42 and 46. In the vertical caves, 42 to 48 of 48 flights finished with one of the other cards, and 48 without one.
- **Left out of the original deck.** Cards for passing gates, softer flying, distance, never standing still, short ways, the left jet, and turning back to a missed gate had no reliable effect. Their rewards are sliders in the full plan, except the last one.
- **What changed.** A change that 12 of 16 caves agree on also came up in 4% to 48% of trainings without the card in question, depending on what was measured. So the page says what changed and never why.

Three bots per course are few, and a single bot can go the other way.

## How a pilot passes on its weights

When a parent population exists, `next_pilot` reserves the first 5% of places for unchanged top pilots, the elites. The last 5% go to fresh pilots. Each count rounds to the nearest integer, with halves up and a minimum of one. Mutated copies fill the remaining places.

| Population | Unchanged elites | Mutated copies | Fresh pilots |
| ---: | ---: | ---: | ---: |
| 16 | 1 | 14 | 1 |
| 256 | 13 | 230 | 13 |

For each copy, a tournament draws five distinct pilots at random from the entire previous population. The highest-ranked pilot of the five is the sole parent. A pilot can win several tournaments.

An elite keeps its weights and its mutation strength. At 256 pilots, several of the 230 copies can share a parent. Different weights can also produce the same choices.

`Pilot::mutate` uses adaptive Gaussian mutation. For each child, the game draws a standard normal value `Z` with the Box-Muller method. The child's strength is `clamp(parent_sigma × exp(0.2 × Z), 0.02, 0.30)`.

Each of the 6,688 weights, including the biases, has an independent 10% chance of mutation. For each mutation, the game adds the child's strength times a separate standard normal draw. The expected count is 669 mutations per copy. The actual count varies.

## What a bot keeps between plans

The [resume checkpoint](../project-brief.md#saves-and-competition) preserves the bot's ranked population, including each pilot's weights and mutation strength. `Session::checkpoint` in `engine/experiment/src/checkpoint.rs` accepts only a completed generation. The checkpoint excludes partial trials, replay frames, score history, and each pilot's 32 memory values.

```mermaid
flowchart TD
	accTitle: Which pilots a bot uses after a restart
	accDescr: After saving generation 3, resume the unfinished plan at generation 4 or use the saved ranks as parents for generation 1 on a new plan. The selected bot stores its new checkpoint and score history separately.
	S["Saved after generation 3"] -->|Resume this level| R["Same plan"]
	S -->|Next level| C["New plan"]
	R --> A["Generation 4"]
	C --> B["Generation 1"]
	A --> G["Complete a generation"]
	B --> G
	G --> K["Checkpoint"]
	G --> H["Score history"]
```

*Figure 2. A new bot starts with random pilots. A saved bot can resume its unfinished plan or use its ranks as parents for a new level. Only that bot gets the new checkpoint. The separate score history cannot restore a population.*

| Operation | Starting population and schedule | Baseline for comparison |
| --- | --- | --- |
| `Session::new` | The training seed determines the initial weights and cave schedule. | The champion of generation 1. Both sides match in that generation. |
| `Session::resume` | The same plan keeps its generation count, settings, ranked pilots, and random stream. A completed plan stays complete. | The original baseline of that plan. |
| `Session::continue_on` | A new plan starts at generation zero. The saved ranks supply parents. The new plan's seed determines the caves and random draws. | The champion at the saved boundary. Both champions face the new plan's caves. |

The game opens [your active bot](bot-memory.md#one-bot-without-an-account). If several older bots are available and you haven't chosen one, it asks which to train. [Starting a new bot](bot-memory.md#which-population-starts-a-level) calls `Session::new` without saved pilots. The same training seed reproduces the initial draws. Resuming requires a [compatible checkpoint](neural-network.md#checkpoint-compatibility) to restore the ranks and random stream.

The local store in `frontend/src/bot-store/index.ts` keeps a separate record for each bot ID. The record includes the checkpoint, name, appearance, total generation count, and current plan history. In `frontend/src/bot-ui/memory.ts`, `compact` drops comparison tapes and live tracks from that history. If a write fails, the newest checkpoint can remain in the current tab alone.

On resume, `frontend/src/session.ts` restores the plan's history. On continuation, the bot keeps its total generation count and starts a new history. For example, after ten generations on one plan and two on the next, the bot has completed twelve generations. The new plan reports generation 2. Neither the displayed history nor the bot's appearance affects rank.

The first elite of a continued plan is the saved champion. The new population size sets both quotas. If a plan grows from 16 to 1,024 pilots, it needs 51 elites. The game copies the 16 saved pilots in rank order three times, then copies the top three again. Each tournament still draws five distinct candidates from the 16 saved pilots.

The pilots that compete in generation 1 of the new plan form its initial group for validation. A change from 16 to 256 pilots therefore gives 256 initial pilots. The tests in `engine/experiment/src/checkpoint/tests.rs` cover resizing, separate bot histories, and continuation from a single room to a scrolling route.

A saved champion carries its weights to the next course. That carryover alone cannot show whether the champion needs its GRU memory or how well it handles new caves.

## What the results measure

The pilot with the highest mean training score becomes the generation's champion. After the last generation, the [final exam](#the-final-exam) picks the champion, and she then flies the comparison and the last validation again. `engine/experiment/src/evaluation.rs` keeps each pilot's weights fixed during evaluation. It measures game outcomes independently of the player's score multipliers.

| Result | Pilots and caves | Meaning |
| --- | --- | --- |
| `summary` after every generation | All pilots on the three shared training caves | `best` and `median` describe pilot scores. `terms` breaks down the best mean score. After the final exam, the champion can be another pilot. Completion, progress, and remaining health cover the whole population. |
| `validation` every tenth generation | All initial pilots and the champions of generation 1 and every tenth generation so far, on three new shared caves | `initial` pools the initial population. Each entry in `champions` reports one frozen pilot on the same batch. |
| `comparison.early` and `comparison.latest` | The baseline champion and the champion of the recorded generation on one fixed held-out cave | The two recordings show what happened in that cave. |
| `comparison.earlyStats` and `comparison.latestStats` | The same two champions on eight other fixed held-out caves | Both pilots face the same test across generations. The replay cave contributes no trials to these statistics. |

`summary.simulatedMs` sums game time over the training trials alone. Validation and comparison add no time to that field. Elapsed time on the player's clock is a separate measurement.

For validation and comparison statistics, `completion` is the fraction of trials that finish. Both `progress` and `meanHp` include failures. Only finishers contribute to `medianMs`. The value is `null` if nobody finishes.

### Reading the Record page

**Generation 1 training** counts attempts across the whole starting population. The app infers **Fresh start** from zero inherited generations. Resuming a level that began fresh keeps that label even after training. **Next level** starts another generation 1 with saved parents.

In `frontend/src/activity/measurements.ts`, `startingFlights` multiplies the unrounded completion fraction by the number of attempts and rounds to the nearest integer. The panel waits for the first generation summary.

The [single-room run with seed 347](results.md#pilot-1-on-first-flight) recorded 361 finishes in 768 attempts. The test in `frontend/src/activity/measurements.test.ts` uses that same fraction. Each of the 256 pilots can finish up to three times. The game already selected the **First champion** from that population. Beating the population average alone cannot show learning.

**Latest validation** first appears at generation 10. For example, generation 20 tests champions 1, 10, and 20 on three fresh caves. The panel shows champions 1 and 20 alongside the starting population. Each champion has three attempts. The population has 48 attempts for 16 pilots or 768 for 256 pilots.

**Champion comparison** uses the eight fixed test caves for its figures. In a fresh plan, both columns show the same pilot at generation 1. In a continued plan, the baseline comes from the previous plan. **Earlier recording** means the recorded generation can lag behind training.

### Evidence of learning

Training scores can rise because the next batch contains easier caves. The latest champion can still perform worse than the baseline on the fixed batch. The synthetic tests in `engine/experiment/src/tests.rs` include a comparison that falls from two finishes in eight trials to none. They also vary validation outcomes while checking that the same parents win.

The single-room `paired_chamber` diagnostic in `engine/experiment/src/game/baseline.rs` uses eight session seeds. For each seed, evolution evaluates 256 pilots over ten generations of three caves each. A separate search tries 256 fixed settings of the up and right jets on the same 30 training caves. Each search uses 7,680 training trials.

The generation 1 champion, the generation 10 champion, and the best fixed setting face the same eight held-out caves per seed. The fixed setting comes from a 16 by 16 grid, with the down and left jets off. A better result than that cannot rule out every fixed setting or sequence. The [other diagnostics](neural-network.md#what-the-game-diagnostics-isolate) test what happens when the pilot loses readings or recurrent memory.

### How the four jets were tuned

On 31 December 2026 Pip lost gravity and drag, hits began to cost much more, and each screen got nine seconds instead of six. These runs compare that game with the one before it. They used the engine's local practice caves and no official seed.

Each run used 256 pilots, 10 generations, two screens and **Balanced** rewards. Seven session seeds trained separately: 1031, 2027, 3041, 4051, 5077, 6089 and 7001. The jets, the speed reading and the time limit were chosen on other seeds. Only the two damage strengths were also compared on these seven. The champions of generations 1, 5 and 10 then flew the same 64 caves that no run had trained on. Both games flew the same seeds and caves.

The tables show the final rules. The settings [further down](#what-chose-the-settings) were compared just before hard blows began to cost HP while Pip already touches a wall. That last change moved the averages by up to 16 points, some up and some down, which is within the spread between bots.

**Champion finishes** is the share of those 448 flights per row that finished. **All training finishes** is the share of the whole population's 5,376 training flights in that generation. Checkpoints, HP and time describe the champions of the new game, and time covers finishes only.

| Course | Generation | Champion finishes, with gravity | Champion finishes, now | All training finishes, with gravity | All training finishes, now | Checkpoints, now | Mean HP, now | Mean time, now |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Open chamber** | 1 | 63.2% | 51.1% | 1.0% | 3.2% | 87.1% | 50.3 | 5.97 s |
| **Open chamber** | 5 | 81.7% | 68.5% | 31.9% | 20.4% | 86.4% | 68.5 | 3.97 s |
| **Open chamber** | 10 | 81.5% | 70.5% | 61.6% | 41.5% | 87.3% | 70.5 | 3.06 s |
| **First flight** | 1 | 100.0% | 100.0% | 8.8% | 23.7% | 100.0% | 100.0 | 3.32 s |
| **First flight** | 5 | 100.0% | 100.0% | 92.4% | 91.0% | 100.0% | 100.0 | 2.63 s |
| **First flight** | 10 | 100.0% | 100.0% | 94.6% | 92.5% | 100.0% | 99.8 | 2.27 s |
| **Wide bend** | 1 | 100.0% | 97.8% | 2.2% | 13.9% | 100.0% | 96.8 | 3.38 s |
| **Wide bend** | 5 | 100.0% | 100.0% | 66.7% | 88.3% | 100.0% | 99.2 | 2.76 s |
| **Wide bend** | 10 | 100.0% | 100.0% | 75.7% | 92.4% | 100.0% | 92.3 | 2.45 s |
| **Gentle turns** | 1 | 81.0% | 36.6% | 0.8% | 1.3% | 76.6% | 26.8 | 10.75 s |
| **Gentle turns** | 5 | 81.2% | 61.6% | 38.0% | 13.3% | 90.6% | 38.7 | 10.16 s |
| **Gentle turns** | 10 | 89.3% | 64.7% | 70.6% | 29.9% | 90.2% | 66.9 | 11.76 s |
| **Fully random** | 1 | 25.7% | 6.0% | 0.7% | 0.5% | 41.3% | 35.8 | 14.14 s |
| **Fully random** | 5 | 65.4% | 15.2% | 26.1% | 3.8% | 58.5% | 31.6 | 14.25 s |
| **Fully random** | 10 | 60.7% | 12.7% | 39.7% | 9.4% | 53.3% | 37.7 | 14.21 s |

The new game is harder on purpose, except on the two warm-up courses. A blank bot learns little on **Fully random**. Single bots vary widely: at generation 10 their champions finished between 53% and 91% of the caves on **Open chamber**, and between 0% and 25% on **Fully random**.

#### Easier courses first

What has to work is the way up. The same seven seeds trained one bot each, from course to course, always with its own pilots.

| Step | On arrival | Generation 5 | Generation 10 | Generation 20 | Single bots at the end |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1. **Open chamber**, two screens | | 68.5% | 70.5% | | 53% to 91% |
| 2. **Gentle turns**, two screens | 3.8% | 57.8% | 59.4% | | 38% to 83% |
| 3. **Fully random**, two screens | 13.2% | 27.2% | 29.2% | 34.4% | 12% to 48% |
| 3. Or **Gentle turns**, four screens | 18.8% | 53.6% | 77.9% | 73.9% | 41% to 92% |

After ten generations on **Fully random**, a bot that came this way finished 29% of the caves and a blank one 13%. Each new course looks hard at first, because a champion that races through **Open chamber** hits the walls of **Gentle turns**.

The order matters. With eight other seeds and six seconds per screen, bots that started with **First flight** and **Wide bend** reached 6% on **Fully random**, and bots that started with **Open chamber** reached 15%. On the two warm-up courses a push to the right is enough, so they teach a bot to go fast but not to steer.

#### Vertical caves, one room at a time

Three bots went on from **Gentle turns** into [**Vertical caves**](levels.md#climb-through-vertical-caves). No room was chosen by their results. Each trained ten generations on **Open chamber**, ten on **Gentle turns**, then climbed from two rooms upwards with its own pilots. The first four columns count all training flights. The last two count each bot's final champion on 200 unseen caves. All of it was measured before levels ended with a final exam.

| Rooms | Generation 1 | Generation 10 | Generation 20 | Generation 40 | Champion finishes | Single bots |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 2.0% | 48.8% | 63.2% | | 561 of 600 (94%) | 85% to 99% |
| 3 | 0.0% | 14.6% | 33.3% | 44.2% | 494 of 600 (82%) | 73% to 90% |
| 4 | 0.1% | 6.4% | 24.5% | 29.1% | 415 of 600 (69%) | 51% to 85% |
| 5 | 1.0% | 5.3% | 5.4% | 7.5% | 257 of 600 (43%) | 0% to 68% |
| 6 | 0.0% | 0.0% | 0.0% | 0.0% | 0 of 600 (0%) | none |

Three more bots made the same climb, but they also helped to choose the rooms. At six rooms, only those three had any finishes: 157 of 600. From two to five rooms they had 515, 550, 442 and 286 of 600. Their results say what the course was built on, not what to expect.

**Six rooms are very hard.** After 40 generations, none of the three bots in the table had finished a cave. But their training flights came further all the time: 10% of the way in generation 1, 26% in generation 10, and 39% in generation 40. Two of them trained for 40 more generations. Their champions then finished 61 and 4 of 200 caves.

Over all six bots, 78% of the lost flights with five rooms ran out of time, and 64% with six rooms. That happened most often in the U-turn, the shaft and the passage at the end. No lost flight had missed a gate, because an easy room's gate is as wide as the way.

Four findings shaped the course:

- **The new room comes first.** There every pilot meets it. At the end of the cave, only the few that got through the other rooms would.
- **One new kind of room for each length.** A first version of six rooms drew one of three new kinds for each cave, put the others in any order, and added spikes to half of them. Three bots finished 0 of 600 caves after 40 generations, and 8 of 600 with a fixed order. With only the U-turn on the way down as the new room, the same three bots finished 157. A zigzag in its place gave 47. Zigzags and caverns stay out of the course for now.
- **Easy rooms lean into the new direction.** At upright blocks, bots slid to a stop and stayed there. Now each wall that turns them slopes the way they should go.
- **Their bends are round.** Each joint turns by five degrees or less, so a slide costs almost nothing at a calm speed. Bots that slid through a steep way down at 0.2 units per tick lost 66 HP on sharp corners and lose 12 now.

**Open point: the step from easy to medium rooms.** The course has only easy rooms so far. The champions of three bots that had climbed to five rooms got through an easy U-turn in 151 of 300 flights and down an easy steep way in 261 of 300. At medium difficulty they got through neither, in 300 flights each. After four rooms it was 98 of 300 down the medium way and still none through the medium U-turn. Medium rooms are narrower, their corners are square, and only the middle 70% of an exit counts. The course needs a step in between before it can offer them.

#### How the jets share the work

The first number is the average power over all champion flights. The number in brackets is the share of the time that the jet was on at all. **Braking** is the share of the time that a jet fired against her own drift.

| Game | Course | Generation | Up | Down | Left | Right | Braking |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| With gravity | **Open chamber** | 1 | 45% (100%) | 7% (31%) | 2% (15%) | 25% (99%) | 18% |
| With gravity | **Open chamber** | 5 | 50% (100%) | 14% (70%) | 1% (10%) | 42% (100%) | 24% |
| With gravity | **Open chamber** | 10 | 46% (100%) | 7% (33%) | 0% (0%) | 49% (89%) | 27% |
| Now | **Open chamber** | 1 | 7% (46%) | 6% (42%) | 2% (17%) | 15% (77%) | 40% |
| Now | **Open chamber** | 5 | 12% (57%) | 12% (57%) | 2% (14%) | 30% (99%) | 40% |
| Now | **Open chamber** | 10 | 12% (63%) | 10% (50%) | 1% (12%) | 44% (100%) | 48% |
| Now, step 2 | **Gentle turns** | 10 | 12% (51%) | 12% (50%) | 1% (8%) | 6% (45%) | 32% |
| Now, step 3 | **Fully random** | 20 | 10% (59%) | 10% (60%) | 2% (19%) | 6% (45%) | 40% |

With gravity, the up jet had to burn all the time and the down jet did little. Now both share the work and she brakes much more often. The left jet still does the least, because most flights are won by going right. No recorded flight reached the speed limit.

#### What a missed checkpoint costs

A flight misses when Pip passes the next checkpoint or the finish outside its opening. She then has to come back to its left side and cross it. Every row covers the champions of seven bots on 64 caves each, at the end of the step.

| Step | Lost flights | Lost after a miss | Misses that she still crossed later |
| --- | ---: | ---: | ---: |
| **Open chamber**, generation 10 | 132 | 132 | 0 of 132 |
| **Gentle turns**, generation 10 | 182 | 126 | 0 of 126 |
| **Fully random**, generation 20 | 294 | 129 | 0 of 129 |
| **Gentle turns**, four screens, generation 20 | 117 | 74 | 12 of 86, all by one bot |

So bots learn to survive and to go right, but hardly ever to turn back. On **Fully random**, 63% of the flights that were lost after a miss ran out of time, with 37 HP left on average. She does sense the missed checkpoint: after a miss its reading points back to it, and it was at its limit for only 10% of the decisions there.

#### What chose the settings

| Setting | Chosen | What the runs showed |
| --- | --- | --- |
| Strength of each jet | 0.004 | Half of it looked fine on **Open chamber** but was too weak for the steep parts of **Fully random**. From there up to 0.006 the results were too close to call. A pilot written by hand finished up to 89% of the **Fully random** caves at this strength, before the harsher damage. |
| Rest up to one half | On all four | A new brain answers near one half everywhere. Without the rest, all four jets burn for the whole flight. |
| Build-up | 0.1 | Faster and slower values changed nothing that these runs could show. |
| Reading of her speed | `speed / (abs(speed) + 0.1)` | With the old scale, slow drifting was almost invisible to her. On **Open chamber** alone the two were equal. Over several courses the new one did better. |
| Reading of the next checkpoint | Unchanged | A softer scale that never cuts off showed no gain with the same seven bots: 7 points less on **Fully random** and 9 points less on four screens. Both differences are within the spread between bots. |
| Damage | 450 | At 330, champions finished 65.6% on **Open chamber** and 15.8% on **Fully random** after ten generations, with six seconds per screen. At 450 they finished 70.8% and 6.2%. The harsher one was chosen, because it sends players to easier courses first and **First flight** still works as a warm-up. |
| Time per screen | 9 s | At six seconds, more than half of the trained bots' flights on **Fully random** ran out of time. The eight other seeds finished 15% there after ten generations with six seconds and 27% with nine. A generation takes about 40% more computing. |

The gain from earlier courses and from more time was measured with seven or eight bots each. That shows the direction, not the exact size.

### Does a larger memory help?

There's no reliable sign of it so far. All these runs flew with gravity, the gentler damage and six seconds per screen, so don't compare them with the tables above. Before Pip's memory grew from 16 to 32 values, eight bots of each size trained with 256 pilots, two screens and **Balanced** rewards. Both sizes used the same eight session seeds. Every champion then flew the same 128 unseen caves in native Rust, so each champion figure covers 1,024 flights. The code and logs of this test aren't in the repository.

| Course | Generation | Champion finishes, 16 values | Champion finishes, 32 values | All training finishes, 16 values | All training finishes, 32 values |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Open chamber** | 1 | 635 (62.0%) | 795 (77.6%) | 0.6% | 0.8% |
| **Open chamber** | 5 | 767 (74.9%) | 866 (84.6%) | 30.1% | 26.5% |
| **Open chamber** | 10 | 928 (90.6%) | 903 (88.2%) | 54.9% | 53.0% |
| **Open chamber** | 20 | 844 (82.4%) | 909 (88.8%) | 69.5% | 67.7% |
| **Fully random** | 1 | 352 (34.4%) | 321 (31.3%) | 0.3% | 0.5% |
| **Fully random** | 5 | 607 (59.3%) | 746 (72.9%) | 26.2% | 22.7% |
| **Fully random** | 10 | 677 (66.1%) | 760 (74.2%) | 37.4% | 34.6% |
| **Fully random** | 20 | 845 (82.5%) | 840 (82.0%) | 71.9% | 66.3% |

The two sizes trade places from row to row, and single bots differ far more than the averages do. A paired sign-flip test over the eight seeds gives p values from 0.055 to 0.92 for the eight rows, so chance alone could explain each gap. The closest is **Fully random** at generation 5, where 32 values led by 14 points. By generation 20 that lead was gone. Eight bots can't rule out a small gain or a small loss. The larger memory leaves room for harder caves, and it has costs in time and storage.

The costs below come from the current Wasm in headless Chromium 149 on one desktop. The two builds took turns on the same four seeds: 1031, 2027, 3041 and 4051. Levels had ten generations and two screens.

| Cost | 16 values | 32 values |
| --- | ---: | ---: |
| Mean time per generation, 256 pilots | 1.43 s | 2.25 s |
| Usual save, 256 pilots | 6.1 MB | 13.7 MB |
| Usual save, 1,024 pilots | 24.5 MB | 54.8 MB |
| Save during a bot's first level, 256 pilots | 3.1 MB | 6.9 MB |
| Save during a bot's first level, 1,024 pilots | 12.3 MB | 27.4 MB |

A generation took 1.57 times as long on average, between 1.49 and 1.65 times by seed. The usual save is the one after generations 1 to 9 of any level but a bot's first. It holds two groups: the current pilots and the ones that started the level. The last generation of a ten-generation level needs only one group, as every save of a first level does.

### What counts as evidence

Evidence of learning requires [comparisons on unseen caves across independent populations](../first-experiment.md#run-a-controlled-comparison). If nobody finishes, [the experiment record](../first-experiment.md#record-the-results) includes progress and failure locations and leaves finish time blank.
