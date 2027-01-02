# Pip's neural network

Each pilot has 6,688 weights, including biases, and 32 values of short-term memory. You can [read your own champion's weights](network-inspector.md) in the game. During a cave trial, `Network::step` updates the memory and returns one choice for each of Pip's four jets. The weights stay fixed throughout the trial. [Evolution](evolution.md) changes them between generations.

The [pilot interface](../implementation-baseline.md#pilot-interface) fixes the layer sizes, Float32 arithmetic, and activation functions. The [project brief](../project-brief.md#sensors-and-control) requires private memory for each pilot. The Rust crate `dd-neural` defines the weight order, gate equations, and initial memory for layout 3.

Before 30 December 2026, Pip's memory had 16 values. The larger memory gives her room for harder caves. So far, [it hasn't shown a reliable gain in finishes](evolution.md#does-a-larger-memory-help).

## One decision

`engine/neural/src/lib.rs` defines `Network` as `GameV3`, the preset `Preset<3, 31, 24, 32, 12, 4>`. The game uses `State` as an alias for `Memory<32>`. The gated recurrent unit, or GRU, updates all 32 values before the decoder reads them. Inputs, weights, memory, and outputs use Rust's `f32` type.

```mermaid
flowchart TD
	accTitle: What reaches Pip's next decision
	accDescr: The game supplies 27 readings and the last four choices. A dense layer feeds the GRU. Its new memory feeds the decoder and the next GRU step. The choices drive the jets and return as inputs 26 to 29. The replay displays samples.
	P["Pip and the cave"] -->|27 readings| I["31 inputs"]
	I --> E["Dense 24 · tanh"]
	E --> G["GRU 32"]
	G --> H["32 memory values"]
	H -->|Next step| G
	H --> D["Dense 12 · tanh"]
	D --> B["4 sigmoid choices"]
	B -->|Up to 4 ticks| J["Jets: up, down, left, right"]
	J --> P
	B -->|Inputs 26 to 29| I
```

*Figure 1. The GRU carries 32 memory values into the next decision. The four choices drive Pip’s jets and return as inputs 26 to 29 alongside 27 fresh readings. Input numbering starts at 0. The replay displays samples without feeding them back.*

In `engine/experiment/src/game.rs`, `simulate` starts each cave with a zeroed `State::default()` and zero previous choices. Only `network.step` assigns the next four. The `Practice` interface in `engine/web/src/lib.rs` accepts no per-tick readings or jet commands.

One trial spans the whole cave, even on a [scrolling route](evolution.md#scrolling-caves). Passing a checkpoint leaves the memory intact.

Two trials can share an immutable `Network` if each has its own `State`. The network copies its weights into one heap allocation at construction. Each call to `step` uses fixed-size arrays. Calling `State::reset` clears the 32 values alone. It leaves Pip's position, health, jet powers and previous choices in the game.

## Game inputs and outputs, version 3

`Pip::inputs` in `engine/experiment/src/game.rs` supplies 31 inputs every four ticks, or 30 times per game second. Indices start at zero. Right and up are positive. Angles increase counterclockwise from the right. Line lengths use the cartoon game's illustration units.

| Indices | Values in order | Scale |
| --- | --- | --- |
| 0 to 15 | Visible fractions of 16 lines around Pip, starting to her right | One line every 22.5 degrees, each 20 units long |
| 16 to 21 | Visible fractions of six longer lines around her right side | Every 15 degrees from −37.5 to +37.5 degrees, each 60 units long |
| 22 to 23 | Horizontal and vertical movement per tick | `speed / (abs(speed) + 0.1)`, so 0.1 reads as one half |
| 24 | Horizontal offset to the active marker | Divide by 60 |
| 25 | Vertical offset to the active marker's target height | Divide by 22 |
| 26 to 29 | Previous choices for the up, down, left and right jets | Each ranges from 0 to 1 |
| 30 | Remaining health points | Divide by 100 |

Offsets are clamped to the range −1 to 1. The two speeds get there by themselves: they rise steeply while Pip is slow and come ever closer to one as she flies faster. Without gravity and drag she has to brake against her own speed, so she must feel it early, and no speed is off the scale. Version 2 divided the speeds by 0.5 and 0.3 instead, which made slow drifting almost invisible to her. Pip starts at rest with 100 health points. She never turns, so the lines always point the same way on screen. No input reports her lean, which is only for show.

### Where inputs 24 and 25 come from

`inputs[24]` is the 25th value and `inputs[25]` is the 26th. `Cave::target` identifies the next required crossing. The game supplies both offsets directly, even when none of the 22 look lines reaches the marker.

```text
inputs[24] = clamp((marker_x - pip_x) / 60, -1, 1)
inputs[25] = clamp((target_y - pip_y) / 22, -1, 1)
```

For example, a marker 30 units to the right with its midpoint 11 units below Pip gives `[0.5, -0.5]`. A marker 60 or more units to the right always gives 1 at index 24.

On scrolling routes, Pip starts at x between 4 and 7 and the first checkpoint sits at 64, so input 24 starts between 0.95 and 1. The [archived First flight attempt](results.md#pilot-1-on-first-flight) flew a single room under the older input order. There the same offset was input 27 and started at about 0.264.

The game selects the first checkpoint Pip has yet to clear. After a miss, input 24 turns negative once Pip moves past the marker. Only a valid crossing advances the target. After the last checkpoint, the finish becomes active.

For a window with limits `[lowY, highY]`, `target_y` is `(lowY + highY) × 0.5`. **First flight** accepts the full height and uses the midpoint between floor and roof. The [progress calculation](evolution.md#how-the-game-measures-progress) uses the nearest point in the window. A crossing at the lower edge counts even though the midpoint lies above Pip.

### Great cavern readings

With the new cavern rules, inputs 24 and 25 share one scale. Divide both offsets by `sqrt(18² + dx² + dy²)`. This preserves direction and distinguishes distant gates even when both offsets exceed the usual limits. The target remains the current gate.

For a ray that hits rock, the pilot sees less clearance when moving towards the hit. Multiply the visible fraction by `distance / (distance + 24 × closing speed)`. Distance is measured from the centre with a minimum of one body radius. Closing speed is the positive part of velocity along that ray, in units per tick. The 24 ticks represent 0.2 seconds. This is a warning based on current motion. It neither predicts a moving wall's future position nor applies the brakes. The replay still draws the physical line.

### What the game supplies

The game calculates 27 readings from Pip and the cave, at indices 0 to 25 and 30. Inputs 26 to 29 repeat the pilot's last choices. The GRU keeps its own history outside the 31 inputs.

The game identifies the active opening even for an untrained pilot. [Selection](evolution.md#what-decides-the-next-generation) can favour weights that use those offsets. A finish alone cannot show which readings mattered.

Ice, magma, and thorns change the cave outline that the look lines meet. The lines pass through gate windows. The game supplies no hazard labels, window size, later marker positions, course seed, or map. The network receives no suggested choices, applied jet powers, scores, reward multipliers, or readings from other pilots.

### Four choices, four jets

Outputs 0 to 3 are the choices for the **up, down, left and right** jets, always in that order. A jet is named after the way it pushes Pip, and its puff leaves on the other side. Each choice has its own sigmoid from 0 to 1. The four values are independent and need not sum to 1. With zero weights and zero inputs, all four are 0.5.

`powers` in `engine/experiment/src/game/motion.rs` turns each choice into the power the jet is asked for:

| Jet | Asked power | Choice 0.25 | Choice 0.5 | Choice 0.75 | Choice 1 |
| --- | --- | ---: | ---: | ---: | ---: |
| Up, down, left, right | `max(0, 2 × choice - 1)` | Off | Off | 50% | 100% |

A jet rests until its choice passes one half. A new brain answers near one half on every output. Without that gap, all four jets would burn against each other for the whole flight. Pip flies without gravity, so no jet has to hold her up and all four follow the same rule.

A jet doesn't reach its asked power at once. Every tick it moves a tenth of the way there, so a push builds up and fades smoothly. The [motion rules](../../engine/experiment/README.md#motion-v7) give their strength. The game applies each set of choices for up to four ticks. A trial can end between decisions.

### Jets and replay frames

A replay frame holds both numbers for each jet, from 0 to 1 and in the same order:

- **`choices`** are the network's raw answers, exactly what inputs 26 to 29 read at the next decision.
- **`jets`** are the powers applied at that moment, after the table above and the build-up. Show these to a player. A resting jet reads 0 here, even with a choice of 0.5.

A group track carries the applied powers too, as whole percentages after the pose: `[t, x, y, a, hp, up, down, left, right]`.

**Replay memory**, on the bot's **Record** page, shows 32 values per champion. The comparison samples memory before every other decision, starting at time zero, and at the final tick. The first frame holds zeros because the pilot has yet to choose. Later frames show the last `choices` that the game applied before the sample.

In `frontend/src/activity/measurements.ts`, `frameAt` holds the last sample at or before the replay time, even after a pilot finishes. For [playback](architecture.md#how-the-side-view-works), `readPose` in `frontend/src/stage/replay.ts` can interpolate position and lean between samples. The display never sends these poses back to the trial.

## Weight layout

This is layout 3. `PARAM_COUNT` in `engine/neural/src/lib.rs` includes 6,552 matrix entries and 136 biases. The matrices use row-major order, with one row per output. Each block stores the entire input matrix `W`, then the recurrent matrix `U` if present, then one bias `b` per row. Index ranges include both endpoints.

| Block in storage order | `W` | `U` | Biases | Total | Indices |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dense encoder, `tanh` | 24 × 31 | None | 24 | 768 | 0 to 767 |
| GRU update gate, sigmoid | 32 × 24 | 32 × 32 | 32 | 1,824 | 768 to 2591 |
| GRU reset gate, sigmoid | 32 × 24 | 32 × 32 | 32 | 1,824 | 2592 to 4415 |
| GRU candidate, `tanh` | 32 × 24 | 32 × 32 | 32 | 1,824 | 4416 to 6239 |
| Dense decoder, `tanh` | 12 × 32 | None | 12 | 396 | 6240 to 6635 |
| Dense output, sigmoid | 4 × 12 | None | 4 | 52 | 6636 to 6687 |
| Total | 3,480 entries | 3,072 entries | 136 | 6,688 | 0 to 6687 |

Each GRU block contains `32 × (24 + 32 + 1) = 1824` weights. The full count is `768 + 3 × 1824 + 396 + 52 = 6688`. Indices 6684 to 6687 hold the output biases for up, down, left and right. The 32 memory values sit outside the weight array.

## Gate equations and rounding

In `engine/neural/src/gru.rs`, `x` contains the 24 encoder outputs and `h` contains the previous memory. The symbol `⊙` means multiplication of corresponding entries.

```text
z     = sigmoid(Wz x + Uz h + bz)
r     = sigmoid(Wr x + Ur h + br)
c     = tanh(Wc x + Uc (r ⊙ h) + bc)
h_new = z ⊙ h + (1 - z) ⊙ c
```

The update gate `z` gives the fraction of old memory to keep. A value of 1 keeps the old entry, and 0 replaces it with the candidate `c`. The reset gate `r` scales each old entry before the candidate matrix `Uc` mixes the entries. All units read the same old memory.

`engine/neural/src/dense.rs` and `engine/neural/src/gru.rs` start each row sum at zero. They add the `W` products in column order, then any `U` products in column order, then the bias. Moving the bias to the start can change Float32 rounding.

## Other layer sizes at compile time

`engine/neural/src/preset.rs` defines `Preset<V, I, E, H, D, O>`. Its arguments are the layout version, input count, encoder width, memory width, decoder width, and output count, in that order. All six must be positive. Every preset uses the same layer order, gate equations, and sigmoid outputs. The game fixes every size at compile time. Neither a training plan nor a [saved bot](#checkpoint-compatibility) can change them.

A separate Rust type is enough to test different widths. The example in `engine/neural/tests/presets.rs` leaves `GameV3` unchanged. The test follows input 32 through memory entry 39 to both outputs.

```rust
type Experiment = dd_neural::Preset<4, 33, 10, 40, 7, 2>;
```

`Experiment::PARAM_COUNT` gives the required weight count. `Experiment::initial_state()` returns a zeroed `Memory<40>`. Rust checks the input and memory lengths when it compiles a call to `step`.

| Block | Parameter count including biases | `GameV3` | `Experiment` |
| --- | --- | ---: | ---: |
| Encoder | `E × (I + 1)` | 768 | 340 |
| Three GRU blocks | `3 × H × (E + H + 1)` | 5,472 | 6,120 |
| Decoder | `D × (H + 1)` | 396 | 287 |
| Output | `O × (D + 1)` | 52 | 16 |
| Total | `PARAM_COUNT` | 6,688 | 6,763 |

Memory per trial grows from 128 to 160 bytes in this example, excluding temporary arrays. Doubling `H` quadruples the entries in the three recurrent matrices. A wider preset needs its own checks for overflow, stack use, and time per step.

## Compatibility with the network layout

Compile-time assertions in `engine/neural/src/lib.rs` fix the layout version, dimensions, and parameter count for `GameV3`. The count alone cannot identify a layout. For example, `Preset<5, 24, 26, 32, 10, 4>` also has 6,688 weights. The synthetic Phase 0 benchmark uses an incompatible weight order.

| Change | Where the change belongs | Version rule |
| --- | --- | --- |
| Layer widths | A new `Preset` type with its own tests in `engine/neural/tests/presets.rs` | Different widths need a new layout version. The `GameV3` alias and fixtures stay fixed. |
| Equations or weight order | `engine/neural/src/preset.rs`, `engine/neural/src/dense.rs`, and `engine/neural/src/gru.rs` | A change needs a new layout version even if all dimensions stay the same. |
| Input order or scale | `Pip::inputs` and `Pip::lines` in `engine/experiment/src/game.rs` | A change requires a new value for `RULES.input_order`. Adding an input also changes the network layout. |
| What a choice asks of a jet, or a jet's strength | `powers` and the constants in `engine/experiment/src/game/motion.rs` | A change requires a new value for `RULES.motion`. |
| Incompatible game rules or save format | `engine/experiment/src/checkpoint.rs` | Each rule has its own version in `RULES`. The separate `VERSION` constant identifies the save format. |

`Network::from_slice` checks only length and finiteness. For saved weights, `Network::from_versioned_slice` first compares the supplied `Layout` with `Network::LAYOUT`. The fields `version`, `inputs`, `encoded`, `hidden`, `decoded`, and `outputs` must all match. A mismatch returns `LoadError::IncompatibleLayout`.

If the layout matches, the loader checks the weights and wraps any error in `LoadError::Weights`. The caller must check the input definition. The crate provides no conversion between layouts.

| Layout | Inputs | Memory values | Outputs | Weights | Used for |
| --- | ---: | ---: | ---: | ---: | --- |
| 1 | 32 | 16 | 2 | 2,990 | Two boosters that turned Pip |
| 2 | 31 | 16 | 4 | 2,992 | The first game with four jets |
| 3 | 31 | 32 | 4 | 6,688 | The current game |

## Checkpoint compatibility

Both `Session::resume` and `Session::continue_on` call `Checkpoint::read` in `engine/experiment/src/checkpoint.rs`. The reader requires format 5 and checks the saved build and game rules before it loads any pilots.

| Saved field | Required value |
| --- | --- |
| `build` | `dd-experiment@0.1.0` |
| `rules.motion` | `7` |
| `rules.input_order` | `3` |
| `rules.generator` | `3` without `route`, `4` with a valid scrolling `route`, `5` with a `route` made of [rooms](architecture.md#caves-made-of-rooms) |
| `rules.seed_schedule` | `1` |
| `rules.evolution` | `1` |
| `rules.rewards` | `6` |
| `rules.layout` | `3` |
| `rules.dimensions` | `[31, 24, 32, 12, 4]` |
| `rules.parameters` | `6688` |

Single rooms and scrolling routes share every rule except the generator, which `rules_for` matches to the saved plan. A section count alone cannot identify the generator.

A save from before the four jets uses format 1 or 2. A bot with 16 memory values uses format 3. Format 4 comes from bots that [learned to fly with gravity](bot-memory.md#a-bot-that-learned-to-fly-with-gravity), and it has no [copy of the first brain](bot-memory.md#her-first-brain). The reader stops at that number, for example with `unsupported Pip checkpoint version 4, expected 5`. An older game stops at format 5 in the same way. No reader converts or changes an earlier save. A save with format 5 and any older rule fails with `incompatible Pip checkpoint rules`. Earlier games and drafts used motion versions 1 to 6 and reward versions 1 to 5, so never use those numbers again.

On continuation, the reader checks the original save against its own rules. A new scrolling plan can then inherit a single-room population. All generators use the same input order and network layout. A game from before vertical caves refuses a save with generator 5 as `incompatible Pip checkpoint rules`, and leaves it unchanged.

The tests in `engine/experiment/src/checkpoint/tests.rs` also use `[31, 18, 34, 18, 4]`, another layout with 6,688 weights. Both operations reject that layout.

The reader checks the record sizes, checksum, mutation strengths, and weight bounds. `Pilot::network` in `engine/experiment/src/evolution.rs` then builds the fixed game preset with `Network::from_slice`.

## Numerical limits of the game's network

| Condition | Behaviour |
| --- | --- |
| Wrong number of weights | `Network::from_slice` returns `WeightsError::Length` with the actual count. |
| Correct count with a NaN or infinity | `WeightsError::NonFinite` reports the first bad index. |
| All inputs and weights have magnitude at most `1e18` throughout the trial | Memory stays between −1 and 1. All four outputs stay between 0 and 1. |
| Larger magnitudes or infinite inputs | Sums can overflow. The raw constructor accepts large finite weights. The checkpoint reader rejects weights with magnitude above `1e18`. The `step` method does not validate inputs. |
| A NaN input | Memory and all four outputs become NaN. Later finite inputs cannot clear the NaNs. A reset clears them. |

## What the game diagnostics isolate

An [independent calculation](results.md#what-chose-the-93-moves) regenerated the random weights and reproduced all 93 choices within `1e-5` for one generator 3 flight with the earlier two boosters. It used the same rules and compared its results with the [archived recording](build.md#check-the-archived-pilot-recording). The check covers that flight alone. It cannot rule out every possible override or verify a generator 4 run or a flight with four jets.

`practice_fixtures()` in `engine/experiment/src/game/fixtures.rs` builds three fixed pilots outside training. Each fixture records every game tick. None supplies a starting pilot or a score to a session.

| Fixture | What the network uses | What the case checks |
| --- | --- | --- |
| `finish` | Inputs 23 and 25, her climb and the opening's height, reach one memory value. That value drives the up and down jets in opposite ways, so she brakes before she reaches the height. The right jet's choice is constant. | A fixed pilot can pass both markers in one **Open chamber** cave without damage. |
| `impact` | Only the up and left output biases differ from zero. | Pip survives a hard hit on the left wall, then runs out of health on the roof. |
| `timeout` | One candidate bias changes a memory value. No output reads it, so every choice stays at 0.5 and no jet burns. | Memory can change while the choices stay constant and Pip rests on the ledge until time runs out. |

The `timeout` pilot's memory changes without affecting a choice. The `finish` pilot ignores the look lines. Neither fixture identifies which readings an evolved champion uses.

The native `generation_one` diagnostic in `engine/experiment/src/game/baseline.rs` covers **First flight**, **Open chamber**, and **Fully random**. For each style and session seed, it compares six cases on the same three single-room training caves. Only the normal trial returns to the session for scoring.

| Case | What determines the choices |
| --- | --- |
| `live` | The pilot reads all 31 inputs and carries its GRU memory. |
| `off` | All four choices stay at zero. |
| `zero_weights` | All weights and biases are zero, so every choice stays at 0.5 and no jet burns. |
| `hold_first` | The pilot repeats its first choices for that cave. The first decision uses the real readings. |
| `replay` | Each pilot repeats its own choices from a separate cave and holds the last ones if the recording ends early. |
| `zero_readings` | The network receives 31 zeros at every decision. Its biases and recurrent memory can still change its choices. |

The [Open chamber comparison](evolution.md#evidence-of-learning) also tests both champions with every input set to zero. That test removes the look lines and previous choices along with the offsets. It cannot isolate the effect of the marker offsets.

`reset_each_decision` in `engine/experiment/src/game/baseline/memory.rs` repeats training and evaluation with a zeroed GRU at each decision. For each of eight seeds, the normal and reset runs start with the same weights and cave schedule. Selection can produce different descendants.

Even after every reset, the previous choices and Pip's position still reflect earlier decisions. The [proposed single reset during a replay](../first-experiment.md#run-a-controlled-comparison) would hold one pilot's weights fixed. A change in the next choices would show that prior GRU state influenced that decision.

## Native checks

The native debug and release builds each passed 34 tests. The suite includes 19 unit tests, seven numerical tests, four preset tests, and four documentation tests. The command `cargo test --manifest-path engine/neural/Cargo.toml --offline --locked` checks the debug build. The `--release` flag selects the release build.

The version 3 fixture in `engine/neural/tests/numerical_reference.rs` covers four synthetic decisions. The test compares 32 memory values and four outputs per decision with an absolute tolerance of `1e-5`. An independent calculation reproduced all 144 `f64` reference values within `5e-10`, the rounding of the printed numbers.

Local native measurements checked the earlier change to compile-time presets, on layout 1.

| Check | Observed result |
| --- | --- |
| Same deterministic `GameV1` sequence before and after the change | All 18,432 values matched bit for bit across 1,024 decisions, each with 16 memory values and two outputs. |
| Heap allocations during 1,024 calls to `step` on each of two layouts | Neither sample allocated heap memory during those calls. |
| Comparison with the layout 1 `f64` reference | The largest absolute difference was `1.125e-7`. For layout 2 it was `1.0e-7`, and for layout 3 it's `2.0e-7`. |

These results apply to the measured builds. Rust's `tanh` and `exp` can differ in their last bits across targets. The [comparison of the same Wasm module in two runtimes](../first-experiment.md#repeat-with-the-game-engine) is a separate check. Arithmetic checks alone cannot establish that memory improves the game score.
