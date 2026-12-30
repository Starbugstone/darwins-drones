# Pip's neural network

Each pilot has 2,990 weights, including biases, and 16 values of short-term memory. You can [read your own champion's weights](network-inspector.md) in the game. During a cave trial, `Network::step` updates the memory and returns two arcade boosts. The weights stay fixed throughout the trial. [Evolution](evolution.md) changes them between generations.

The [pilot interface](../implementation-baseline.md#pilot-interface) fixes the layer sizes, Float32 arithmetic, and activation functions. The [project brief](../project-brief.md#sensors-and-control) requires private memory for each pilot. The Rust crate `dd-neural` defines the weight order, gate equations, and initial memory for layout 1.

## One decision

`engine/neural/src/lib.rs` defines `Network` as `GameV1`, the preset `Preset<1, 32, 24, 16, 12>`. The game uses `State` as an alias for `Memory<16>`. The gated recurrent unit, or GRU, updates all 16 values before the decoder reads them. Inputs, weights, memory, and outputs use Rust's `f32` type.

```mermaid
flowchart TD
	accTitle: What reaches Pip's next decision
	accDescr: The game supplies 30 readings and the last two boosts. A dense layer feeds the GRU. Its new memory feeds the decoder and the next GRU step. The boosts affect Pip and return as inputs 29 and 30. The replay displays samples.
	P["Pip and the cave"] -->|30 readings| I["32 inputs"]
	I --> E["Dense 24 · tanh"]
	E --> G["GRU 16"]
	G --> H["16 memory values"]
	H -->|Next step| G
	H --> D["Dense 12 · tanh"]
	D --> B["2 sigmoid boosts"]
	B -->|Up to 4 ticks| P
	B -->|Inputs 29, 30| I
```

*Figure 1. The GRU carries 16 memory values into the next decision. The two boosts change Pip’s motion and return as inputs 29 and 30 alongside 30 fresh readings. Input numbering starts at 0. The replay displays samples without feeding them back.*

In `engine/experiment/src/game.rs`, `simulate` starts each cave with a zeroed `State::default()` and zero previous boosts. Only `network.step` assigns the next pair. The `Practice` interface in `engine/web/src/lib.rs` accepts no per-tick readings or boost commands.

One trial spans the whole cave, even on a [scrolling route](evolution.md#scrolling-caves). Passing a checkpoint leaves the memory intact.

Two trials can share an immutable `Network` if each has its own `State`. The network copies its weights into one heap allocation at construction. Each call to `step` uses fixed-size arrays. Calling `State::reset` clears the 16 values alone. It leaves Pip's position, health, and previous boost pair in the game.

## Game inputs and outputs, version 1

`Pip::inputs` in `engine/experiment/src/game.rs` supplies 32 inputs every four ticks, or 30 times per game second. Indices start at zero. Right and up are positive. Angles increase counterclockwise from the right. Line lengths use the cartoon game's illustration units.

| Indices | Values in order | Scale |
| --- | --- | --- |
| 0 to 15 | Visible fractions of 16 lines around Pip, starting at Pip's facing angle | One line every 22.5 degrees, each 20 units long |
| 16 to 21 | Visible fractions of six longer lines relative to Pip's facing angle | Every 15 degrees from −37.5 to +37.5 degrees, each 60 units long |
| 22 to 23 | Horizontal and vertical movement per tick | Divide by 0.5 and 0.3, respectively |
| 24 to 25 | Sine and cosine of Pip's angle | Unscaled |
| 26 | Turn per tick in radians | Divide by 0.06 |
| 27 | Horizontal offset to the active marker | Divide by 60 |
| 28 | Vertical offset to the active marker's target height | Divide by 22 |
| 29 to 30 | Previous left and right boost choices | Each ranges from 0 to 1 |
| 31 | Remaining health points | Divide by 100 |

The game clamps scaled movement, turn, and offsets to the range −1 to 1. Pip starts at rest with angle zero and 100 health points.

### Where inputs 27 and 28 come from

`inputs[27]` is the 28th value and `inputs[28]` is the 29th. `Cave::target` identifies the next required crossing. The game supplies both offsets directly, even when none of the 22 look lines reaches the marker.

```text
inputs[27] = clamp((marker_x - pip_x) / 60, -1, 1)
inputs[28] = clamp((target_y - pip_y) / 22, -1, 1)
```

For example, a marker 30 units to the right with its midpoint 11 units below Pip gives `[0.5, -0.5]`. A marker 60 or more units to the right always gives 1 at index 27.

In the [archived First flight attempt](results.md#pilot-1-on-first-flight), input 27 started at about 0.264. On scrolling routes, Pip starts at x between 4 and 7. The first checkpoint sits at 64, so the same pilot would start with a reading between 0.95 and 1.

The game selects the first checkpoint Pip has yet to clear. After a miss, input 27 turns negative once Pip moves past the marker. Only a valid crossing advances the target. After the last checkpoint, the finish becomes active.

For a window with limits `[lowY, highY]`, `target_y` is `(lowY + highY) × 0.5`. **First flight** accepts the full height and uses the midpoint between floor and roof. The [progress calculation](evolution.md#how-the-game-measures-progress) uses the nearest point in the window. A crossing at the lower edge counts even though the midpoint lies above Pip.

### What the game supplies

The game calculates 30 readings from Pip and the cave, at indices 0 to 28 and 31. Inputs 29 and 30 repeat the pilot's last choices. The GRU keeps its own history outside the 32 inputs.

The game identifies the active opening even for an untrained pilot. [Selection](evolution.md#what-decides-the-next-generation) can favour weights that use those offsets. A finish alone cannot show which readings mattered.

Ice, magma, and thorns change the cave outline that the look lines meet. The lines pass through gate windows. The game supplies no hazard labels, window size, later marker positions, course seed, or map. The network receives no suggested boosts, scores, reward multipliers, or readings from other pilots.

### Boosts and replay frames

Outputs 0 and 1 are the left and right boosts, respectively. Each has its own sigmoid and can reach either 0 or 1. The two values need not sum to 1. With zero weights and zero inputs, the result is `[0.5, 0.5]`.

The boosts and the lines turn with Pip. The game applies each pair for up to four ticks in `engine/experiment/src/game/motion.rs`. A trial can end between decisions.

**Replay memory**, on the bot's **Record** page, shows 16 values per champion. The comparison samples memory before every other decision, starting at time zero, and at the final tick. The first frame holds `[0, 0]` because the pilot has yet to choose. Later frames show the last pair of `choices` that the game applied before the sample.

In `frontend/src/activity/measurements.ts`, `frameAt` holds the last sample at or before the replay time, even after a pilot finishes. For [playback](architecture.md#how-the-side-view-works), `readPose` in `frontend/src/stage/replay.ts` can interpolate position and angle between samples. The display never sends these poses back to the trial.

## Weight layout 1

`PARAM_COUNT` in `engine/neural/src/lib.rs` includes 2,904 matrix entries and 86 biases. The matrices use row-major order, with one row per output. Each block stores the entire input matrix `W`, then the recurrent matrix `U` if present, then one bias `b` per row. Index ranges include both endpoints.

| Block in storage order | `W` | `U` | Biases | Total | Indices |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dense encoder, `tanh` | 24 × 32 | None | 24 | 792 | 0 to 791 |
| GRU update gate, sigmoid | 16 × 24 | 16 × 16 | 16 | 656 | 792 to 1447 |
| GRU reset gate, sigmoid | 16 × 24 | 16 × 16 | 16 | 656 | 1448 to 2103 |
| GRU candidate, `tanh` | 16 × 24 | 16 × 16 | 16 | 656 | 2104 to 2759 |
| Dense decoder, `tanh` | 12 × 16 | None | 12 | 204 | 2760 to 2963 |
| Dense output, sigmoid | 2 × 12 | None | 2 | 26 | 2964 to 2989 |
| Total | 2,136 entries | 768 entries | 86 | 2,990 | 0 to 2989 |

Each GRU block contains `16 × (24 + 16 + 1) = 656` weights. The full count is `792 + 3 × 656 + 204 + 26 = 2990`. Indices 2988 and 2989 hold the left and right output biases. The 16 memory values sit outside the weight array.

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

`engine/neural/src/preset.rs` defines `Preset<V, I, E, H, D>`. Its arguments are the layout version, input count, encoder width, memory width, and decoder width, in that order. All five must be positive. Every preset uses the same layer order, gate equations, and two sigmoid outputs. The game fixes the input count and hidden layer widths at compile time. Neither a training plan nor a [saved bot](#checkpoint-compatibility) can change them.

A separate Rust type is enough to test different widths. The example in `engine/neural/tests/presets.rs` leaves `GameV1` unchanged. The test follows input 32 through memory entry 39 to both outputs.

```rust
type Experiment = dd_neural::Preset<2, 33, 10, 40, 7>;
```

`Experiment::PARAM_COUNT` gives the required weight count. `Experiment::initial_state()` returns a zeroed `Memory<40>`. Rust checks the input and memory lengths when it compiles a call to `step`.

| Block | Parameter count including biases | `GameV1` | `Experiment` |
| --- | --- | ---: | ---: |
| Encoder | `E × (I + 1)` | 792 | 340 |
| Three GRU blocks | `3 × H × (E + H + 1)` | 1,968 | 6,120 |
| Decoder | `D × (H + 1)` | 204 | 287 |
| Output | `2 × (D + 1)` | 26 | 16 |
| Total | `PARAM_COUNT` | 2,990 | 6,763 |

Memory per trial grows from 64 to 160 bytes in this example, excluding temporary arrays. Doubling `H` quadruples the entries in the three recurrent matrices. A wider preset needs its own checks for overflow, stack use, and time per step.

## Compatibility with network layout 1

Compile-time assertions in `engine/neural/src/lib.rs` fix the layout version, dimensions, and parameter count for `GameV1`. The count alone cannot identify a layout. For example, `Preset<3, 33, 22, 17, 10>` also has 2,990 weights. The synthetic Phase 0 benchmark uses an incompatible weight order.

| Change | Where the change belongs | Version rule |
| --- | --- | --- |
| Layer widths | A new `Preset` type with its own tests in `engine/neural/tests/presets.rs` | Different widths need a new layout version. The `GameV1` alias and fixtures stay fixed. |
| Equations or weight order | `engine/neural/src/preset.rs`, `engine/neural/src/dense.rs`, and `engine/neural/src/gru.rs` | A change needs a new layout version even if all dimensions stay the same. |
| Input order or scale | `Pip::inputs` and `Pip::lines` in `engine/experiment/src/game.rs` | A change requires a new value for `RULES.input_order`. Adding an input also changes the network layout. |
| Incompatible game rules or save format | `engine/experiment/src/checkpoint.rs` | Each rule has its own version in `RULES`. The separate `VERSION` constant identifies the save format. |

`Network::from_slice` checks only length and finiteness. For saved weights, `Network::from_versioned_slice` first compares the supplied `Layout` with `Network::LAYOUT`. The fields `version`, `inputs`, `encoded`, `hidden`, `decoded`, and `outputs` must all match. A mismatch returns `LoadError::IncompatibleLayout`.

If the layout matches, the loader checks the weights and wraps any error in `LoadError::Weights`. The caller must check the input definition. The crate provides no conversion between layouts.

## Checkpoint compatibility

Both `Session::resume` and `Session::continue_on` call `Checkpoint::read` in `engine/experiment/src/checkpoint.rs`. The reader requires format 2 and checks the saved build and game rules before it loads any pilots.

| Saved field | Required value |
| --- | --- |
| `build` | `dd-experiment@0.1.0` |
| `rules.motion` | `2` with generator `3`, `3` with generator `4` |
| `rules.input_order` | `1` |
| `rules.generator` | `3` without `route`, `4` with a valid scrolling `route` |
| `rules.seed_schedule` | `1` |
| `rules.evolution` | `1` |
| `rules.rewards` | `2` with generator `3`, `3` with generator `4` |
| `rules.layout` | `1` |
| `rules.dimensions` | `[32, 24, 16, 12, 2]` |
| `rules.parameters` | `2990` |

The original single-room experiment accepts generator 3 only. For scrolling support, `rules_for` matches the generator, motion, and rewards to the saved plan. A section count alone cannot identify the generator. Both versions reject generator 2 saves.

On continuation, the reader checks the original save against its own rules. A new scrolling plan can then inherit a single-room population. Both generators use the same input order and network layout.

The tests in `engine/experiment/src/checkpoint/tests.rs` also use `[32, 5, 16, 93, 2]`, another layout with 2,990 weights. Both operations reject that layout.

The reader checks the record sizes, checksum, mutation strengths, and weight bounds. `Pilot::network` in `engine/experiment/src/evolution.rs` then builds the fixed game preset with `Network::from_slice`.

## Numerical limits for `GameV1`

| Condition | Behaviour |
| --- | --- |
| Wrong number of weights | `Network::from_slice` returns `WeightsError::Length` with the actual count. |
| Correct count with a NaN or infinity | `WeightsError::NonFinite` reports the first bad index. |
| All inputs and weights have magnitude at most `1e18` throughout the trial | Memory stays between −1 and 1. Both outputs stay between 0 and 1. |
| Larger magnitudes or infinite inputs | Sums can overflow. The raw constructor accepts large finite weights. The checkpoint reader rejects weights with magnitude above `1e18`. The `step` method does not validate inputs. |
| A NaN input | Memory and both outputs become NaN. Later finite inputs cannot clear the NaNs. A reset clears them. |

## What the game diagnostics isolate

An [independent calculation](results.md#what-chose-the-93-moves) regenerated the random weights and reproduced all 93 boost pairs within `1e-5` for one generator 3 flight. It used the same rules and compared its results with the [archived recording](build.md#check-the-archived-pilot-recording). The check covers that flight alone. It cannot rule out every possible override or verify a generator 4 run.

`practice_fixtures()` in `engine/experiment/src/game/fixtures.rs` builds three fixed pilots outside training. Each fixture records every game tick. None supplies a starting pilot or a score to a session.

| Fixture | What the network uses | What the case checks |
| --- | --- | --- |
| `finish` | Only input 27 reaches a memory unit. That unit affects the left boost. | A fixed pilot can pass both markers in one **Open chamber** cave. |
| `impact` | Only the two output biases differ from zero. | The recording includes a collision and ends when Pip runs out of health. |
| `timeout` | One candidate bias changes a memory value. Neither output reads it. | Memory can change while both boosts stay at 0.5 until time runs out. |

The `timeout` pilot's memory changes without affecting a choice. The `finish` pilot ignores the look lines. Neither fixture identifies which readings an evolved champion uses.

The native `generation_one` diagnostic in `engine/experiment/src/game/baseline.rs` covers **First flight**, **Open chamber**, and **Fully random**. For each style and session seed, it compares six cases on the same three single-room training caves. Only the normal trial returns to the session for scoring.

| Case | What determines the boosts |
| --- | --- |
| `live` | The pilot reads all 32 inputs and carries its GRU memory. |
| `off` | Both boosts stay at zero. |
| `zero_weights` | All weights and biases are zero, so both boosts stay at 0.5. |
| `hold_first` | The pilot repeats its first pair for that cave. The first decision uses the real readings. |
| `replay` | Each pilot repeats its own choices from a separate cave and holds the last pair if the recording ends early. |
| `zero_readings` | The network receives 32 zeros at every decision. Its biases and recurrent memory can still change its choices. |

The [Open chamber comparison](evolution.md#evidence-of-learning) also tests both champions with all 32 inputs set to zero. That test removes the look lines and previous choices along with the offsets. It cannot isolate the effect of inputs 27 and 28.

`reset_each_decision` in `engine/experiment/src/game/baseline/memory.rs` repeats training and evaluation with a zeroed GRU at each decision. For each of eight seeds, the normal and reset runs start with the same weights and cave schedule. Selection can produce different descendants.

Even after every reset, the previous choices and Pip's position still reflect earlier decisions. The [proposed single reset during a replay](../first-experiment.md#run-a-controlled-comparison) would hold one pilot's weights fixed. A change in the next pair would show that prior GRU state influenced that decision.

## Native checks

The native debug and release builds each passed 34 tests. The suite includes 19 unit tests, seven numerical tests, four preset tests, and four documentation tests. The command `cargo test --manifest-path engine/neural/Cargo.toml --offline --locked` checks the debug build. The `--release` flag selects the release build.

The version 1 fixture in `engine/neural/tests/numerical_reference.rs` covers four synthetic decisions. The test compares 16 memory values and two outputs per decision with an absolute tolerance of `1e-5`. An independent calculation reproduced all 72 `f64` reference values within the rounding of the printed numbers.

Local native measurements also checked the change to compile-time presets.

| Check | Observed result |
| --- | --- |
| Same deterministic `GameV1` sequence before and after the change | All 18,432 values matched bit for bit across 1,024 decisions, each with 16 memory values and two outputs. |
| Heap allocations during 1,024 calls to `step` on each of two layouts | Neither sample allocated heap memory during those calls. |
| Comparison with the `f64` reference | The largest absolute difference was `1.125e-7`. |

These results apply to the measured builds. Rust's `tanh` and `exp` can differ in their last bits across targets. The [comparison of the same Wasm module in two runtimes](../first-experiment.md#repeat-with-the-game-engine) is a separate check. Arithmetic checks alone cannot establish that memory improves the game score.
